import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NodeStore } from '../src/store/nodes.js'
import { applyMeeting, listMeetings, readTranscript } from '../src/store/meetings.js'
import { questions } from '../src/shared/thread.js'

let gw: string
let store: NodeStore
beforeEach(async () => {
  gw = join(await mkdtemp(join(tmpdir(), 'gw-meeting-')), '.grndwrk')
  for (const d of ['nodes', 'screens', 'meetings/2026-12-09-booking']) await mkdir(join(gw, d), { recursive: true })
  await writeFile(join(gw, 'screens', 'p_book01.md'), '---\nid: p_book01\ntitle: Booking\n---\n')
  store = new NodeStore(gw)
})
afterEach(() => rm(join(gw, '..'), { recursive: true, force: true }))

const write = (items: unknown[]) => writeFile(join(gw, 'meetings', '2026-12-09-booking', 'proposals.json'), JSON.stringify({ title: 'Booking walkthrough', date: '2026-12-09', items }))

describe('what was said in a meeting (n_izim2g)', () => {
  it('adds what the person picks, as thoughts, a comment on a screen, a decision and an answer, and drops the rest', async () => {
    const q = (await store.create({ title: 'Accounts', type: 'question', body: '## Thread\n\n**Claude asks** · 2026-12-08\nShould owners book without an account?\n\nOptions:\n- Yes\n- No\n' })).upserted[0].id
    await write([
      { id: 'p1', kind: 'comment', title: 'Free times are hard to find', text: 'They sit below the calendar.', quote: 'where are the free times', at: '04:12', screen: 'p_book01' },
      { id: 'p2', kind: 'answer', title: 'No account needed', text: 'A phone number is enough.', quote: 'just the phone number', at: '09:30', on: q, question: 'Should owners book without an account?' },
      { id: 'p3', kind: 'decision', title: 'Reminders by text first', quote: 'text first', at: '11:00' },
      { id: 'p4', kind: 'thought', title: 'Maybe a waiting list', quote: 'a waiting list?', at: '12:40' },
      { id: 'bad id!', kind: 'thought', title: 'Not read' },
      { id: 'p5', kind: 'run', title: 'Not a kind' },
    ])
    const [m] = await listMeetings(gw)
    expect(m.items.map((i) => i.id)).toEqual(['p1', 'p2', 'p3', 'p4'])
    const done = await applyMeeting(gw, store, m.id, { add: [{ id: 'p1', title: 'Free times should come first' }, { id: 'p2' }, { id: 'p3' }], drop: ['p4'] })
    expect(done.items.map((i) => i.state)).toEqual(['added', 'added', 'added', 'dropped'])
    const nodes = await store.list()
    const comment = nodes.find((n) => n.title === 'Free times should come first')!
    expect(comment.extra.screen).toBe('p_book01')
    expect(comment.extra.meeting).toBe('2026-12-09-booking')
    expect(comment.body).toContain('From the meeting "Booking walkthrough" on 2026-12-09, at 04:12.')
    expect(comment.body).toContain('> where are the free times')
    expect(nodes.find((n) => n.title === 'Reminders by text first')).toMatchObject({ type: 'decision', status: 'settled' })
    expect(nodes.some((n) => n.title === 'Maybe a waiting list')).toBe(false)
    const answered = (await store.get(q)).body
    expect(questions(answered).every((x) => !x.open)).toBe(true)
    expect(answered).toContain('A phone number is enough.')
    // Picking again changes nothing: each item is added once.
    await applyMeeting(gw, store, m.id, { add: [{ id: 'p1' }] })
    expect((await store.list()).filter((n) => n.title === 'Free times should come first')).toHaveLength(1)
    expect(await readFile(join(gw, '.gitignore'), 'utf8')).toMatch(/^meetings\/$/m)
  })

  it('keeps an answer to a question no longer open as a note, and refuses a meeting that is not there', async () => {
    const q = (await store.create({ title: 'Accounts', type: 'question' })).upserted[0].id
    await write([{ id: 'p1', kind: 'answer', title: 'No account', text: 'A phone number is enough.', on: q, question: 'Should owners book without an account?' }])
    const done = await applyMeeting(gw, store, '2026-12-09-booking', { add: [{ id: 'p1' }] })
    expect(done.items[0]).toMatchObject({ state: 'added', outcome: 'note', added: q })
    expect((await store.get(q)).body).toContain('About "Should owners book without an account?": A phone number is enough.')
    await expect(applyMeeting(gw, store, '../nodes', { add: [] })).rejects.toThrow(/No meeting/)
  })

  const ask = async () =>
    (await store.create({ title: 'Accounts', type: 'question', body: '## Thread\n\n**Claude asks** · 2026-12-08\nShould owners book without an account?\n' })).upserted[0].id

  it('a note and a question nobody understood leave the question open; the second is marked to be asked again', async () => {
    const q = await ask()
    await write([
      { id: 'p1', kind: 'note', title: 'More context', text: 'Show what leads up to it.', on: q, question: 'Should owners book without an account?' },
      { id: 'p2', kind: 'unclear', title: 'Not understood', text: 'Nobody knew which owners', on: q, question: 'Should owners book without an account?' },
    ])
    const done = await applyMeeting(gw, store, '2026-12-09-booking', { add: [{ id: 'p1' }, { id: 'p2' }] })
    expect(done.items.map((i) => i.outcome)).toEqual(['note', 'unclear'])
    const body = (await store.get(q)).body
    expect(questions(body).some((x) => x.open)).toBe(true)
    expect(body).toContain('Not understood in the meeting: "Should owners book without an account?". Nobody knew which owners. Ask it again in plainer words.')
    const marks = await readdir(join(gw, 'waiting'))
    expect(JSON.parse(await readFile(join(gw, 'waiting', marks[0]), 'utf8'))).toMatchObject({ on: q, reask: true })
  })

  it('lets the person pick another outcome, and two answers to one question close it once', async () => {
    const q = await ask()
    await write([
      { id: 'p1', kind: 'answer', title: 'Unclear really', text: 'We did not get it', on: q, question: 'Should owners book without an account?' },
      { id: 'p2', kind: 'answer', title: 'Yes', text: 'A phone number is enough.', on: q, question: 'Should owners book without an account?' },
      { id: 'p3', kind: 'answer', title: 'Also yes', text: 'No account.', on: q, question: 'Should owners book without an account?' },
    ])
    const done = await applyMeeting(gw, store, '2026-12-09-booking', { add: [{ id: 'p1', as: 'note' }, { id: 'p2' }, { id: 'p3' }] })
    expect(done.items.map((i) => i.outcome)).toEqual(['note', 'answer', 'note'])
    expect(questions((await store.get(q)).body).every((x) => !x.open)).toBe(true)
    // As a thought instead: a thought of its own.
    await write([{ id: 'p9', kind: 'answer', title: 'A thought of its own', on: q, question: 'x' }])
    await applyMeeting(gw, store, '2026-12-09-booking', { add: [{ id: 'p9', as: 'thought' }] })
    expect((await store.list()).some((n) => n.title === 'A thought of its own')).toBe(true)
  })

  it('one item that fails neither stops the others nor is added twice on a retry; dropped ones come back', async () => {
    await write([
      { id: 'p1', kind: 'thought', title: 'First' },
      { id: 'p2', kind: 'unclear', title: 'On a thought that is gone', on: 'n_gone00', question: 'Which?' },
      { id: 'p3', kind: 'thought', title: 'Third' },
      { id: 'p4', kind: 'thought', title: 'Left out' },
    ])
    const done = await applyMeeting(gw, store, '2026-12-09-booking', { add: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }], drop: ['p4'] })
    expect(done.problems.map((p) => p.id)).toEqual(['p2'])
    expect(done.items.map((i) => i.state)).toEqual(['added', 'open', 'added', 'dropped'])
    expect(done.items[1].problem).toMatch(/not in the map/)
    await applyMeeting(gw, store, '2026-12-09-booking', { add: [{ id: 'p1' }, { id: 'p3' }] })
    expect((await store.list()).filter((n) => n.title === 'First' || n.title === 'Third')).toHaveLength(2)
    const back = await applyMeeting(gw, store, '2026-12-09-booking', { reopen: ['p4'] })
    expect(back.items[3].state).toBe('open')
  })

  it('reads the transcript as lines with seconds, said and on screen, as text only', async () => {
    await write([])
    await writeFile(join(gw, 'meetings', '2026-12-09-booking', 'transcript.md'), '# A meeting · 2026-12-09\n\nRecorded and transcribed on this Mac. A report.\n\n_00:00 · Question on Accounts (n_abc123)_\n\n[00:03] Okej.\n[01:12] <b>Not markup</b>\nNo time here\n')
    expect(await readTranscript(gw, '2026-12-09-booking')).toEqual([
      { at: 0, text: 'Question on Accounts (n_abc123)', kind: 'screen' },
      { at: 3, text: 'Okej.', kind: 'said' },
      { at: 72, text: '<b>Not markup</b>', kind: 'said' },
      { at: null, text: 'No time here', kind: 'said' },
    ])
    expect(await readTranscript(gw, '../x')).toEqual([])
    expect((await listMeetings(gw))[0].transcript).toBe(true)
  })
})
