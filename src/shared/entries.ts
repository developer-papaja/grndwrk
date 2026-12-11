/**
 * What each kind of thread entry does, in one table (n_d4yjtm). The map reads
 * threads by it (`questionsIn` in thread.ts), `grndwrk check` checks them by
 * it, and the rules agents read get it written out from it (`entryTable`,
 * filled into the shared paragraphs by src/rules.ts), so the three never say
 * different things.
 *
 * Two rules once disagreed (hand built work over in a plain agent entry; a
 * plain agent entry closes every question before it), and an agent dressed
 * the steps up as a question instead of saying so. Now a hand-over and a
 * "Rules do not fit:" entry close nothing, and saying so has a kind of its own.
 */

export type EntryWho = 'you' | 'claude' | 'claude-asks'

export type EntryKind = 'asks' | 'answer' | 'remark' | 'hands-over' | 'rules-do-not-fit' | 'moves-on'

export interface EntryKindRule {
  kind: EntryKind
  who: EntryWho
  /** What the kind is called in the rules. */
  name: string
  /** How an agent writes it, and how it is told apart. */
  written: string
  /** What it does to the questions open before it. */
  closes: 'none' | 'quoted' | 'all'
  /** The rest of what it does, in the rules' words. */
  does: string
}

/** In the order they are told apart: the first that fits an entry is its kind. */
export const ENTRY_KINDS: EntryKindRule[] = [
  { kind: 'asks', who: 'claude-asks', name: 'A question', written: '`who: claude-asks`. Each question ends in "?", with its own `Options:` list when there are natural answers.', closes: 'none', does: 'Open until the person answers it. The map shows it in the Inbox.' },
  { kind: 'answer', who: 'you', name: 'An answer', written: '`who: you`, its first line quoting the question (`> Which screen is this about?`).', closes: 'quoted', does: 'Only that one question: quote its first line as it is written.' },
  { kind: 'remark', who: 'you', name: 'A remark', written: '`who: you`, without a quote.', closes: 'none', does: 'Answers nothing (one dated before 2026-11-06 answered every question before it, and still reads that way).' },
  { kind: 'hands-over', who: 'claude', name: 'Work to test', written: '`who: claude` with a `To test:` list, or a `Checked:` list.', closes: 'none', does: 'Shows the work under Ready to test. Never write it as a question: one written so is still read as work to test, and `grndwrk check` names it.' },
  { kind: 'rules-do-not-fit', who: 'claude', name: 'Rules do not fit', written: '`who: claude`, its first line starting "Rules do not fit:" and naming the two rules.', closes: 'none', does: 'Says two rules ask for different things here. The map lists it in Status, to report to grndwrk.' },
  { kind: 'moves-on', who: 'claude', name: 'Anything else from you', written: '`who: claude`, none of the above.', closes: 'all', does: 'Write one after open questions only when they are really settled; to add context while they are open, put it in the question or in another `claude-asks`.' },
]

/** An entry that hands work over to be tested: it has `To test:` steps, or marks steps checked. */
export function handsOverTest(text: string): boolean {
  return /^\s*(?:\*\*)?(?:To test|Checked)(?:\*\*)?:\s*$/im.test(text)
}

/** An entry that says two rules ask for different things: its first line starts "Rules do not fit:". */
export function rulesDoNotFit(text: string): boolean {
  const first = text.split('\n').find((l) => l.trim()) ?? ''
  return /^\s*(?:\*\*)?Rules do not fit(?::\*\*|\*\*:|:)/i.test(first)
}

const quotes = (text: string) => /^\s*>/.test(text.split('\n').find((l) => l.trim()) ?? '')

/** Which kind an entry is, by the table. */
export function entryKind(who: EntryWho, text: string): EntryKind {
  // Steps to test written as a question are read as what they are, work to test, so the work shows under Ready to test and no unreadable question waits (`grndwrk check` names it).
  if (who === 'claude-asks') return handsOverTest(text) ? 'hands-over' : 'asks'
  if (who === 'you') return quotes(text) ? 'answer' : 'remark'
  if (handsOverTest(text)) return 'hands-over'
  if (rulesDoNotFit(text)) return 'rules-do-not-fit'
  return 'moves-on'
}

export function ruleOf(kind: EntryKind): EntryKindRule {
  return ENTRY_KINDS.find((k) => k.kind === kind)!
}

const CLOSES: Record<EntryKindRule['closes'], string> = {
  none: 'Nothing',
  quoted: 'The question it quotes',
  all: 'Every question open before it',
}

/** The table as the rules give it to agents: written from ENTRY_KINDS, never by hand. */
export function entryTable(): string {
  const row = (k: EntryKindRule) => `| ${k.name} | ${k.written} | ${CLOSES[k.closes]} | ${k.does} |`
  return ['| Entry | How you write it | What it closes | What else it does |', '| --- | --- | --- | --- |', ...ENTRY_KINDS.map(row)].join('\n')
}
