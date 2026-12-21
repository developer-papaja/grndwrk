import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addAudio, addLog, currentMeeting, startMeeting, transcribe, transcriptText } from '../src/server/meeting.js'

let gw: string
beforeEach(async () => {
  gw = join(await mkdtemp(join(tmpdir(), 'gw-rec-')), '.grndwrk')
  await mkdir(gw)
})
afterEach(() => rm(join(gw, '..'), { recursive: true, force: true }))

describe('recording a meeting on this Mac (n_izim2g)', () => {
  it('starts one meeting at a time, keeps its sound and a cleaned log, out of git', async () => {
    const m = await startMeeting(gw, 'Booking walkthrough')
    expect(m.id).toMatch(/^\d{4}-\d{2}-\d{2}-booking-walkthrough-[a-z0-9]{2}$/)
    expect((await startMeeting(gw, 'Another')).id).toBe(m.id)
    expect((await currentMeeting(gw))?.id).toBe(m.id)
    await addAudio(gw, m.id, Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    await addAudio(gw, m.id, Buffer.from([1, 2]))
    expect((await readFile(join(gw, 'meetings', m.id, 'audio.webm'))).length).toBe(6)
    const n = await addLog(gw, m.id, [
      { at: m.started + 2000, kind: 'screen', id: 'p_book01', title: 'Booking' },
      { at: m.started + 3000, kind: 'click', text: 'Book\u0007 now', path: '/book' },
      { at: m.started + 4000, kind: 'run', text: 'not a kind' },
      { kind: 'thought', id: '../etc', title: 'Bad id' },
    ])
    expect(n).toBe(3)
    const log = (await readFile(join(gw, 'meetings', m.id, 'log.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l))
    expect(log[0]).toMatchObject({ t: 2000, kind: 'screen', id: 'p_book01', title: 'Booking' })
    expect(log[1].text).toBe('Book now')
    expect(log[2].id).toBeUndefined()
    expect(await readFile(join(gw, '.gitignore'), 'utf8')).toMatch(/^meetings\/$/m)
  })

  it('writes the transcript in time order, what was on screen between what was said', () => {
    const text = transcriptText({ id: 'x', title: 'Booking walkthrough', date: '2026-12-09', started: 0, state: 'transcribed' }, [{ t: 1500, text: 'This is Booking.' }, { t: 8000, text: 'Free times should come first.' }], [{ t: 1000, kind: 'screen', id: 'p_book01', title: 'Booking' }, { t: 7000, kind: 'mark', text: 'Free times', path: '/book' }])
    expect(text).toContain('# Booking walkthrough · 2026-12-09')
    expect(text).toContain('a report of what was said'.replace('a report', 'A report'))
    expect(text.indexOf('Screen Booking (p_book01)')).toBeLessThan(text.indexOf('[00:01] This is Booking.'))
    expect(text.indexOf('**Marked**: Free times on /book')).toBeLessThan(text.indexOf('[00:08] Free times should come first.'))
  })

  it('refuses sound for a meeting that is not recording', async () => {
    await expect(addAudio(gw, 'nope', Buffer.from([1]))).rejects.toThrow(/Not recording/)
    await writeFile(join(gw, 'x'), '')
  })
})

describe('transcribing in the background', () => {
  it('lets a meeting go that was deleted while it was transcribed, and never throws', async () => {
    const m = await startMeeting(gw, 'Weekly check-in')
    await rm(join(gw, 'meetings', m.id), { recursive: true, force: true })
    await expect(transcribe(gw, { ...m, state: 'transcribing' })).resolves.toMatchObject({ id: m.id })
  })
})
