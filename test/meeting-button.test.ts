import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, request, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NodeStore } from '../src/store/nodes.js'
import { NodeSync } from '../src/server/events.js'
import { currentMeeting, startMeeting } from '../src/server/meeting.js'
import { answerCommand, askTab, mapTab, noteMic, recordingLost, resetRemote, waitForCommand, waitingNow } from '../src/server/meeting-remote.js'
import { handleOverlay, onThisMac } from '../src/server/proxy.js'

// Starting and stopping a meeting from the product's Comment button (n_izim2g): the map's tab records, the
// button asks it through grndwrk, and only a page opened on this Mac may.
let gw: string
let servers: Server[] = []
beforeEach(async () => {
  gw = join(await mkdtemp(join(tmpdir(), 'gw-meetbtn-')), '.grndwrk')
  await mkdir(gw, { recursive: true })
  await writeFile(join(gw, 'project.md'), '---\nname: Vet Clinic\n---\n')
  resetRemote()
})
afterEach(async () => {
  for (const s of servers) s.close()
  servers = []
  resetRemote()
  await rm(join(gw, '..'), { recursive: true, force: true })
})

const listen = async (handler: (req: IncomingMessage, res: import('node:http').ServerResponse) => void) => {
  const server = createServer(handler)
  servers.push(server)
  return new Promise<number>((r) => server.listen(0, '127.0.0.1', () => r((server.address() as AddressInfo).port)))
}

/** A map tab's held request: resolves with the command it was handed, or null when it was let go empty. */
async function mapTabWaits(recording = ''): Promise<{ got: Promise<{ rid: string; kind: string; title?: string; id?: string } | null> }> {
  const port = await listen((_req, res) => waitForCommand(res, recording, 3_000))
  const got = fetch(`http://127.0.0.1:${port}/wait`).then(async (r) => (r.status === 200 ? (await r.json()).command : null))
  // Until the request has arrived, nobody waits.
  const before = waitingNow()
  for (let i = 0; i < 100 && waitingNow() === before; i++) await new Promise((ok) => setTimeout(ok, 10))
  return { got }
}

/** A request to the overlay's routes with a chosen Host (a fetch cannot set it). */
function call(port: number, path: string, opts: { method?: string; host?: string; origin?: string; body?: unknown } = {}): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((done, fail) => {
    const data = opts.body === undefined ? undefined : JSON.stringify(opts.body)
    const req = request({ host: '127.0.0.1', port, path, method: opts.method ?? 'GET', headers: { host: opts.host ?? `localhost:${port}`, ...(opts.origin ? { origin: opts.origin } : {}), ...(data ? { 'content-type': 'application/json' } : {}) } }, (res) => {
      let text = ''
      res.on('data', (c) => (text += c))
      res.on('end', () => done({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : {} }))
    })
    req.on('error', fail)
    req.end(data)
  })
}

async function overlay() {
  const store = new NodeStore(gw)
  const ctx = { gwDir: gw, store, nodes: new NodeSync(() => store.list()), uiUrl: () => 'http://localhost:7950' }
  return listen(async (req, res) => {
    if (!(await handleOverlay(req, res, ctx))) res.writeHead(404).end()
  })
}

describe('handing the button\'s Start to the map\'s tab', () => {
  it('says no tab when no map tab waits', async () => {
    expect(await askTab({ kind: 'start', title: 'Weekly check-in' }, 300)).toEqual({ result: 'no-tab' })
  })

  it('never asks a tab whose microphone was not allowed yet, or was refused', async () => {
    noteMic('prompt')
    expect((await askTab({ kind: 'start', title: 'x' }, 300)).result).toBe('mic-ask')
    noteMic('denied')
    expect((await askTab({ kind: 'start', title: 'x' }, 300)).result).toBe('mic-denied')
    noteMic('nonsense')
    expect(mapTab().mic).toBe('denied')
  })

  it('hands Start to a waiting tab at once, and its answer back to the button', async () => {
    noteMic('granted')
    const { got: tab } = await mapTabWaits()
    const asked = askTab({ kind: 'start', title: 'Weekly check-in', path: '/appointments' })
    const command = await tab
    expect(command).toMatchObject({ kind: 'start', title: 'Weekly check-in', path: '/appointments' })
    expect(command!.rid).toMatch(/^rq_[a-f0-9]{16}$/)
    // An answer to a request nobody made, or a word that is not a result, is not taken.
    expect(answerCommand('rq_0000000000000000', { result: 'started' })).toBe(false)
    expect(answerCommand(command!.rid, { result: 'hacked' })).toBe(false)
    expect(answerCommand(command!.rid, { result: 'started', id: '2026-12-12-weekly-ab' })).toBe(true)
    expect(await asked).toEqual({ result: 'started', id: '2026-12-12-weekly-ab' })
    // Answered once only.
    expect(answerCommand(command!.rid, { result: 'started' })).toBe(false)
  })

  it('says the map did not answer when the tab never answers', async () => {
    const { got: tab } = await mapTabWaits()
    const asked = askTab({ kind: 'start', title: 'x' }, 600)
    await tab
    expect((await asked).result).toBe('timeout')
  })

  it('hands Stop only to the tab that records that meeting', async () => {
    const { got: idle } = await mapTabWaits()
    const { got: recording } = await mapTabWaits('2026-12-12-weekly-ab')
    const asked = askTab({ kind: 'stop', id: '2026-12-12-weekly-ab' })
    const command = await recording
    expect(command).toMatchObject({ kind: 'stop', id: '2026-12-12-weekly-ab' })
    answerCommand(command!.rid, { result: 'stopped' })
    expect((await asked).result).toBe('stopped')
    // The idle tab was never asked; it is let go empty.
    expect(await idle).toBeNull()
  })

  it('counts a recording as lost once its tab stopped waiting for a while', async () => {
    const { got: tab } = await mapTabWaits('m1')
    expect(recordingLost('m1', Date.now() + 60_000)).toBe(false)
    expect(await tab).toBeNull()
    expect(recordingLost('m1')).toBe(false)
    expect(recordingLost('m1', Date.now() + 60_000)).toBe(true)
  })
})

describe('the button\'s meeting routes', () => {
  it('says the project, the map tab and its microphone to a page on this Mac, and starts through the tab', async () => {
    const port = await overlay()
    const first = await call(port, '/__grndwrk/meeting')
    expect(first.body).toMatchObject({ meeting: null, canStart: true, map: { tab: false }, project: 'Vet Clinic', mapUrl: 'http://localhost:7950' })
    expect(typeof first.body.now).toBe('number')
    // No map tab: said, nothing started.
    const none = await call(port, '/__grndwrk/meeting/start', { method: 'POST', body: { title: 'Weekly check-in', path: '/appointments' } })
    expect(none.body.result).toBe('no-tab')
    expect(await currentMeeting(gw)).toBeNull()
    // A map tab waits: it is handed the start, and starts the meeting as the map's own Start does.
    noteMic('granted')
    const { got: tab } = await mapTabWaits()
    const started = call(port, '/__grndwrk/meeting/start', { method: 'POST', body: { title: 'Weekly check-in‮', path: '//evil.example' } })
    const command = await tab
    // Control characters are taken out of the title, and a path off the site is dropped.
    expect(command).toMatchObject({ kind: 'start', title: 'Weekly check-in' })
    expect(command!.path).toBeUndefined()
    const m = await startMeeting(gw, command!.title!)
    answerCommand(command!.rid, { result: 'started', id: m.id })
    expect((await started).body).toMatchObject({ result: 'started', meeting: { id: m.id, title: 'Weekly check-in' } })
    // Started again while it records: nothing new, the meeting says it records.
    expect((await call(port, '/__grndwrk/meeting/start', { method: 'POST', body: { title: 'Again' } })).body).toMatchObject({ result: 'recording', meeting: { id: m.id } })
    const now = await call(port, '/__grndwrk/meeting')
    expect(now.body.meeting).toMatchObject({ id: m.id, title: 'Weekly check-in', started: m.started })
    // Stop with no recording tab around: stopped by grndwrk itself, so what reached it is transcribed.
    expect((await call(port, '/__grndwrk/meeting/stop', { method: 'POST', body: {} })).body.result).toBe('stopped')
    expect(await currentMeeting(gw)).toBeNull()
  }, 20_000)

  it('never lets a device over Tailscale, or another name for this Mac, start or stop one', async () => {
    const port = await overlay()
    await startMeeting(gw, 'Weekly check-in')
    for (const host of ['vet-mac.tail1234.ts.net', '100.101.102.103', '10.0.2.2']) {
      const seen = await call(port, '/__grndwrk/meeting', { host: `${host}:${port}` })
      // It still sees the meeting (the red dot and Mark), never Start or Stop, the map tab or the project.
      expect(seen.body).toMatchObject({ canStart: false, meeting: { title: 'Weekly check-in' } })
      expect(seen.body.map).toBeUndefined()
      expect(seen.body.project).toBeUndefined()
      for (const act of ['start', 'stop', 'open']) {
        expect((await call(port, `/__grndwrk/meeting/${act}`, { method: 'POST', host: `${host}:${port}`, body: {} })).status).toBe(403)
      }
    }
    expect(await currentMeeting(gw)).not.toBeNull()
  })

  it('refuses a site that was not allowed, and asks for JSON', async () => {
    const port = await overlay()
    expect((await call(port, '/__grndwrk/meeting/start', { method: 'POST', origin: 'https://evil.example', body: {} })).status).toBe(403)
    expect((await call(port, '/__grndwrk/meeting/start', { method: 'POST', origin: 'https://shop.test', body: {} })).status).toBe(403)
    expect((await call(port, '/__grndwrk/meeting/start', { method: 'GET' })).status).toBe(415)
  })
})

describe('a page opened on this Mac', () => {
  const req = (remoteAddress: string, host: string) => ({ socket: { remoteAddress }, headers: { host } }) as unknown as IncomingMessage
  it('is a local name, from this machine', () => {
    expect(onThisMac(req('127.0.0.1', 'localhost:7950'))).toBe(true)
    expect(onThisMac(req('::ffff:127.0.0.1', 'vet-clinic.localhost:7951'))).toBe(true)
    expect(onThisMac(req('::1', '127.0.0.1:7951'))).toBe(true)
    expect(onThisMac(req('100.101.102.103', 'localhost:7951'))).toBe(false)
    expect(onThisMac(req('127.0.0.1', 'vet-mac.tail1234.ts.net:7951'))).toBe(false)
    expect(onThisMac(req('127.0.0.1', '10.0.2.2:7950'))).toBe(false)
  })
})

describe('the menu\'s words', () => {
  interface Words {
    clock(ms: number): string
    spoken(ms: number): string
    statusText(c: Record<string, unknown>): string
    statusAria(c: Record<string, unknown>): string
    fixRow(c: Record<string, unknown>): null | { text: string; label?: string; act?: string }
    meetingLine(m: Record<string, unknown>, ms: number): string
    meetingAria(m: Record<string, unknown>, ms: number): string
    failure(result: string, problem?: string): null | { text: string; acts: string[] }
    SAY: string
    shortcuts(alt: string): [string, string][]
  }
  let W: Words
  beforeAll(async () => {
    await import('../overlay/feedback.js')
    W = (globalThis as unknown as { __grndwrkMenu: Words }).__grndwrkMenu
  })
  it('says the clock and where comments go, never the address', () => {
    expect(W.clock(12_400)).toBe('0:12')
    expect(W.clock(725_000)).toBe('12:05')
    expect(W.clock(3_723_000)).toBe('1:02:03')
    expect(W.spoken(12_000)).toBe('12 seconds')
    expect(W.spoken(65_000)).toBe('1 minute 5 seconds')
    expect(W.statusText({ mode: 'local', state: 'on', project: 'Vet Clinic', waiting: 2 })).toBe('Connected to “Vet Clinic” · 2 waiting')
    expect(W.statusText({ mode: 'local', state: 'wait' })).toBe('Allow this site in the map')
    expect(W.statusText({ mode: 'local', state: 'off' })).toBe('grndwrk is not answering')
    expect(W.statusText({ mode: 'relay', state: 'on' })).toBe("Through your team's relay")
    expect(W.statusText({ mode: 'relay', state: 'wait' })).toBe('Waiting to be allowed')
    expect(W.statusText({ mode: 'store', state: 'wait' })).toBe('The store did not take the link')
    expect(W.statusText({ mode: 'store', state: 'off' })).toBe('Not joined yet')
    expect(W.statusAria({ mode: 'local', state: 'on', project: 'Vet Clinic', waiting: 2 })).toBe('Connected to Vet Clinic. 2 comments waiting. Opens settings.')
  })
  it('offers one thing to do, only when something needs doing', () => {
    expect(W.fixRow({ mode: 'local', state: 'on' })).toBeNull()
    expect(W.fixRow({ mode: 'local', state: 'wait' })).toMatchObject({ label: 'Open the map', act: 'map' })
    expect(W.fixRow({ mode: 'local', state: 'off', waiting: 2 })).toMatchObject({ text: 'Start grndwrk on your Mac. Comments wait here.', label: 'Save 2 comments as a file', act: 'save' })
    expect(W.fixRow({ mode: 'local', state: 'off', waiting: 0 })?.label).toBeUndefined()
    expect(W.fixRow({ mode: 'relay', state: 'off', joined: false })?.label).toBe('Join with an invite')
    expect(W.fixRow({ mode: 'relay', state: 'wait', joined: true })?.label).toBe('Show the digits to be allowed')
    expect(W.fixRow({ mode: 'store', state: 'off', joined: false })?.label).toBe('Join with a store link')
    expect(W.fixRow({ mode: 'store', state: 'wait', joined: true })?.label).toBe('Paste a new store link')
  })
  it('says the meeting, and why the map could not start it', () => {
    expect(W.meetingLine({ title: 'Weekly check-in' }, 12_000)).toBe('Recording · Weekly check-in · 0:12')
    expect(W.meetingAria({ title: 'Weekly check-in' }, 12_000)).toBe('Recording, Weekly check-in, 12 seconds')
    expect(W.meetingLine({ title: 'Weekly check-in', lost: true }, 0)).toBe('The recording stopped · Weekly check-in')
    expect(W.failure('no-tab')).toEqual({ text: 'The map is not open in a browser tab. It does the recording.', acts: ['map'] })
    expect(W.failure('mic-ask')?.text).toBe("The map's tab has not been allowed the microphone yet.")
    expect(W.failure('mic-denied')?.text).toBe("The microphone is blocked for the map. Allow it in the browser's site settings, then start again.")
    expect(W.failure('timeout')).toEqual({ text: 'The map did not answer.', acts: ['map', 'retry'] })
    expect(W.failure('started')).toBeNull()
    expect(W.SAY).toBe('Tell the others: "This is recorded and transcribed on my Mac, nothing goes online."')
    // The map's own line, word for word.
    expect(readFileSync(new URL('../ui/src/state.ts', import.meta.url), 'utf8')).toContain(`'${W.SAY}'`)
    expect(W.shortcuts('Option')[2]).toEqual(['Option+G', 'This menu'])
  })
})
