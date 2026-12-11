import type { IncomingMessage, ServerResponse } from 'node:http'
import { BadInput, type NodeStore } from '../store/nodes.js'
import { broadcast, clientCount, holdForTab, tabAround, type NodeSync } from './events.js'
import type { ServerEvent } from '../shared/types.js'
import { appComments, appTests, commentPicture, inApp, placedComment, type CommentFrom, type CommentVia, createFeedback, feedbackStatus, ownComments, parseFeedback, removeFeedback, testedOnApp, testedOnDevice } from './feedback.js'
import { currentMeeting, phoneAudio, phoneLog, phoneMeeting } from './meeting.js'
import { saveAppShot, type AppPlatform, type ShotAbout } from '../store/shots.js'
import { openTarget } from '../opener.js'
import { listScreens } from '../store/screens.js'
import { listPersonas } from '../store/personas.js'
import { contextOf, screenForName } from '../shared/screen-context.js'

export interface CommentsCtx {
  gwDir: string
  store: NodeStore
  nodes: NodeSync
  project: string
  /** The map in the browser, for opening a comment to write on the Mac. */
  uiUrl: string
  /** Set for the LAN listener, the relay and the store: comments are marked `via: lan`, `via: relay` or `via: store`. */
  via?: CommentVia
  /** From the relay: the colleague's name, from their invite, and their phone's id at the relay. From the store: the name and the commenter id in the path. */
  from?: CommentFrom
  /** From the store: the card's id, derived from the inbox path, so teammates filing the same comment at once make one card. */
  cardId?: string
  /** The largest body accepted, in bytes. */
  limit?: number
}

/**
 * What the iOS package talks to, on localhost and with `--lan`:
 * - GET /api/hello: grndwrk is here, for which project, and whether a browser has the map open
 * - POST /api/feedback: a comment, or with on_mac, one to write in the browser
 * - POST /api/feedback/status: what became of comments the device sent, by id and key
 * - POST /api/feedback/remove: delete comments the device sent, by id and key
 * - POST /api/feedback/show: open a comment the device sent in the map on the Mac
 * - POST /api/feedback/tested: the person tested a proposed fix on the device: fixed, or back to incoming with a note
 * - POST /api/feedback/screen: the screen the app shows, by its name: its purpose and who it is for, for the long-press menu
 * - POST /api/screenshot: a picture of the screen the app shows, for the sitemap
 * - POST /api/feedback/tests: everything ready to test, one step at a time, with where each step happens (Wi-Fi and this Mac only)
 * - POST /api/feedback/places: comments made in an app, open or fixed in the last 30 days, with where on the screen (Wi-Fi and this Mac only)
 * - POST /api/feedback/picture: `{ id }`, one of those comments' picture as a data URL (Wi-Fi and this Mac only)
 * - POST /api/feedback/tested-steps: the result of testing one of them, step by step, with pictures of steps marked No (Wi-Fi and this Mac only)
 * - POST /api/feedback/meeting/current: the meeting this Mac records now, so the phone logs into it (Wi-Fi and this Mac only)
 * - POST /api/feedback/meeting/log: what the phone showed and what was tapped, into that meeting (Wi-Fi and this Mac only)
 * - POST /api/feedback/meeting: a meeting the phone recorded and transcribed itself (also through the relay)
 * - POST /api/feedback/meeting/audio: the sound of a phone's meeting, in pieces, for this Mac's Whisper (Wi-Fi and this Mac only)
 * Returns false for anything else.
 */
export async function handleComments(req: IncomingMessage, res: ServerResponse, ctx: CommentsCtx, read?: Buffer): Promise<boolean> {
  const path = new URL(req.url ?? '/', 'http://x').pathname
  const method = req.method ?? 'GET'
  if (path === '/api/hello' && method === 'GET') {
    return json(res, 200, { grndwrk: true, project: ctx.project, browser: clientCount() > 0 })
  }
  if (!COMMENT_PATHS.includes(path) || method !== 'POST') return false
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) return json(res, 415, { error: 'Send JSON' })
  try {
    // The LAN listener has read the body already, to check its signature.
    const body = JSON.parse((read ?? (await readAll(req, ctx.limit ?? 14_000_000))).toString('utf8'))
    const out = await commentRequest(path, body, ctx)
    return json(res, out.status, out.body)
  } catch (err) {
    const bad = err instanceof BadInput || err instanceof SyntaxError
    if (!bad) console.error(err)
    return json(res, bad ? 400 : 500, { error: err instanceof Error ? err.message : String(err) })
  }
}

/** Paths only a phone on this Mac or the Wi-Fi uses: they read the whole map's work, or need an answer at once. */
export const NEAR_ONLY = ['/api/feedback/tests', '/api/feedback/places', '/api/feedback/picture', '/api/feedback/tested-steps', '/api/feedback/meeting/current', '/api/feedback/meeting/log', '/api/feedback/meeting/audio']
export const COMMENT_PATHS = ['/api/feedback', '/api/feedback/status', '/api/feedback/remove', '/api/feedback/tested', '/api/feedback/show', '/api/feedback/screen', '/api/screenshot', ...NEAR_ONLY, '/api/feedback/meeting']

/** One request from a device, already read and checked: the same over localhost, `--lan` and the relay. */
export async function commentRequest(path: string, body: unknown, ctx: CommentsCtx): Promise<{ status: number; body: Record<string, unknown> }> {
  if (path === '/api/feedback/status') return { status: 200, body: { comments: await feedbackStatus(ctx.store, body) } }
  // Through the relay or a team's store nobody answers at once, and these read the whole map: a phone near the Mac only.
  if (NEAR_ONLY.includes(path) && (ctx.via === 'relay' || ctx.via === 'store')) return { status: 404, body: { error: 'Only from a phone on this Mac or its Wi-Fi' } }
  if (path === '/api/feedback/tests') return { status: 200, body: { tests: await appTests(ctx.store, await listScreens(ctx.gwDir)) } }
  // Comments made in an app, to show where they were made on the screen (n_ycyesy). Near the Mac only.
  if (path === '/api/feedback/places') return { status: 200, body: { comments: await appComments(ctx.store, await listScreens(ctx.gwDir)) } }
  if (path === '/api/feedback/picture') {
    const n = await placedComment(ctx.store, (body as { id?: unknown })?.id, inApp)
    const image = await commentPicture(ctx.gwDir, n)
    return image ? { status: 200, body: { image } } : { status: 404, body: { error: 'No picture' } }
  }
  if (path === '/api/feedback/tested-steps') {
    const platform = (body as { platform?: unknown })?.platform === 'android' ? 'on the Android phone' : 'on the phone'
    const state = await testedOnApp(ctx.gwDir, ctx.store, body, platform)
    await ctx.nodes.sync()
    return { status: 200, body: { state } }
  }
  if (path === '/api/feedback/meeting/current') {
    const m = await currentMeeting(ctx.gwDir)
    return { status: 200, body: { meeting: m ? { id: m.id, title: m.title, started: m.started } : null } }
  }
  if (path === '/api/feedback/meeting/log') return { status: 200, body: { logged: await phoneLog(ctx.gwDir, body) } }
  if (path === '/api/feedback/meeting') {
    try {
      const m = await phoneMeeting(ctx.gwDir, body, { via: ctx.via, from: ctx.from })
      broadcast({ type: 'file:change', path: `meetings/${m.id}/` })
      return { status: 201, body: { id: m.id, state: m.state } }
    } catch (err) {
      throw new BadInput((err as Error).message)
    }
  }
  if (path === '/api/feedback/meeting/audio') {
    try {
      const out = await phoneAudio(ctx.gwDir, body, () => broadcast({ type: 'file:change', path: 'meetings/' }), { via: ctx.via, from: ctx.from })
      broadcast({ type: 'file:change', path: 'meetings/' })
      return { status: 200, body: out }
    } catch (err) {
      throw new BadInput((err as Error).message)
    }
  }
  if (path === '/api/feedback/screen') {
    // Reads the map only. Names come from the app: short strings, nothing more.
    const b = (body ?? {}) as { screen?: unknown; component?: unknown }
    const name = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 120) : '')
    const [screens, personas] = await Promise.all([listScreens(ctx.gwDir), listPersonas(ctx.gwDir)])
    return { status: 200, body: { screen: contextOf(screenForName(name(b.screen), name(b.component), screens), personas) } }
  }
  if (path === '/api/screenshot') {
    const { about, data, platform } = parseScreenshot(body)
    const key = await saveAppShot(ctx.gwDir, platform, about, data)
    return { status: 201, body: { saved: key } }
  }
  if (path === '/api/feedback/show') {
    // Open a comment the device sent in the map on the Mac, to see what changed. Only by its key.
    const own = await ownComments(ctx.store, body)
    if (!own.length) return { status: 404, body: { error: 'No comment of yours by that id' } }
    return { status: 200, body: { opened: await openOnMac(own[0], ctx.uiUrl) } }
  }
  if (path === '/api/feedback/tested') {
    const tested = await testedOnDevice(ctx.store, body)
    await ctx.nodes.sync()
    // Rejected, to say what is still wrong on the Mac: open it there with the reply box ready.
    const onMac = (body as { works?: unknown; on_mac?: unknown }).works === false && (body as { on_mac?: unknown }).on_mac === true
    const opened = onMac && tested[0] ? await openOnMac(tested[0].id, ctx.uiUrl, 'reply') : undefined
    return { status: 200, body: { tested, ...(opened ? { opened } : {}) } }
  }
  if (path === '/api/feedback/remove') {
    const removed = await removeFeedback(ctx.gwDir, ctx.store, body)
    await ctx.nodes.sync()
    return { status: 200, body: { removed } }
  }
  if (path !== '/api/feedback') return { status: 404, body: { error: 'Not found' } }
  const input = parseFeedback(body)
  const node = await createFeedback(ctx.gwDir, ctx.store, input, ctx.via, ctx.from, ctx.cardId)
  await ctx.nodes.sync()
  let opened: 'browser' | 'new tab' | undefined
  if (input.onMac) opened = await openOnMac(node.id, ctx.uiUrl)
  return { status: 201, body: { id: node.id, title: node.title, project: ctx.project, ...(opened ? { opened } : {}) } }
}

/**
 * { screen, component?, named?, texts?, ids?, image }: kept under the view's
 * type when known, else its title, with what the screen showed next to it.
 * The texts come from the app, so they are data: short strings, a few dozen.
 */
export function parseScreenshot(body: unknown): { about: ShotAbout; data: Buffer; platform: AppPlatform } {
  const b = (body ?? {}) as Record<string, unknown>
  const name = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 120) : '')
  const key = name(b.component) || name(b.screen)
  if (!key) throw new BadInput('Say which screen it is')
  const strings = (v: unknown) =>
    Array.isArray(v) ? [...new Set(v.map((x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, 80) : '')).filter(Boolean))].slice(0, 60) : []
  const m = typeof b.image === 'string' ? /^data:image\/jpeg;base64,(.+)$/s.exec(b.image) : null
  if (!m) throw new BadInput('Send the picture as a JPEG data URL')
  const data = Buffer.from(m[1], 'base64')
  // A JPEG starts with FF D8 FF.
  if (data.length < 3 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new BadInput('That is not a JPEG')
  // iOS sent no platform before Android came; anything but Android is iOS.
  const platform: AppPlatform = b.platform === 'android' ? 'android' : 'ios'
  return { about: { screen: key, named: b.named === true, texts: strings(b.texts), ids: strings(b.ids) }, data, platform }
}

let lastTab = 0

/** Open a comment in the map with its title ready to type: in an open tab, or a new one. */
export async function openOnMac(id: string, uiUrl: string, to: 'write' | 'reply' = 'write'): Promise<'browser' | 'new tab'> {
  const event: ServerEvent = to === 'reply' ? { type: 'node:open', id, reply: true } : { type: 'node:open', id }
  if (clientCount() > 0) {
    broadcast(event)
    return 'browser'
  }
  // A map tab is open but not in view (another tab, or the browser behind other windows): it opens the comment when looked at.
  if (tabAround()) {
    holdForTab(event)
    return 'browser'
  }
  // Someone on the network could ask over and over. One new tab every few seconds at most.
  if (Date.now() - lastTab < 5000) return 'new tab'
  lastTab = Date.now()
  await openTarget(`${uiUrl}/#${to}=${id}`).catch(() => {})
  return 'new tab'
}

/**
 * The map's Start meeting with a title, one click from recording (n_izim2g):
 * asked from the product's button when the map's tab could not start it
 * (no tab, or its microphone not allowed yet). In a map tab in view at once;
 * kept ten minutes for one in the background, which opens it when looked at;
 * else in a new tab, which is handed it when it connects.
 */
export async function openStartInMap(title: string, uiUrl: string): Promise<'browser' | 'new tab'> {
  const event: ServerEvent = { type: 'meeting:ask', title }
  if (clientCount() > 0) {
    broadcast(event)
    return 'browser'
  }
  holdForTab(event)
  if (tabAround()) return 'browser'
  if (Date.now() - lastTab < 5000) return 'new tab'
  lastTab = Date.now()
  await openTarget(`${uiUrl}/`).catch(() => {})
  return 'new tab'
}

function json(res: ServerResponse, status: number, body: unknown): true {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
  return true
}

export async function readAll(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new BadInput('Too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
