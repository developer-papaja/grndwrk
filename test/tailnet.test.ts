import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NodeStore } from '../src/store/nodes.js'
import { NodeSync } from '../src/server/events.js'
import { createProxy } from '../src/server/proxy.js'
import { isTailnetHost, isTailnetIp, Tailnet } from '../src/server/tailnet.js'

let gw: string
let file: string
let store: NodeStore
const servers: Server[] = []
beforeEach(async () => {
  gw = await mkdtemp(join(tmpdir(), 'gw-tailnet-'))
  for (const d of ['nodes', 'stories']) await mkdir(join(gw, d))
  file = join(gw, '..', `${basename(gw)}-tailnet.json`)
  store = new NodeStore(gw)
})
afterEach(async () => {
  for (const s of servers.splice(0)) s.close()
  await rm(gw, { recursive: true, force: true })
  await rm(file, { force: true })
})

const listen = (s: Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)))

/** A request with a Host of our choosing, which fetch does not allow. */
const get = (port: number, path: string, host: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; body: string }>((done, fail) => {
    request({ host: '127.0.0.1', port, path, headers: { host, ...headers } }, (res) => {
      let body = ''
      res.on('data', (c) => (body += c))
      res.on('end', () => done({ status: res.statusCode ?? 0, body }))
    })
      .on('error', fail)
      .end()
  })

describe('--tailscale (n_cs5yiu)', () => {
  it('knows Tailscale addresses and the hosts it answers', () => {
    expect(isTailnetIp('100.64.0.1')).toBe(true)
    expect(isTailnetIp('100.101.2.3')).toBe(true)
    expect(isTailnetIp('::ffff:100.127.255.254')).toBe(true)
    expect(isTailnetIp('100.128.0.1')).toBe(false)
    expect(isTailnetIp('100.63.0.1')).toBe(false)
    expect(isTailnetIp('192.168.1.20')).toBe(false)
    expect(isTailnetIp('127.0.0.1')).toBe(false)
    const own = ['100.101.2.3', 'clinic-mac.tail1234.ts.net']
    expect(isTailnetHost('100.101.2.3:7778', own)).toBe(true)
    expect(isTailnetHost('Clinic-Mac.tail1234.ts.net:7778', own)).toBe(true)
    expect(isTailnetHost('clinic-mac:7778', own)).toBe(true)
    // Another ts.net name, even in the same tailnet: not this Mac's.
    expect(isTailnetHost('other.tail1234.ts.net', own)).toBe(false)
    expect(isTailnetHost('attacker.tail9999.ts.net', own)).toBe(false)
    // Another address, a domain a web page could own (DNS rebinding), localhost: refused.
    expect(isTailnetHost('100.101.2.4:7778', own)).toBe(false)
    expect(isTailnetHost('evil.example', own)).toBe(false)
    expect(isTailnetHost('ts.net.evil.example', own)).toBe(false)
    expect(isTailnetHost('localhost:7778', own)).toBe(false)
    expect(isTailnetHost(undefined, own)).toBe(false)
  })

  it('asks in the map once per device, remembers a yes for the project, and asks again once removed', async () => {
    const events: unknown[] = []
    const devices = new Tailnet(gw, (e) => events.push(e), ['100.101.2.3'], file, async () => 'Pixel 8')
    // This Mac itself, and anything not on the tailnet.
    expect(await devices.check('100.101.2.3')).toBe('allowed')
    expect(await devices.check('192.168.1.20')).toBe('denied')

    expect(await devices.check('::ffff:100.90.1.1')).toBe('asked')
    expect(await devices.check('100.90.1.1')).toBe('asked')
    expect(events).toEqual([{ type: 'device:request', device: { ip: '100.90.1.1', name: 'Pixel 8' } }])
    expect(devices.list()).toEqual([{ ip: '100.90.1.1', name: 'Pixel 8' }])

    expect(await devices.answer('100.90.1.1', true)).toBe(true)
    expect(await devices.check('100.90.1.1')).toBe('allowed')
    const saved = JSON.parse(await readFile(file, 'utf8'))
    expect(saved[resolve(gw)]).toEqual([{ ip: '100.90.1.1', name: 'Pixel 8' }])
    // A new grndwrk reads it back.
    expect(await new Tailnet(gw, () => {}, [], file).check('100.90.1.1')).toBe('allowed')

    expect(await devices.remove('100.90.1.1')).toBe(true)
    expect(await devices.check('100.90.1.1')).toBe('asked')
    expect(await devices.answer('100.90.1.1', false)).toBe(true)
    expect(await devices.check('100.90.1.1')).toBe('denied')
    // Nothing to answer for a device that never asked.
    expect(await devices.answer('100.90.9.9', true)).toBe(false)
  })

  it('allows nothing from a file that holds anything but Tailscale addresses', async () => {
    await writeFile(file, JSON.stringify({ [resolve(gw)]: [{ ip: '192.168.1.20' }, { ip: '100.90.1.1', name: 'Phone<script>' }, 'x'] }))
    const devices = new Tailnet(gw, () => {}, [], file, async () => undefined)
    expect(await devices.allowedList()).toEqual([{ ip: '100.90.1.1', name: 'Phonescript' }])
    expect(await devices.check('192.168.1.20')).toBe('denied')
  })

  it('shows the product and the button only to an allowed device, on a Tailscale host', async () => {
    const app = createServer((_req, res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end('<html><body>Appointments</body></html>'))
    let answer: 'allowed' | 'asked' | 'denied' = 'asked'
    const devices = { check: async () => answer } as unknown as Tailnet
    const proxy = createProxy({ target: new URL(`http://localhost:${await listen(app)}`), gwDir: gw, store, nodes: new NodeSync(() => store.list()), tailnet: { devices, own: ['100.101.2.3'] } })
    servers.push(app, proxy)
    const port = await listen(proxy)
    const host = `100.101.2.3:${port}`
    const page = { accept: 'text/html' }

    // Not this Mac's Tailscale name or address, localhost included: refused before anything else.
    expect((await get(port, '/', `localhost:${port}`, page)).status).toBe(403)
    expect((await get(port, '/', `evil.example:${port}`, page)).body).toBe('Forbidden')

    // A device nobody allowed yet: a page saying so, never the product or the button.
    const waiting = await get(port, '/', host, page)
    expect(waiting.status).toBe(403)
    expect(waiting.body).toContain('waits to be allowed')
    expect(waiting.body).not.toContain('Appointments')
    expect((await get(port, '/__grndwrk/feedback.js', host)).status).toBe(403)
    answer = 'denied'
    expect((await get(port, '/', host, page)).body).toContain('was not allowed')

    answer = 'allowed'
    const shown = await get(port, '/', host, page)
    expect(shown.body).toContain('Appointments')
    expect(shown.body).toContain('/__grndwrk/feedback.js')
    // The page loads the button from the server it is on, though that is no local development address.
    const button = await get(port, '/__grndwrk/feedback.js', host, { referer: `http://${host}/visits` })
    expect(button.status).toBe(200)
    expect(button.body).toContain('ts\\.net')
    // A page elsewhere still gets nothing.
    expect((await get(port, '/__grndwrk/feedback.js', host, { referer: 'https://evil.example/' })).status).toBe(403)
  })

  it('never passes on what a device says about where it is, only its own address', async () => {
    let seen: Record<string, unknown> = {}
    const app = createServer((req, res) => {
      seen = req.headers
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok')
    })
    const devices = { check: async () => 'allowed' } as unknown as Tailnet
    const proxy = createProxy({ target: new URL(`http://localhost:${await listen(app)}`), gwDir: gw, store, nodes: new NodeSync(() => store.list()), tailnet: { devices, own: ['100.101.2.3'] } })
    servers.push(app, proxy)
    const port = await listen(proxy)
    await get(port, '/api', `100.101.2.3:${port}`, { 'x-forwarded-for': '127.0.0.1', 'x-real-ip': '127.0.0.1', forwarded: 'for=127.0.0.1', 'x-forwarded-host': 'localhost' })
    // The test connects from 127.0.0.1, so that is the device's own address here; what it claimed is gone.
    expect(seen['x-forwarded-for']).toBe('127.0.0.1')
    expect(seen['x-real-ip']).toBeUndefined()
    expect(seen.forwarded).toBeUndefined()
    expect(seen['x-forwarded-host']).toBeUndefined()
  })
})
