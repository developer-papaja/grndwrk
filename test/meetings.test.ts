import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NodeStore } from '../src/store/nodes.js'
import { applyMeeting, listMeetings } from '../src/store/meetings.js'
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

  it('refuses an answer to a question that is not open, and a meeting that is not there', async () => {
    const q = (await store.create({ title: 'Accounts', type: 'question' })).upserted[0].id
    await write([{ id: 'p1', kind: 'answer', title: 'No account', on: q, question: 'Should owners book without an account?' }])
    await expect(applyMeeting(gw, store, '2026-12-09-booking', { add: [{ id: 'p1' }] })).rejects.toThrow(/no longer open/)
    await expect(applyMeeting(gw, store, '../nodes', { add: [] })).rejects.toThrow(/No meeting/)
  })
})
