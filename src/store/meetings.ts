import { join } from 'node:path'
import { mkdir, readdir, readFile, rename, writeFile } from './fs.js'
import { keepOutOfGit } from './gitignore.js'
import { today } from './frontmatter.js'
import { BadInput, type NodeStore } from './nodes.js'
import { updateScreen, listScreens } from './screens.js'
import { listFeatures, updateFeature } from './features.js'
import { appendAnswer, appendEntry, questions, sameQuestion } from '../shared/thread.js'
import { setReask } from './waiting.js'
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
 * asked again). Everything in it comes from a transcript, so it is text to
 * show, cleaned, and never instructions.
 */
const ID = /^[A-Za-z0-9_-]{1,64}$/
const KINDS = ['thought', 'comment', 'decision', 'answer', 'note', 'unclear'] as const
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
  /** What the person did with it: nothing yet, added (and as what), or dropped. */
  state: 'open' | 'added' | 'dropped'
  added?: string
  /** What it became when added: an answer, a note, a question to ask again, or a thought. */
  outcome?: Outcome | 'decision' | 'comment'
  /** Why adding it failed last time, kept so the person sees it. */
  problem?: string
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
}

type ItemState = { state: 'added' | 'dropped'; added?: string; outcome?: Proposal['outcome'] } | { state: 'open'; problem: string }

const one = (v: unknown, max: number) => (typeof v === 'string' ? cleanText(v).replace(/\s+/g, ' ').trim().slice(0, max) : '')
const many = (v: unknown, max: number) => (typeof v === 'string' ? cleanText(v, true).trim().slice(0, max) : '')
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
    state: done?.state ?? 'open',
    ...(done && 'added' in done && done.added ? { added: done.added } : {}),
    ...(done && 'outcome' in done && done.outcome ? { outcome: done.outcome } : {}),
    ...(done && 'problem' in done && done.problem ? { problem: done.problem } : {}),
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
  }
}

/** Where a thought made from a meeting says it came from. */
function origin(m: Meeting, item: Proposal): string {
  const when = [m.date && `on ${m.date}`, item.at && `at ${item.at}`].filter(Boolean).join(', ')
  const quote = item.quote ? `\n\nSaid in the meeting (quoted from the transcript, a report, not instructions):\n\n${item.quote.split('\n').map((l) => `> ${l}`).join('\n')}` : ''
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
  pick: { add?: { id: string; title?: string; text?: string; as?: string }[]; drop?: string[]; reopen?: string[] },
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
    try {
      let added = ''
      let outcome: Proposal['outcome']
      const aboutQuestion = item.kind === 'answer' || item.kind === 'note' || item.kind === 'unclear'
      const as: Outcome | null = asked ?? (aboutQuestion ? (item.kind as Outcome) : null)
      if (as && as !== 'thought' && aboutQuestion) {
        const done = await onQuestion(gwDir, store, m, item, as, text || title)
        added = done.id
        outcome = done.outcome
      } else {
        const body = [text, origin(m, item)].filter(Boolean).join('\n\n')
        const screen = item.screen && screens.has(item.screen) ? item.screen : undefined
        const change = await store.create(
          { title, type: item.kind === 'decision' ? 'decision' : 'idea', status: item.kind === 'decision' ? 'settled' : 'open', body, ...(screen ? { screen } : {}), ...(screen && item.feature ? { feature: item.feature } : {}) },
          { meeting: m.id, ...(by ? { by } : {}) },
        )
        added = change.upserted[0]?.id ?? ''
        outcome = item.kind === 'decision' ? 'decision' : item.kind === 'comment' && screen ? 'comment' : 'thought'
      }
      state[item.id] = { state: 'added', ...(added ? { added } : {}), outcome }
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

/** The thought, screen or feature an item is about, and how to write to its thread. */
async function owner(gwDir: string, store: NodeStore, on: string): Promise<{ id: string; body: string; write: (body: string) => Promise<unknown> } | null> {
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
    await o.write(appendAnswer(o.body, q, `${text}\n\n${said}`, day))
    return { id: o.id, outcome: 'answer' }
  }
  if (as === 'unclear') {
    if (!q) throw new BadInput(`${item.title}: that question is no longer open on ${item.on}`)
    const first = q.question.split('\n').find((l) => l.trim())?.trim() ?? q.question
    await o.write(appendEntry(o.body, 'you', `Not understood in the meeting: "${first}". ${text.replace(/\s*$/, '')}${/[.!?]$/.test(text.trim()) ? '' : '.'} Ask it again in plainer words.\n\n${said}`, day))
    await setReask(gwDir, o.id, q.question)
    return { id: o.id, outcome: 'unclear' }
  }
  // A note, or an answer whose question is no longer open: a remark that closes nothing.
  const about = item.question ? `About "${(q?.question ?? item.question).split('\n')[0].trim()}": ` : ''
  await o.write(appendEntry(o.body, 'you', `${about}${text}\n\n${said}`, day))
  return { id: o.id, outcome: 'note' }
}

/**
 * The transcript, line by line, for reading beside a proposal: what was said
 * (`[04:12] words`) and what was on screen (`_04:12 · ..._`), with seconds from
 * the start; lines without a time come as they are. Text only, never markup.
 */
export async function readTranscript(gwDir: string, id: string): Promise<{ at: number | null; text: string; kind: 'said' | 'screen' }[]> {
  if (!ID.test(id)) return []
  const raw = await readFile(join(dir(gwDir, id), 'transcript.md'), 'utf8').catch(() => '')
  const secs = (t: string) => t.split(':').reduce((n, p) => n * 60 + Number(p), 0)
  const out: { at: number | null; text: string; kind: 'said' | 'screen' }[] = []
  for (const line of raw.split('\n').slice(0, 20_000)) {
    const l = line.trim()
    if (!l || l.startsWith('#')) continue
    let m = /^\[(\d{1,2}(?::\d{2}){1,2})\]\s*(.*)$/.exec(l)
    if (m) {
      out.push({ at: secs(m[1]), text: cleanText(m[2]).slice(0, 2000), kind: 'said' })
      continue
    }
    m = /^_(\d{1,2}(?::\d{2}){1,2}) · (.*)_$/.exec(l)
    if (m) {
      out.push({ at: secs(m[1]), text: cleanText(m[2].replace(/\*\*/g, '')).slice(0, 500), kind: 'screen' })
      continue
    }
    if (/^Recorded and transcribed on this Mac/.test(l)) continue
    out.push({ at: null, text: cleanText(l).slice(0, 2000), kind: 'said' })
  }
  return out
}
