import { feedbackState, holdsTestRound, isFeedback, testEntryIndex } from './feedback.js'
import { splitBody } from './thread.js'
import type { GNode, Story } from './types.js'

/**
 * One set of statuses for everything on the map, so one filter shows what is
 * left and hides what is finished, whatever kind it is:
 *
 *   Open          a comment nobody proposed a fix for, a story not started, an open thought
 *   In progress   a fix proposed, a story partly met
 *   Ready to test a fix built, waiting for the person to test it
 *   Done          a comment fixed, a story done, a thought settled
 *   Not now       a thought parked, a story set aside
 *
 * A guiding principle is none of these: it never closes, and the map shows it
 * under Principles in the left panel instead (`isPrinciple`).
 *
 * The files keep their own words (incoming, partial, settled...); this is
 * only how the map reads them.
 */
export type Progress = 'open' | 'in-progress' | 'ready' | 'done' | 'later'
export const PROGRESS: Progress[] = ['open', 'in-progress', 'ready', 'done', 'later']
export const PROGRESS_WORDS: Record<Progress, string> = {
  open: 'Open',
  'in-progress': 'In progress',
  ready: 'Ready to test',
  done: 'Done',
  later: 'Not now',
}

/** A thought that never closes but steers everything: listed in the left panel, never on the board, and counted nowhere. */
export function isPrinciple(n: GNode): boolean {
  return n.status === 'principle'
}

export function progressOfNode(n: GNode): Progress {
  if (n.status === 'parked') return 'later'
  // Never on the board, so no filter shows it; as settled as a thought gets.
  if (isPrinciple(n)) return 'done'
  if (isFeedback(n)) {
    const st = feedbackState(n)
    return st === 'fixed' ? 'done' : st === 'ready' ? 'ready' : st === 'proposed' ? 'in-progress' : 'open'
  }
  if (n.status === 'settled') return 'done'
  // Any thought the agent built something for waits for the person to test it, like a comment's fix,
  // until the person tested that round: then it is in progress until the agent builds the next part.
  // A hand-over written as a question (n_d4yjtm) is still work to test, even when the agent forgot `built:`.
  if (!n.extra?.built) return disguisedHandOver(n.body) ? 'ready' : 'open'
  return roundTested(n.body) ? 'in-progress' : 'ready'
}

/** The steps to test now sit in a question, not in a plain agent entry: a hand-over in disguise. */
export function disguisedHandOver(body: string): boolean {
  const entries = splitBody(body).entries
  const at = testEntryIndex(entries)
  return at >= 0 && entries[at].who === 'claude-asks'
}

/**
 * Whether the latest round to test was tested already: the person's "Tested ..."
 * entry comes after the agent's last entry with To test steps (a thought built in
 * steps, tested one step at a time, stays open with nothing left to test).
 */
export function roundTested(body: string): boolean {
  const entries = splitBody(body).entries
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]
    if (e.who === 'you' && /^\s*Tested\b/.test(e.text)) return true
    if (holdsTestRound(e)) return false
  }
  return false
}

export function progressOfStory(s: Story): Progress {
  if (s.later) return 'later'
  return s.status === 'done' ? 'done' : s.status === 'partial' ? 'in-progress' : 'open'
}

/**
 * What the status filter shows: '' everything not finished (open, in progress,
 * ready to test), one status, or 'all'. Only the new comments through the relay
 * is a filter of its own next to it (`newOnly` in the map), not a status.
 */
export type ProgressFilter = '' | Progress | 'all'

export function showsProgress(filter: ProgressFilter, p: Progress): boolean {
  if (filter === 'all') return true
  if (filter === '') return p !== 'done' && p !== 'later'
  return p === filter
}
