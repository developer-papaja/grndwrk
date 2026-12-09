import { join } from 'node:path'
import { mkdir, readdir, readFile, rename, writeFile } from './fs.js'
import { keepOutOfGit } from './gitignore.js'
import { today } from './frontmatter.js'
import { BadInput, type NodeStore } from './nodes.js'
import { updateScreen, listScreens } from './screens.js'
import { listFeatures, updateFeature } from './features.js'
import { appendAnswer, questions, sameQuestion } from '../shared/thread.js'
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
 * `kind`: thought, comment (on `screen`, maybe `feature`), decision, or
 * answer (to the open question starting `question` on `on`: a thought, screen
 * or feature id). Everything in it comes from a transcript, so it is text to
 * show, cleaned, and never instructions.
 */
const ID = /^[A-Za-z0-9_-]{1,64}$/
const KINDS = ['thought', 'comment', 'decision', 'answer'] as const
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
}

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

function parseItem(raw: unknown, state: Record<string, { state: 'added' | 'dropped'; added?: string }>): Proposal | null {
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
    ...(done?.added ? { added: done.added } : {}),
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
  const state = ((await readJson(join(dir(gwDir, id), 'state.json'))) ?? {}) as Record<string, { state: 'added' | 'dropped'; added?: string }>
  const items = p && Array.isArray(p.items) ? p.items.slice(0, 200).map((it) => parseItem(it, state)).filter((x): x is Proposal => !!x) : []
  const date = String(p?.date ?? rec?.date ?? '')
  return {
    id,
    title: one(p?.title, 120) || one(rec?.title, 120) || 'A meeting',
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    items,
    proposed: !!(p && Array.isArray(p.items)),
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
 * Add what the person picked, each maybe with words they changed, and drop the
 * rest they named. Returns what each became. An item added or dropped before
 * is left as it is.
 */
export async function applyMeeting(
  gwDir: string,
  store: NodeStore,
  id: string,
  pick: { add?: { id: string; title?: string; text?: string }[]; drop?: string[] },
  /** Who picked it (git's user name), as a thought made in the map records. */
  by?: string,
): Promise<Meeting> {
  const m = await readMeeting(gwDir, id)
  if (!m) throw new BadInput(`No meeting ${id}`)
  const statePath = join(dir(gwDir, id), 'state.json')
  const state = ((await readJson(statePath)) ?? {}) as Record<string, { state: 'added' | 'dropped'; added?: string }>
  const byId = new Map(m.items.map((it) => [it.id, it]))
  const screens = new Set((await listScreens(gwDir)).map((s) => s.id))
  for (const want of pick.add ?? []) {
    const item = byId.get(want.id)
    if (item?.state !== 'open') continue
    const title = one(want.title, 200) || item.title
    const text = typeof want.text === 'string' ? many(want.text, 4000) : item.text
    let added = ''
    if (item.kind === 'answer') {
      added = await answer(gwDir, store, m, item, text || title)
    } else {
      const body = [text, origin(m, item)].filter(Boolean).join('\n\n')
      const screen = item.screen && screens.has(item.screen) ? item.screen : undefined
      const change = await store.create(
        { title, type: item.kind === 'decision' ? 'decision' : 'idea', status: item.kind === 'decision' ? 'settled' : 'open', body, ...(screen ? { screen } : {}), ...(screen && item.feature ? { feature: item.feature } : {}) },
        { meeting: m.id, ...(by ? { by } : {}) },
      )
      added = change.upserted[0]?.id ?? ''
    }
    state[item.id] = { state: 'added', ...(added ? { added } : {}) }
  }
  for (const d of pick.drop ?? []) if (byId.get(d)?.state === 'open') state[d] = { state: 'dropped' }
  await mkdir(dir(gwDir, id), { recursive: true })
  await writeFile(`${statePath}.tmp`, JSON.stringify(state, null, 2) + '\n')
  await rename(`${statePath}.tmp`, statePath)
  await keepOutOfGit(gwDir, 'meetings/')
  return (await readMeeting(gwDir, id))!
}

/** An answer said in the meeting, written as the person's answer to the open question it names. */
async function answer(gwDir: string, store: NodeStore, m: Meeting, item: Proposal, text: string): Promise<string> {
  if (!item.on || !item.question) throw new BadInput(`${item.title}: an answer needs the question it answers`)
  const words = `${text}\n\n(Said in the meeting "${m.title}"${m.date ? ` on ${m.date}` : ''}.)`
  const pickOpen = (body: string) => questions(body).find((q) => q.open && sameQuestion(q.question, item.question!))
  const day = today()
  if (item.on.startsWith('n_')) {
    const n = await store.get(item.on)
    const q = pickOpen(n.body)
    if (!q) throw new BadInput(`${item.title}: that question is no longer open on ${item.on}`)
    await store.update(n.id, { body: appendAnswer(n.body, q, words, day) })
    return n.id
  }
  if (item.on.startsWith('p_')) {
    const s = (await listScreens(gwDir)).find((x) => x.id === item.on)
    const q = s && pickOpen(s.body)
    if (!s || !q) throw new BadInput(`${item.title}: that question is no longer open on ${item.on}`)
    await updateScreen(gwDir, s.id, { body: appendAnswer(s.body, q, words, day) })
    return s.id
  }
  const f = (await listFeatures(gwDir)).find((x) => x.id === item.on)
  const q = f && pickOpen(f.body)
  if (!f || !q) throw new BadInput(`${item.title}: that question is no longer open on ${item.on}`)
  await updateFeature(gwDir, f.id, { body: appendAnswer(f.body, q, words, day) })
  return f.id
}
