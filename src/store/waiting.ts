import * as fsp from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { mkdir, readdir, readFile, rename, rm, writeFile } from './fs.js'
import { readProject, writeFields } from './project.js'
import { today } from './frontmatter.js'
import { stateDir } from '../root.js'
import { byName, entriesWithBy, setEntryBy } from './threads.js'
import { cleanName, personalInfo, questionLine, WAITING_OWNER, waitingKey, waitingNames, type PersonalInfo, type Waiting, type WaitingInput } from '../shared/waiting.js'

/**
 * Questions waiting for someone (see src/shared/waiting.ts). In the map: one
 * file per question in `.grndwrk/waiting/`, and the names people picked from
 * in project.md (`people: [...]`), both only when `personal_info: yes`.
 * Otherwise names stay on this Mac, in grndwrk's per-user folder, keyed by the
 * project's path like the allowed sites, never in the project:
 *
 *   { "/path/to/project/.grndwrk": { "people": ["Person 1"], "for": { "n_k2m4ab-1f2e3d4c": "Person 1" } } }
 */
// The owner as WAITING_OWNER allows it. A gap's id may hold `-`; the key is always the last 8 hex digits.
const FILE = /^((?:n|p|pe)_[A-Za-z0-9_]{1,60}|gap_[A-Za-z0-9_-]{1,60})-([0-9a-f]{8})\.json$/

export function waitingFile(): string {
  // For tests, so they never touch the person's own names.
  if (process.env.GRNDWRK_WAITING_FILE) return process.env.GRNDWRK_WAITING_FILE
  return join(stateDir(), 'waiting.json')
}

interface Local {
  people: string[]
  for: Record<string, NonNullable<Waiting['for']>>
  /** Who typed an answer, by `<owner>/<run>`, when the map may not hold names (n_j9etd3). */
  by?: Record<string, string>
}
type LocalFile = Record<string, Local>

// Waiting marks and answer authors share the same local file.
let writes: Promise<unknown> = Promise.resolve()
function writeWaiting<T>(write: () => Promise<T>): Promise<T> {
  const run = writes.then(write)
  writes = run.catch(() => {})
  return run
}

function storedNames(names: string[]): Waiting['for'] {
  return names.length > 1 ? names : names[0]
}

function readNames(value: unknown): Waiting['for'] {
  const values = Array.isArray(value) ? value : [value]
  let names: string[] = []
  for (const raw of values) {
    const name = typeof raw === 'string' ? cleanName(raw) : ''
    if (name) names = addName(names, name)
  }
  return storedNames(names)
}

async function readLocalFile(file: string): Promise<LocalFile> {
  try {
    const data = JSON.parse(await fsp.readFile(file, 'utf8'))
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
    const out: LocalFile = {}
    for (const [key, v] of Object.entries(data as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue
      const { people, for: names, by } = v as Record<string, unknown>
      const typed = Object.entries(by && typeof by === 'object' ? by : {}).filter(([k, n]) => /^[A-Za-z0-9_-]{1,64}\/\d{9,13}-[a-z0-9]{2}$/.test(k) && byName(n)).map(([k, n]) => [k, byName(n)!])
      out[key] = {
        ...(typed.length ? { by: Object.fromEntries(typed) } : {}),
        people: Array.isArray(people) ? people.filter((p): p is string => typeof p === 'string').map(cleanName).filter(Boolean) : [],
        for: Object.fromEntries(Object.entries(names && typeof names === 'object' ? names : {}).flatMap(([key, value]) => {
          const names = readNames(value)
          return names ? [[key, names]] : []
        })),
      }
    }
    return out
  } catch {
    return {}
  }
}

async function readLocal(gwDir: string, file: string): Promise<Local> {
  return (await readLocalFile(file))[resolve(gwDir)] ?? { people: [], for: {} }
}

async function writeLocal(gwDir: string, file: string, local: Local): Promise<void> {
  const all = await readLocalFile(file)
  // Nothing to change, nothing written: a project that never named anyone leaves no trace here.
  const before = JSON.stringify(all[resolve(gwDir)] ?? { people: [], for: {} })
  if (before === JSON.stringify(local)) return
  if (local.by && !Object.keys(local.by).length) delete local.by
  if (!local.people.length && !Object.keys(local.for).length && !local.by) delete all[resolve(gwDir)]
  else all[resolve(gwDir)] = local
  await fsp.mkdir(join(file, '..'), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await fsp.writeFile(tmp, JSON.stringify(all, null, 2) + '\n', { mode: 0o600 })
  await fsp.rename(tmp, file)
}

const folder = (gwDir: string) => join(gwDir, 'waiting')

/** The marks in the map, as their files say. A file that cannot be read is left out. */
async function readMarks(gwDir: string): Promise<Waiting[]> {
  const files = (await readdir(folder(gwDir)).catch(() => [] as string[])).filter((f) => FILE.test(f)).sort()
  const out: Waiting[] = []
  for (const f of files) {
    try {
      const data = JSON.parse(await readFile(join(folder(gwDir), f), 'utf8'))
      if (!data || typeof data !== 'object') continue
      const on = FILE.exec(f)![1]
      const w: Waiting = { key: f.slice(0, -'.json'.length), on, question: String(data.question ?? ''), since: String(data.since ?? '') }
      const names = readNames(data.for)
      if (names) w.for = names
      if (data.reask === true) w.reask = true
      out.push(w)
    } catch {
      // Unreadable or removed while reading: left out.
    }
  }
  return out
}

async function writeMark(gwDir: string, w: Waiting): Promise<void> {
  const path = join(folder(gwDir), `${w.key}.json`)
  const text = JSON.stringify({ on: w.on, question: w.question, since: w.since, ...(w.for ? { for: w.for } : {}), ...(w.reask ? { reask: true } : {}) }, null, 2) + '\n'
  // Only when what it says changed.
  if ((await readFile(path, 'utf8').catch(() => '')) === text) return
  await mkdir(folder(gwDir), { recursive: true })
  const tmp = join(folder(gwDir), `.${w.key}.tmp`)
  await writeFile(tmp, text, 'utf8')
  await rename(tmp, path)
}

const projectPeople = (data: Record<string, unknown>) =>
  (Array.isArray(data.people) ? data.people : []).map((p) => cleanName(String(p ?? ''))).filter(Boolean)

const addName = (list: string[], name: string) => (list.some((p) => p.toLowerCase() === name.toLowerCase()) ? list : [...list, name])

export interface WaitingState {
  personal_info: PersonalInfo
  /** The names to pick from: the map's and this Mac's. */
  people: string[]
  items: Waiting[]
  /** Who typed answers, by `<owner>/<run>`: the names kept on this Mac (the map's own are on the entries). */
  by: Record<string, string>
}

/** Every question waiting for someone, with the name from the map or, failing that, from this Mac. */
export async function readWaiting(gwDir: string, file = waitingFile()): Promise<WaitingState> {
  const { data } = await readProject(gwDir)
  const local = await readLocal(gwDir, file)
  const items = (await readMarks(gwDir)).map((w) => (w.for || !local.for[w.key] ? w : { ...w, for: local.for[w.key] }))
  let people = projectPeople(data)
  for (const p of local.people) people = addName(people, p)
  for (const w of items) for (const name of waitingNames(w.for)) people = addName(people, name)
  return { personal_info: personalInfo(data), people, items, by: local.by ?? {} }
}

/**
 * Mark a question as waiting for someone (`for` a name), for an answer from
 * anyone (`for` empty or null), or no longer waiting (`clear`).
 */
export function setWaiting(gwDir: string, input: WaitingInput, file = waitingFile()): Promise<WaitingState> {
  return writeWaiting(() => updateWaiting(gwDir, input, file))
}

async function updateWaiting(
  gwDir: string,
  input: WaitingInput,
  file: string,
): Promise<WaitingState> {
  // The owner names the file: never anything that could leave the folder.
  if (!WAITING_OWNER.test(input.on)) throw new Error('A question waits on a thought, a screen, a persona or a gap')
  const key = waitingKey(input.on, input.question)
  const local = await readLocal(gwDir, file)
  const localNames = local.for[key]
  delete local.for[key]
  if (input.clear) {
    await rm(join(folder(gwDir), `${key}.json`), { force: true })
    if (localNames) await writeLocal(gwDir, file, local)
    return readWaiting(gwDir, file)
  }
  const { data } = await readProject(gwDir)
  const inMap = personalInfo(data) === 'yes'
  const before = (await readMarks(gwDir)).find((w) => w.key === key)
  const name = cleanName(input.person?.name ?? input.for ?? '')
  let names = name ? [name] : []
  if (input.person) {
    if (!name) throw new Error('Enter a name')
    if (!before && !input.person.selected) return readWaiting(gwDir, file)
    const current = waitingNames(before?.for ?? localNames)
    names = input.person.selected ? addName(current, name) : current.filter((p) => p.toLowerCase() !== name.toLowerCase())
  }
  const assigned = storedNames(names)
  await writeMark(gwDir, { key, on: input.on, question: questionLine(input.question).slice(0, 500), since: before?.since || today(), ...(assigned && inMap ? { for: assigned } : {}) })
  if (assigned && inMap) {
    const people = projectPeople(data)
    const next = names.reduce(addName, people)
    if (next.length !== people.length) await writeFields(gwDir, { people: next })
  } else if (assigned) {
    local.for[key] = assigned
    local.people = names.reduce(addName, local.people)
  }
  if ((assigned && !inMap) || localNames) await writeLocal(gwDir, file, local)
  return readWaiting(gwDir, file)
}

/**
 * Say whether the map may hold people's names. Names move with the answer:
 * on no, out of the map's files and project.md onto this Mac; on yes, from
 * this Mac into the map.
 */
export function setPersonalInfo(gwDir: string, value: 'yes' | 'no', file = waitingFile()): Promise<WaitingState> {
  return writeWaiting(() => movePersonalInfo(gwDir, value, file))
}

async function movePersonalInfo(gwDir: string, value: 'yes' | 'no', file: string): Promise<WaitingState> {
  const { data } = await readProject(gwDir)
  const local = await readLocal(gwDir, file)
  const marks = await readMarks(gwDir)
  if (value === 'no') {
    for (const w of marks) {
      if (!w.for) continue
      local.for[w.key] = w.for
      local.people = waitingNames(w.for).reduce(addName, local.people)
      const { for: _, ...rest } = w
      await writeMark(gwDir, rest)
    }
    for (const p of projectPeople(data)) local.people = addName(local.people, p)
    // Who typed answers: out of the entry files, onto this Mac.
    for (const e of await entriesWithBy(gwDir)) {
      local.by = { ...(local.by ?? {}), [`${e.owner}/${e.run}`]: e.by }
      await setEntryBy(gwDir, e.owner, e.run, null)
    }
    await writeFields(gwDir, { personal_info: 'no', people: '' })
    await writeLocal(gwDir, file, local)
  } else {
    let people = projectPeople(data)
    for (const w of marks) {
      const assigned = w.for ?? local.for[w.key]
      people = waitingNames(assigned).reduce(addName, people)
      if (!w.for && assigned) await writeMark(gwDir, { ...w, for: assigned })
    }
    for (const p of local.people) people = addName(people, p)
    // Who typed answers: from this Mac into the entry files.
    for (const [k, name] of Object.entries(local.by ?? {})) {
      const [owner, run] = k.split('/')
      await setEntryBy(gwDir, owner, run, name).catch(() => {})
    }
    await writeFields(gwDir, { personal_info: 'yes', ...(people.length ? { people: people } : {}) })
    await writeLocal(gwDir, file, { people: [], for: {} })
  }
  return readWaiting(gwDir, file)
}

/**
 * Questions marked "For a discussion" (n_j9etd3): they need a talk, not one
 * person's answer. One file each in `.grndwrk/discuss/`, named like a waiting
 * mark (`<owner>-<key>.json`, `{ on, question, since }`), never with a name,
 * and the question's entry is never rewritten. Answering the question takes
 * the mark away.
 */
const discussFolder = (gwDir: string) => join(gwDir, 'discuss')

export interface Discuss { key: string; on: string; question: string; since: string }

export async function readDiscuss(gwDir: string): Promise<Discuss[]> {
  const files = (await readdir(discussFolder(gwDir)).catch(() => [] as string[])).filter((f) => FILE.test(f)).sort()
  const out: Discuss[] = []
  for (const f of files) {
    try {
      const data = JSON.parse(await readFile(join(discussFolder(gwDir), f), 'utf8'))
      if (!data || typeof data !== 'object') continue
      out.push({ key: f.slice(0, -'.json'.length), on: FILE.exec(f)![1], question: String(data.question ?? ''), since: String(data.since ?? '') })
    } catch {
      // Unreadable or removed while reading: left out.
    }
  }
  return out
}

export async function setDiscuss(gwDir: string, input: { on: string; question: string; clear?: boolean }): Promise<Discuss[]> {
  const key = waitingKey(input.on, input.question)
  const path = join(discussFolder(gwDir), `${key}.json`)
  if (input.clear) {
    await rm(path, { force: true })
    return readDiscuss(gwDir)
  }
  const before = (await readDiscuss(gwDir)).find((d) => d.key === key)
  const text = JSON.stringify({ on: input.on, question: questionLine(input.question).slice(0, 500), since: before?.since || today() }, null, 2) + '\n'
  if ((await readFile(path, 'utf8').catch(() => '')) !== text) {
    await mkdir(discussFolder(gwDir), { recursive: true })
    const tmp = join(discussFolder(gwDir), `.${key}.tmp`)
    await writeFile(tmp, text, 'utf8')
    await rename(tmp, path)
  }
  return readDiscuss(gwDir)
}

/**
 * Say who typed an answer (n_j9etd3), or that no one is named (null): on the
 * entry's own file when the map may hold names, otherwise on this Mac only.
 */
export function setAnswerBy(gwDir: string, owner: string, run: string, by: string | null, file = waitingFile()): Promise<WaitingState> {
  return writeWaiting(() => updateAnswerBy(gwDir, owner, run, by, file))
}

async function updateAnswerBy(gwDir: string, owner: string, run: string, by: string | null, file: string): Promise<WaitingState> {
  const { data } = await readProject(gwDir)
  const name = by === null ? '' : (byName(cleanName(by)) ?? '')
  const local = await readLocal(gwDir, file)
  const key = `${owner}/${run}`
  const had = !!local.by?.[key]
  if (local.by) delete local.by[key]
  if (personalInfo(data) === 'yes') {
    await setEntryBy(gwDir, owner, run, name || null)
    if (name) {
      const people = projectPeople(data)
      const next = addName(people, name)
      if (next.length !== people.length) await writeFields(gwDir, { people: next })
    }
    if (had) await writeLocal(gwDir, file, local)
  } else {
    // Never in the map: make sure the file holds no name, then keep it here.
    await setEntryBy(gwDir, owner, run, null)
    if (name) {
      local.by = { ...(local.by ?? {}), [key]: name }
      local.people = addName(local.people, name)
    }
    if (name || had) await writeLocal(gwDir, file, local)
  }
  return readWaiting(gwDir, file)
}

/**
 * A question nobody understood in a meeting (n_izim2g): it stays open and
 * waits for the agent to ask it again in plainer words. The mark lives with
 * the waiting marks; a question asked again in other words no longer matches it.
 */
export async function setReask(gwDir: string, on: string, question: string): Promise<void> {
  return writeWaiting(async () => {
    const key = waitingKey(on, question)
    const before = (await readMarks(gwDir)).find((w) => w.key === key)
    await writeMark(gwDir, { key, on, question: questionLine(question).slice(0, 500), since: before?.since || today(), ...(before?.for ? { for: before.for } : {}), reask: true })
  })
}
