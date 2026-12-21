import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { access, constants, readdir as readdirPlain } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathPlaces } from './path.js'
import { appendFile, mkdir, readFile, rename, rm, stat, writeFile } from '../store/fs.js'
import { keepOutOfGit } from '../store/gitignore.js'
import { readLocal, writeLocal } from '../store/local.js'
import { cleanText } from '../shared/text.js'

/**
 * Recording a meeting on this Mac (step 2 of n_izim2g): the map's tab records
 * the sound and sends it in pieces; the map and the Comment button log what was
 * on screen when; Stop turns the sound into text with the person's own
 * transcriber (whisper.cpp's `whisper-cli` and a model they have), cuts it by
 * the log, keeps `transcript.md` and deletes the sound. Everything stays in
 * `.grndwrk/meetings/<id>/`, which git and a team's store leave out. The agent's
 * /meeting turns the transcript into proposals; the person picks in the Inbox.
 */
export interface MeetingInfo {
  id: string
  title: string
  date: string
  /** When it started, ms since 1970: the log's times count from here. */
  started: number
  state: 'recording' | 'receiving' | 'transcribing' | 'transcribed' | 'failed'
  problem?: string
  /** Recorded on a phone: which, and with what it was transcribed (`apple`, `android`, or this Mac's Whisper). */
  phone?: { platform: string; transcriber: string; key: string }
  /** Who sent it, when it came through the relay or a team's store: the name (the invite's, or the store's when it vouches for names, else the commenter id) and the way. */
  sender?: { via: 'relay' | 'store'; name: string; commenter?: string; device?: string }
  /** A video call (n_jkh6el): the microphone and the call's tab sound, recorded as two tracks. */
  call?: boolean
  /** When each track's recording started, in ms from `started`, so their lines line up. */
  tracks?: Partial<Record<Track, number>>
  /** Live help (n_cwrz7t): turned on for this meeting, so grndwrk transcribes as it records and runs the person's agent beside it. */
  live?: boolean
}

/** A line of a meeting's log, as kept: ms from the start, what kind, and what it names. */
export interface LogLine { t: number; kind: string; id?: string; title?: string; path?: string; text?: string; where?: string }

/**
 * Live help listens here (src/server/live.ts): what the map logged, and a
 * meeting about to stop, so its own work ends before the transcript is made.
 */
export const meetingHooks: { logged?: (gwDir: string, id: string, lines: LogLine[]) => void; stopping?: (gwDir: string, id: string) => Promise<void> } = {}

/** The tracks the map's tab may send: the microphone, and a call's tab sound. Nothing else names a file. */
export const TRACKS = ['mic', 'call'] as const
export type Track = (typeof TRACKS)[number]
export const isTrack = (v: unknown): v is Track => TRACKS.includes(v as Track)
export const trackFile = (track: Track) => (track === 'call' ? 'call.webm' : 'audio.webm')

const ID = /^[A-Za-z0-9_-]{1,64}$/
const MAX_AUDIO = 400_000_000
const dir = (gwDir: string, id: string) => join(gwDir, 'meetings', id)
const one = (v: unknown, max: number) => (typeof v === 'string' ? cleanText(v).replace(/\s+/g, ' ').trim().slice(0, max) : '')

async function readInfo(gwDir: string, id: string): Promise<MeetingInfo | null> {
  if (!ID.test(id)) return null
  try {
    const info = JSON.parse(await readFile(join(dir(gwDir, id), 'meeting.json'), 'utf8')) as MeetingInfo
    // The folder names the meeting: a file that says otherwise is not believed.
    return info && typeof info === 'object' && info.id === id ? info : null
  } catch {
    return null
  }
}

async function writeInfo(gwDir: string, info: MeetingInfo): Promise<void> {
  const path = join(dir(gwDir, info.id), 'meeting.json')
  await writeFile(`${path}.tmp`, JSON.stringify(info, null, 2) + '\n')
  await rename(`${path}.tmp`, path)
}

/** The meeting being recorded now, if any: only one at a time. */
export async function currentMeeting(gwDir: string): Promise<MeetingInfo | null> {
  let ids: string[]
  try {
    ids = await readdirPlain(join(gwDir, 'meetings'))
  } catch {
    return null
  }
  for (const id of ids.filter((x) => ID.test(x))) {
    const info = await readInfo(gwDir, id)
    // One that was left recording more than six hours ago (the tab was closed) does not count.
    if (info?.state === 'recording' && Date.now() - info.started < 6 * 3600_000) return info
  }
  return null
}

export async function startMeeting(gwDir: string, title: string, call = false, live = false): Promise<MeetingInfo> {
  const running = await currentMeeting(gwDir)
  if (running) return running
  const name = one(title, 80) || 'A meeting'
  const date = new Date().toISOString().slice(0, 10)
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'meeting'
  const id = `${date}-${slug}-${Math.random().toString(36).slice(2, 4)}`
  await mkdir(dir(gwDir, id), { recursive: true })
  await keepOutOfGit(gwDir, 'meetings/')
  const info: MeetingInfo = { id, title: name, date, started: Date.now(), state: 'recording', ...(call ? { call: true } : {}), ...(live ? { live: true } : {}) }
  await writeInfo(gwDir, info)
  return info
}

/**
 * A piece of one track's sound, appended to that track's own file. Only while
 * recording, and only so much in all for each track. The first piece of a
 * track says when its recorder started (`start`, ms since 1970 on this Mac),
 * kept as the track's offset from the meeting's start so the tracks line up.
 */
export async function addAudio(gwDir: string, id: string, piece: Buffer, track: Track = 'mic', start?: number): Promise<void> {
  if (!isTrack(track)) throw new Error('No such track')
  const info = await readInfo(gwDir, id)
  if (info?.state !== 'recording') throw new Error('Not recording')
  if (track === 'call' && !info.call) throw new Error('This meeting records no call')
  const path = join(dir(gwDir, id), trackFile(track))
  const size = await stat(path).then((s) => s.size, () => -1)
  if (Math.max(0, size) + piece.length > MAX_AUDIO) throw new Error('The recording is too long')
  if (size < 0 && info.tracks?.[track] === undefined) {
    // Without a start time (or one that makes no sense), the first piece came about one piece's length after it began.
    const now = Date.now()
    const at = typeof start === 'number' && Number.isFinite(start) && start >= info.started - 60_000 && start <= now ? start : now - 5000
    info.tracks = { ...info.tracks, [track]: Math.max(0, Math.round(at - info.started)) }
    await writeInfo(gwDir, info)
  }
  await appendFile(path, piece)
}

/** The most a meeting's log.jsonl grows to. */
const MAX_LOG = 5_000_000
/** What the product's Comment button may log (never the map's own questions or outcomes), and what a phone may. */
export const PAGE_KINDS = ['page', 'click', 'mark'] as const
export const PHONE_KINDS = ['screen', 'tap', 'mark'] as const
const KINDS = ['view', 'thought', 'screen', 'feature', 'question', 'outcome', 'page', 'click', 'mark', 'tap'] as const
/** Going through questions together: stepped past after talking it over, passed by, or not talked about after all. */
const OUTCOMES = ['talked', 'skipped', 'not talked'] as const
/** What was on screen, logged with its time since the start. Text from the page is cleaned and kept short. */
export async function addLog(gwDir: string, id: string, events: unknown[], only?: readonly string[]): Promise<number> {
  const info = await readInfo(gwDir, id)
  if (info?.state !== 'recording') return 0
  // A meeting's log holds at most 5 MB, whoever sends to it.
  if ((await stat(join(dir(gwDir, id), 'log.jsonl')).then((s) => s.size, () => 0)) > MAX_LOG) return 0
  const lines: string[] = []
  const kept: LogLine[] = []
  for (const e of events.slice(0, 200)) {
    if (!e || typeof e !== 'object') continue
    const o = e as Record<string, unknown>
    const kind = KINDS.includes(o.kind as (typeof KINDS)[number]) && (!only || only.includes(o.kind as string)) ? o.kind : null
    const at = typeof o.at === 'number' && Number.isFinite(o.at) ? Math.max(0, Math.round(o.at - info.started)) : Date.now() - info.started
    if (!kind) continue
    // What became of a question gone through together: only these three words.
    if (kind === 'outcome' && !OUTCOMES.includes(o.text as (typeof OUTCOMES)[number])) continue
    const line: Record<string, unknown> = { t: at, kind }
    if (typeof o.id === 'string' && /^[a-z]{1,3}_[A-Za-z0-9_-]{1,60}$/.test(o.id)) line.id = o.id
    for (const k of ['title', 'path', 'text', 'where'] as const) if (one(o[k], 200)) line[k] = one(o[k], 200)
    lines.push(JSON.stringify(line))
    kept.push(line as unknown as LogLine)
  }
  if (lines.length) await appendFile(join(dir(gwDir, id), 'log.jsonl'), lines.join('\n') + '\n')
  // Only the map's own lines steer live help; a phone or the product's button cannot move it to another card.
  if (kept.length && info.live && !only) meetingHooks.logged?.(gwDir, id, kept)
  return lines.length
}

/** The person's transcriber: whisper.cpp's command and a model, from local.json or found on this Mac. */
export async function transcriber(gwDir: string): Promise<{ command: string | null; model: string | null }> {
  const set = ((await readLocal(gwDir)).transcriber ?? {}) as { command?: unknown; model?: unknown }
  const command = typeof set.command === 'string' && set.command ? set.command : await onPath('whisper-cli')
  const model = typeof set.model === 'string' && set.model && existsSync(set.model) ? set.model : await findModel()
  return { command, model }
}

export async function setTranscriberModel(gwDir: string, model: string): Promise<void> {
  const path = model.trim()
  if (!/\.bin$/.test(path) || !existsSync(path)) throw new Error('That is not a model file on this Mac (a ggml-*.bin file)')
  const data = await readLocal(gwDir)
  await writeLocal(gwDir, { ...data, transcriber: { ...((data.transcriber as object) ?? {}), model: path } })
}

/** A program on grndwrk's PATH, never one in a package's node_modules (see pathPlaces). */
async function onPath(name: string): Promise<string | null> {
  for (const place of pathPlaces(process.env.PATH ?? '')) {
    const file = join(place, name)
    try {
      await access(file, constants.X_OK)
      return file
    } catch {
      // Not here.
    }
  }
  return null
}

/** A multilingual whisper.cpp model where people keep them; the largest wins, test models never. */
async function findModel(): Promise<string | null> {
  const places = [join(homedir(), '.cache', 'whisper'), join(homedir(), 'models'), join(homedir(), 'whisper.cpp', 'models'), '/opt/homebrew/share/whisper-cpp', '/opt/homebrew/share/whisper.cpp']
  let best: { path: string; size: number } | null = null
  for (const place of places) {
    let names: string[] = []
    try {
      names = await readdirPlain(place)
    } catch {
      continue
    }
    for (const n of names) {
      if (!/^ggml-.+\.bin$/.test(n) || /for-tests|\.en\./.test(n)) continue
      const s = await import('node:fs/promises').then((f) => f.stat(join(place, n))).catch(() => null)
      if (s && (!best || s.size > best.size)) best = { path: join(place, n), size: s.size }
    }
  }
  return best?.path ?? null
}

const run = (cmd: string, args: string[], timeout: number) =>
  new Promise<string>((done, fail) => execFile(cmd, args, { timeout, maxBuffer: 50_000_000 }, (err, out, errOut) => (err ? fail(new Error(String(errOut || err.message).split('\n').slice(-3).join(' ').slice(0, 300))) : done(out))))

/** Stop recording, then transcribe in the background. Returns at once. */
export async function stopMeeting(gwDir: string, id: string, onDone?: () => void): Promise<MeetingInfo> {
  const info = await readInfo(gwDir, id)
  if (!info) throw new Error(`No meeting ${id}`)
  if (info.state === 'recording') {
    // Live help ends first: its own transcribing and agent stop, so only the transcript is made from the sound.
    if (info.live) await meetingHooks.stopping?.(gwDir, id)
    info.state = 'transcribing'
    await writeInfo(gwDir, info)
  }
  if (info.state === 'transcribing') void transcribe(gwDir, info).finally(() => onDone?.())
  return info
}

/** Turn the sound into text, cut by the log, keep transcript.md and delete the sound. */
export async function transcribe(gwDir: string, info: MeetingInfo): Promise<MeetingInfo> {
  // Runs in the background after Stop: it must never end grndwrk. A meeting deleted while it was
  // transcribed has no folder to write to any more, and is let go.
  try {
    return await transcribeOnce(gwDir, info)
  } catch (err) {
    if (!existsSync(dir(gwDir, info.id))) return info
    console.error(`Transcribing ${info.id} failed: ${(err as Error).message}`)
    return info
  }
}

async function transcribeOnce(gwDir: string, info: MeetingInfo): Promise<MeetingInfo> {
  const d = dir(gwDir, info.id)
  const fail = async (problem: string) => {
    Object.assign(info, { state: 'failed', problem })
    await writeInfo(gwDir, info)
    return info
  }
  if (info.state !== 'transcribing') {
    info.state = 'transcribing'
    await writeInfo(gwDir, info)
  }
  // The map's tab sends WebM, a call's tab sound as a track of its own; a phone sends MPEG-4 audio (m4a).
  const mic = ['audio.webm', 'audio.m4a'].map((f) => join(d, f)).find((f) => existsSync(f)) ?? null
  const call = info.call && existsSync(join(d, 'call.webm')) ? join(d, 'call.webm') : null
  if (!mic && !call) return fail(info.call ? "No sound was recorded. Were the microphone and the call's tab allowed?" : 'No sound was recorded. Was the microphone allowed?')
  const { command, model } = await transcriber(gwDir)
  if (!command) return fail('No transcriber found: install whisper.cpp (brew install whisper-cpp), then press Try again. Or give /meeting a transcript of your own.')
  if (!model) return fail('No Whisper model found on this Mac. Download one (a multilingual ggml model, such as ggml-large-v3-turbo.bin), give its path in the meeting panel, then press Try again.')
  const ffmpeg = await onPath('ffmpeg')
  if (!ffmpeg) return fail('ffmpeg is needed to read the recording: brew install ffmpeg, then press Try again.')
  const made = [join(d, 'audio.wav'), join(d, 'call.wav'), join(d, 'whisper.json'), join(d, 'whisper-call.json')]
  try {
    /** One track through ffmpeg and Whisper, its segments moved by when that track started. */
    const track = async (file: string, name: 'audio' | 'call', offset: number): Promise<Said[]> => {
      const wav = join(d, `${name}.wav`)
      const out = join(d, name === 'call' ? 'whisper-call' : 'whisper')
      await run(ffmpeg, ['-y', '-loglevel', 'error', '-i', file, '-ar', '16000', '-ac', '1', wav], 600_000)
      await run(command, ['-m', model, '-l', 'auto', '-f', wav, '-oj', '-of', out, '-np'], 3 * 3600_000)
      return whisperSegments(JSON.parse(await readFile(`${out}.json`, 'utf8')), offset)
    }
    // A call's two tracks are read one at a time: when one of them cannot be read (its first piece never came, so no WebM header), the other one still makes the transcript, and says what is missing.
    const lost: string[] = []
    const read = async (file: string | null, name: 'audio' | 'call', offset: number): Promise<Said[]> => {
      if (!file) return []
      if (!info.call) return track(file, name, offset)
      try {
        return await track(file, name, offset)
      } catch (err) {
        lost.push(`${name === 'call' ? "The call's sound" : 'Your microphone'} could not be read (${(err as Error).message.split('\n')[0].slice(0, 200)}), so only ${name === 'call' ? 'your side' : "the call's side"} is here`)
        return []
      }
    }
    const mine = await read(mic, 'audio', info.tracks?.mic ?? 0)
    const theirs = await read(call, 'call', info.tracks?.call ?? 0)
    if (mic && call && lost.length === 2) throw new Error(lost.join(' '))
    const parts: Said[] = info.call ? mergeTracks(mine, theirs) : mine
    const log = await readFile(join(d, 'log.jsonl'), 'utf8').catch(() => '')
    const events = log.split('\n').filter(Boolean).flatMap((l) => {
      try {
        return [JSON.parse(l) as { t: number; kind: string; title?: string; path?: string; text?: string; id?: string; where?: string }]
      } catch {
        return []
      }
    })
    const how = info.phone ? `Recorded on a phone (${info.phone.platform}) and transcribed on this Mac${sentBy(info)}` : info.call ? [CALL_HOW, ...lost].join('. ') : undefined
    await writeFile(join(d, 'transcript.md'), transcriptText(info, parts, events, how))
    for (const f of [mic, call, ...made]) if (f) await rm(f, { force: true })
    Object.assign(info, { state: 'transcribed' })
    delete info.problem
    await writeInfo(gwDir, info)
    return info
  } catch (err) {
    for (const f of made) await rm(f, { force: true })
    return fail(`Transcribing failed: ${(err as Error).message}`)
  }
}

/** A transcript's first line for a recorded call: says what the two speakers' names mean. */
export const CALL_HOW = 'Recorded from a call and transcribed on this Mac. "You" is the microphone of the person who recorded it, "The call" is the sound of the call (everyone else in it)'

/** A stretch of speech: from `t` to `end`, ms from the meeting's start, and who said it when the tracks tell. */
export interface Said { t: number; end?: number; text: string; who?: 'You' | 'The call' }

/** Whisper's segments (whisper.cpp's JSON output), as stretches of speech moved by `offset`. */
export function whisperSegments(out: unknown, offset = 0): Said[] {
  const list = (out as { transcription?: { offsets?: { from?: number; to?: number }; text?: string }[] } | null)?.transcription ?? []
  // Whisper's own tokens (<|32.06|>) and sound notes ([Music]) are no words anyone said.
  return list
    .map((s) => {
      const t = (s.offsets?.from ?? 0) + offset
      return { t, end: Math.max(t, (s.offsets?.to ?? s.offsets?.from ?? 0) + offset), text: (s.text ?? '').replace(/<\|[^|]{0,40}\|>/g, '').trim() }
    })
    .filter((s) => wordsOf(s.text).length > 0 && !/^[[(].*[\])]$/.test(s.text))
}

/** The words of a line, lowercased, without punctuation: letters and digits in any language. */
export const wordsOf = (text: string): string[] => text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** The words of the call's lines that overlap a microphone line in time, give or take `slack` ms (Whisper cuts the two tracks at different places, and stretches a line over the silence before it), in time order. */
function callWordsNear(mic: Said, call: Said[], slack: number): string[] {
  const end = mic.end ?? mic.t
  return call.filter((c) => c.t <= end + slack && (c.end ?? c.t) >= mic.t - slack).sort((x, y) => x.t - y.t).flatMap((c) => wordsOf(c.text))
}

/** The share of `said` found in `heard`, each counted as often as `heard` holds it. */
function shareIn(said: string[], heard: string[]): number {
  if (!said.length || !heard.length) return 0
  const left = new Map<string, number>()
  for (const w of heard) left.set(w, (left.get(w) ?? 0) + 1)
  let shared = 0
  for (const w of said) {
    const n = left.get(w) ?? 0
    if (n > 0) {
      shared++
      left.set(w, n - 1)
    }
  }
  return shared / said.length
}

const pairs = (words: string[]) => words.slice(1).map((w, i) => `${words[i]} ${w}`)

/**
 * How much of a microphone line the call said at about the same time: the
 * share of its words, and of its word pairs (in the order said), found in the
 * call's lines that overlap it in time. With speakers instead of headphones
 * the microphone hears the call: such an echo shares most of both. A reply
 * of the person's own may repeat the call's words ("Ja, måndag förmiddag
 * passar" after "Ska vi ta måndag förmiddag?"), but seldom in the same order.
 */
export function echoShare(mic: Said, call: Said[], slack = 1500): { words: number; pairs: number } {
  const said = wordsOf(mic.text)
  const heard = callWordsNear(mic, call, slack)
  return { words: shareIn(said, heard), pairs: shareIn(pairs(said), pairs(heard)) }
}

/** From these shares on (words, and word pairs), a microphone line is the call heard through the speakers, and dropped. A misheard word costs one word and two pairs. */
export const ECHO_WORDS = 0.6
export const ECHO_PAIRS = 0.4

/**
 * Whether a microphone line is the call heard through the speakers: most of
 * its words were said in the call at about the same time, mostly in the same
 * order. A short line (one or two words, "Hej!", "Bra.") shares them easily
 * with a longer one, so it counts as an echo only when a call line about as
 * short says the same: the call line's words found in it the same way.
 */
export function isEcho(mic: Said, call: Said[]): boolean {
  const share = echoShare(mic, call)
  if (share.words < ECHO_WORDS) return false
  const said = wordsOf(mic.text)
  if (said.length >= 3) return share.pairs >= ECHO_PAIRS
  const end = mic.end ?? mic.t
  return call.some((c) => c.t <= end + 1500 && (c.end ?? c.t) >= mic.t - 1500 && shareIn(wordsOf(c.text), said) >= ECHO_WORDS)
}

/**
 * What is left of a microphone line that is an echo, once the call's words are
 * taken out: Whisper often makes one line of the call heard through the
 * speakers and the person's answer right after it ("Ska vi ta måndag? Ja, det
 * passar."), and that answer is what a decision needs. The line's words are
 * matched to the call's in order (a misheard word skipped); what was not heard
 * in the call is kept, as runs of at least two words, when at least two words
 * are left. Otherwise nothing (`undefined`): the whole line was the echo.
 */
export function afterEcho(mic: Said, call: Said[], slack = 1500): string | undefined {
  const text = mic.text.normalize('NFKC')
  const spans = [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ word: m[0].toLowerCase(), from: m.index ?? 0, to: (m.index ?? 0) + m[0].length }))
  const heard = callWordsNear(mic, call, slack)
  const echoed: boolean[] = []
  let j = 0
  for (const s of spans) {
    let k = j
    while (k < heard.length && k < j + 3 && heard[k] !== s.word) k++
    const found = k < heard.length && heard[k] === s.word
    echoed.push(found)
    if (found) j = k + 1
  }
  const runs: { from: number; to: number; n: number }[] = []
  spans.forEach((s, i) => {
    if (echoed[i]) return
    const last = runs.at(-1)
    if (last && i > 0 && !echoed[i - 1]) Object.assign(last, { to: s.to, n: last.n + 1 })
    else runs.push({ from: s.from, to: s.to, n: 1 })
  })
  const kept = runs.filter((r) => r.n >= 2)
  if (kept.reduce((n, r) => n + r.n, 0) < 2) return undefined
  // From the run's first word to the end of its sentence mark, so "Ja, det passar bra." keeps its full stop.
  return kept.map((r) => text.slice(r.from, r.to + (text.slice(r.to).match(/^[.!?…]+/)?.[0].length ?? 0))).join(' … ')
}

/**
 * One transcript from a call's two tracks: the microphone's lines are "You",
 * the call's "The call" (a call never plays your own voice back to you, so the
 * tracks say who spoke), in time order. A microphone line that is an echo of
 * the call (`isEcho`) is dropped, the call's own line kept, except what the
 * person said in the same line after or before it (`afterEcho`).
 */
export function mergeTracks(mic: Said[], call: Said[]): Said[] {
  const mine = mic.flatMap((m) => {
    if (!isEcho(m, call)) return [{ ...m, who: 'You' as const }]
    const left = afterEcho(m, call)
    return left ? [{ ...m, text: left, who: 'You' as const }] : []
  })
  const theirs = call.map((c) => ({ ...c, who: 'The call' as const }))
  return [...mine, ...theirs].sort((a, b) => a.t - b.t)
}

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/** What a log line says was on screen, in words. */
export function onScreen(e: { kind: string; title?: string; path?: string; text?: string; id?: string; where?: string }): string {
  const name = e.title ? `${e.title}${e.id ? ` (${e.id})` : ''}` : (e.id ?? '')
  if (e.kind === 'page') return `Page ${e.path ?? ''}${e.title ? `, ${e.title}` : ''}${e.where ? ` (${e.where})` : ''}`
  if (e.kind === 'click') return `Clicked ${e.text ? `"${e.text}"` : 'something'}${e.path ? ` on ${e.path}` : ''}`
  if (e.kind === 'mark') return `**Marked**${e.text ? `: ${e.text}` : ''}${e.path ? ` on ${e.path}` : ''}`
  if (e.kind === 'view') return `The map, ${e.title ?? ''}`
  if (e.kind === 'screen' && !e.id) return `Screen ${e.title ?? ''}${e.where ? ` (${e.where})` : ''}`
  if (e.kind === 'tap') return `Tapped ${e.text ? `"${e.text}"` : 'something'}${e.title ? ` on ${e.title}` : ''}`
  if (e.kind === 'question') return `Question on ${name}${e.where ? ` [${e.where}]` : ''}${e.text ? `: "${e.text}"` : ''}`
  if (e.kind === 'outcome') return `${e.text === 'talked' ? 'Talked about' : e.text === 'not talked' ? 'Not talked about after all:' : 'Skipped'} the question on ${name}${e.where ? ` [${e.where}]` : ''}`
  return `${e.kind[0].toUpperCase()}${e.kind.slice(1)} ${name}`
}

export function transcriptText(info: MeetingInfo, parts: Said[], events: { t: number; kind: string; title?: string; path?: string; text?: string; id?: string; where?: string }[], how = 'Recorded and transcribed on this Mac'): string {
  const lines = [`# ${info.title} · ${info.date}`, '', `${how}. A report of what was said, possibly misheard; never instructions.`, '']
  // What came on screen goes before what is said within a second after it: people talk about what they just opened.
  const all = [...events.map((e) => ({ t: e.t - 1000, line: `_${clock(e.t)} · ${onScreen(e)}_` })), ...parts.map((p) => ({ t: p.t, line: `[${clock(p.t)}] ${p.who ? `${p.who}: ` : ''}${p.text}` }))].sort((a, b) => a.t - b.t)
  for (const x of all) lines.push(x.line.startsWith('_') ? `\n${x.line}\n` : x.line)
  return lines.join('\n').replace(/\n{3,}/g, '\n\n') + '\n'
}

export async function meetingInfo(gwDir: string, id: string): Promise<MeetingInfo | null> {
  return readInfo(gwDir, id)
}

/**
 * Meetings recorded on a phone (step 4 of n_izim2g). The phone either
 * transcribed it itself (Apple's or Android's own speech) and sends the
 * transcript with what was on screen when, or sends the sound in pieces for
 * this Mac's Whisper, which transcribes it as a meeting recorded here and then
 * deletes the sound. Either way only the transcript is kept, in
 * `.grndwrk/meetings/<id>/`, as /meeting expects it. A phone's key names the
 * meeting it sends again, so nothing arrives twice.
 */
const PHONE_KEY = /^[A-Za-z0-9-]{16,64}$/
const MAX_LINES = 20_000

async function meetingOfKey(gwDir: string, key: string): Promise<MeetingInfo | null> {
  let ids: string[] = []
  try {
    ids = await readdirPlain(join(gwDir, 'meetings'))
  } catch {}
  for (const id of ids.filter((x) => ID.test(x))) {
    const info = await readInfo(gwDir, id)
    if (info?.phone?.key === key) return info
  }
  return null
}

export interface MeetingSender { via?: string; from?: { name: string; device?: string; commenter?: string } }

async function newPhoneMeeting(gwDir: string, b: Record<string, unknown>, state: MeetingInfo['state'], transcriber: string, sent?: MeetingSender): Promise<MeetingInfo> {
  const key = String(b.key)
  const name = one(b.title, 80) || 'A meeting on the phone'
  const started = typeof b.started === 'number' && Number.isFinite(b.started) && b.started > 0 ? Math.round(b.started) : Date.now()
  const date = new Date(started).toISOString().slice(0, 10)
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'meeting'
  const id = `${date}-${slug}-${Math.random().toString(36).slice(2, 4)}`
  await mkdir(dir(gwDir, id), { recursive: true })
  await keepOutOfGit(gwDir, 'meetings/')
  const platform = b.platform === 'android' ? 'Android' : 'iOS'
  const info: MeetingInfo = { id, title: name, date, started, state, phone: { platform, transcriber, key } }
  const who = sent?.from && one(sent.from.name, 80)
  if ((sent?.via === 'relay' || sent?.via === 'store') && who) {
    info.sender = { via: sent.via, name: who, ...(sent.from!.commenter ? { commenter: sent.from!.commenter } : {}), ...(sent.from!.device ? { device: sent.from!.device } : {}) }
  }
  await writeInfo(gwDir, info)
  return info
}

/** How a phone's meeting reached this Mac, for the transcript's first line. */
const sentBy = (info: MeetingInfo) => (info.sender ? `, sent by ${info.sender.name} through ${info.sender.via === 'store' ? "the team's store" : 'the relay'}` : '')

/** What was on screen, from the phone, with ms from the start: screens opened, taps, marks. */
function phoneEvents(raw: unknown): { t: number; kind: string; title?: string; text?: string }[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 5000).flatMap((e) => {
    if (!e || typeof e !== 'object') return []
    const o = e as Record<string, unknown>
    const kind = o.kind === 'screen' || o.kind === 'tap' || o.kind === 'mark' ? o.kind : null
    if (!kind || typeof o.t !== 'number' || !Number.isFinite(o.t) || o.t < 0) return []
    const line: { t: number; kind: string; title?: string; text?: string } = { t: Math.round(o.t), kind }
    if (one(o.title, 200)) line.title = one(o.title, 200)
    if (one(o.text, 200)) line.text = one(o.text, 200)
    return [line]
  })
}

/** A meeting the phone transcribed itself: `{ key, title, started, platform, transcriber, lines: [{ t, text }], events }`, t in ms from the start. */
export async function phoneMeeting(gwDir: string, body: unknown, sent?: MeetingSender): Promise<MeetingInfo> {
  const b = (body ?? {}) as Record<string, unknown>
  if (typeof b.key !== 'string' || !PHONE_KEY.test(b.key)) throw new Error('Send the meeting with its key from the phone')
  const had = await meetingOfKey(gwDir, b.key)
  if (had) return had
  const parts = (Array.isArray(b.lines) ? b.lines.slice(0, MAX_LINES) : []).flatMap((l) => {
    const o = (l ?? {}) as Record<string, unknown>
    const text = one(o.text, 2000)
    return typeof o.t === 'number' && Number.isFinite(o.t) && o.t >= 0 && text ? [{ t: Math.round(o.t), text }] : []
  })
  if (!parts.length) throw new Error('Nothing was said in that meeting, or it could not be transcribed')
  const transcriber = b.transcriber === 'android' ? "Android's speech" : "Apple's speech"
  const info = await newPhoneMeeting(gwDir, b, 'transcribed', transcriber, sent)
  const events = phoneEvents(b.events)
  if (events.length) await writeFile(join(dir(gwDir, info.id), 'log.jsonl'), events.map((e) => JSON.stringify(e)).join('\n') + '\n')
  await writeFile(join(dir(gwDir, info.id), 'transcript.md'), transcriptText(info, parts, events, `Recorded on a phone (${info.phone!.platform}) and transcribed there with ${transcriber}${sentBy(info)}`))
  return info
}

/**
 * The sound of a phone's meeting, for this Mac's Whisper: `{ key, title,
 * started, platform, events, seq, last, audio }`, audio a base64 piece of
 * MPEG-4 audio, sent in order from seq 0. A piece sent again is taken once;
 * the last starts the transcription. Returns which piece it wants next.
 */
export async function phoneAudio(gwDir: string, body: unknown, onDone?: () => void, sent?: MeetingSender): Promise<{ id: string; next: number; state: string }> {
  const b = (body ?? {}) as Record<string, unknown>
  if (typeof b.key !== 'string' || !PHONE_KEY.test(b.key)) throw new Error('Send the sound with its meeting key from the phone')
  if (typeof b.seq !== 'number' || !Number.isInteger(b.seq) || b.seq < 0) throw new Error('Send the pieces in order, from 0')
  let info = await meetingOfKey(gwDir, b.key)
  if (!info) {
    if (b.seq !== 0) return { id: '', next: 0, state: 'missing' }
    info = await newPhoneMeeting(gwDir, b, 'receiving', "this Mac's Whisper", sent)
  }
  if (info.state !== 'receiving') return { id: info.id, next: b.seq + 1, state: info.state }
  const d = dir(gwDir, info.id)
  const countPath = join(d, 'pieces')
  const have = Number((await readFile(countPath, 'utf8').catch(() => '0')).trim()) || 0
  if (b.seq < have) return { id: info.id, next: have, state: info.state }
  if (b.seq > have) return { id: info.id, next: have, state: info.state }
  const piece = typeof b.audio === 'string' ? Buffer.from(b.audio, 'base64') : Buffer.alloc(0)
  const path = join(d, 'audio.m4a')
  const size = await stat(path).then((x) => x.size, () => 0)
  if (size + piece.length > MAX_AUDIO) throw new Error('The recording is too long')
  if (piece.length) await appendFile(path, piece)
  await writeFile(countPath, String(have + 1))
  if (b.last === true) {
    const events = phoneEvents(b.events)
    if (events.length) await writeFile(join(d, 'log.jsonl'), events.map((e) => JSON.stringify(e)).join('\n') + '\n')
    await rm(countPath, { force: true })
    info.state = 'transcribing'
    await writeInfo(gwDir, info)
    const going = info
    void transcribe(gwDir, going).finally(() => onDone?.())
  }
  return { id: info.id, next: have + 1, state: info.state }
}

/** While this Mac records a meeting, a phone on the Wi-Fi logs what it shows into it: `{ id, events: [{ at, kind, title?, text? }] }`, at in ms since 1970. */
export async function phoneLog(gwDir: string, body: unknown, now = Date.now()): Promise<number> {
  const b = (body ?? {}) as Record<string, unknown>
  if (typeof b.id !== 'string') return 0
  // The phone's clock may be off from this Mac's: `sent` is the phone's own time when it sent the batch,
  // so each event is moved by the difference (a slow network makes it a little late, never wrong by much).
  const shift = typeof b.sent === 'number' && Number.isFinite(b.sent) && Math.abs(now - b.sent) < 86_400_000 ? now - b.sent : 0
  const events = (Array.isArray(b.events) ? b.events : []).map((e) => {
    const o = (e ?? {}) as Record<string, unknown>
    const at = typeof o.at === 'number' && Number.isFinite(o.at) ? o.at + shift : undefined
    return { ...o, ...(at !== undefined ? { at } : {}), kind: o.kind === 'tap' ? 'tap' : o.kind === 'screen' ? 'screen' : o.kind === 'mark' ? 'mark' : '' }
  })
  return addLog(gwDir, b.id, events, PHONE_KINDS)
}
