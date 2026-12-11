import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { handleApi } from '../src/server/api.js'
import { NodeSync } from '../src/server/events.js'
import { addAudio, afterEcho, CALL_HOW, ECHO_PAIRS, ECHO_WORDS, echoShare, isEcho, meetingInfo, mergeTracks, startMeeting, transcribe, transcriptText, whisperSegments, wordsOf } from '../src/server/meeting.js'
import { readMeeting, readTranscript } from '../src/store/meetings.js'
import { NodeStore } from '../src/store/nodes.js'

// Also record a call (n_jkh6el): the microphone and the call's tab sound as two tracks, merged into one
// transcript where the tracks say who spoke, and the call heard through speakers kept once.
let tmp: string
let gw: string
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'gw-call-'))
  gw = join(tmp, 'clinic', '.grndwrk')
  await mkdir(gw, { recursive: true })
})
afterEach(() => rm(tmp, { recursive: true, force: true }))

/** A meeting started a minute ago, so its tracks can start after it and before now. */
async function backdated(id: string): Promise<number> {
  const path = join(gw, 'meetings', id, 'meeting.json')
  const info = JSON.parse(await readFile(path, 'utf8'))
  info.started -= 60_000
  await writeFile(path, JSON.stringify(info))
  return info.started
}

describe('merging a call’s two tracks', () => {
  it('reads words in any language, without punctuation', () => {
    expect(wordsOf('Ja, vi tar det på måndag! 14:30?')).toEqual(['ja', 'vi', 'tar', 'det', 'på', 'måndag', '14', '30'])
  })

  it('drops the microphone’s echo of the call, even misheard, and keeps the person’s own replies', () => {
    const call = [
      { t: 10_000, end: 14_000, text: 'Ska vi flytta vaccinationerna till måndag förmiddag?' },
      { t: 20_000, end: 23_000, text: 'Bra, då skriver jag in det i kalendern.' },
    ]
    // Through the speakers: the same words a moment later, one misheard.
    const echo = { t: 10_300, end: 14_200, text: 'Ska vi flytta vaccinationen till måndag förmiddag' }
    expect(echoShare(echo, call).words).toBeGreaterThanOrEqual(ECHO_WORDS)
    expect(echoShare(echo, call).pairs).toBeGreaterThanOrEqual(ECHO_PAIRS)
    expect(isEcho(echo, call)).toBe(true)
    // The person's answer, right after, shares only small words with the question.
    const reply = { t: 14_500, end: 18_000, text: 'Ja, vi tar det på måndag, det låter bra.' }
    expect(isEcho(reply, call)).toBe(false)
    // The same words said long after are no echo: only lines that overlap in time count.
    expect(echoShare({ t: 60_000, end: 63_000, text: 'Ska vi flytta vaccinationerna till måndag förmiddag?' }, call).words).toBe(0)
    // A short line is an echo only of a call line about as short: "Bra." is the person's own,
    // said over the start of a longer sentence, and a "Hej!" before the other's "Hej, hör du mig?" too.
    expect(isEcho({ t: 20_100, end: 20_600, text: 'Bra.' }, call)).toBe(false)
    expect(isEcho({ t: 0, end: 1500, text: 'Hej!' }, [{ t: 2000, end: 5000, text: 'Hej, hör du mig?' }])).toBe(false)
    expect(isEcho({ t: 40_100, end: 40_700, text: 'Ja.' }, [{ t: 40_000, end: 40_500, text: 'Ja!' }])).toBe(true)
    const merged = mergeTracks([echo, reply, { t: 30_000, end: 31_000, text: 'Tack, hej då.' }], call)
    expect(merged.map((m) => [m.who, m.text])).toEqual([
      ['The call', 'Ska vi flytta vaccinationerna till måndag förmiddag?'],
      ['You', 'Ja, vi tar det på måndag, det låter bra.'],
      ['The call', 'Bra, då skriver jag in det i kalendern.'],
      ['You', 'Tack, hej då.'],
    ])
  })

  it('keeps a reply that repeats the question’s words, as Whisper really cut a call heard through speakers', () => {
    // whisper.cpp's segments (large-v3, -l auto) for a call recorded in Chromium, the microphone hearing the call too.
    // Whisper stretches a line over the silence before it, so the times overlap more than the speech did.
    const call = [
      { t: 0, end: 11_280, text: 'Hej, hör du mig? Ska vi flytta vaccinationerna till måndag förmiddag?' },
      { t: 11_280, end: 19_560, text: 'Bra, då skriver jag in det i kalendern för katterna.' },
    ]
    const mic = [
      { t: 0, end: 6000, text: 'Hej, det här är jag på mikrofonen, vi pratar om vaccinationerna på kliniken.' },
      { t: 6000, end: 12_000, text: 'Hej, hör du mig, ska vi flytta vaccinationerna till måndag förmiddag?' },
      { t: 12_000, end: 16_000, text: 'Ja, måndag förmiddag passar bra för mig.' },
      { t: 16_000, end: 20_000, text: 'Bra, då skriver jag in det i kalendern för katterna.' },
    ]
    // The reply shares most words with the two call lines around it, but few word pairs.
    expect(echoShare(mic[2], call).words).toBeGreaterThanOrEqual(ECHO_WORDS)
    expect(echoShare(mic[2], call).pairs).toBeLessThan(ECHO_PAIRS)
    expect(mergeTracks(mic, call).map((m) => `${m.who}: ${m.text}`)).toEqual([
      'You: Hej, det här är jag på mikrofonen, vi pratar om vaccinationerna på kliniken.',
      'The call: Hej, hör du mig? Ska vi flytta vaccinationerna till måndag förmiddag?',
      'The call: Bra, då skriver jag in det i kalendern för katterna.',
      'You: Ja, måndag förmiddag passar bra för mig.',
    ])
  })

  it('keeps the person’s answer when Whisper made one line of the echo and the answer', () => {
    // Speakers on: the microphone hears the question and the person answers at once, one segment of sound.
    const call = [{ t: 9000, end: 12000, text: 'Ska vi flytta vaccinationerna till måndag förmiddag?' }]
    const mic = { t: 9100, end: 14500, text: 'Ska vi flytta vaccinationerna till måndag förmiddag? Ja, det passar bra.' }
    expect(isEcho(mic, call)).toBe(true)
    expect(afterEcho(mic, call)).toBe('Ja, det passar bra.')
    expect(mergeTracks([mic], call).map((l) => `${l.who}: ${l.text}`)).toEqual(['The call: Ska vi flytta vaccinationerna till måndag förmiddag?', 'You: Ja, det passar bra.'])
    // Before the echo too, and a misheard word inside the echo stays out.
    expect(afterEcho({ t: 8000, end: 12500, text: 'Vänta lite nu. Ska vi flytta vaccinationen till måndag förmiddag?' }, call)).toBe('Vänta lite nu.')
    // Nothing beyond the echo, or one word only: the line is the echo, dropped whole.
    expect(afterEcho({ t: 9100, end: 12000, text: 'Ska vi flytta vaccinationerna till måndag förmiddag? Ja.' }, call)).toBeUndefined()
    expect(mergeTracks([{ t: 9100, end: 12000, text: 'Ska vi flytta vaccinationerna till måndag förmiddag' }], call).map((l) => l.who)).toEqual(['The call'])
  })

  it('counts each word as often as the call said it', () => {
    // "det" twice on the microphone, once in the call: one of the two is shared.
    expect(echoShare({ t: 0, end: 1000, text: 'det det' }, [{ t: 0, end: 1000, text: 'det' }]).words).toBe(0.5)
  })

  it('reads Whisper’s segments, moved by when the track started, without its tokens, sound notes and lines without a word', () => {
    const out = { transcription: [{ offsets: { from: 0, to: 2000 }, text: ' Hej <|0.00|>' }, { offsets: { from: 2000, to: 3000 }, text: ' [Musik]' }, { offsets: { from: 2500, to: 2900 }, text: ' ...' }, { offsets: { from: 3000, to: 5000 }, text: ' Hur mår katten?' }] }
    expect(whisperSegments(out, 1200)).toEqual([
      { t: 1200, end: 3200, text: 'Hej' },
      { t: 4200, end: 6200, text: 'Hur mår katten?' },
    ])
  })

  it('writes who said each line, and the transcript panel reads it back', async () => {
    const info = { id: '2026-12-11-call-ab', title: 'Call about vaccinations', date: '2026-12-11', started: 0, state: 'transcribed' as const, call: true }
    const text = transcriptText(info, [{ t: 1000, text: 'Hej!', who: 'You' }, { t: 65_000, text: 'Hej, hör du mig?', who: 'The call' }], [{ t: 30_000, kind: 'screen', id: 'p_vacc01', title: 'Vaccinations' }], CALL_HOW)
    expect(text).toContain('[00:01] You: Hej!')
    expect(text).toContain('[01:05] The call: Hej, hör du mig?')
    expect(text.indexOf('Screen Vaccinations (p_vacc01)')).toBeLessThan(text.indexOf('[01:05] The call'))
    await mkdir(join(gw, 'meetings', info.id), { recursive: true })
    await writeFile(join(gw, 'meetings', info.id, 'transcript.md'), text)
    const lines = await readTranscript(gw, info.id)
    expect(lines.filter((l) => l.kind === 'said')).toEqual([
      { at: 1, text: 'Hej!', kind: 'said', who: 'You' },
      { at: 65, text: 'Hej, hör du mig?', kind: 'said', who: 'The call' },
    ])
    // The first line says what the names mean, for the agent; the panel leaves it out.
    expect(lines.some((l) => /Recorded from a call/.test(l.text))).toBe(false)
  })

  it('takes a transcript for a call only when the line under its title says so', async () => {
    const id = '2026-12-11-pasted-ab'
    await mkdir(join(gw, 'meetings', id), { recursive: true })
    await writeFile(join(gw, 'meetings', id, 'transcript.md'), '# Notes · 2026-12-11\n\nTyped up by hand.\n\nRecorded from a call, they said.\n[00:01] You: said it first.\n')
    expect((await readTranscript(gw, id)).find((l) => l.at !== null)).toEqual({ at: 1, text: 'You: said it first.', kind: 'said' })
  })

  it('reads "You:" as words in a meeting that was no call', async () => {
    const info = { id: '2026-12-11-room-ab', title: 'In the room', date: '2026-12-11', started: 0, state: 'transcribed' as const }
    await mkdir(join(gw, 'meetings', info.id), { recursive: true })
    await writeFile(join(gw, 'meetings', info.id, 'transcript.md'), transcriptText(info, [{ t: 0, text: 'You: said it first.' }], []))
    expect((await readTranscript(gw, info.id))[0]).toEqual({ at: 0, text: 'You: said it first.', kind: 'said' })
  })
})

describe('recording a call’s second track', () => {
  it('keeps each track in its own file, with when it started, and the call only for a call', async () => {
    const m = await startMeeting(gw, 'Call about vaccinations', true)
    expect(m.call).toBe(true)
    const started = await backdated(m.id)
    await addAudio(gw, m.id, Buffer.from('mic1'), 'mic', started + 300)
    await addAudio(gw, m.id, Buffer.from('call1'), 'call', started + 1200)
    await addAudio(gw, m.id, Buffer.from('call2'), 'call', started + 9999)
    expect(await readFile(join(gw, 'meetings', m.id, 'audio.webm'), 'utf8')).toBe('mic1')
    expect(await readFile(join(gw, 'meetings', m.id, 'call.webm'), 'utf8')).toBe('call1call2')
    expect((await meetingInfo(gw, m.id))?.tracks).toEqual({ mic: 300, call: 1200 })
    expect((await readMeeting(gw, m.id))?.call).toBe(true)
    await expect(addAudio(gw, m.id, Buffer.from('x'), 'other' as 'mic')).rejects.toThrow(/No such track/)
  })

  it('refuses a call track for a meeting that records no call', async () => {
    const m = await startMeeting(gw, 'In the room')
    await expect(addAudio(gw, m.id, Buffer.from('x'), 'call')).rejects.toThrow(/no call/)
    expect((await readMeeting(gw, m.id))?.call).toBeUndefined()
  })

  describe('over HTTP', () => {
    let server: Server
    let base: string
    beforeEach(async () => {
      const store = new NodeStore(gw)
      server = createServer((req, res) => void handleApi(req, res, { gwDir: gw, store, nodes: new NodeSync(() => store.list()) }))
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    })
    afterEach(() => new Promise<void>((r) => server.close(() => r())))
    const send = (path: string, body: string, type = 'audio/webm') => fetch(base + path, { method: 'POST', headers: { 'Content-Type': type }, body })

    it('starts a call and takes the second track, named by one of two words only', async () => {
      const m = (await (await fetch(`${base}/api/meetings/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Call', call: true }) })).json()) as { id: string; call?: boolean; started: number }
      expect(m.call).toBe(true)
      const started = await backdated(m.id)
      expect((await send(`/api/meetings/${m.id}/audio`, 'aa')).status).toBe(200)
      expect((await send(`/api/meetings/${m.id}/audio?track=mic&start=${started + 100}`, 'bb')).status).toBe(200)
      expect((await send(`/api/meetings/${m.id}/audio?track=call&start=${started + 700}`, 'cc')).status).toBe(200)
      expect((await send(`/api/meetings/${m.id}/audio?track=..%2Fnodes%2Fx`, 'dd')).status).toBe(400)
      expect((await send(`/api/meetings/${m.id}/audio?track=call`, '{}', 'application/json')).status).toBe(400)
      expect((await send(`/api/meetings/${m.id}/audio?track=call`, 'ee', 'text/plain')).status).toBe(400)
      const files = (await readdir(join(gw, 'meetings', m.id))).sort()
      expect(files).toEqual(['audio.webm', 'call.webm', 'meeting.json'])
      expect(await readFile(join(gw, 'meetings', m.id, 'call.webm'), 'utf8')).toBe('cc')
      expect((await meetingInfo(gw, m.id))?.tracks?.call).toBe(700)
    })
  })
})

const posix = process.platform !== 'win32'

describe('transcribing a call', () => {
  /** A fake ffmpeg that copies, and a fake whisper-cli that answers by which track it hears (`callFails`: not the call's), then a call meeting with both tracks, transcribed. */
  async function transcribedCall(callFails = false) {
    const bin = join(tmp, 'bin')
    await mkdir(bin)
    await writeFile(join(bin, 'ffmpeg'), `#!/bin/sh\nfor a; do last="$a"; done\nprev=""\nfor a; do if [ "$prev" = "-i" ]; then in="$a"; fi; prev="$a"; done\ncp "$in" "$last"\n`)
    const whisper = `#!${process.execPath}
const fs = require('node:fs')
const a = process.argv.slice(2), f = a[a.indexOf('-f') + 1], of = a[a.indexOf('-of') + 1]
const call = fs.readFileSync(f, 'utf8').startsWith('call')
if (call && ${callFails}) { process.stderr.write('Invalid data found when processing input'); process.exit(1) }
const seg = (from, to, text) => ({ offsets: { from, to }, text })
fs.writeFileSync(of + '.json', JSON.stringify({ transcription: call
  ? [seg(2000, 5000, ' Hej, hör du mig?'), seg(9000, 12000, ' Ska vi ta vaccinationerna på måndag?')]
  : [seg(0, 1500, ' Hej!'), seg(9200, 12100, ' Ska vi ta vaccinationerna på måndag'), seg(12500, 14000, ' Ja, måndag passar.')] }))
`
    await writeFile(join(bin, 'whisper-cli'), whisper)
    await chmod(join(bin, 'ffmpeg'), 0o755)
    await chmod(join(bin, 'whisper-cli'), 0o755)
    await writeFile(join(tmp, 'ggml-test.bin'), 'model')
    await writeFile(join(gw, 'local.json'), JSON.stringify({ transcriber: { command: join(bin, 'whisper-cli'), model: join(tmp, 'ggml-test.bin') } }))
    const m = await startMeeting(gw, 'Call about vaccinations', true)
    const started = await backdated(m.id)
    await addAudio(gw, m.id, Buffer.from('mic sound'), 'mic', started)
    await addAudio(gw, m.id, Buffer.from('call sound'), 'call', started + 1000)
    const was = process.env.PATH
    process.env.PATH = `${bin}:/usr/bin:/bin`
    let info: Awaited<ReturnType<typeof transcribe>>
    try {
      info = await transcribe(gw, (await meetingInfo(gw, m.id))!)
    } finally {
      process.env.PATH = was
    }
    return { m, info }
  }

  it.runIf(posix)('transcribes each track, merges them by time with who spoke, drops the echo and deletes the sound', async () => {
    const { m, info } = await transcribedCall()
    expect(info.problem).toBeUndefined()
    expect(info.state).toBe('transcribed')
    const text = await readFile(join(gw, 'meetings', m.id, 'transcript.md'), 'utf8')
    const said = text.split('\n').filter((l) => l.startsWith('['))
    // The call's track started a second later: its lines are moved by that second. The echo is gone.
    expect(said).toEqual(['[00:00] You: Hej!', '[00:03] The call: Hej, hör du mig?', '[00:10] The call: Ska vi ta vaccinationerna på måndag?', '[00:12] You: Ja, måndag passar.'])
    expect(text).toMatch(/^Recorded from a call and transcribed on this Mac/m)
    expect((await readdir(join(gw, 'meetings', m.id))).sort()).toEqual(['meeting.json', 'transcript.md'])
  })

  it.runIf(posix)('keeps your side when the call’s track cannot be read, and says so', async () => {
    const { m, info } = await transcribedCall(true)
    expect(info.state).toBe('transcribed')
    const text = await readFile(join(gw, 'meetings', m.id, 'transcript.md'), 'utf8')
    expect(text.split('\n').filter((l) => l.startsWith('['))).toEqual(['[00:00] You: Hej!', '[00:09] You: Ska vi ta vaccinationerna på måndag', '[00:12] You: Ja, måndag passar.'])
    expect(text).toMatch(/^Recorded from a call and transcribed on this Mac.*\. The call's sound could not be read \(.*\), so only your side is here\. A report/m)
    expect((await readdir(join(gw, 'meetings', m.id))).sort()).toEqual(['meeting.json', 'transcript.md'])
  })
})
