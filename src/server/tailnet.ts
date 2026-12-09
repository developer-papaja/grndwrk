import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { join, resolve } from 'node:path'
import { stateDir } from '../root.js'
import type { ServerEvent, TailnetDevice } from '../shared/types.js'

/**
 * `--tailscale` (n_cs5yiu): the product with the Comment button, opened from
 * another device on the person's Tailscale network, such as a colleague's phone
 * away from the office. The `--app` proxy then also listens on this Mac's
 * Tailscale address, and only there; the map stays on 127.0.0.1.
 *
 * A tailnet is private and every device on it is signed in, but it can hold
 * more than the person's own devices (a shared node, a teammate's). So each
 * device is allowed once in the map, by its Tailscale address, which WireGuard
 * ties to that device: an address nobody allowed gets a page saying so, and
 * none of the product or the button. Allowed devices are kept outside the
 * project, in the user's own folder, by the project's path, like allowed sites.
 */
const MAX_PENDING = 10
const PENDING_FOR = 10 * 60_000

/** Tailscale's addresses: 100.64.0.0/10, the shared address space it hands out. */
export function isTailnetIp(ip: string): boolean {
  const m = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (!m) return false
  const [a, b, c, d] = m.slice(1).map(Number)
  return a === 100 && b >= 64 && b <= 127 && c <= 255 && d <= 255
}

/** The address a request came from, without the IPv4-mapped prefix. */
export const plainIp = (ip: string) => ip.replace(/^::ffff:/, '')

/**
 * A Host the proxy answers over Tailscale: this Mac's Tailscale address, or a
 * MagicDNS name (`*.ts.net`). A web page that points a domain of its own at
 * this Mac sends that domain (DNS rebinding) and is refused; a `ts.net` name
 * resolves only inside a tailnet, so no page on the internet owns one.
 */
export function isTailnetHost(host: string | undefined, own: string[]): boolean {
  const name = (host ?? '').replace(/:\d+$/, '').toLowerCase()
  if (!name) return false
  // Only this Mac's own: its addresses, its MagicDNS name, and that name's first part (MagicDNS answers it too).
  // Any other ts.net name belongs to someone, maybe another tailnet, and is refused.
  return own.includes(name) || own.some((o) => o.endsWith('.ts.net') && o.split('.')[0] === name)
}

/** Where the Tailscale command line is: on the PATH, or inside the Mac app. */
function cli(): string {
  const app = '/Applications/Tailscale.app/Contents/MacOS/Tailscale'
  return process.platform === 'darwin' && existsSync(app) ? app : 'tailscale'
}

function run(args: string[]): Promise<string | undefined> {
  return new Promise((done) => {
    try {
      execFile(cli(), args, { timeout: 3000, maxBuffer: 4_000_000 }, (err, out) => done(err ? undefined : out))
    } catch {
      done(undefined)
    }
  })
}

/** This Mac on the tailnet: its addresses and its MagicDNS name, from Tailscale, else the network interfaces. */
export async function tailnetSelf(): Promise<{ ips: string[]; name?: string }> {
  const fromInterfaces = Object.values(networkInterfaces())
    .flat()
    .filter((a): a is NonNullable<typeof a> => !!a && a.family === 'IPv4' && isTailnetIp(a.address))
    .map((a) => a.address)
  try {
    const status = JSON.parse((await run(['status', '--json'])) ?? '{}') as { BackendState?: unknown; Self?: { DNSName?: unknown } }
    // Stopped, Tailscale still reports its last address and name, which this Mac no longer has.
    if (status.BackendState !== undefined && status.BackendState !== 'Running') return { ips: [] }
    const dns = typeof status.Self?.DNSName === 'string' ? status.Self.DNSName.replace(/\.$/, '').toLowerCase() : ''
    return { ips: fromInterfaces, name: fromInterfaces.length && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/.test(dns) ? dns : undefined }
  } catch {
    return { ips: fromInterfaces }
  }
}

/** The device's name on the tailnet, for the question in the map. Only letters, digits and a few signs, at most 60. */
export async function deviceName(ip: string): Promise<string | undefined> {
  try {
    const who = JSON.parse((await run(['whois', '--json', ip])) ?? '{}') as { Node?: { ComputedName?: unknown; Hostinfo?: { Hostname?: unknown } } }
    const name = who.Node?.ComputedName ?? who.Node?.Hostinfo?.Hostname
    return typeof name === 'string' ? cleanName(name) : undefined
  } catch {
    return undefined
  }
}

const cleanName = (name: string) => name.replace(/[^\p{L}\p{N} ._'-]/gu, '').trim().slice(0, 60) || undefined

export function tailnetFile(): string {
  // For tests, so they never touch the person's own list.
  if (process.env.GRNDWRK_TAILNET_FILE) return process.env.GRNDWRK_TAILNET_FILE
  return join(stateDir(), 'tailnet.json')
}

/** Devices on the tailnet allowed to open the product, per project; and those asking. */
export class Tailnet {
  private allowed = new Map<string, string | undefined>()
  private pending = new Map<string, { name?: string; at: number }>()
  private denied = new Set<string>()
  private loaded: Promise<void>
  private full = false

  constructor(
    private gwDir: string,
    private onChange: (event: Extract<ServerEvent, { type: 'device:request' | 'device:done' }>) => void,
    /** This Mac's own Tailscale addresses: allowed without asking. */
    private own: string[] = [],
    private file = tailnetFile(),
    private nameOf: (ip: string) => Promise<string | undefined> = deviceName,
  ) {
    this.loaded = this.read().then((all) => {
      for (const d of all[resolve(gwDir)] ?? []) this.allowed.set(d.ip, d.name)
    })
  }

  /** The file, keeping only Tailscale addresses: a broken or odd file allows nothing. */
  private async read(): Promise<Record<string, TailnetDevice[]>> {
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8'))
      if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
      const out: Record<string, TailnetDevice[]> = {}
      for (const [key, list] of Object.entries(data)) {
        if (!Array.isArray(list)) continue
        out[key] = list
          .filter((d): d is TailnetDevice => !!d && typeof d === 'object' && typeof d.ip === 'string' && isTailnetIp(d.ip))
          .map((d) => ({ ip: d.ip, ...(typeof d.name === 'string' && cleanName(d.name) ? { name: cleanName(d.name) } : {}) }))
      }
      return out
    } catch {
      return {}
    }
  }

  /** Whether the device may open the product; when it may not yet, the map is asked. */
  async check(remote: string): Promise<'allowed' | 'asked' | 'denied'> {
    const ip = plainIp(remote)
    if (!isTailnetIp(ip)) return 'denied'
    if (this.own.includes(ip)) return 'allowed'
    await this.loaded
    if (this.allowed.has(ip)) return 'allowed'
    if (this.denied.has(ip)) return 'denied'
    // A question nobody answered in ten minutes is dropped: a device cannot fill the list for good.
    for (const [d, p] of this.pending) if (Date.now() - p.at > PENDING_FOR) this.pending.delete(d)
    if (!this.pending.has(ip)) {
      if (this.pending.size >= MAX_PENDING) {
        if (!this.full) console.log(`More devices want to open the product than the map shows (${MAX_PENDING}). Answer those first; the rest ask again.`)
        this.full = true
        return 'asked'
      }
      this.full = false
      const asking = { at: Date.now() } as { name?: string; at: number }
      this.pending.set(ip, asking)
      asking.name = await this.nameOf(ip)
      if (this.pending.get(ip) === asking) this.onChange({ type: 'device:request', device: { ip, ...(asking.name ? { name: asking.name } : {}) } })
    }
    return 'asked'
  }

  list(): TailnetDevice[] {
    return [...this.pending].map(([ip, p]) => ({ ip, ...(p.name ? { name: p.name } : {}) }))
  }

  async allowedList(): Promise<TailnetDevice[]> {
    await this.loaded
    return [...this.allowed].sort(([a], [b]) => a.localeCompare(b)).map(([ip, name]) => ({ ip, ...(name ? { name } : {}) }))
  }

  /** The person answers in the map. An allowed device is remembered for this project; a no lasts until grndwrk restarts. */
  async answer(ip: string, allow: boolean): Promise<boolean> {
    const asked = this.pending.get(ip)
    if (!asked) return false
    this.pending.delete(ip)
    if (allow) {
      this.allowed.set(ip, asked.name)
      await this.save()
    } else {
      this.denied.add(ip)
    }
    this.onChange({ type: 'device:done', ip })
    return true
  }

  /** Take a device off the list: its next visit asks again. */
  async remove(ip: string): Promise<boolean> {
    await this.loaded
    if (!this.allowed.delete(ip)) return false
    await this.save()
    this.onChange({ type: 'device:done', ip })
    return true
  }

  private async save(): Promise<void> {
    const all = await this.read()
    const key = resolve(this.gwDir)
    all[key] = await this.allowedList()
    if (!all[key].length) delete all[key]
    await mkdir(join(this.file, '..'), { recursive: true, mode: 0o700 })
    const tmp = `${this.file}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify(all, null, 2) + '\n', { mode: 0o600 })
    await rename(tmp, this.file)
  }
}
