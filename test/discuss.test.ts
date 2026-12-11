import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readDiscuss, setAnswerBy, setDiscuss, setPersonalInfo } from '../src/store/waiting.js'
import { readEntryFiles, withEntries } from '../src/store/threads.js'
import { waitingKey } from '../src/shared/waiting.js'
import { pathProblem } from '../src/shared-store/protocol.js'

// Questions marked For a discussion (n_j9etd3).
let gw: string
beforeEach(async () => {
  gw = await mkdtemp(join(tmpdir(), 'gw-discuss-'))
  await writeFile(join(gw, 'project.md'), '---\nname: Clinic\n---\n')
})
afterEach(() => rm(gw, { recursive: true, force: true }))

const Q = 'Which day do bookings open?\n\nOptions:\n- Monday\n- Today'

describe('questions for a discussion', () => {
  it('is one file per question, keyed as a waiting mark, with no name in it', async () => {
    const out = await setDiscuss(gw, { on: 'n_abc123', question: Q })
    const key = waitingKey('n_abc123', Q)
    expect(await readdir(join(gw, 'discuss'))).toEqual([`${key}.json`])
    expect(JSON.parse(await readFile(join(gw, 'discuss', `${key}.json`), 'utf8'))).toEqual({ on: 'n_abc123', question: 'Which day do bookings open?', since: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
    expect(out).toEqual([{ key, on: 'n_abc123', question: 'Which day do bookings open?', since: expect.any(String) }])
  })

  it('marking again changes nothing, and clearing removes the file', async () => {
    await setDiscuss(gw, { on: 'n_abc123', question: Q })
    const before = await readFile(join(gw, 'discuss', `${waitingKey('n_abc123', Q)}.json`), 'utf8')
    await setDiscuss(gw, { on: 'n_abc123', question: Q })
    expect(await readFile(join(gw, 'discuss', `${waitingKey('n_abc123', Q)}.json`), 'utf8')).toBe(before)
    expect(await setDiscuss(gw, { on: 'n_abc123', question: Q, clear: true })).toEqual([])
    expect(await readdir(join(gw, 'discuss'))).toEqual([])
  })

  it('leaves out a file it cannot read or that is named wrongly', async () => {
    await setDiscuss(gw, { on: 'n_abc123', question: Q })
    await writeFile(join(gw, 'discuss', 'n_zzz999-0000000a.json'), '{ not json')
    await writeFile(join(gw, 'discuss', 'notes.json'), '{}')
    expect((await readDiscuss(gw)).map((d) => d.on)).toEqual(['n_abc123'])
  })

  it('goes to a team store with the rest of the map', () => {
    expect(pathProblem(`discuss/${waitingKey('n_abc123', Q)}.json`)).toBe('')
  })
})

describe('who typed an answer, when a group answers together', () => {
  let local: string
  beforeEach(() => {
    local = join(gw, '..', `${basename(gw)}-state.json`)
    process.env.GRNDWRK_WAITING_FILE = local
  })
  afterEach(async () => {
    delete process.env.GRNDWRK_WAITING_FILE
    await rm(local, { force: true })
  })
  const RUN = '1796379490060-e6'
  const entry = () => readFile(join(gw, 'threads', 'n_abc123', `${RUN}.md`), 'utf8')
  const answer = async () => {
    const { mkdir } = await import('node:fs/promises')
    await mkdir(join(gw, 'threads', 'n_abc123'), { recursive: true })
    await writeFile(join(gw, 'threads', 'n_abc123', `${RUN}.md`), '---\nwho: you\ndate: 2026-12-09\n---\n> Which day?\n\nMonday\n')
  }

  it('keeps the name on this Mac when the map may not hold names', async () => {
    await answer()
    const w = await setAnswerBy(gw, 'n_abc123', RUN, 'Person 1')
    expect(await entry()).not.toContain('Person 1')
    expect(w.by).toEqual({ [`n_abc123/${RUN}`]: 'Person 1' })
    expect(w.people).toContain('Person 1')
  })

  it('writes it on the entry when the map may, and reads it back with the entry', async () => {
    await setPersonalInfo(gw, 'yes')
    await answer()
    await setAnswerBy(gw, 'n_abc123', RUN, 'Person 2')
    expect(await entry()).toContain('by: "Person 2"')
    expect(await entry()).toContain('Monday')
    const [e] = await readEntryFiles(gw, 'n_abc123')
    expect(e.by).toBe('Person 2')
    expect(withEntries('Notes', [e])).toContain('by: Person 2')
  })

  it('moves the names out of the map on no, and back on yes', async () => {
    await setPersonalInfo(gw, 'yes')
    await answer()
    await setAnswerBy(gw, 'n_abc123', RUN, 'Person 3')
    let w = await setPersonalInfo(gw, 'no')
    expect(await entry()).not.toContain('Person 3')
    expect(w.by[`n_abc123/${RUN}`]).toBe('Person 3')
    w = await setPersonalInfo(gw, 'yes')
    expect(await entry()).toContain('by: "Person 3"')
    expect(w.by).toEqual({})
  })

  it('refuses a name that could break out of the line, and only on the person\'s own answers', async () => {
    await setPersonalInfo(gw, 'yes')
    await answer()
    await setAnswerBy(gw, 'n_abc123', RUN, 'x --> <script>')
    expect(await entry()).not.toContain('by:')
    await writeFile(join(gw, 'threads', 'n_abc123', `${RUN}.md`), '---\nwho: claude\ndate: 2026-12-09\n---\nHi\n')
    await expect(setAnswerBy(gw, 'n_abc123', RUN, 'Person 1')).rejects.toThrow(/own answers/)
  })
})
