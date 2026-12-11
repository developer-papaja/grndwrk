import { readFile } from 'node:fs/promises'
import { createServer, request as httpRequest, type IncomingMessage, type RequestOptions, type Server, type ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { connect } from 'node:net'
import * as tls from 'node:tls'
import { connect as tlsConnect, rootCertificates } from 'node:tls'
import { join } from 'node:path'
import { PACKAGE_ROOT } from '../root.js'
import { BadInput, type NodeStore } from '../store/nodes.js'
import type { NodeSync } from './events.js'
import { commentPicture, createFeedback, onSite, parseFeedback, placedComment, testedOnWeb, webComments, webTestId, webTests } from './feedback.js'
import { openOnMac, openStartInMap } from './comments.js'
import type { Sites } from './sites.js'
import { listScreens } from '../store/screens.js'
import { listPersonas } from '../store/personas.js'
import { screenContext } from '../shared/screen-context.js'
import { isTailnetHost, plainIp, type Tailnet } from './tailnet.js'
import { addLog, currentMeeting, PAGE_KINDS, stopMeeting } from './meeting.js'
import { askTab, mapTab, recordingLost } from './meeting-remote.js'
import { readProject } from '../store/project.js'
import { basename, dirname } from 'node:path'

/** The button's meeting actions (n_izim2g). */
const MEETING_ACTS = ['meeting/start', 'meeting/stop', 'meeting/open']

/**
 * A page opened on this Mac: the request came from this machine itself, to a
 * local name. Never a device over Tailscale (its own address), and never the
 * Android emulator's name for the Mac (10.0.2.2), which also arrives from here.
 */
export function onThisMac(req: IncomingMessage): boolean {
  const from = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '')
  if (from !== '127.0.0.1' && from !== '::1') return false
  const host = String(req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '')
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost')
}

/** The project's name, as the map's rail shows it. */
async function projectName(gwDir: string): Promise<string> {
  const name = await readProject(gwDir).then((p) => String(p.data.name ?? '').trim(), () => '')
  return (name || basename(dirname(gwDir))).slice(0, 80)
}

/**
 * Sits in front of the product's dev server and adds the comment overlay to
 * every page. Everything else passes through untouched, live reload included.
 * Nothing is written into the product's code: the overlay exists only here.
 */
export interface ProxyOptions {
  /** The product's dev server, for example http://localhost:5173, or https://shop.test under Herd or Valet. */
  target: URL
  /** Certificates to trust for an https target, instead of this Mac's. For tests. */
  ca?: string[]
  gwDir: string
  store: NodeStore
  nodes: NodeSync
  /** The map's address, to open a comment in it from the page. */
  uiUrl?: () => string
  /**
   * With --tailscale, a second proxy on this Mac's Tailscale address: it answers
   * that address and MagicDNS names, and only devices allowed in the map (n_cs5yiu).
   */
  tailnet?: { devices: Tailnet; own: string[] }
  /** Shared by the proxies of one grndwrk, so the hourly limits hold for all of them together. */
  used?: OverlayCtx['used']
}

const PREFIX = '/__grndwrk/'
const TAG = `<script src="${PREFIX}feedback.js" defer></script>`

/** What the overlay routes may take in an hour, from all pages together, like the LAN listener. */
const HOURLY = { comments: 120, bytes: 200_000_000 }

export interface OverlayCtx {
  gwDir: string
  store: NodeStore
  nodes: NodeSync
  /** Sites the person allowed. Without it only the page's own server (the proxy) may send. */
  sites?: Sites
  /** The product's own origin (`--app`): with the proxy's own pages, the only place that may test the project's built thoughts. */
  product?: string
  /** The map's address, to open a comment in it. */
  uiUrl?: () => string
  /** Kept per server: what came in during the current hour. */
  used?: { hour: number; comments: number; bytes: number }
}

/**
 * The overlay's own routes: the script, and the comments it sends. Served by
 * the proxy, and by the map's server for a page that loads the script itself
 * (a line in the product's layout, on its own address like https://shop.test).
 * Such a page is on another origin: only local development addresses may send
 * (CORS), never a site on the internet, and each site only once the person
 * allowed it in the map. Returns false for anything else.
 */
export async function handleOverlay(req: IncomingMessage, res: ServerResponse, ctx: OverlayCtx): Promise<boolean> {
  const path = new URL(req.url ?? '/', 'http://x').pathname
  if (!path.startsWith(PREFIX)) return false
  const name = path.slice(PREFIX.length)
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : ''
  // The page this server itself serves (the proxy): the same origin, nothing to ask.
  const sameOrigin = !!origin && origin === `http://${req.headers.host}`
  const cors: Record<string, string> = origin && isDevOrigin(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}
  const script = { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }
  try {
    if ((name === 'feedback.js' || name === 'screenshot.js') && req.method === 'GET') {
      // Only for local development pages: a site on the internet that tries to
      // load them (to learn whether grndwrk runs here) gets nothing.
      // A page on this server itself (the proxy, also over Tailscale) loads them too.
      const referer = typeof req.headers.referer === 'string' ? req.headers.referer : ''
      if (referer && !isDevOrigin(referer) && !sameHost(referer, req.headers.host)) {
        res.writeHead(403).end()
        return true
      }
    }
    if (name === 'feedback.js' && req.method === 'GET') {
      const js = await readFile(join(PACKAGE_ROOT, 'overlay', 'feedback.js'), 'utf8')
      res.writeHead(200, script).end(js)
      return true
    }
    if (name === 'screenshot.js' && req.method === 'GET') {
      // Draws part of the page into a picture for a comment. Wrapped so it
      // neither sees the page's module loader nor leaves a global behind but one.
      const lib = await readFile(join(PACKAGE_ROOT, 'dist', 'vendor', 'modern-screenshot.js'), 'utf8')
      const js = `;(function () { var exports, module, define; var globalThis = {};\n${lib}\n;window.__grndwrkShot = globalThis.modernScreenshot })()\n`
      res.writeHead(200, script).end(js)
      return true
    }
    // Testing built fixes on the page they were made on. Only for the page's
    // own server (the proxy) or a site the person allowed, never asking, and
    // only that site's own comments that are ready to test.
    if (['tests', 'tested', 'show', 'screen', 'meeting', 'meeting-log', 'comments', 'picture', ...MEETING_ACTS].includes(name) && req.method !== 'OPTIONS') {
      await handleTests(req, res, ctx, name, origin, sameOrigin, cors)
      return true
    }
    if (['feedback', 'tested', 'show', 'meeting-log', ...MEETING_ACTS].includes(name) && req.method === 'OPTIONS') {
      // The browser asks before a page on another origin sends JSON. Only local development addresses get a yes.
      if (!cors['Access-Control-Allow-Origin']) {
        res.writeHead(403).end()
        return true
      }
      res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }).end()
      return true
    }
    if (name === 'feedback' && req.method === 'POST') {
      if (origin && !sameOrigin) {
        if (!cors['Access-Control-Allow-Origin'] || !ctx.sites) {
          res.writeHead(403).end()
          return true
        }
        const site = await ctx.sites.check(origin)
        if (site !== 'allowed') {
          // Asked in the map: the button keeps the comment and sends it once allowed.
          res.writeHead(403, { 'Content-Type': 'application/json', ...cors }).end(JSON.stringify({ error: site === 'asked' ? 'Allow this site in grndwrk first' : 'Not allowed', ask: site === 'asked' }))
          return true
        }
      }
      if (!(req.headers['content-type'] ?? '').startsWith('application/json')) {
        res.writeHead(415, cors).end()
        return true
      }
      const hour = Math.floor(Date.now() / 3_600_000)
      const used = ctx.used ?? (ctx.used = { hour, comments: 0, bytes: 0 })
      if (used.hour !== hour) Object.assign(used, { hour, comments: 0, bytes: 0 })
      if (used.comments >= HOURLY.comments || used.bytes >= HOURLY.bytes) {
        res.writeHead(429, { 'Content-Type': 'application/json', ...cors }).end(JSON.stringify({ error: 'Too many comments this hour' }))
        return true
      }
      const body = await readAll(req, 14_000_000)
      used.comments++
      used.bytes += body.length
      const input = parseFeedback(JSON.parse(body.toString('utf8')))
      // The page's address is the site that sent it (by Origin, or this server
      // for its own pages) and only the path from what was sent: a comment can
      // never claim another site, nor a path that leads off the site.
      const url = siteAddress(origin && !sameOrigin ? origin : `http://${req.headers.host}`, input.url)
      const node = await createFeedback(ctx.gwDir, ctx.store, { ...input, url, platform: input.platform ?? 'Web' })
      await ctx.nodes.sync()
      res.writeHead(201, { 'Content-Type': 'application/json', ...cors }).end(JSON.stringify({ id: node.id, title: node.title }))
      return true
    }
    res.writeHead(404, cors).end()
  } catch (err) {
    const status = err instanceof BadInput || err instanceof SyntaxError ? 400 : 500
    if (status === 500) console.error(err)
    res.writeHead(status, { 'Content-Type': 'application/json', ...cors }).end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
  }
  return true
}

/**
 * Testing built fixes on the page they were made on. Only for the page's own
 * server (the proxy, same origin) or a site the person allowed, never asking,
 * and only that site's own comments that are ready to test.
 */
async function handleTests(req: IncomingMessage, res: ServerResponse, ctx: OverlayCtx, name: string, origin: string, sameOrigin: boolean, cors: Record<string, string>): Promise<void> {
  const reply = (status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors }).end(JSON.stringify(body))
  }
  // No Origin: a same-origin GET on the proxy (the Host was checked before this).
  const site = origin || `http://${req.headers.host}`
  const allowed = sameOrigin || !origin || (!!cors['Access-Control-Allow-Origin'] && !!(await ctx.sites?.isAllowed(origin)))
  // Not allowed: an answer the page cannot read, so it learns nothing, not even that grndwrk runs.
  if (!allowed) {
    res.writeHead(403).end()
    return
  }
  // The project's own built thoughts and phone fixes go only to the product: the proxy's own pages (an allowed
  // Tailscale device included) or the --app address. Another allowed site gets only the comments made on it.
  const product = sameOrigin || !origin || (!!ctx.product && origin === ctx.product)
  if (name === 'tests' && req.method === 'GET') return reply(200, { tests: await webTests(ctx.store, site, await listScreens(ctx.gwDir), product) })
  // Comments made on this site, to show where on the page (n_ycyesy): open ones and those fixed in the last 30 days. Only this site's.
  if (name === 'comments' && req.method === 'GET') return reply(200, { comments: await webComments(ctx.store, site) })
  if (name === 'picture' && req.method === 'GET') {
    const n = await placedComment(ctx.store, new URL(req.url ?? '/', 'http://x').searchParams.get('id'), onSite(site))
    const image = await commentPicture(ctx.gwDir, n)
    return image ? reply(200, { image }) : reply(404, { error: 'No picture' })
  }
  // A meeting recording on this Mac (n_izim2g): the product's button shows it and logs the pages and clicks. The product only.
  // A page opened on this Mac may also start and stop one (`canStart`); with it, whether a map tab is there to record and its microphone.
  if (name === 'meeting' && req.method === 'GET') {
    const m = product ? await currentMeeting(ctx.gwDir) : null
    const can = product && onThisMac(req)
    return reply(200, {
      meeting: m ? { id: m.id, title: m.title, started: m.started, ...(m.call ? { call: true } : {}), ...(m.live ? { live: true } : {}), ...(can && recordingLost(m.id) ? { lost: true } : {}) } : null,
      canStart: can,
      now: Date.now(),
      ...(can ? { map: mapTab(), project: await projectName(ctx.gwDir), ...(ctx.uiUrl ? { mapUrl: ctx.uiUrl() } : {}) } : {}),
    })
  }
  // Start, stop, or open the map's Start meeting from the button: a page opened on this Mac only, never a device on Tailscale.
  if (MEETING_ACTS.includes(name)) {
    if (req.method !== 'POST' || !(req.headers['content-type'] ?? '').startsWith('application/json')) return reply(415, { error: 'Send JSON' })
    if (!product || !onThisMac(req)) return reply(403, { error: 'Only on this Mac' })
    const b = JSON.parse((await readAll(req, 4_000)).toString('utf8') || '{}') as { title?: unknown; path?: unknown }
    const title = typeof b.title === 'string' ? b.title.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : ''
    let now = await currentMeeting(ctx.gwDir)
    // A meeting whose recording tab went away is over: what reached grndwrk is transcribed, and a new one may start.
    if (now && name === 'meeting/start' && recordingLost(now.id)) {
      await stopMeeting(ctx.gwDir, now.id)
      now = null
    }
    if (name === 'meeting/start') {
      if (now) return reply(200, { result: 'recording', meeting: { id: now.id, title: now.title, started: now.started } })
      const path = typeof b.path === 'string' && isSitePath(b.path) ? b.path.slice(0, 300) : undefined
      const r = await askTab({ kind: 'start', title, ...(path ? { path } : {}) })
      const m = r.result === 'started' ? await currentMeeting(ctx.gwDir) : null
      return reply(200, { ...r, ...(m ? { meeting: { id: m.id, title: m.title, started: m.started } } : {}) })
    }
    if (name === 'meeting/stop') {
      if (!now) return reply(200, { result: 'stopped' })
      const r = await askTab({ kind: 'stop', id: now.id })
      // The recording tab is gone or did not answer: stopped here, and what reached grndwrk is transcribed.
      if (r.result !== 'stopped') await stopMeeting(ctx.gwDir, now.id)
      return reply(200, { result: 'stopped' })
    }
    // meeting/open: the map's Start meeting, with this title, one click from recording; in a map tab, or a new one.
    return reply(200, { opened: ctx.uiUrl ? await openStartInMap(title, ctx.uiUrl()) : 'new tab' })
  }
  // The screen the page is, for the button's menu: its purpose and who it is for, from the map.
  if (name === 'screen' && req.method === 'GET') {
    const path = new URL(req.url ?? '/', 'http://x').searchParams.get('path') ?? '/'
    if (!path.startsWith('/') || path.length > 2000) return reply(400, { error: 'A path on this site' })
    const [screens, personas] = await Promise.all([listScreens(ctx.gwDir), listPersonas(ctx.gwDir)])
    return reply(200, { screen: screenContext(path, screens, personas) })
  }
  if (req.method !== 'POST' || !(req.headers['content-type'] ?? '').startsWith('application/json')) return reply(415, { error: 'Send JSON' })
  // A test result may carry a picture of each step that did not work: up to 6, about 1.5 MB each.
  const body = JSON.parse((await readAll(req, name === 'tested' ? 12_000_000 : 20_000)).toString('utf8'))
  if (name === 'meeting-log') {
    const m = product ? await currentMeeting(ctx.gwDir) : null
    if (!m) return reply(404, { error: 'No meeting is recording' })
    const events = Array.isArray(body?.events) ? (body.events as unknown[]).map((e) => (e && typeof e === 'object' ? { ...(e as object), where: site } : e)) : []
    return reply(200, { logged: await addLog(ctx.gwDir, m.id, events, PAGE_KINDS) })
  }
  if (name === 'tested') {
    const state = await testedOnWeb(ctx.store, site, body, await listScreens(ctx.gwDir), product, ctx.gwDir)
    if (!state) return reply(404, { error: 'No fix to test by that id' })
    await ctx.nodes.sync()
    return reply(200, { state })
  }
  if (name !== 'show') return reply(405, { error: 'Not here' })
  const id = await webTestId(ctx.store, site, body?.id, await listScreens(ctx.gwDir), product)
  if (!id || !ctx.uiUrl) return reply(404, { error: 'No fix to test by that id' })
  reply(200, { opened: await openOnMac(id, ctx.uiUrl()) })
}

/** A path on the site: one leading slash, never `//` or `/\\` (which a browser reads as another site). */
export const isSitePath = (path: string) => /^\/(?![/\\])/.test(path)

function siteAddress(site: string, sent: string | undefined): string | undefined {
  let path = ''
  try {
    path = sent ? new URL(sent).pathname : ''
  } catch {
    // Not an address: keep the site only.
  }
  return `${site}${isSitePath(path) ? path : '/'}`
}

/** A page on this machine, for development: localhost, 127.0.0.1, or a *.test or *.localhost name (Herd, Valet, Laravel). */
export function isDevOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname
    return isLocalName(host) || /\.(test|localhost)$/.test(host)
  } catch {
    return false
  }
}

/** Whether an address is on the server the request came to (by Host). */
function sameHost(address: string, host: string | undefined): boolean {
  try {
    return !!host && new URL(address).host === host.toLowerCase()
  } catch {
    return false
  }
}

const isLocalName = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1'

export function createProxy({ target, gwDir, store, nodes, ca, uiUrl, tailnet, used }: ProxyOptions): Server {
  const overlay: OverlayCtx = { gwDir, store, nodes, uiUrl, used: used ?? { hour: 0, comments: 0, bytes: 0 } }
  const own = proxyName(target)
  const secure = target.protocol === 'https:'
  // Local https sites (Herd, Valet, mkcert) are signed by a certificate this
  // Mac trusts, which Node does not know by default. Trust what the Mac trusts;
  // certificates are still checked.
  const trusted = secure ? (ca ?? systemCertificates()) : undefined
  const server = createServer(async (req, res) => {
    // No single request may end grndwrk: a path such as '//' threw here (security audit run-5).
    try {
      if (tailnet) {
        if (!isTailnetHost(req.headers.host, tailnet.own)) return res.writeHead(403).end('Forbidden')
        const device = await tailnet.devices.check(req.socket.remoteAddress ?? '')
        if (device !== 'allowed') return notAllowedYet(req, res, device)
      } else if (!isLocal(req.headers.host, own)) return res.writeHead(403).end('Forbidden')
      if (await handleOverlay(req, res, overlay)) return
      forward(req, res)
    } catch {
      if (!res.headersSent) res.writeHead(400).end('Bad request')
      else res.destroy()
    }
  })

  function forward(req: IncomingMessage, res: ServerResponse) {
    const here = `http://${req.headers.host}`
    const headers: Record<string, string | string[] | undefined> = { ...req.headers, host: target.host, 'accept-encoding': 'identity' }
    if (tailnet) {
      // A device over Tailscale says nothing about where it is: what it sent is dropped, and its own address is
      // passed on, so a dev server that trusts 127.0.0.1 (a debug bar, a console) does not take it for this Mac.
      for (const k of Object.keys(headers)) if (k === 'forwarded' || k === 'x-real-ip' || k.startsWith('x-forwarded-')) delete headers[k]
      headers['x-forwarded-for'] = plainIp(req.socket.remoteAddress ?? '')
    }
    // The product sees requests from itself, as when visited directly.
    for (const k of ['origin', 'referer'] as const) {
      if (typeof headers[k] === 'string') headers[k] = (headers[k] as string).replace(here, target.origin)
    }
    const request = secure ? httpsRequest : httpRequest
    const upstream = request(
      // autoSelectFamily: localhost may be IPv6 or IPv4 depending on the dev server. Try both, like a browser.
      { protocol: target.protocol, hostname: target.hostname, port: target.port, method: req.method, path: req.url, headers, autoSelectFamily: true, ...(secure ? { ca: trusted, servername: target.hostname } : {}) } as RequestOptions,
      (up) => {
        const out = { ...up.headers }
        // Redirects to the dev server stay on the proxy.
        if (typeof out.location === 'string') out.location = toProxy(out.location, target, here)
        if (out['set-cookie']) out['set-cookie'] = out['set-cookie'].map((c) => cookieForProxy(c))
        delete out['strict-transport-security']
        const html = (up.headers['content-type'] ?? '').includes('text/html')
        if (!html) {
          res.writeHead(up.statusCode ?? 502, out)
          up.pipe(res)
          return
        }
        readAll(up, 50_000_000).then(
          (body) => {
            // A UTF-16 page is not ASCII underneath: rewriting it would break it, so it passes as it came.
            if (/charset\s*=\s*"?utf-?16/i.test(String(up.headers['content-type']))) {
              res.writeHead(up.statusCode ?? 200, out).end(body)
              return
            }
            // Links the product writes in full (Laravel's url() and route(), APP_URL) stay on the proxy too.
            // Rewritten as bytes (latin1 maps each byte to one character and back), so every byte outside
            // the ASCII rewrites stays as the product sent it, whatever its charset. Decoding as UTF-8 turned
            // Shift_JIS into different characters, and correctly escaped text into script.
            const page = Buffer.from(inject(toProxy(body.toString('latin1'), target, here)), 'latin1')
            delete out['content-length']
            delete out['transfer-encoding']
            res.writeHead(up.statusCode ?? 200, { ...out, 'content-length': page.length }).end(page)
          },
          () => res.writeHead(502).end(),
        )
      },
    )
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end(`grndwrk could not reach ${target.origin}. Is your dev server running?`)
    })
    req.pipe(upstream)
  }

  // Live reload and other websockets go straight through.
  server.on('upgrade', async (req, socket, head) => {
    if (tailnet ? !isTailnetHost(req.headers.host, tailnet.own) || (await tailnet.devices.check(req.socket.remoteAddress ?? '')) !== 'allowed' : !isLocal(req.headers.host, own)) return socket.destroy()
    const port = Number(target.port) || (secure ? 443 : 80)
    const open = (ready: () => void) =>
      secure
        ? tlsConnect({ port, host: target.hostname, servername: target.hostname, ca: trusted }, ready)
        : connect({ port, host: target.hostname, autoSelectFamily: true }, ready)
    const up = open(() => {
      const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`]
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const [k, v] = [req.rawHeaders[i], req.rawHeaders[i + 1]]
        lines.push(`${k}: ${k.toLowerCase() === 'host' ? target.host : v}`)
      }
      up.write(lines.join('\r\n') + '\r\n\r\n')
      if (head.length) up.write(head)
      up.pipe(socket)
      socket.pipe(up)
    })
    up.on('error', () => socket.destroy())
    socket.on('error', () => up.destroy())
  })

  return server
}

/**
 * A device on the tailnet nobody allowed yet: a page that says so and looks
 * again every few seconds, so it opens by itself once allowed in the map. Only
 * this, never the product. Anything but a page gets a bare 403.
 */
function notAllowedYet(req: IncomingMessage, res: ServerResponse, state: 'asked' | 'denied') {
  if (req.method !== 'GET' || !(req.headers.accept ?? '').includes('text/html')) return res.writeHead(403).end()
  const text =
    state === 'asked'
      ? 'This device waits to be allowed. On the Mac, allow it in the grndwrk map; this page opens by itself then.'
      : 'This device was not allowed in grndwrk on the Mac. Ask whoever runs it; they can allow it after restarting grndwrk.'
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${state === 'asked' ? '<meta http-equiv="refresh" content="4">' : ''}<title>grndwrk</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#1e1e1e;color:#e8e6e3;font:16px/1.5 system-ui,-apple-system,sans-serif"><p style="max-width:28em;margin:24px">${text}</p></body></html>`
  res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" }).end(page)
}

/** What this Mac trusts and Node's own list, for local https sites. Node's list alone where the Mac's cannot be read. */
function systemCertificates(): string[] {
  try {
    // getCACertificates came in Node 22.15; on older Node, only Node's own roots.
    const get = (tls as { getCACertificates?: (kind: string) => string[] }).getCACertificates
    if (!get) return [...rootCertificates]
    return [...get('system'), ...get('default')]
  } catch {
    return [...rootCertificates]
  }
}

/**
 * The product's own address in a page or a header, written in full
 * (https://shop.test/cart, or https:\/\/shop.test in JSON), becomes the
 * proxy's, so following a link keeps the Comment button. Another port on the
 * same host (a Vite dev server) is left alone.
 */
export function toProxy(text: string, target: URL, here: string): string {
  const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const host = escapeRe(target.host)
  const scheme = escapeRe(target.protocol.replace(/:$/, ''))
  const plain = new RegExp(`${scheme}://${host}(?![\\w.:-])`, 'g')
  const json = new RegExp(`${scheme}:\\\\/\\\\/${host}(?![\\w.:-])`, 'g')
  return text.replace(plain, here).replace(json, here.replace(/\//g, '\\/'))
}

/**
 * A cookie from the product, kept by the browser on the proxy's address: no
 * Domain (it is the product's, not localhost), and without Secure, since the
 * proxy is plain http on this Mac (SameSite=None needs Secure, so it becomes Lax).
 */
export function cookieForProxy(cookie: string): string {
  return cookie
    .split(';')
    .map((p) => p.trim())
    .filter((p) => !/^(domain|secure)(=|$)/i.test(p))
    .map((p) => (/^samesite=none$/i.test(p) ? 'SameSite=Lax' : p))
    .join('; ')
}

/** Put the overlay script on the page, once. */
export function inject(html: string): string {
  if (html.includes(TAG)) return html
  const at = html.toLowerCase().lastIndexOf('</body>')
  return at < 0 ? html + TAG : html.slice(0, at) + TAG + html.slice(at)
}

function isLocal(host: string | undefined, own?: string): boolean {
  const name = (host ?? '').replace(/:\d+$/, '').toLowerCase()
  return name === 'localhost' || name === '127.0.0.1' || name === '[::1]' || name === own
}

/**
 * The name the proxy is opened on: the product's own, under `.localhost`
 * (https://shop.test becomes http://shop-test.localhost). Every `*.localhost`
 * name is this Mac, in browsers and in macOS. Cookies belong to a name, not a
 * port, so the product's login (which the proxy hands to the browser without
 * Secure) stays with this name and never reaches other servers on localhost.
 */
export function proxyName(target: URL): string {
  return `${target.host.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'app'}.localhost`
}

async function readAll(stream: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    if (size > limit) throw new BadInput('Too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
