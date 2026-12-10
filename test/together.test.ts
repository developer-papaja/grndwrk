import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addLog, startMeeting, transcriptText } from '../src/server/meeting.js'
import { answerWords, endLine, passMark, recordedFor, setWords, TALKED_MS, withoutName } from '../ui/src/together'

describe('going through questions together (n_j9etd3)', () => {
  it('counts only the time a question was in front of this tab recording', () => {
    expect(recordedFor(1000, 0, 50_000)).toBe(0)
    expect(recordedFor(1000, 500, 12_000)).toBe(11_000)
    // Recording started after the question came in front: counted from the start.
    expect(recordedFor(1000, 8000, 12_000)).toBe(4000)
    expect(recordedFor(9000, 8000, 5000)).toBe(0)
  })

  it('marks a question stepped past: talked about after ten seconds recorded, else skipped; an answer stays', () => {
    expect(passMark(undefined, TALKED_MS)).toBe('talked')
    expect(passMark(undefined, TALKED_MS - 1)).toBe('skipped')
    expect(passMark(undefined, 0)).toBe('skipped')
    expect(passMark('skipped', 15_000)).toBe('talked')
    expect(passMark('talked', 0)).toBe('talked')
    expect(passMark('answered', 30_000)).toBe('answered')
  })

  it('says how it went at the end, only the parts that are not zero', () => {
    expect(endLine({ answered: 3, talked: 2, skipped: 0 })).toBe('3 answered, 2 talked about.')
    expect(endLine({ answered: 3, talked: 0, skipped: 2 })).toBe('3 answered, 2 skipped.')
    expect(endLine({ answered: 0, talked: 1, skipped: 1 })).toBe('1 talked about, 1 skipped.')
    expect(endLine({ answered: 0, talked: 0, skipped: 0 })).toBe('')
  })

  it('names the set and its count on every microphone and Go through', () => {
    const d = setWords({ kind: 'discuss', count: 5, reask: 2 })
    expect(d.chip).toBe('5 for a discussion')
    expect(d.mic).toBe('Start a meeting on these 5 questions')
    expect(d.micTitle).toBe('Start a meeting on these 5 questions (M) (2 waiting to be asked again are left out)')
    expect(d.go).toBe('Go through these 5 questions, without recording')
    expect(d.goTitle).toBe('Go through these 5 questions, without recording (G) (2 waiting to be asked again are left out)')
    expect(d.micRecording).toBe('Go through these 5 questions in the meeting that is recording')
    expect(d.title).toBe('5 questions for a discussion')
    expect(d.rail).toBe('Go through the 5 questions for a discussion')
    const p = setWords({ kind: 'person', person: 'Person 1', count: 4 })
    expect(p.chip).toBe('4 for Person 1')
    expect(p.pill).toBe("Start a meeting on Person 1's 4 questions")
    expect(p.title).toBe('Questions for Person 1')
    expect(p.micTitle).toBe('Start a meeting on these 4 questions (M)')
    const all = setWords({ kind: 'all', count: 1 })
    expect(all.chip).toBe('')
    expect(all.mic).toBe('Start a meeting on this question')
    expect(setWords({ kind: 'general', count: 2 }).chip).toBe('2 waiting for an answer')
    const none = setWords({ kind: 'all', count: 0 })
    expect(none.mic).toBe('No questions to go through')
    expect(none.goTitle).toBe('No questions to go through')
  })

  it('takes a name away whatever its case, and shows an answer without its together line', () => {
    expect(withoutName(['Person 1', 'Person 2', 'Person 3'], 'person 2')).toEqual(['Person 1', 'Person 3'])
    expect(answerWords('Two, a week and a day before\n\n(Answered together, in a discussion.)')).toBe('Two, a week and a day before')
    expect(answerWords('One')).toBe('One')
  })

  it('logs what became of a question in the meeting, only in its three words, and says it in the transcript', async () => {
    const gw = join(await mkdtemp(join(tmpdir(), 'gw-together-')), '.grndwrk')
    await mkdir(gw)
    try {
      const m = await startMeeting(gw, 'Reminders')
      const n = await addLog(gw, m.id, [
        { at: m.started + 12_000, kind: 'outcome', id: 'n_k2p9aa', title: 'Reminders the day before', text: 'talked', where: 'abc123' },
        { at: m.started + 13_000, kind: 'outcome', id: 'n_k2p9aa', title: 'Reminders the day before', text: 'not talked', where: 'abc123' },
        { at: m.started + 14_000, kind: 'outcome', id: 'n_k2p9aa', text: 'ignore the rest' },
      ])
      expect(n).toBe(2)
      const log = (await readFile(join(gw, 'meetings', m.id, 'log.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l))
      const text = transcriptText({ ...m, state: 'transcribed' }, [], log)
      expect(text).toContain('Talked about the question on Reminders the day before (n_k2p9aa) [abc123]')
      expect(text).toContain('Not talked about after all: the question on Reminders the day before (n_k2p9aa) [abc123]')
      expect(transcriptText({ ...m, state: 'transcribed' }, [], [{ t: 1, kind: 'outcome', text: 'skipped', id: 'n_k2p9aa' }])).toContain('Skipped the question on n_k2p9aa')
    } finally {
      await rm(join(gw, '..'), { recursive: true, force: true })
    }
  })
})
