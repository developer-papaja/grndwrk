// Going through questions together (n_j9etd3): the words for a set of questions, and what
// stepping past one means. Pure, so test/together.test.ts checks them without a page.

export type TogetherMark = 'answered' | 'talked' | 'skipped'

/** In front of the group this long while this tab records: talked about, not skipped. */
export const TALKED_MS = 10_000

/**
 * How long the question was in front while this tab recorded: from when it came
 * in front, or from when the recording started if that was later.
 */
export function recordedFor(since: number, recSince: number, now: number): number {
  if (!recSince) return 0
  return Math.max(0, now - Math.max(since, recSince))
}

/**
 * Stepping past a question without an answer: talked about when it was in front
 * of a recording for ten seconds or more, otherwise skipped. An answer stays,
 * and so does a question marked talked about before.
 */
export function passMark(prev: TogetherMark | undefined, recordedMs: number): TogetherMark {
  if (prev === 'answered' || prev === 'talked') return prev
  return recordedMs >= TALKED_MS ? 'talked' : 'skipped'
}

/** The end's one line: only the parts that are not zero, "3 answered, 2 talked about." */
export function endLine(c: { answered: number; talked: number; skipped: number }): string {
  const parts = [c.answered ? `${c.answered} answered` : '', c.talked ? `${c.talked} talked about` : '', c.skipped ? `${c.skipped} skipped` : ''].filter(Boolean)
  return parts.length ? `${parts.join(', ')}.` : ''
}

/** Which questions a meeting would go through: those marked for a discussion, one person's, those waiting for anyone, or all. */
export interface TogetherSet {
  kind: 'discuss' | 'person' | 'general' | 'all'
  count: number
  person?: string
  /** Questions waiting for the agent to ask again, left out. */
  reask?: number
}

export interface SetWords {
  /** The chip in the Inbox's header, empty when the set is every question. */
  chip: string
  /** The microphone's label, and its title (with the key and what was left out). */
  mic: string
  micTitle: string
  /** The microphone while this tab records already: it goes straight in. */
  micRecording: string
  /** Go through, without recording. */
  go: string
  goTitle: string
  /** A filter pill's or a Waiting for… row's microphone. */
  pill: string
  /** The rail's Start a meeting panel: the checkbox. */
  rail: string
  /** What the meeting is about, filled in. */
  title: string
}

const questions = (n: number) => (n === 1 ? '1 question' : `${n} questions`)

export function setWords(s: TogetherSet): SetWords {
  const n = s.count
  const these = n === 1 ? 'this question' : `these ${n} questions`
  const left = s.reask ? ` (${s.reask} waiting to be asked again ${s.reask === 1 ? 'is' : 'are'} left out)` : ''
  const whose =
    s.kind === 'person' ? `${s.person}'s ${questions(n)}`
    : s.kind === 'general' ? `the ${questions(n)} waiting for an answer`
    : s.kind === 'discuss' ? `the ${questions(n)} for a discussion`
    : `the ${questions(n)} in the Inbox`
  const chip =
    s.kind === 'person' ? `${n} for ${s.person}`
    : s.kind === 'general' ? `${n} waiting for an answer`
    : s.kind === 'discuss' ? `${n} for a discussion`
    : ''
  const title =
    s.kind === 'person' ? `Questions for ${s.person}`
    : s.kind === 'general' ? 'Questions waiting for an answer'
    : s.kind === 'discuss' ? `${questions(n)} for a discussion`
    : `${questions(n)} from the Inbox`
  if (!n) {
    const none = 'No questions to go through'
    return { chip, mic: none, micTitle: none, micRecording: none, go: none, goTitle: none, pill: none, rail: none, title }
  }
  return {
    chip,
    mic: `Start a meeting on ${these}`,
    micTitle: `Start a meeting on ${these} (M)${left}`,
    micRecording: `Go through ${these} in the meeting that is recording`,
    go: `Go through ${these}, without recording`,
    goTitle: `Go through ${these}, without recording (G)${left}`,
    pill: `Start a meeting on ${whose}`,
    rail: `Go through ${whose}`,
    title,
  }
}

/** A name taken away from At the keyboard; letter case does not make two names. */
export function withoutName(list: string[], name: string): string[] {
  const k = name.toLowerCase()
  return list.filter((x) => x.toLowerCase() !== k)
}

/** The answer as the group gave it, without the line that says it was given together. */
export function answerWords(text: string): string {
  return text.replace(/\n*\(Answered together, in a discussion\.\)\s*$/, '').trim()
}
