/**
 * A meeting in the Inbox (n_izim2g): what the agent proposed from a
 * transcript, as Inbox items in sections, each added or left out on its own.
 * What it was unsure about comes first, under Needs a look. Pure, so it is
 * tested without a page.
 */
import type { MeetingItem, MeetingOutcome, TranscriptLine } from './api'

export type Outcome = MeetingOutcome | 'decision' | 'comment' | 'question'

export function isAboutQuestion(item: Pick<MeetingItem, 'kind'>): boolean {
  return item.kind === 'answer' || item.kind === 'note' || item.kind === 'unclear'
}

/** What adding an item does, unless the person picked another outcome. */
export function outcomeOf(item: Pick<MeetingItem, 'kind' | 'screen'>, chosen?: MeetingOutcome, screenTitle?: (id: string) => string | undefined): Outcome {
  if (item.kind === 'feature') return chosen === 'thought' ? 'thought' : 'feature'
  if (item.kind === 'question') return 'question'
  if (chosen && (isAboutQuestion(item) || chosen === 'thought') && chosen !== 'feature') return chosen
  if (isAboutQuestion(item)) return item.kind as Outcome
  if (item.kind === 'decision') return 'decision'
  // A comment on a screen the map no longer has is added as a thought, as the server does.
  if (item.kind === 'comment' && item.screen && (!screenTitle || screenTitle(item.screen))) return 'comment'
  return 'thought'
}

/** The three outcomes of an item about a question, with what each does in one line. */
export const OUTCOME_HELP: { key: MeetingOutcome; word: string; help: string }[] = [
  { key: 'answer', word: 'Settles it', help: 'The question closes with this answer.' },
  { key: 'note', word: 'Adds a note', help: 'The question stays open, with this added.' },
  { key: 'unclear', word: 'Ask again', help: 'Your agent asks it again, in plainer words.' },
]
/** A feature's two outcomes. */
export const FEATURE_HELP: { key: MeetingOutcome; word: string; help: string }[] = [
  { key: 'feature', word: 'New feature', help: 'A feature of its own, marked as a guess until you confirm it.' },
  { key: 'thought', word: 'A thought instead', help: 'A feature thought on the map, to think about first.' },
]

/** An item that asks for the person's eye: the agent was unsure, a question was half answered or not understood, or adding it failed. */
export function needsLook(item: MeetingItem): boolean {
  return !!item.problem || !!item.unsure || item.kind === 'unclear' || (item.kind === 'note' && !!item.question)
}

/** Why it needs a look, in one line; `failed` shows it in rose. */
export function lookReason(item: MeetingItem): { text: string; failed: boolean } | null {
  if (item.problem) return { text: `Could not be added: ${item.problem.replace(/[.!?]+$/, '')}.`, failed: true }
  if (item.unsure) return { text: item.unsure, failed: false }
  if (item.kind === 'unclear') return { text: 'Nobody answered this in a way your agent understood.', failed: false }
  if (item.kind === 'note' && item.question) return { text: 'Only part of the question was answered.', failed: false }
  return null
}

export interface Section {
  key: string
  label: string
  items: MeetingItem[]
  /** Whether its items show as cards (Needs a look) or one line each. */
  cards: boolean
}

/**
 * The sections of a meeting group, in a fixed order: Needs a look, answers to
 * open questions, decisions, follow-up questions, new features, each screen
 * talked about, and new thoughts. Each item once, in meeting order; a section
 * with nothing in it is left out.
 */
export function groupSections(items: MeetingItem[], screenTitle: (id: string) => string | undefined): Section[] {
  const out: Section[] = []
  const left = [...items]
  const take = (key: string, label: string, test: (i: MeetingItem) => boolean, cards = false) => {
    const list = left.filter(test)
    if (!list.length) return
    for (const i of list) left.splice(left.indexOf(i), 1)
    out.push({ key, label, items: list, cards })
  }
  take('look', 'Needs a look', needsLook, true)
  take('answers', 'Answers to open questions', (i) => isAboutQuestion(i) && !!i.on && !!i.question)
  take('decisions', 'Decisions', (i) => i.kind === 'decision')
  take('questions', 'Follow-up questions', (i) => i.kind === 'question')
  take('features', 'New features', (i) => i.kind === 'feature')
  for (const s of [...new Set(left.filter((i) => i.kind === 'comment' && i.screen && screenTitle(i.screen)).map((i) => i.screen!))]) take(`screen:${s}`, `On ${screenTitle(s)}`, (i) => i.kind === 'comment' && i.screen === s)
  take('thoughts', 'New thoughts', () => true)
  return out
}

const quoted = (s: string) => `“${s.split('\n')[0].trim()}”`

/** What adding an item does, in a few words, for its row. */
export function addsLine(item: MeetingItem, outcome: Outcome, title: (id: string) => string | undefined): string {
  const q = item.question ? quoted(item.question) : item.on ? quoted(title(item.on) ?? item.on) : ''
  switch (outcome) {
    case 'answer':
      return `Settles ${q}`
    case 'note':
      return q ? `Adds a note to ${q}` : 'Adds a note'
    case 'unclear':
      return `Asks ${q} again`
    case 'decision':
      return 'Decision'
    case 'question':
      return 'Asks you'
    case 'feature': {
      const on = (item.screens ?? []).map((s) => title(s)).filter(Boolean)
      return on.length ? `New feature on ${on.join(', ')}` : 'New feature'
    }
    case 'comment':
      return `Comment on ${item.screen ? (title(item.screen) ?? item.screen) : 'a screen'}`
    default:
      return 'New thought'
  }
}

/** What the card's Add button says. */
export function addLabel(outcome: Outcome, answered = false): string {
  switch (outcome) {
    case 'answer':
      return 'Add and settle'
    case 'note':
      return 'Add as a note'
    case 'unclear':
      return 'Ask again'
    case 'decision':
      return 'Add decision'
    case 'question':
      return answered ? 'Add with your answer' : 'Add to the Inbox'
    case 'feature':
      return 'Add feature'
    case 'comment':
      return 'Add comment'
    default:
      return 'Add thought'
  }
}

/** The kind's tag on a card, and its icon in a row. */
export const KIND_TAG: Record<MeetingItem['kind'], string> = {
  answer: 'Answer',
  note: 'Answer',
  unclear: 'Answer',
  decision: 'Decision',
  question: 'Follow-up question',
  feature: 'New feature',
  comment: 'Comment',
  thought: 'Thought',
}
export const KIND_ICON: Record<MeetingItem['kind'], string> = {
  answer: 'i-m-check-circle',
  note: 'i-m-check-circle',
  unclear: 'i-m-check-circle',
  decision: 'i-m-flag',
  question: 'i-m-question',
  feature: 'i-m-squares',
  comment: 'i-chat',
  thought: 'i-m-bulb',
}

/** The group header's count: "14 left", or "3 need a look · 11 ready". */
export function countLine(open: MeetingItem[]): { look: string; rest: string } {
  const look = open.filter(needsLook).length
  if (!look) return { look: '', rest: `${open.length} left` }
  const ready = open.length - look
  return { look: `${look} ${look === 1 ? 'needs' : 'need'} a look`, rest: ready ? ` · ${ready} ready` : '' }
}

/** When every item is settled: what came of it, and what the agent takes up next. */
export function doneLines(items: MeetingItem[]): { line: string; next: string } {
  const added = items.filter((i) => i.state === 'added')
  const left = items.filter((i) => i.state === 'dropped').length
  const by = (o: string) => added.filter((i) => i.outcome === o).length
  const n = (c: number, one: string, many: string) => `${c} ${c === 1 ? one : many}`
  const parts = [
    by('answer') && n(by('answer'), 'answer to take up', 'answers to take up'),
    by('unclear') && n(by('unclear'), 'question to ask again', 'questions to ask again'),
    by('note') && n(by('note'), 'note', 'notes'),
    by('feature') && n(by('feature'), 'feature to look at', 'features to look at'),
  ].filter(Boolean)
  return {
    line: `${added.length} added${left ? `, ${left} left out` : ''}.`,
    next: parts.length ? `Your agent reads this the next time a command runs: ${parts.join(', ')}.` : 'Nothing for your agent to take up.',
  }
}

/** "04:12" (or 1:02:03) as seconds; null when it is no time. */
export function seconds(at: string | undefined): number | null {
  if (!at || !/^\d{1,2}(:\d{2}){1,2}$/.test(at.trim())) return null
  return at.trim().split(':').reduce((n, p) => n * 60 + Number(p), 0)
}

/** The transcript lines around a moment: the line said then, with `n` before and after it. */
export function around(lines: TranscriptLine[], at: number | null, n = 1): { line: TranscriptLine; here: boolean }[] {
  if (at === null || !lines.length) return []
  const said = lines.filter((l) => l.kind === 'said' && l.at !== null)
  if (!said.length) return []
  let here = said.findIndex((l) => (l.at as number) > at) - 1
  if (here < 0) here = (said[0].at as number) > at ? 0 : said.length - 1
  return said.slice(Math.max(0, here - n), here + n + 1).map((line) => ({ line, here: line === said[here] }))
}

/** A clock for a run that is going: 1:12. */
export function runClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
