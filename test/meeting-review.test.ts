import { describe, expect, it } from 'vitest'
import { around, footerSummary, groupSections, leadLine, needsLook, outcomeOf, questionEnds, seconds, summaryLine } from '../ui/src/meeting-review.js'
import type { MeetingItem } from '../ui/src/api.js'

// Reviewing what a meeting produced (n_izim2g).
const item = (o: Partial<MeetingItem>): MeetingItem => ({ id: 'p0', kind: 'thought', title: 'T', text: '', quote: '', at: '', state: 'open', ...o })
const screens = (id: string) => ({ p_book01: 'Booking' })[id]

describe('the meeting review', () => {
  const items = [
    item({ id: 'p1', kind: 'comment', screen: 'p_book01' }),
    item({ id: 'p2', kind: 'answer', on: 'n_a', question: 'Which day?' }),
    item({ id: 'p3', kind: 'decision' }),
    item({ id: 'p4', kind: 'unclear', on: 'n_a', question: 'Which day?' }),
    item({ id: 'p5', kind: 'thought' }),
    item({ id: 'p6', kind: 'comment', screen: 'p_gone' }),
  ]

  it('reads as a document: what needs a look first, then questions, decisions, each screen, new thoughts', () => {
    const secs = groupSections(items, screens)
    expect(secs.map((x) => `${x.label}: ${x.items.map((i) => i.id).join(' ')}`)).toEqual([
      'Needs a look: p4',
      'Questions answered: p2',
      'Decisions: p3',
      'On Booking: p1',
      'New thoughts: p5 p6',
    ])
    expect(needsLook(item({ kind: 'note', on: 'n_a', question: 'Q?' }))).toBe(true)
    expect(needsLook(item({ kind: 'note', on: 'n_a' }))).toBe(false)
    expect(needsLook(item({ kind: 'thought', problem: 'failed' }))).toBe(true)
    expect(groupSections([item({ id: 'n1', kind: 'note', on: 'n_a' })], screens).map((x) => x.label)).toEqual(['Notes on thoughts'])
    expect(leadLine(items)).toBe('6 things from this meeting. 5 are ready to add. 1 needs a look.')
    expect(leadLine(items.slice(0, 1))).toBe('1 thing from this meeting. It is ready to add.')
  })

  it('says what each does, and what the person picked wins on a question', () => {
    expect(outcomeOf(items[0], undefined, screens)).toBe('comment')
    expect(outcomeOf(items[5], undefined, screens)).toBe('thought')
    expect(outcomeOf(items[1], 'unclear')).toBe('unclear')
    expect(outcomeOf(items[2], 'note')).toBe('decision')
    expect(questionEnds(['note', 'answer'])).toBe('Closes')
    expect(questionEnds(['note', 'unclear'])).toBe('Stays open, asked again')
    expect(questionEnds([])).toBe('Left as it is')
  })

  it('sums what adding does in plain words before anything is written', () => {
    expect(footerSummary([
      { item: items[1], outcome: 'answer' },
      { item: item({ id: 'x', kind: 'note', on: 'n_b', question: 'Who?' }), outcome: 'note' },
      { item: item({ id: 'y', kind: 'unclear', on: 'n_c', question: 'How?' }), outcome: 'unclear' },
      { item: items[2], outcome: 'decision' },
      { item: items[4], outcome: 'thought' },
    ])).toBe('1 question settles, 2 stay open, 1 to ask again, 1 decision, 1 new thought')
    expect(footerSummary([])).toBe('Nothing selected')
  })

  it('finds the transcript around a moment, and sums a meeting in one line', () => {
    const lines = [0, 5, 10, 15, 20, 25, 30].map((at) => ({ at, text: `at ${at}`, kind: 'said' as const }))
    expect(around(lines, seconds('00:16')).map((x) => `${x.line.at}${x.here ? '*' : ''}`)).toEqual(['10', '15*', '20'])
    expect(around(lines, null)).toEqual([])
    expect(seconds('1:02:03')).toBe(3723)
    expect(seconds('soon')).toBeNull()
    expect(summaryLine(items, screens)).toBe('6 things: 2 about questions, 1 decision, 1 comment on 1 screen, 2 thoughts')
  })
})
