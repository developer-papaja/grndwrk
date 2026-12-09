import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NodeStore } from '../src/store/nodes.js'
import { appTests, fixRound, testedOnApp } from '../src/server/feedback.js'
import { phoneAudio, phoneMeeting } from '../src/server/meeting.js'
import { commentRequest } from '../src/server/comments.js'
import { appendEntry } from '../src/shared/thread.js'

// What the phones do that the web button already did (n_exhy0w, n_izim2g step 4).
let gw: string
let store: NodeStore
beforeEach(async () => {
  gw = join(await mkdtemp(join(tmpdir(), 'gw-phone-')), '.grndwrk')
  store = new NodeStore(gw)
})
afterEach(() => rm(join(gw, '..'), { recursive: true, force: true }))

const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`
const built = async () => {
  const id = (await store.create({ title: 'Book a visit in three steps', type: 'idea' })).upserted[0].id
  const n = await store.get(id)
  await store.update(id, { built: '2026-12-09', body: appendEntry(n.body, 'claude', 'Built the booking.\n\nTo test:\n1. Open Appointments. [at: Appointments · "Book"]\n2. Pick a day.\n3. Press Book: the visit shows.', '2026-12-09') })
  return id
}

describe('testing on the phone, one step at a time', () => {
  it('lists what is ready to test with its round, steps and where each happens', async () => {
    const id = await built()
    const [t] = await appTests(store)
    expect(t).toMatchObject({ id, kind: 'thought', title: 'Book a visit in three steps', steps: ['Open Appointments.', 'Pick a day.', 'Press Book: the visit shows.'] })
    expect(t.round).toBe(fixRound((await store.get(id)).body))
    expect(t.places?.[0]).toMatchObject({ kind: 'screen', screen: 'Appointments', text: 'Book' })
  })

  it('writes the steps that did not work, with a picture each, and those that did; another round settles nothing', async () => {
    const id = await built()
    const round = fixRound((await store.get(id)).body)
    expect(await testedOnApp(gw, store, { id, round: 'ffffffffffffffff', works: false })).toBeNull()
    const state = await testedOnApp(gw, store, { id, round, works: false, steps: [{ n: 1, works: true }, { n: 3, works: false, note: 'Nothing shows', image: JPEG }, { n: 9, works: false }] })
    expect(state).toBe('incoming')
    const body = (await store.get(id)).body
    expect(body).toContain('Tested on the phone: does not work yet.')
    expect(body).toContain('Step 3 does not work: Press Book: the visit shows.')
    expect(body).toContain('Nothing shows')
    expect(body).toContain('Steps that work: 1.')
    expect(body).toMatch(/!\[Step 3\]\(\.\.\/files\/n_[a-z0-9]+\/\d+\.jpg\)/)
    expect(await readdir(join(gw, 'files', id))).toHaveLength(1)
    // Settled: nothing more to test.
    expect(await appTests(store)).toEqual([])
  })

  it('keeps a picture that is no JPEG out', async () => {
    const id = await built()
    const round = fixRound((await store.get(id)).body)
    await testedOnApp(gw, store, { id, round, works: false, steps: [{ n: 2, works: false, image: `data:image/jpeg;base64,${Buffer.from('<svg/>').toString('base64')}` }] })
    await expect(readdir(join(gw, 'files', id))).rejects.toThrow()
  })
})

describe('meetings on the phone', () => {
  const key = 'phone-meeting-0001-abcd'
  it('keeps a transcript the phone made, with what was on screen, once', async () => {
    const m = await phoneMeeting(gw, { key, title: 'Booking at the coffee machine', started: Date.UTC(2026, 11, 9, 10), platform: 'ios', lines: [{ t: 2000, text: 'Var är bokningen?' }, { t: 9000, text: 'Free times first.' }], events: [{ t: 1000, kind: 'screen', title: 'Appointments' }, { t: 8000, kind: 'tap', text: 'Book', title: 'Appointments' }, { t: 8500, kind: 'mark' }] })
    expect(m).toMatchObject({ state: 'transcribed', title: 'Booking at the coffee machine', date: '2026-12-09' })
    const text = await readFile(join(gw, 'meetings', m.id, 'transcript.md'), 'utf8')
    expect(text).toContain("Recorded on a phone (iOS) and transcribed there with Apple's speech")
    expect(text).toContain('[00:02] Var är bokningen?')
    expect(text).toContain('_00:01 · Screen Appointments_')
    expect(text).toContain('_00:08 · Tapped "Book" on Appointments_')
    expect((await phoneMeeting(gw, { key, lines: [{ t: 0, text: 'again' }] })).id).toBe(m.id)
    await expect(phoneMeeting(gw, { key: 'short' })).rejects.toThrow(/key/)
  })

  it('takes the sound in order for this Mac, each piece once', async () => {
    const a = await phoneAudio(gw, { key, title: 'Sound', seq: 0, audio: Buffer.from('aaa').toString('base64') })
    expect(a).toMatchObject({ next: 1, state: 'receiving' })
    expect((await phoneAudio(gw, { key, seq: 0, audio: Buffer.from('aaa').toString('base64') })).next).toBe(1)
    expect((await phoneAudio(gw, { key, seq: 5, audio: '' })).next).toBe(1)
    await phoneAudio(gw, { key, seq: 1, audio: Buffer.from('bbb').toString('base64') })
    expect(await readFile(join(gw, 'meetings', a.id, 'audio.m4a'), 'utf8')).toBe('aaabbb')
    expect((await phoneAudio(gw, { key: 'other-meeting-key-0002', seq: 3, audio: '' })).state).toBe('missing')
  })

  it('answers what needs the whole map only near the Mac, never through the relay or a store', async () => {
    await built()
    const ctx = { gwDir: gw, store, nodes: { sync: async () => {} } as never, project: 'Clinic', uiUrl: 'http://localhost:7777' }
    expect((await commentRequest('/api/feedback/tests', {}, { ...ctx, via: 'lan' })).body.tests).toHaveLength(1)
    expect((await commentRequest('/api/feedback/tests', {}, { ...ctx, via: 'relay' })).status).toBe(404)
    expect((await commentRequest('/api/feedback/meeting/audio', { key, seq: 0 }, { ...ctx, via: 'store' })).status).toBe(404)
    expect((await commentRequest('/api/feedback/meeting', { key, lines: [{ t: 0, text: 'Hej' }] }, { ...ctx, via: 'relay' })).status).toBe(201)
  })
})

describe('the screen in view, for a phone away from the Mac', () => {
  it('lists each screen with the names the app may know it by', async () => {
    const { screensForPhone } = await import('../src/shared/screen-context.js')
    const screen = { id: 'p_appt01', title: 'Appointments', parent: '', purpose: 'Move visits when a vet is sick.', audience: ['Clinic coordinator'], does: [], leads_to: [], code: ['App/Appointments/AppointmentsView.swift'], stories: [], status: 'built', body: '', seen_as: ['Visits'] }
    const persona = { id: 'pe_coord1', name: 'Clinic coordinator', summary: 'Runs the day.', body: '## Jobs\n1. Move appointments.\n' }
    const [one] = screensForPhone([screen as never, { ...screen, id: 'p_gone01', title: 'Old', hidden: '2026-12-01' } as never], [persona as never])
    expect(one.screen).toMatchObject({ id: 'p_appt01', title: 'Appointments', purpose: 'Move visits when a vet is sick.' })
    expect(one.match).toEqual(expect.arrayContaining(['appointments', 'appointmentsview', 'visits']))
  })
})

describe('a phone whose clock is off', () => {
  it('moves its events by the difference it says when sending', async () => {
    const { startMeeting, phoneLog } = await import('../src/server/meeting.js')
    const m = await startMeeting(gw, 'Walkthrough')
    const behind = 38_000
    const phoneNow = Date.now() - behind
    // The phone thinks the tap was 5 s after the start, by its own clock.
    await phoneLog(gw, { id: m.id, sent: phoneNow, events: [{ at: m.started - behind + 5000, kind: 'tap', text: 'Book' }] })
    const [line] = (await readFile(join(gw, 'meetings', m.id, 'log.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l))
    expect(line.kind).toBe('tap')
    expect(Math.abs(line.t - 5000)).toBeLessThan(1500)
  })
})
