/**
 * Reviewing what a meeting produced (n_izim2g): the proposals grouped by what
 * they touch, what each will do to the map, the sum before adding, and the
 * transcript around a quote. Pure, so it is tested without a page.
 */
import type { MeetingItem, MeetingOutcome, TranscriptLine } from './api'

export type Outcome = MeetingOutcome | 'decision' | 'comment'

/** What adding an item does, unless the person picked another outcome. */
export function outcomeOf(item: Pick<MeetingItem, 'kind' | 'screen'>, chosen?: MeetingOutcome, screenTitle?: (id: string) => string | undefined): Outcome {
  if (chosen && (isAboutQuestion(item) || chosen === 'thought')) return chosen
  if (item.kind === 'answer' || item.kind === 'note' || item.kind === 'unclear') return item.kind
  if (item.kind === 'decision') return 'decision'
  // A comment on a screen the map no longer has is added as a thought, as the server does.
  if (item.kind === 'comment' && item.screen && (!screenTitle || screenTitle(item.screen))) return 'comment'
  return 'thought'
}

export function isAboutQuestion(item: Pick<MeetingItem, 'kind'>): boolean {
  return item.kind === 'answer' || item.kind === 'note' || item.kind === 'unclear'
}

export const OUTCOME_WORD: Record<Outcome, string> = {
  answer: 'Settles it',
  note: 'Adds a note',
  unclear: 'Ask again',
  thought: 'New thought',
  decision: 'Decision',
  comment: 'Comment',
}

/** What each choice for a question does, in one line, for the menu on the item. */
export const OUTCOME_HELP: { key: MeetingOutcome; word: string; help: string; icon: string }[] = [
  { key: 'answer', word: 'Settles it', help: 'The question closes with this answer.', icon: 'i-check-mark' },
  { key: 'note', word: 'Adds a note', help: 'The question stays open, with this added.', icon: 'i-chat' },
  { key: 'unclear', word: 'Ask again', help: 'Your agent asks it again, in plainer words.', icon: 'i-arrow-path' },
]

/** An item that asks for the person's eye: the agent was unsure (not understood, a half answer) or adding it failed. */
export function needsLook(item: MeetingItem): boolean {
  return !!item.problem || item.kind === 'unclear' || (item.kind === 'note' && !!item.question)
}

export interface Section {
  key: string
  label: string
  items: MeetingItem[]
}

/**
 * The meeting as a document: what needs a look first, then the questions it
 * answered, decisions, what was said about each screen, notes on thoughts,
 * and new thoughts. Each item once, in meeting order inside its section.
 */
export function groupSections(items: MeetingItem[], screenTitle: (id: string) => string | undefined): Section[] {
  const out: Section[] = []
  const left = [...items]
  const take = (key: string, label: string, test: (i: MeetingItem) => boolean) => {
    const list = left.filter(test)
    if (!list.length) return
    for (const i of list) left.splice(left.indexOf(i), 1)
    out.push({ key, label, items: list })
  }
  take('look', 'Needs a look', needsLook)
  take('questions', 'Questions answered', (i) => isAboutQuestion(i) && !!i.question && !!i.on)
  take('decisions', 'Decisions', (i) => i.kind === 'decision')
  for (const s of [...new Set(left.filter((i) => i.screen && screenTitle(i.screen)).map((i) => i.screen!))]) take(`screen:${s}`, `On ${screenTitle(s)}`, (i) => i.screen === s)
  take('notes', 'Notes on thoughts', (i) => isAboutQuestion(i) && !!i.on)
  take('thoughts', 'New thoughts', () => true)
  return out
}

/** The line that opens the review: how much, and how much wants a look. */
export function leadLine(items: MeetingItem[]): string {
  const look = items.filter(needsLook).length
  const n = items.length
  if (!n) return 'Nothing left from this meeting.'
  const things = `${n} ${n === 1 ? 'thing' : 'things'} from this meeting.`
  if (!look) return `${things} ${n === 1 ? 'It is' : 'All are'} ready to add.`
  return `${things} ${n - look} ${n - look === 1 ? 'is' : 'are'} ready to add. ${look} ${look === 1 ? 'needs' : 'need'} a look.`
}

export type Row =
  | { kind: 'group'; key: string; label: string; count: number; ids: string[] }
  | { kind: 'question'; key: string; label: string; on: string; ids: string[] }
  | { kind: 'item'; key: string; item: MeetingItem }

/**
 * The list, one line each: questions first (each question a sub-header with
 * its items), then decisions, then each screen, then new thoughts.
 */
export function groupRows(items: MeetingItem[], screenTitle: (id: string) => string | undefined): Row[] {
  const rows: Row[] = []
  const questionItems = items.filter((i) => isAboutQuestion(i) && i.on)
  const decisions = items.filter((i) => i.kind === 'decision')
  const onScreens = items.filter((i) => !isAboutQuestion(i) && i.kind !== 'decision' && i.screen && screenTitle(i.screen))
  const rest = items.filter((i) => !questionItems.includes(i) && !decisions.includes(i) && !onScreens.includes(i))
  const group = (key: string, label: string, list: MeetingItem[]) => rows.push({ kind: 'group', key, label, count: list.length, ids: list.map((i) => i.id) })
  if (questionItems.length) {
    group('g:questions', 'About open questions', questionItems)
    const byQuestion = new Map<string, MeetingItem[]>()
    for (const i of questionItems) {
      const k = `${i.on}|${(i.question ?? '').toLowerCase()}`
      byQuestion.set(k, [...(byQuestion.get(k) ?? []), i])
    }
    for (const [k, list] of byQuestion) {
      rows.push({ kind: 'question', key: `q:${k}`, label: list[0].question || `About ${list[0].on}`, on: list[0].on!, ids: list.map((i) => i.id) })
      for (const i of list) rows.push({ kind: 'item', key: i.id, item: i })
    }
  }
  if (decisions.length) {
    group('g:decisions', 'Decisions', decisions)
    for (const i of decisions) rows.push({ kind: 'item', key: i.id, item: i })
  }
  const screens = [...new Set(onScreens.map((i) => i.screen!))]
  for (const s of screens) {
    const list = onScreens.filter((i) => i.screen === s)
    group(`g:screen:${s}`, `On ${screenTitle(s)}`, list)
    for (const i of list) rows.push({ kind: 'item', key: i.id, item: i })
  }
  if (rest.length) {
    group('g:thoughts', 'New thoughts', rest)
    for (const i of rest) rows.push({ kind: 'item', key: i.id, item: i })
  }
  return rows
}

/** What a question ends up as, from the ticked items about it and their outcomes. */
export function questionEnds(outcomes: Outcome[]): string {
  if (!outcomes.length) return 'Left as it is'
  if (outcomes.includes('answer')) return 'Closes'
  if (outcomes.includes('unclear')) return 'Stays open, asked again'
  return 'Stays open'
}

/** What adding does, in plain words, before anything is written. */
export function footerSummary(picked: { item: MeetingItem; outcome: Outcome }[]): string {
  if (!picked.length) return 'Nothing selected'
  const key = (p: { item: MeetingItem }) => `${p.item.on}|${p.item.question}`
  const closes = new Set(picked.filter((p) => p.outcome === 'answer').map(key))
  const touched = new Set(picked.filter((p) => isAboutQuestion(p.item) && p.item.question && p.outcome !== 'thought').map(key))
  const open = [...touched].filter((k) => !closes.has(k)).length
  const again = new Set(picked.filter((p) => p.outcome === 'unclear').map(key)).size
  const count = (o: Outcome) => picked.filter((p) => p.outcome === o).length
  const n = (c: number, one: string, many: string) => `${c} ${c === 1 ? one : many}`
  const notesOnThoughts = picked.filter((p) => p.outcome === 'note' && !p.item.question).length
  return [
    closes.size && `${n(closes.size, 'question settles', 'questions settle')}`,
    open && `${open} ${open === 1 ? 'stays' : 'stay'} open`,
    again && `${again} to ask again`,
    count('decision') && n(count('decision'), 'decision', 'decisions'),
    count('comment') && n(count('comment'), 'comment', 'comments'),
    notesOnThoughts && n(notesOnThoughts, 'note', 'notes'),
    count('thought') && n(count('thought'), 'new thought', 'new thoughts'),
  ].filter(Boolean).join(', ')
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

/** The meeting in one line, for its card in the Inbox. */
export function summaryLine(items: MeetingItem[], screenTitle: (id: string) => string | undefined): string {
  const count = (f: (i: MeetingItem) => boolean) => items.filter(f).length
  const questions = count((i) => isAboutQuestion(i))
  const decisions = count((i) => i.kind === 'decision')
  const comments = items.filter((i) => i.kind === 'comment' && i.screen && screenTitle(i.screen))
  const screens = new Set(comments.map((i) => i.screen)).size
  const thoughts = items.length - questions - decisions - comments.length
  const n = (c: number, one: string, many: string) => `${c} ${c === 1 ? one : many}`
  const parts = [
    questions && n(questions, 'about a question', 'about questions'),
    decisions && n(decisions, 'decision', 'decisions'),
    comments.length && `${n(comments.length, 'comment', 'comments')} on ${n(screens, 'screen', 'screens')}`,
    thoughts && n(thoughts, 'thought', 'thoughts'),
  ].filter(Boolean)
  return `${n(items.length, 'thing', 'things')}: ${parts.join(', ')}`
}
