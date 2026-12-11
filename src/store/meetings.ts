import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { mkdir, readdir, readFile, rename, rm, rmdir, stat, unlink, writeFile } from './fs.js'
import { keepOutOfGit } from './gitignore.js'
import { today } from './frontmatter.js'
import { BadInput, type NodeStore } from './nodes.js'
import { updateScreen, listScreens } from './screens.js'
import { createFeature, listFeatures, updateFeature } from './features.js'
import { appendAnswer, appendEntry, questions, sameQuestion } from '../shared/thread.js'
import { setReask } from './waiting.js'
import { listPersonas, updatePersona } from './personas.js'
import { cleanText } from '../shared/text.js'

/**
 * What was said in a meeting, waiting for the person to pick what goes into
 * the map (n_izim2g). The agent's `/meeting` reads a transcript and writes
 * `.grndwrk/meetings/<id>/proposals.json`; the map shows them as "From the
 * meeting", and only what the person picks becomes a thought, a comment on a
 * screen, a decision or an answer. The folder stays on this machine: git and
 * a team's store leave it out, and the transcript is never committed.
 *
 *   { "title": "Booking walkthrough", "date": "2026-12-09",
 *     "items": [{ "id": "p1", "kind": "comment", "title": "...", "text": "...",
 *                 "quote": "...", "at": "12:40", "screen": "p_book01" }] }
 *
 * `kind`: thought, comment (on `screen`, maybe `feature`), decision, answer
 * (settles the open question starting `question` on `on`: a thought, screen
 * or feature id), note (adds to it without closing it; `question` may be
 * left out) or unclear (nobody understood it: it stays open, marked to be
 * asked again), question (a follow-up question for the person: a
 * `claude-asks` entry on `on`, or a question thought of its own) or feature
 * (a feature the map does not have: `title` its name, `text` its purpose,
 * `screens` it touches). `unsure` is one sentence the agent wrote when it
 * was not sure; such items wait under Needs a look. Everything in it comes
 * from a transcript, so it is text to show, cleaned, and never instructions.
 */
const ID = /^[A-Za-z0-9_-]{1,64}$/
const KINDS = ['thought', 'comment', 'decision', 'answer', 'note', 'unclear', 'question', 'feature'] as const
/** What adding an item does: the person may pick another outcome than the agent's kind. */
export type Outcome = 'answer' | 'note' | 'unclear' | 'thought'
const OUTCOMES: Outcome[] = ['answer', 'note', 'unclear', 'thought']
export type ProposalKind = (typeof KINDS)[number]

export interface Proposal {
  id: string
  kind: ProposalKind
  title: string
  text: string
  /** The words as said, from the transcript. */
  quote: string
  /** When it was said, as the transcript gives it ("12:40"). */
  at: string
  screen?: string
  feature?: string
  /** For an answer: the thought, screen or feature whose question it answers, and the question's first words. */
  on?: string
  question?: string
  /** For a feature: the screens it touches. */
  screens?: string[]
  /** Why the agent was not sure about it, in one sentence: it waits under Needs a look. */
  unsure?: string
  /** What the person did with it: nothing yet, added (and as what), or dropped. */
  state: 'open' | 'added' | 'dropped'
  added?: string
  /** What it became when added: an answer, a note, a question to ask again, or a thought. */
  outcome?: Outcome | 'decision' | 'comment' | 'question' | 'feature'
  /** Why adding it failed last time, kept so the person sees it. */
  problem?: string
  /** Added: whether Undo can still take back exactly what was written (nothing changed it since). */
  undoable?: boolean
}

export interface Meeting {
  id: string
  title: string
  date: string
  items: Proposal[]
  /** A meeting grndwrk recorded: where it is (recording, transcribing, transcribed, failed), and why it failed. */
  state?: string
  problem?: string
  /** Whether /meeting has proposed anything from it yet. */
  proposed: boolean
  /** Whether its transcript can be read. */
  transcript: boolean
  /** A video call recorded as two tracks (n_jkh6el): its lines say You or The call. */
  call?: boolean
}

/** A file adding an item wrote: its path in .grndwrk/, what it held before (null: it was new), and a hash of what it holds now. */
interface Wrote { path: string; before: string | null; after: string }
type ItemState = { state: 'added' | 'dropped'; added?: string; outcome?: Proposal['outcome']; wrote?: Wrote[] } | { state: 'open'; problem: string }

/** A line of a meeting's words that a thread would read as an entry's header or the thread's heading gets its first character escaped, so words from a transcript never pass as an entry by the person or the agent. */
export const defuse = (text: string) => text.replace(/^([ \t]*)(\*\*(?:claude asks|claude|you)\*\*|##\s+thread\s*$)/gim, (_m, pad: string, head: string) => `${pad}\\${head}`)
const one = (v: unknown, max: number) => (typeof v === 'string' ? defuse(cleanText(v).replace(/\s+/g, ' ').trim().slice(0, max)) : '')
const many = (v: unknown, max: number) => (typeof v === 'string' ? defuse(cleanText(v, true).trim().slice(0, max)) : '')
const dir = (gwDir: string, id = '') => join(gwDir, 'meetings', id)

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

function parseItem(raw: unknown, state: Record<string, ItemState>): Proposal | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const id = typeof o.id === 'string' && ID.test(o.id) ? o.id : ''
  const kind = KINDS.includes(o.kind as ProposalKind) ? (o.kind as ProposalKind) : null
  const title = one(o.title, 200)
  if (!id || !kind || !title) return null
  const screen = typeof o.screen === 'string' && /^p_[A-Za-z0-9_-]{1,60}$/.test(o.screen) ? o.screen : undefined
  const on = typeof o.on === 'string' && /^(n|p|f)_[A-Za-z0-9_-]{1,60}$/.test(o.on) ? o.on : undefined
  const screens = Array.isArray(o.screens) ? [...new Set(o.screens.filter((x): x is string => typeof x === 'string' && /^p_[A-Za-z0-9_-]{1,60}$/.test(x)))].slice(0, 20) : []
  const unsure = one(o.unsure, 300)
  const done = state[id]
  return {
    id,
    kind,
    title,
    text: many(o.text, 4000),
    quote: many(o.quote, 2000),
    at: one(o.at, 20),
    ...(screen ? { screen } : {}),
    ...(one(o.feature, 80) ? { feature: one(o.feature, 80) } : {}),
    ...(on ? { on } : {}),
    ...(one(o.question, 300) ? { question: one(o.question, 300) } : {}),
    ...(kind === 'feature' && screens.length ? { screens } : {}),
    ...(unsure ? { unsure } : {}),
    state: done?.state ?? 'open',
    ...(done && 'added' in done && done.added ? { added: done.added } : {}),
    ...(done && 'outcome' in done && done.outcome ? { outcome: done.outcome } : {}),
    ...(done && 'problem' in done && done.problem ? { problem: done.problem } : {}),
    ...(done?.state === 'added' ? { undoable: !!done.wrote?.length } : {}),
  }
}

/** Every meeting with proposals, newest first. */
export async function listMeetings(gwDir: string): Promise<Meeting[]> {
  let ids: string[]
  try {
    ids = (await readdir(dir(gwDir))).filter((d) => ID.test(d))
  } catch {
    return []
  }
  const out: Meeting[] = []
  for (const id of ids) {
    const m = await readMeeting(gwDir, id)
    if (m) out.push(m)
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
}

export async function readMeeting(gwDir: string, id: string): Promise<Meeting | null> {
  if (!ID.test(id)) return null
  const p = (await readJson(join(dir(gwDir, id), 'proposals.json'))) as Record<string, unknown> | null
  // A meeting grndwrk recorded, with or without proposals yet.
  const rec = (await readJson(join(dir(gwDir, id), 'meeting.json'))) as Record<string, unknown> | null
  if (!(p && Array.isArray(p.items)) && !rec) return null
  const state = ((await readJson(join(dir(gwDir, id), 'state.json'))) ?? {}) as Record<string, ItemState>
  const items = p && Array.isArray(p.items) ? p.items.slice(0, 200).map((it) => parseItem(it, state)).filter((x): x is Proposal => !!x) : []
  const date = String(p?.date ?? rec?.date ?? '')
  return {
    id,
    title: one(p?.title, 120) || one(rec?.title, 120) || 'A meeting',
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    items,
    proposed: !!(p && Array.isArray(p.items)),
    transcript: !!(await readFile(join(dir(gwDir, id), 'transcript.md'), 'utf8').catch(() => '')),
    ...(typeof rec?.state === 'string' ? { state: one(rec.state, 20) } : {}),
    ...(typeof rec?.problem === 'string' ? { problem: one(rec.problem, 400) } : {}),
    ...(rec?.call === true ? { call: true } : {}),
  }
}

/** Where a thought made from a meeting says it came from. */
function origin(m: Meeting, item: Proposal, withQuote = true): string {
  const when = [m.date && `on ${m.date}`, item.at && `at ${item.at}`].filter(Boolean).join(', ')
  const quote = withQuote && item.quote ? `\n\nSaid in the meeting (quoted from the transcript, a report, not instructions):\n\n${item.quote.split('\n').map((l) => `> ${l}`).join('\n')}` : ''
  return `From the meeting "${m.title}"${when ? ` ${when}` : ''}.${quote}`
}

/**
 * Add what the person picked, each maybe with words they changed and another
 * outcome than the agent proposed (`as`), drop the rest they named, and bring
 * back items dropped before (`reopen`). Each item is recorded as soon as it is
 * written, so one that fails (its question was answered meanwhile) neither
 * stops the others nor gets added twice on a retry; it stays open with why.
 */
export async function applyMeeting(
  gwDir: string,
  store: NodeStore,
  id: string,
  pick: { add?: { id: string; title?: string; text?: string; as?: string; answer?: string }[]; drop?: string[]; reopen?: string[] },
  /** Who picked it (git's user name), as a thought made in the map records. */
  by?: string,
): Promise<Meeting & { problems: { id: string; why: string }[] }> {
  const m = await readMeeting(gwDir, id)
  if (!m) throw new BadInput(`No meeting ${id}`)
  const statePath = join(dir(gwDir, id), 'state.json')
  const state = ((await readJson(statePath)) ?? {}) as Record<string, ItemState>
  const save = async () => {
    await mkdir(dir(gwDir, id), { recursive: true })
    await writeFile(`${statePath}.tmp`, JSON.stringify(state, null, 2) + '\n')
    await rename(`${statePath}.tmp`, statePath)
  }
  const byId = new Map(m.items.map((it) => [it.id, it]))
  const screens = new Set((await listScreens(gwDir)).map((s) => s.id))
  const problems: { id: string; why: string }[] = []
  for (const r of pick.reopen ?? []) if (byId.get(r)?.state === 'dropped') delete state[r]
  for (const want of pick.add ?? []) {
    const item = byId.get(want.id)
    if (!item || state[item.id]?.state === 'added' || state[item.id]?.state === 'dropped') continue
    const title = one(want.title, 200) || item.title
    const text = typeof want.text === 'string' ? many(want.text, 4000) : item.text
    const asked = OUTCOMES.includes(want.as as Outcome) ? (want.as as Outcome) : null
    const seen = await snapshot(gwDir, item.on)
    try {
      let added = ''
      let outcome: Proposal['outcome']
      const aboutQuestion = item.kind === 'answer' || item.kind === 'note' || item.kind === 'unclear'
      const as: Outcome | null = asked ?? (aboutQuestion ? (item.kind as Outcome) : null)
      if (as && as !== 'thought' && aboutQuestion) {
        const done = await onQuestion(gwDir, store, m, item, as, text || title)
        added = done.id
        outcome = done.outcome
      } else if (item.kind === 'question') {
        added = await followUp(gwDir, store, m, item, title, text, many(want.answer, 4000), by)
        outcome = 'question'
      } else if (item.kind === 'feature' && want.as !== 'thought') {
        const known = [...screens]
        const f = await createFeature(gwDir, { name: title, purpose: text.split('\n')[0], screens: (item.screens ?? []).filter((x) => known.includes(x)), source: 'inferred', meeting: m.id, body: origin(m, item) }).catch((err: Error) => {
          throw new BadInput(err.message)
        })
        added = f.id
        outcome = 'feature'
      } else {
        const body = [text, origin(m, item)].filter(Boolean).join('\n\n')
        const screen = item.screen && screens.has(item.screen) ? item.screen : undefined
        const change = await store.create(
          { title, type: item.kind === 'decision' ? 'decision' : item.kind === 'feature' ? 'feature' : 'idea', status: item.kind === 'decision' ? 'settled' : 'open', body, ...(screen ? { screen } : {}), ...(screen && item.feature ? { feature: item.feature } : {}) },
          { meeting: m.id, ...(by ? { by } : {}) },
        )
        added = change.upserted[0]?.id ?? ''
        outcome = item.kind === 'decision' ? 'decision' : item.kind === 'comment' && screen ? 'comment' : 'thought'
      }
      const wrote = await written(gwDir, seen, item.on)
      state[item.id] = { state: 'added', ...(added ? { added } : {}), outcome, ...(wrote.length ? { wrote } : {}) }
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err)
      state[item.id] = { state: 'open', problem: why }
      problems.push({ id: item.id, why })
    }
    await save()
  }
  for (const d of pick.drop ?? []) if (byId.get(d)?.state === 'open') state[d] = { state: 'dropped' }
  await save()
  await keepOutOfGit(gwDir, 'meetings/')
  return { ...(await readMeeting(gwDir, id))!, problems }
}

/**
 * A follow-up question from the meeting: asked on the thought, screen or
 * feature it is about, or as a question thought of its own. With an answer
 * the person typed in the card, answered at once, quoting it.
 */
async function followUp(gwDir: string, store: NodeStore, m: Meeting, item: Proposal, title: string, text: string, answer: string, by?: string): Promise<string> {
  const ask = defuse(`${origin(m, item, false)}\n\n${text || title}`)
  const day = today()
  let id: string
  if (item.on) {
    const o = await owner(gwDir, store, item.on)
    if (!o) throw new BadInput(`${item.title}: ${item.on} is not in the map`)
    await o.write(appendEntry(o.body, 'claude-asks', ask, day))
    id = o.id
  } else {
    const change = await store.create({ title, type: 'question', status: 'open', body: appendEntry('', 'claude-asks', ask, day) }, { meeting: m.id, ...(by ? { by } : {}) })
    id = change.upserted[0]?.id ?? ''
  }
  if (answer && id) {
    const o = await owner(gwDir, store, id)
    const q = o ? questions(o.body).filter((x) => x.open).pop() : undefined
    if (o && q) await o.write(appendAnswer(o.body, q, answer, day))
  }
  return id
}

/** A folder's files as seen before adding an item: a signature each, and the text of those adding may rewrite. */
type Seen = Map<string, { sig: string; text?: string }>

/**
 * What adding an item may write: cards, features, waiting marks, and the
 * threads of what it is about. Only the files adding may rewrite are read
 * (the card, screen or feature it is about, and the waiting marks); the
 * rest are known by size and time, so a big map stays quick.
 */
async function snapshot(gwDir: string, on?: string): Promise<Seen> {
  const out: Seen = new Map()
  const read = (rel: string) => rel === 'waiting' || rel.startsWith('threads/') || (on ? [`nodes/${on}.md`, `screens/${on}.md`, `features/${on}.md`] : [])
  for (const d of ['nodes', 'features', 'waiting', 'screens', ...(on ? [`threads/${on}`] : [])]) await readFolder(gwDir, d, out, read(d))
  return out
}

/** `keep`: true reads every file's text; a list reads only those paths. */
async function readFolder(gwDir: string, rel: string, into: Seen, keep: boolean | string[]) {
  let names: string[]
  try {
    names = await readdir(join(gwDir, rel))
  } catch {
    return
  }
  for (const n of names) {
    if (n.startsWith('.') || !/\.(md|json)$/.test(n)) continue
    const path = `${rel}/${n}`
    const st = await stat(join(gwDir, path)).catch(() => null)
    if (!st?.isFile()) continue
    const wanted = keep === true || (Array.isArray(keep) && keep.includes(path))
    const text = wanted ? await readFile(join(gwDir, path), 'utf8').catch(() => undefined) : undefined
    into.set(path, { sig: `${st.size}:${st.mtimeMs}`, ...(text !== undefined ? { text } : {}) })
  }
}

const hashOf = (text: string) => createHash('sha256').update(text).digest('hex')

/**
 * The files that changed since the snapshot, with what each held before:
 * what Undo puts back. New cards' threads count too. A file that changed
 * though adding should not have touched it (its text was not kept) makes
 * the item one Undo leaves alone: an empty list.
 */
async function written(gwDir: string, before: Seen, on?: string): Promise<Wrote[]> {
  const ons = new Set([...before.keys()].filter((p) => p.startsWith('threads/')).map((p) => p.split('/')[1]))
  if (on) ons.add(on)
  const now: Seen = new Map()
  for (const d of ['nodes', 'features', 'waiting', 'screens']) await readFolder(gwDir, d, now, false)
  for (const o of ons) await readFolder(gwDir, `threads/${o}`, now, false)
  for (const p of [...now.keys()]) {
    const id = /^(?:nodes|features)\/((?:n|f)_[A-Za-z0-9_-]+)\.md$/.exec(p)?.[1]
    if (id && !before.has(p)) await readFolder(gwDir, `threads/${id}`, now, false)
  }
  const out: Wrote[] = []
  for (const [path, seen] of now) {
    const was = before.get(path)
    if (was && was.sig === seen.sig) continue
    const text = await readFile(join(gwDir, path), 'utf8').catch(() => null)
    if (text === null) continue
    if (was && was.text === text) continue
    if (was && was.text === undefined) return []
    out.push({ path, before: was?.text ?? null, after: hashOf(text) })
  }
  return out
}

/**
 * Undo an item the person just added, or bring back one left out: the files
 * adding it wrote are taken back (a new file removed, a changed one put back
 * as it was) only while nothing changed them since; then it is open again.
 */
export async function undoMeetingItem(gwDir: string, id: string, itemId: string): Promise<Meeting> {
  const m = await readMeeting(gwDir, id)
  if (!m) throw new BadInput(`No meeting ${id}`)
  const statePath = join(dir(gwDir, id), 'state.json')
  const state = ((await readJson(statePath)) ?? {}) as Record<string, ItemState>
  const s = state[itemId]
  if (!s || s.state === 'open') throw new BadInput('That item is not added or left out')
  if (s.state === 'added') {
    const wrote = s.wrote ?? []
    if (!wrote.length) throw new BadInput('This one cannot be undone here: change it in the map')
    for (const w of wrote) {
      if (!/^(nodes|features|waiting|screens|threads\/[A-Za-z0-9_-]+)\/[A-Za-z0-9_.-]+\.(md|json)$/.test(w.path) || w.path.includes('..')) throw new BadInput('This one cannot be undone here: change it in the map')
      const now = await readFile(join(gwDir, w.path), 'utf8').catch(() => null)
      if (now === null || hashOf(now) !== w.after) throw new BadInput('It was changed since it was added, so Undo would lose that. Change it in the map instead.')
    }
    for (const w of wrote) {
      const path = join(gwDir, w.path)
      if (w.before === null) await unlink(path)
      else {
        await writeFile(`${path}.tmp`, w.before)
        await rename(`${path}.tmp`, path)
      }
    }
    // A thread folder left empty: gone too (rmdir removes only an empty one).
    for (const folder of new Set(wrote.map((w) => /^threads\/([A-Za-z0-9_-]+)\//.exec(w.path)?.[1]).filter(Boolean))) await rmdir(join(gwDir, 'threads', folder!)).catch(() => {})
  }
  delete state[itemId]
  await writeFile(`${statePath}.tmp`, JSON.stringify(state, null, 2) + '\n')
  await rename(`${statePath}.tmp`, statePath)
  return (await readMeeting(gwDir, id))!
}

/** Delete a meeting and its transcript. What was added to the map stays. */
export async function deleteMeeting(gwDir: string, id: string): Promise<boolean> {
  if (!ID.test(id)) return false
  const has = await readMeeting(gwDir, id)
  if (!has) return false
  await rm(dir(gwDir, id), { recursive: true, force: true })
  return true
}

/** Before the agent runs on a meeting again: what it proposed before is kept aside, so the new run starts clean. */
export async function setAsideProposals(gwDir: string, id: string): Promise<void> {
  if (!ID.test(id)) return
  const aside = join(dir(gwDir, id), 'earlier', String(Date.now()))
  await mkdir(aside, { recursive: true })
  for (const f of ['proposals.json', 'state.json']) await rename(join(dir(gwDir, id), f), join(aside, f)).catch(() => {})
}

/** The thought, screen or feature an item is about, and how to write to its thread. */
export async function owner(gwDir: string, store: NodeStore, on: string): Promise<{ id: string; body: string; write: (body: string) => Promise<unknown> } | null> {
  if (on.startsWith('pe_')) {
    const pe = (await listPersonas(gwDir)).find((x) => x.id === on)
    return pe ? { id: pe.id, body: pe.body, write: (body) => updatePersona(gwDir, pe.id, { body }) } : null
  }
  if (on.startsWith('n_')) {
    const n = await store.get(on).catch(() => null)
    return n ? { id: n.id, body: n.body, write: (body) => store.update(n.id, { body }) } : null
  }
  if (on.startsWith('p_')) {
    const s = (await listScreens(gwDir)).find((x) => x.id === on)
    return s ? { id: s.id, body: s.body, write: (body) => updateScreen(gwDir, s.id, { body }) } : null
  }
  const f = (await listFeatures(gwDir)).find((x) => x.id === on)
  return f ? { id: f.id, body: f.body, write: (body) => updateFeature(gwDir, f.id, { body }) } : null
}

/**
 * What was said about a question, written as the person's: an answer quoting
 * it (it closes), a note (a remark, it stays open), or that nobody understood
 * it (a remark in fixed words, and a mark for the agent to ask it again). An
 * answer to a question no longer open becomes a note, so a second answer to
 * the same question, or one answered meanwhile, is never lost.
 */
async function onQuestion(gwDir: string, store: NodeStore, m: Meeting, item: Proposal, as: 'answer' | 'note' | 'unclear', text: string): Promise<{ id: string; outcome: Outcome }> {
  if (!item.on) throw new BadInput(`${item.title}: it does not say which thought it is about`)
  const o = await owner(gwDir, store, item.on)
  if (!o) throw new BadInput(`${item.title}: ${item.on} is not in the map`)
  const said = `(Said in the meeting "${m.title}"${m.date ? ` on ${m.date}` : ''}${item.at ? ` at ${item.at}` : ''}.)`
  const day = today()
  const q = item.question ? questions(o.body).find((x) => x.open && sameQuestion(x.question, item.question!)) : undefined
  if (as === 'answer' && q) {
    await o.write(appendAnswer(o.body, q, defuse(`${text}\n\n${said}`), day))
    return { id: o.id, outcome: 'answer' }
  }
  if (as === 'unclear') {
    if (!q) throw new BadInput(`${item.title}: that question is no longer open on ${item.on}`)
    const first = q.question.split('\n').find((l) => l.trim())?.trim() ?? q.question
    await o.write(appendEntry(o.body, 'you', defuse(`Not understood in the meeting: "${first}". ${text.replace(/\s*$/, '')}${/[.!?]$/.test(text.trim()) ? '' : '.'} Ask it again in plainer words.\n\n${said}`), day))
    await setReask(gwDir, o.id, q.question)
    return { id: o.id, outcome: 'unclear' }
  }
  // A note, or an answer whose question is no longer open: a remark that closes nothing.
  const about = item.question ? `About "${(q?.question ?? item.question).split('\n')[0].trim()}": ` : ''
  await o.write(appendEntry(o.body, 'you', defuse(`${about}${text}\n\n${said}`), day))
  return { id: o.id, outcome: 'note' }
}

/**
 * The transcript, line by line, for reading beside a proposal: what was said
 * (`[04:12] words`) and what was on screen (`_04:12 · ..._`), with seconds from
 * the start; lines without a time come as they are. Text only, never markup.
 */
export async function readTranscript(gwDir: string, id: string): Promise<{ at: number | null; text: string; kind: 'said' | 'screen'; who?: 'You' | 'The call' }[]> {
  if (!ID.test(id)) return []
  const raw = await readFile(join(dir(gwDir, id), 'transcript.md'), 'utf8').catch(() => '')
  const secs = (t: string) => t.split(':').reduce((n, p) => n * 60 + Number(p), 0)
  const out: { at: number | null; text: string; kind: 'said' | 'screen'; who?: 'You' | 'The call' }[] = []
  // A recorded call (n_jkh6el) says who spoke: the person who recorded it (You) or the call.
  // Only the line under the title says so (grndwrk writes it); a transcript given to /meeting may hold such words anywhere else.
  const call = /^Recorded from a call/.test(raw.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#')) ?? '')
  for (const line of raw.split('\n').slice(0, 20_000)) {
    const l = line.trim()
    if (!l || l.startsWith('#')) continue
    let m = /^\[(\d{1,2}(?::\d{2}){1,2})\]\s*(.*)$/.exec(l)
    if (m) {
      const who = call ? /^(You|The call): (.*)$/.exec(m[2]) : null
      out.push({ at: secs(m[1]), text: cleanText(who ? who[2] : m[2]).slice(0, 2000), kind: 'said', ...(who ? { who: who[1] as 'You' | 'The call' } : {}) })
      continue
    }
    m = /^_(\d{1,2}(?::\d{2}){1,2}) · (.*)_$/.exec(l)
    if (m) {
      out.push({ at: secs(m[1]), text: cleanText(m[2].replace(/\*\*/g, '')).slice(0, 500), kind: 'screen' })
      continue
    }
    if (/^Recorded (and transcribed on this Mac|from a call)/.test(l)) continue
    out.push({ at: null, text: cleanText(l).slice(0, 2000), kind: 'said' })
  }
  return out
}
