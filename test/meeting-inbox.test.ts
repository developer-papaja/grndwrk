import { describe, expect, it } from 'vitest'
import { addLabel, addsLine, around, countLine, doneLines, groupSections, lookReason, needsLook, outcomeOf, runClock, seconds } from '../ui/src/meeting-inbox.js'
import type { MeetingItem } from '../ui/src/api.js'

// A meeting in the Inbox (n_izim2g): each proposal added or left out on its own, the unsure ones first.
const item = (o: Partial<MeetingItem>): MeetingItem => ({ id: 'p0', kind: 'thought', title: 'T', text: '', quote: '', at: '', state: 'open', ...o })
const titles = (id: string) => ({ p_book01: 'Appointments', p_cal01: 'Booking', n_a: 'Accounts' })[id]

describe('a meeting group in the Inbox', () => {
  const items = [
    item({ id: 'p1', kind: 'comment', screen: 'p_book01' }),
    item({ id: 'p2', kind: 'answer', on: 'n_a', question: 'Which day?' }),
    item({ id: 'p3', kind: 'decision' }),
    item({ id: 'p4', kind: 'unclear', on: 'n_a', question: 'Which day?' }),
    item({ id: 'p5', kind: 'thought' }),
    item({ id: 'p6', kind: 'comment', screen: 'p_gone' }),
    item({ id: 'p7', kind: 'question', on: 'n_a' }),
    item({ id: 'p8', kind: 'feature', screens: ['p_book01', 'p_cal01'] }),
    item({ id: 'p9', kind: 'decision', unsure: 'Two people said different things.' }),
  ]

  it('has its sections in a fixed order: needs a look, answers, decisions, follow-up questions, features, each screen, new thoughts', () => {
    const secs = groupSections(items, titles)
    expect(secs.map((x) => `${x.label}${x.cards ? ' (cards)' : ''}: ${x.items.map((i) => i.id).join(' ')}`)).toEqual([
      'Needs a look (cards): p4 p9',
      'Answers to open questions: p2',
      'Decisions: p3',
      'Follow-up questions: p7',
      'New features: p8',
      'On Appointments: p1',
      'New thoughts: p5 p6',
    ])
  })

  it('says why an item needs a look: failed, unsure, not understood, half answered', () => {
    expect(lookReason(item({ problem: 'n_x is not in the map' }))).toEqual({ text: 'Could not be added: n_x is not in the map.', failed: true })
    expect(lookReason(item({ unsure: 'Two people said different things.' }))).toEqual({ text: 'Two people said different things.', failed: false })
    expect(lookReason(item({ kind: 'unclear', on: 'n_a', question: 'Q?' }))?.text).toBe('Nobody answered this in a way your agent understood.')
    expect(lookReason(item({ kind: 'note', on: 'n_a', question: 'Q?' }))?.text).toBe('Only part of the question was answered.')
    expect(needsLook(item({ kind: 'note', on: 'n_a' }))).toBe(false)
    expect(lookReason(item({ kind: 'thought' }))).toBeNull()
  })

  it('says what adding does, on the row and on the Add button', () => {
    expect(addsLine(items[1], 'answer', titles)).toBe('Settles “Which day?”')
    expect(addsLine(items[3], 'unclear', titles)).toBe('Asks “Which day?” again')
    expect(addsLine(items[6], 'question', titles)).toBe('Asks you')
    expect(addsLine(items[7], 'feature', titles)).toBe('New feature on Appointments, Booking')
    expect(addsLine(items[0], 'comment', titles)).toBe('Comment on Appointments')
    expect(addsLine(items[2], 'decision', titles)).toBe('Decision')
    expect(addLabel('answer')).toBe('Add and settle')
    expect(addLabel('note')).toBe('Add as a note')
    expect(addLabel('question')).toBe('Add to the Inbox')
    expect(addLabel('question', true)).toBe('Add with your answer')
    expect(addLabel('feature')).toBe('Add feature')
  })

  it('picks the outcome: the person wins on a question and a feature, never on the rest', () => {
    expect(outcomeOf(items[0], undefined, titles)).toBe('comment')
    expect(outcomeOf(items[5], undefined, titles)).toBe('thought')
    expect(outcomeOf(items[1], 'unclear')).toBe('unclear')
    expect(outcomeOf(items[2], 'note')).toBe('decision')
    expect(outcomeOf(items[7])).toBe('feature')
    expect(outcomeOf(items[7], 'thought')).toBe('thought')
    expect(outcomeOf(items[6], 'thought')).toBe('question')
  })

  it('counts what is left, and sums a settled meeting', () => {
    expect(countLine(items)).toEqual({ look: '2 need a look', rest: ' · 7 ready' })
    expect(countLine(items.slice(0, 1))).toEqual({ look: '', rest: '1 left' })
    expect(countLine([items[3]])).toEqual({ look: '1 needs a look', rest: '' })
    const settled = [item({ state: 'added', outcome: 'answer' }), item({ state: 'added', outcome: 'unclear' }), item({ state: 'added', outcome: 'thought' }), item({ state: 'dropped' })]
    expect(doneLines(settled)).toEqual({ line: '3 added, 1 left out.', next: 'Your agent reads this the next time a command runs: 1 answer to take up, 1 question to ask again.' })
  })

  it('finds the transcript around a moment, and keeps a run clock', () => {
    const lines = [0, 5, 10, 15, 20, 25, 30].map((at) => ({ at, text: `at ${at}`, kind: 'said' as const }))
    expect(around(lines, seconds('00:16')).map((x) => `${x.line.at}${x.here ? '*' : ''}`)).toEqual(['10', '15*', '20'])
    expect(around(lines, null)).toEqual([])
    expect(seconds('1:02:03')).toBe(3723)
    expect(seconds('soon')).toBeNull()
    expect(runClock(72_400)).toBe('1:12')
  })
})
