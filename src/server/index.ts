import { connect } from 'node:net'
import { markSuspiciousComments } from './feedback.js'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import sirv from 'sirv'
import { PACKAGE_ROOT } from '../root.js'
import { NodeStore } from '../store/nodes.js'
import { handleApi, handleFiles } from './api.js'
import { createProxy, handleOverlay, proxyName, type OverlayCtx } from './proxy.js'
import { Sites } from './sites.js'
import { Tailnet, tailnetSelf } from './tailnet.js'
import { rememberApp } from '../store/local.js'
import { advertise, createLanServer, lanAddresses, pairingCode } from './lan.js'
import { Devices } from './devices.js'
import { broadcast, NodeSync } from './events.js'
import { Pairings } from './pairing.js'
import { handleComments, type CommentsCtx } from './comments.js'
import { watchgrndwrk } from './watcher.js'
import { projectRelay } from '../relay/config.js'
import type { RelaySync } from '../relay/sync.js'
import { projectName, readStoreConfig } from '../shared-store/config.js'
import type { StoreSync } from '../shared-store/sync.js'

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void

export interface StartOptions {
  gwDir: string
  port: number
  dev: boolean
  /** The product's dev server. When set, a proxy with the comment overlay runs on appPort. */
  app?: URL
  appPort?: number
  /** Let phones on the same network send comments, on lanPort. */
  lan?: boolean
  lanPort?: number
  /** With app: the proxy also listens on this Mac's Tailscale address, for devices allowed in the map (n_cs5yiu). */
  tailscale?: boolean
}

export async function startServer({ gwDir, port, dev, app, appPort, lan, lanPort, tailscale }: StartOptions): Promise<{ server: Server; url: string; appUrl?: string; lanUrls?: string[]; lanCode?: string; relayUrl?: string; tailnetUrls?: string[]; tailnetProblem?: string }> {
  const store = new NodeStore(gwDir)
  const nodes = new NodeSync(() => store.list())
  await nodes.prime()
  // Comments already in the map, checked with today's check for orders to an agent.
  const marked = await markSuspiciousComments(store).catch(() => [])
  if (marked.length) {
    console.log(`${marked.length === 1 ? 'A comment reads' : `${marked.length} comments read`} like orders to an agent and ${marked.length === 1 ? 'is' : 'are'} now marked suspicious: ${marked.join(', ')}.`)
    await nodes.sync()
  }

  // The name the store is given too: the same as grndwrk store sync's (projectName).
  const project = await projectName(dirname(gwDir), gwDir)
  // Comments from the iOS package: in the Simulator on this port, from a phone on the LAN port.
  const comments: CommentsCtx = { gwDir, store, nodes, project, uiUrl: `http://localhost:${port}` }

  // A team's store (.grndwrk/store.json): synced once before the map is served, then while it runs.
  // Loaded only then: a project without a store runs none of it.
  const storeSync: StoreSync | undefined = (await readStoreConfig(gwDir).catch(() => ({}))) ? await (await import('../shared-store/sync.js')).connectStore(gwDir, comments, project) : undefined
  if (storeSync) await nodes.sync()
  // The team map the store names for this project (n_f4z880): its segments and principles into .grndwrk/shared/.
  // Never holds up the map: the first round gets a few seconds, then it goes on in the background.
  const shared = storeSync ? await startShared(gwDir, storeSync.client) : undefined

  // With --lan: the pairing code to type once, the phones paired so far, and phones asking the person here to allow them.
  const lanCode = lan ? await pairingCode(gwDir) : undefined
  const devices = lanCode ? await new Devices(gwDir).load() : undefined
  const pairings = devices ? new Pairings((name) => devices.add(name), broadcast) : undefined

  // Sites that load the Comment button themselves send only once allowed in the map; the --app address given now is allowed.
  const sites = new Sites(
    gwDir,
    (event) => {
      broadcast(event)
      if (event.type === 'site:request') console.log(`${new URL(event.origin).host} wants to send comments. Allow it in the map: ${comments.uiUrl}`)
    },
    app ? [app.origin] : [],
  )
  // Kept by every server with the Comment button together, so the hourly limits are one.
  const overlay: OverlayCtx = { gwDir, store, nodes, sites, uiUrl: () => comments.uiUrl, used: { hour: 0, comments: 0, bytes: 0 }, ...(app ? { product: new URL(app).origin } : {}) }

  // --tailscale: devices on the person's tailnet open the product through the proxy, each allowed once in the map.
  const self = tailscale && app ? await tailnetSelf() : undefined
  const tailnet = self?.ips.length
    ? new Tailnet(gwDir, (event) => {
        broadcast(event)
        if (event.type === 'device:request') console.log(`${event.device.name ?? event.device.ip} on Tailscale wants to open the product. Allow it in the map: ${comments.uiUrl}`)
      }, self.ips)
    : undefined

  // Colleagues' phones away from the Wi-Fi, through the team's relay, when this project has a mailbox there.
  const relayConfig = await projectRelay(gwDir)
  // Loaded only then: a project without a relay never runs any of it.
  const relay: RelaySync | undefined = relayConfig ? new (await import('../relay/sync.js')).RelaySync(relayConfig, comments, () => {
        broadcast({ type: 'relay:waiting' })
      }) : undefined

  /** Where the product runs with the Comment button, once the proxy listens. */
  const runtime: { app?: string } = {}

  let ui: Middleware = (_req, res) => res.writeHead(404).end()
  const server = createServer(async (req, res) => {
    // Only answer requests addressed to this machine. This blocks DNS rebinding,
    // where another site points its own hostname at 127.0.0.1.
    if (!isLocalHost(req.headers.host)) return res.writeHead(403).end('Forbidden')
    // No single request may end the map: an error that slips through answers 500 and the server keeps running.
    try {
      if (await handleComments(req, res, comments)) return
      // The Comment button for a product page that loads it itself, on the product's own address.
      if (await handleOverlay(req, res, overlay)) return
      if (await handleApi(req, res, { gwDir, store, nodes, pairings, runtime, sites, tailnet, relay, shared })) return
      if (await handleFiles(req, res, gwDir)) return
      ui(req, res, () => res.writeHead(404).end())
    } catch (err) {
      console.error(err)
      if (!res.headersSent) res.writeHead(500).end()
      else res.destroy()
    }
  })

  if (dev) {
    const { createServer: createVite } = await import('vite')
    const vite = await createVite({
      configFile: join(PACKAGE_ROOT, 'vite.config.ts'),
      server: { middlewareMode: true, hmr: { server } },
      appType: 'spa',
    })
    ui = vite.middlewares
  } else {
    ui = sirv(join(PACKAGE_ROOT, 'dist', 'ui'), {
      single: true,
      // Read from disk on each request, not listed once at start: after an
      // update or a rebuild while grndwrk runs, the fresh page names scripts
      // a list made at start would not know, and the map would load blank.
      dev: true,
      // The page must always be fresh, or a browser keeps running an old
      // build after an update. Built assets have hashed names and never change.
      setHeaders: (res, pathname) => {
        res.setHeader('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
      },
    })
  }

  const actualPort = await listen(server, port)
  comments.uiUrl = `http://localhost:${actualPort}`
  watchgrndwrk(gwDir, nodes, storeSync ? (rel) => {
        storeSync.changed(rel)
        // project.md says which product this project is a platform of: what it reads of the team map may change.
        if (rel === 'project.md') shared?.poke()
      } : undefined)
  storeSync?.start()
  shared?.start()
  let appUrl: string | undefined
  let tailnetUrls: string[] | undefined
  let tailnetProblem: string | undefined
  if (app) {
    // Remembered, so the map can open screens and `grndwrk screenshots` knows where the product runs.
    await rememberApp(gwDir, app.origin).catch(() => {})
    const proxy = createProxy({ target: app, gwDir, store, nodes, uiUrl: () => comments.uiUrl, used: overlay.used })
    const proxyPort = await listen(proxy, appPort ?? actualPort + 1)
    appUrl = `http://${proxyName(app)}:${proxyPort}`
    runtime.app = appUrl
    if (tailnet && self) {
      // The same port, on the Tailscale address only: never on the Wi-Fi or anywhere else.
      const own = [...self.ips, ...(self.name ? [self.name] : [])]
      const remote = createProxy({ target: app, gwDir, store, nodes, uiUrl: () => comments.uiUrl, used: overlay.used, tailnet: { devices: tailnet, own } })
      const failed = await new Promise<string | undefined>((done) => {
        remote.once('error', (err: NodeJS.ErrnoException) => done(err.code === 'EADDRINUSE' ? `port ${proxyPort} is taken on ${self.ips[0]}` : err.message))
        remote.listen(proxyPort, self.ips[0], () => done(undefined))
      })
      if (failed) tailnetProblem = `Tailscale: ${failed}.`
      else tailnetUrls = [...(self.name ? [self.name] : []), self.ips[0]].map((h) => `http://${h}:${proxyPort}`)
    }
  }
  if (tailscale && !app) tailnetProblem = '--tailscale needs --app: it opens the product with the Comment button from your other devices.'
  else if (tailscale && !self?.ips.length) tailnetProblem = 'Tailscale is not connected on this Mac, so --tailscale does nothing this time. Connect it and start grndwrk again.'
  let lanUrls: string[] | undefined
  if (lanCode && devices) {
    const lanServer = createLanServer(comments, lanCode, devices, pairings)
    const p = await listen(lanServer, lanPort ?? actualPort + 2, 20, '0.0.0.0')
    advertise(p, project)
    lanUrls = lanAddresses().map((a) => `http://${a}:${p}`)
  }
  relay?.start()
  return { server, url: `http://localhost:${actualPort}`, appUrl, lanUrls, lanCode, relayUrl: relayConfig?.url, tailnetUrls, tailnetProblem }
}

function isLocalHost(host: string | undefined): boolean {
  const name = (host ?? '').replace(/:\d+$/, '')
  // 10.0.2.2 is this Mac as the Android emulator names it. The server listens on
  // 127.0.0.1 only, and a page on the Mac that asks for 10.0.2.2 goes elsewhere, never here.
  return name === 'localhost' || name === '127.0.0.1' || name === '[::1]' || name === '10.0.2.2'
}

/** Listen on `port`, or the next free one if it is taken. */
export async function listen(server: Server, port: number, attempts = 20, host = '127.0.0.1'): Promise<number> {
  for (let p = port; p < port + attempts; p++) {
    // macOS lets one program take 127.0.0.1:7779 while another holds *:7779.
    // Something already answering on this Mac means the port is taken, whichever address it chose.
    if (await answers(p)) continue
    const ok = await new Promise<boolean>((resolve, reject) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.off('listening', onListening)
        if (err.code === 'EADDRINUSE') resolve(false)
        else reject(err)
      }
      const onListening = () => {
        server.off('error', onError)
        resolve(true)
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(p, host)
    })
    if (ok) return p
  }
  throw new Error(`No free port between ${port} and ${port + attempts - 1}`)
}

/** Whether something on this Mac already answers on the port. */
/** Whether something on this Mac answers on the port. */
export function answers(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host: '127.0.0.1' })
    const done = (yes: boolean) => {
      socket.destroy()
      resolve(yes)
    }
    socket.setTimeout(300, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

/** The team map's sync for a project on a store: one round tried for a few seconds, then running on its own. */
async function startShared(gwDir: string, client: import('../shared-store/protocol.js').StoreClient) {
  const { SharedSync, storeOpener } = await import('../shared-store/shared.js')
  const sync = new SharedSync(gwDir, client, storeOpener(gwDir))
  const first = sync.round().then(
    (c) => {
      if (sync.team) console.log(`Reading the team map ${sync.team.name}: ${c.fetched ? `${c.fetched} files fetched into .grndwrk/shared` : 'nothing new'}.`)
    },
    (err) => {
      sync.error = err instanceof Error ? err.message : String(err)
      console.log(`The team map: ${sync.error}. The map shows what was fetched before; grndwrk keeps trying.`)
    },
  )
  await Promise.race([first, new Promise((r) => setTimeout(r, 5000).unref())])
  return sync
}
