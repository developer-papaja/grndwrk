import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir as mkdirOwn, mkdtemp, readFile as readFileFs } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { readFile, rename, rm, stat, writeFile } from '../store/fs.js'
import type { NodeStore } from '../store/nodes.js'
import { defuse, owner } from '../store/meetings.js'
import { listScreens } from '../store/screens.js'
import { listFeatures } from '../store/features.js'
import { listPersonas } from '../store/personas.js'
import { readProject } from '../store/project.js'
import { today } from '../store/frontmatter.js'
import { appendEntry, questions, splitBody } from '../shared/thread.js'
import { questionLine, waitingKey } from '../shared/waiting.js'
import { cleanText } from '../shared/text.js'
import { shippedText } from '../rules.js'
import { stateDir } from '../root.js'
import { type LogLine, type MeetingInfo, type Said, type Track, meetingHooks, meetingInfo, mergeTracks, onScreen, trackFile, transcriber, whisperSegments } from './meeting.js'
import { agentEnv, findClaude, hasRestricted, isMeetingId, pathPlaces } from './propose.js'

/**
 * Live help while going through questions together (n_cwrz7t). Only for a
 * meeting the person started with Live on: while it records, grndwrk
 * transcribes the newest sound in short pieces with the person's own Whisper,
 * keeps what was heard (never as the meeting's transcript: that is still made
 * at Stop from the whole sound), and runs the person's own Claude Code beside
 * it, the way Make proposals does it, only tighter: restricted mode, no tools
 * at all, a prompt shipped with grndwrk (`templates/live.md`) that a project
 * cannot change, and an answer as JSON on stdout. It runs about every 20
 * seconds of new talk on the question in front, when the group moves on (on
 * the question they left), and when the one at the keyboard asks. One run at
 * a time; a trigger while one runs waits, and only the latest waits. Every
 * suggestion names the question it belongs to, so one that arrives after the
 * group moved on is never shown as about the next one. Suggestions are kept in
 * the meeting's folder (`live.json`), which git and a team's store leave out.
 */

export type LiveKind = 'followup' | 'explain' | 'answer'
export const LIVE_KINDS: readonly LiveKind[] = ['followup', 'explain', 'answer']
export type LiveTrigger = 'talk' | 'moved' | 'asked'

export interface LiveSuggestion {
  id: string
  kind: LiveKind
  text: string
  why?: string
  /** For an answer to a question with options: the options it picks, exactly as the question has them. */
  picks?: string[]
  /** The question (or what was on screen) it belongs to: a question's waiting key, `thought:<id>` and the like, or `general`. */
  key: string
  /** The thought, screen, feature or persona the question is on. */
  on?: string
  /** What that is called, and the question's first line: what the panel names it by. */
  about: string
  question?: string
  /** When, in ms from the meeting's start. */
  at: number
  trigger: LiveTrigger
  state: 'new' | 'used' | 'dismissed' | 'added'
}

export interface LiveHeard { t: number; end: number; text: string; who?: string; key: string }

export interface LiveSubject { key: string; kind: 'question' | 'thought' | 'screen' | 'feature' | 'general'; id?: string; about: string; question?: string }

/** What the map's tab shows: on or not and why, what runs, what was heard last, and the suggestions not dismissed. */
export interface LiveStatus {
  on: boolean
  problem?: string
  busy?: { key: string; about: string; since: number }
  waiting?: { key: string; about: string }
  listening: boolean
  subject?: LiveSubject
  heard: { t: number; text: string; who?: string }[]
  suggestions: LiveSuggestion[]
}

/** About every 20 seconds of new talk on one question, the agent is asked. */
export const TALK_EVERY = 20_000
/** A pass over the newest sound this often while recording. */
const PASS_EVERY = 8_000
export const LIVE_TIMEOUT = 60_000
/** What the agent reads of the talk: the last two minutes on its question. */
const WINDOW = 120_000
const MAX_SUGGESTIONS = 3

interface Session {
  gwDir: string
  store: NodeStore
  id: string
  info: MeetingInfo
  /** How far each track's own sound is transcribed, in ms of that track. */
  done: Partial<Record<Track, number>>
  size: Partial<Record<Track, number>>
  heard: LiveHeard[]
  subject: LiveSubject | null
  /** When each subject came in front, in ms from the start. */
  stretches: { key: string; from: number }[]
  subjects: Map<string, LiveSubject>
  /** Per subject: up to where (ms) the agent has read the talk. */
  read: Map<string, number>
  busy: { key: string; about: string; since: number; child?: ChildProcess } | null
  /** The agent's process, kept apart from busy so Stop and grndwrk's end always reach it. */
  child?: ChildProcess | null
  pending: { key: string; trigger: LiveTrigger } | null
  passing: Promise<void> | null
  whisper: ChildProcess | null
  timer: NodeJS.Timeout | null
  stopped: boolean
  problem?: string
  onChange: () => void
  path: string
  timeout: number
}

const sessions = new Map<string, Session>()
const keyOf = (gwDir: string, id: string) => `${gwDir}\n${id}`
const folder = (gwDir: string, id: string) => join(gwDir, 'meetings', id)
const plain = (v: unknown, max: number) => (typeof v === 'string' ? cleanText(v).replace(/\s+/g, ' ').trim().slice(0, max) : '')

export interface LiveOptions {
  /** Where to find `claude`, whisper and ffmpeg are found as for the transcript. */
  path?: string
  timeout?: number
  /** Told when a suggestion came, or what runs changed: the map's tab asks again. */
  onChange?: () => void
}

/**
 * Whether live help can run on this Mac: the person's Claude Code (with
 * restricted mode), whisper.cpp with a model, and ffmpeg. Null when it can,
 * else why not, in plain words. The meeting records either way.
 */
export async function liveProblem(gwDir: string, path = process.env.PATH ?? ''): Promise<string | null> {
  const t = await transcriber(gwDir)
  if (!t.command) return 'Live needs whisper.cpp on this Mac (brew install whisper-cpp). The meeting records as usual.'
  if (!t.model) return 'Live needs a Whisper model (a ggml-*.bin file). The meeting records as usual.'
  if (!(await findOnPath('ffmpeg', path))) return 'Live needs ffmpeg on this Mac (brew install ffmpeg). The meeting records as usual.'
  const claude = await findClaude(path)
  if (!claude) return 'Live needs Claude Code on this Mac. The meeting records as usual.'
  if (!(await hasRestricted(claude, agentEnv(path)))) return 'Your Claude Code is too old for Live (update it: claude update). The meeting records as usual.'
  return null
}

async function findOnPath(name: string, path: string): Promise<string | null> {
  for (const place of pathPlaces(path)) {
    if (existsSync(join(place, name))) return join(place, name)
  }
  return existsSync(`/opt/homebrew/bin/${name}`) ? `/opt/homebrew/bin/${name}` : null
}

/** Start live help on a meeting that records with Live on. Again on the same meeting does nothing. */
export async function startLive(gwDir: string, store: NodeStore, id: string, opts: LiveOptions = {}): Promise<boolean> {
  if (!isMeetingId(id)) return false
  const k = keyOf(gwDir, id)
  if (sessions.has(k)) return true
  const info = await meetingInfo(gwDir, id)
  if (!info?.live || info.state !== 'recording') return false
  const kept = await readLive(gwDir, id)
  const s: Session = {
    gwDir, store, id, info,
    done: kept.done ?? {}, size: {}, heard: kept.heard ?? [],
    subject: null, stretches: [], subjects: new Map(), read: new Map(),
    busy: null, pending: null, passing: null, whisper: null, timer: null, stopped: false,
    onChange: opts.onChange ?? (() => {}), path: opts.path ?? process.env.PATH ?? '', timeout: opts.timeout ?? LIVE_TIMEOUT,
  }
  sessions.set(k, s)
  stopWithGrndwrk()
  s.timer = setInterval(() => void pass(s).then(() => afterPass(s)), PASS_EVERY)
  s.timer.unref()
  return true
}

/** Stop live help: its transcribing and its agent end at once; what was heard goes, the suggestions stay. */
export async function stopLive(gwDir: string, id: string): Promise<void> {
  const s = sessions.get(keyOf(gwDir, id))
  if (!s) {
    // A meeting stopped after grndwrk restarted: no session, but what was heard still goes.
    if (!isMeetingId(id)) return
    for (const f of ['live-mic.wav', 'live-call.wav', 'live-mic.json', 'live-call.json']) await rm(join(folder(gwDir, id), f), { force: true })
    const kept = await readLive(gwDir, id)
    if (kept.heard?.length || kept.done) await writeLive(gwDir, id, { suggestions: kept.suggestions })
    return
  }
  s.stopped = true
  sessions.delete(keyOf(gwDir, id))
  if (s.timer) clearInterval(s.timer)
  for (const child of [s.busy?.child, s.child, s.whisper]) child?.kill('SIGKILL')
  s.busy = null
  s.pending = null
  await s.passing?.catch(() => {})
  for (const f of ['live-mic.wav', 'live-call.wav', 'live-mic.json', 'live-call.json']) await rm(join(folder(gwDir, id), f), { force: true })
  const kept = await readLive(gwDir, id)
  await writeLive(gwDir, id, { suggestions: kept.suggestions })
}

meetingHooks.stopping = stopLive
meetingHooks.logged = (gwDir, id, lines) => {
  const s = sessions.get(keyOf(gwDir, id))
  if (s) onLogged(s, lines)
}

/** Every live help ends with grndwrk. */
export function stopAllLive(): void {
  for (const s of sessions.values()) {
    s.stopped = true
    if (s.timer) clearInterval(s.timer)
    for (const child of [s.busy?.child, s.child, s.whisper]) child?.kill('SIGKILL')
  }
  sessions.clear()
}
let watchingExit = false
function stopWithGrndwrk() {
  if (watchingExit) return
  watchingExit = true
  process.once('exit', stopAllLive)
}

export function isLive(gwDir: string, id: string): boolean {
  return sessions.has(keyOf(gwDir, id))
}

interface LiveFile { suggestions: LiveSuggestion[]; heard?: LiveHeard[]; done?: Partial<Record<Track, number>> }

async function readLive(gwDir: string, id: string): Promise<LiveFile> {
  try {
    const f = JSON.parse(await readFile(join(folder(gwDir, id), 'live.json'), 'utf8')) as LiveFile
    return { suggestions: Array.isArray(f.suggestions) ? f.suggestions : [], heard: Array.isArray(f.heard) ? f.heard : [], done: f.done && typeof f.done === 'object' ? f.done : {} }
  } catch {
    return { suggestions: [] }
  }
}

async function writeLive(gwDir: string, id: string, f: LiveFile): Promise<void> {
  const path = join(folder(gwDir, id), 'live.json')
  if (!existsSync(folder(gwDir, id))) return
  await writeFile(`${path}.tmp`, JSON.stringify(f, null, 2) + '\n')
  await rename(`${path}.tmp`, path)
}

/** What the map's tab shows for a meeting. */
export async function liveStatus(gwDir: string, id: string): Promise<LiveStatus> {
  const s = sessions.get(keyOf(gwDir, id))
  const f = await readLive(gwDir, id)
  const heard = (s?.heard ?? []).slice(-6).map((h) => ({ t: h.t, text: h.text, ...(h.who ? { who: h.who } : {}) }))
  return {
    on: !!s,
    ...(s?.problem ? { problem: s.problem } : {}),
    ...(s?.busy ? { busy: { key: s.busy.key, about: s.busy.about, since: s.busy.since } } : {}),
    ...(s?.pending ? { waiting: { key: s.pending.key, about: s.subjects.get(s.pending.key)?.about ?? '' } } : {}),
    listening: !!s && !s.stopped,
    ...(s?.subject ? { subject: s.subject } : {}),
    heard,
    suggestions: f.suggestions.filter((x) => x.state !== 'dismissed').slice(-40),
  }
}

/** The map logged what is in front: a question, a thought, a screen, or a view. Moving on asks the agent about the question left. */
function onLogged(s: Session, lines: LogLine[]) {
  for (const e of lines) {
    let next: LiveSubject | null = null
    if (e.kind === 'question' && e.id && e.where) next = { key: e.where, kind: 'question', id: e.id, about: e.title ?? e.id, question: e.text }
    else if ((e.kind === 'thought' || e.kind === 'screen' || e.kind === 'feature') && e.id) next = { key: `${e.kind}:${e.id}`, kind: e.kind, id: e.id, about: e.title ?? e.id }
    else if (e.kind === 'view') next = { key: 'general', kind: 'general', about: 'The meeting' }
    else continue
    if (next.key === s.subject?.key) continue
    const left = s.subject
    s.subject = next
    s.subjects.set(next.key, next)
    s.stretches.push({ key: next.key, from: e.t })
    // Moved on: what was said on the question just left is read once more, under its own name.
    if (left && left.kind !== 'general') {
      void pass(s).then(() => {
        if (newTalk(s, left.key) > 0) trigger(s, left.key, 'moved')
      })
    }
    s.onChange()
  }
}

/** Ask the agent now, about the question in front (or the one the tab names, when it was in front during this meeting). */
export async function askLive(gwDir: string, id: string, key?: string): Promise<boolean> {
  const s = sessions.get(keyOf(gwDir, id))
  if (!s) return false
  const k = key && s.subjects.has(key) ? key : (s.subject?.key ?? 'general')
  if (!s.subjects.has(k)) s.subjects.set(k, { key: 'general', kind: 'general', about: 'The meeting' })
  await pass(s)
  trigger(s, k, 'asked')
  return true
}

/** ms of talk heard on a subject that the agent has not read yet. */
function newTalk(s: Session, key: string): number {
  const after = s.read.get(key) ?? -1
  return s.heard.filter((h) => h.key === key && h.end > after).reduce((n, h) => n + Math.max(500, h.end - Math.max(h.t, after)), 0)
}

function afterPass(s: Session) {
  if (s.stopped || !s.subject || s.subject.kind === 'general') return
  if (newTalk(s, s.subject.key) >= TALK_EVERY) trigger(s, s.subject.key, 'talk')
}

function trigger(s: Session, key: string, why: LiveTrigger) {
  if (s.stopped) return
  if (s.busy) {
    // Only the latest waits; the one running is never asked twice about the same.
    if (!(s.busy.key === key && why === 'talk')) s.pending = { key, trigger: why }
    s.onChange()
    return
  }
  void runAgent(s, key, why)
}

/** The subject a moment of the meeting belongs to: what was in front then. */
function keyAt(s: Session, t: number): string {
  let k = 'general'
  for (const st of s.stretches) if (st.from <= t + 500) k = st.key
  return k
}

/** Lines whisper makes up on silence or noise, in the languages people here speak. */
const MADE_UP = /^(thanks? (you )?for watching[.!]*|thank you[.!]*|tack (för att (ni|du) )?(har )?(tittat|lyssnat)[.!]*|undertext(er|ning).*|subtitles? by.*|textning.*|\.+|♪+)$/i

/**
 * One pass over the newest sound of each track: the part not read yet goes
 * through ffmpeg and Whisper. A segment that runs into the end of the sound
 * may be cut mid word: it waits for the next pass, unless it has waited long.
 */
async function pass(s: Session): Promise<void> {
  if (s.passing) return s.passing
  s.passing = (async () => {
    try {
      const t = await transcriber(s.gwDir)
      const ffmpeg = await findOnPath('ffmpeg', s.path)
      if (!t.command || !t.model || !ffmpeg) {
        s.problem = 'Whisper or ffmpeg is gone from this Mac: live help stopped listening. The meeting records as usual.'
        return
      }
      s.info = (await meetingInfo(s.gwDir, s.id)) ?? s.info
      const got: Partial<Record<Track, Said[]>> = {}
      for (const track of (s.info.call ? ['mic', 'call'] : ['mic']) as Track[]) {
        if (s.stopped) return
        got[track] = await passTrack(s, track, ffmpeg, t.command, t.model)
      }
      const said = s.info.call ? mergeTracks(got.mic ?? [], got.call ?? []) : (got.mic ?? [])
      if (!said.length || s.stopped) return
      for (const x of said) s.heard.push({ t: x.t, end: x.end ?? x.t, text: x.text, ...(x.who ? { who: x.who } : {}), key: keyAt(s, x.t) })
      s.heard.sort((a, b) => a.t - b.t)
      if (s.heard.length > 400) s.heard = s.heard.slice(-400)
      const f = await readLive(s.gwDir, s.id)
      await writeLive(s.gwDir, s.id, { suggestions: f.suggestions, heard: s.heard.slice(-200), done: s.done })
      if (s.problem?.startsWith('Transcribing')) delete s.problem
      s.onChange()
    } catch (err) {
      if (!s.stopped) s.problem = `Transcribing live failed: ${plain((err as Error).message, 200)}`
    } finally {
      s.passing = null
    }
  })()
  return s.passing
}

async function passTrack(s: Session, track: Track, ffmpeg: string, whisper: string, model: string): Promise<Said[]> {
  const d = folder(s.gwDir, s.id)
  const file = join(d, trackFile(track))
  const size = await stat(file).then((x) => x.size, () => 0)
  if (!size || size === s.size[track]) return []
  const from = s.done[track] ?? 0
  const wav = join(d, `live-${track}.wav`)
  const out = join(d, `live-${track}`)
  try {
    // The part from where the last pass stopped; ffmpeg reads a recording that is still growing.
    // At most 45 seconds a pass, so a backlog is worked off a piece at a time and never grows past Whisper's minute.
    await runTool(s, ffmpeg, ['-y', '-loglevel', 'error', '-ss', (from / 1000).toFixed(3), '-i', file, '-t', '45', '-ar', '16000', '-ac', '1', wav], 30_000, false)
    const pcm = await readFileFs(wav)
    const len = Math.max(0, Math.round(((pcm.length - 44) / 32000) * 1000))
    if (len < 1500) return []
    s.size[track] = size
    // Quiet: nothing for Whisper, which makes words up on silence.
    if (quiet(pcm)) {
      s.done[track] = from + Math.max(0, len - 500)
      return []
    }
    try {
      await runTool(s, whisper, ['-m', model, '-l', 'auto', '-f', wav, '-oj', '-of', out, '-np'], 60_000, true)
    } catch (err) {
      // A piece Whisper could not read is passed over, so the next pass does not try the same sound again forever.
      s.done[track] = from + Math.max(0, len - 1500)
      throw err
    }
    const segs = whisperSegments(JSON.parse(await readFile(`${out}.json`, 'utf8')), 0)
    // A segment that ends a sentence is whole even at the very end; one cut off by the end of the sound waits.
    const whole = segs.filter((x, i) => (x.end ?? x.t) <= len - 1200 || (i === segs.length - 1 && /[.!?…]$/.test(x.text.trim())))
    const keep = whole.length ? whole : len > 12_000 ? segs : []
    if (!keep.length) {
      // Sound with no words in it (a fan, music, typing): passed over once it is long, never read again.
      if (len > 12_000) s.done[track] = from + Math.max(0, len - 1500)
      return []
    }
    s.done[track] = from + (keep.at(-1)!.end ?? keep.at(-1)!.t)
    const offset = s.info.tracks?.[track] ?? 0
    return keep
      .filter((x) => !MADE_UP.test(x.text.trim()))
      .map((x) => ({ t: x.t + from + offset, end: (x.end ?? x.t) + from + offset, text: plain(x.text, 600) }))
      .filter((x) => x.text)
  } finally {
    for (const f of [wav, `${out}.json`]) await rm(f, { force: true })
  }
}

/** Whether 16-bit PCM holds no speech: no half second of it louder than a quiet room. */
export function quiet(pcm: Buffer, threshold = 300): boolean {
  const samples = Math.floor((pcm.length - 44) / 2)
  const win = 8000
  for (let start = 0; start < samples; start += win) {
    let sum = 0
    let n = 0
    for (let i = start; i < Math.min(samples, start + win); i++) {
      const v = pcm.readInt16LE(44 + i * 2)
      sum += v * v
      n++
    }
    if (n && Math.sqrt(sum / n) > threshold) return false
  }
  return true
}

function runTool(s: Session, cmd: string, args: string[], timeout: number, track: boolean): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], shell: false, windowsHide: true })
    if (track) s.whisper = child
    let err = ''
    child.stderr?.on('data', (b: Buffer) => (err = (err + b.toString('utf8')).slice(-2000)))
    const timer = setTimeout(() => child.kill('SIGKILL'), timeout)
    child.once('error', (e) => {
      clearTimeout(timer)
      fail(e)
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (track) s.whisper = null
      if (s.stopped) return fail(new Error('stopped'))
      code === 0 ? done() : fail(new Error(err.split('\n').filter(Boolean).slice(-2).join(' ') || `exited with ${code}`))
    })
  })
}

/** What a question is, from the map: its thought, screen, feature or persona, the question in full, its options and the thread before it. */
async function questionContext(s: Session, subject: LiveSubject): Promise<{ about: string; notes: string; thread: string; question?: string; options: string[]; on?: string }> {
  const id = subject.id
  let title = subject.about
  let body = ''
  let kindLabel = 'The thought'
  if (id?.startsWith('n_')) {
    const n = await s.store.get(id).catch(() => null)
    if (n) ({ title, body } = n)
  } else if (id?.startsWith('p_')) {
    const sc = (await listScreens(s.gwDir)).find((x) => x.id === id)
    if (sc) ({ title, body } = { title: sc.title, body: `${sc.purpose ? `Purpose: ${sc.purpose}\n\n` : ''}${sc.body}` })
    kindLabel = 'The screen'
  } else if (id?.startsWith('f_')) {
    const f = (await listFeatures(s.gwDir)).find((x) => x.id === id)
    if (f) ({ title, body } = { title: f.name, body: `${f.purpose ? `Purpose: ${f.purpose}\n\n` : ''}${f.body}` })
    kindLabel = 'The feature'
  } else if (id?.startsWith('pe_')) {
    const pe = (await listPersonas(s.gwDir)).find((x) => x.id === id)
    if (pe) ({ title, body } = { title: pe.name, body: `${pe.summary ? `${pe.summary}\n\n` : ''}${pe.body}` })
    kindLabel = 'The persona'
  }
  const { notes, entries } = splitBody(body)
  const qs = subject.kind === 'question' && id ? questions(body) : []
  const q = qs.find((x) => waitingKey(id!, x.question) === subject.key)
  const before = q ? entries.slice(Math.max(0, q.entry - 4), q.entry) : entries.slice(-3)
  const thread = before.map((e) => `${e.who === 'you' ? 'The person' : e.who === 'claude-asks' ? 'Their agent asked' : 'Their agent'} (${e.date}): ${plain(e.text, 600)}`).join('\n') || '(nothing)'
  return {
    about: `${kindLabel}: ${plain(title, 200)}${id ? ` (${id})` : ''}\n\n${cleanText(notes, true).trim().slice(0, 1500) || '(no notes)'}`,
    notes,
    thread,
    ...(q ? { question: q.question } : subject.question ? { question: subject.question } : {}),
    options: q?.options ?? [],
    ...(id ? { on: id } : {}),
  }
}

/** The fixed prompt, filled in. Each part is put in once, never read again for placeholders. */
export async function livePrompt(parts: Record<'LANGUAGE' | 'SUBJECT' | 'ABOUT' | 'THREAD' | 'SCREEN' | 'EARLIER' | 'TRANSCRIPT', string>): Promise<string> {
  // Through the shared paragraphs like every shipped prompt (src/rules.ts); it names none today, since they speak of the map's files and this agent has no tools.
  const text = shippedText('templates/live.md')
  // Nothing from the map or the talk may close the block it sits in.
  // No tag at all can be written by what is filled in: every "<" becomes a look-alike, so no block is closed or opened however it is spelled.
  const safe = (v: string) => defuse(cleanText(v, true)).replace(/</g, '‹')
  return text.replace(/\{\{(LANGUAGE|SUBJECT|ABOUT|THREAD|SCREEN|EARLIER|TRANSCRIPT)\}\}/g, (_m, k: keyof typeof parts) => safe(parts[k]).replace(/\s+/g, k === 'LANGUAGE' ? ' ' : '$&'))
}

/** The schema the agent answers in. */
export const LIVE_SCHEMA = JSON.stringify({
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      maxItems: MAX_SUGGESTIONS,
      items: {
        type: 'object',
        properties: { kind: { type: 'string', enum: LIVE_KINDS }, text: { type: 'string' }, why: { type: 'string' }, picks: { type: 'array', items: { type: 'string' } } },
        required: ['kind', 'text'],
      },
    },
  },
  required: ['suggestions'],
})

/** What the agent is given: nothing to run, read or write, only the prompt; outside the project, so no repository's CLAUDE.md is read. */
export function liveArgs(): string[] {
  return ['-p', '--restricted', '--tools', '', '--permission-mode', 'dontAsk', '--disallowedTools', 'Bash,Read,Glob,Grep,Edit,Write,WebFetch,WebSearch,NotebookEdit,mcp__*', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json', '--json-schema', LIVE_SCHEMA]
}

/** The agent's answer, checked: known kinds, short plain text, picks only from the question's own options. */
export function readAnswer(stdout: string, opts: { options: string[]; question: boolean }): { kind: LiveKind; text: string; why?: string; picks?: string[] }[] {
  let out: unknown
  try {
    const r = JSON.parse(stdout) as { structured_output?: unknown; result?: unknown }
    out = r.structured_output ?? (typeof r.result === 'string' ? JSON.parse(r.result.slice(r.result.indexOf('{'), r.result.lastIndexOf('}') + 1)) : null)
  } catch {
    return []
  }
  const list = (out as { suggestions?: unknown })?.suggestions
  if (!Array.isArray(list)) return []
  return list.slice(0, MAX_SUGGESTIONS).flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>
    const kind = LIVE_KINDS.includes(o.kind as LiveKind) ? (o.kind as LiveKind) : null
    const text = plain(o.text, 600).replace(/[–—]/g, ',')
    if (!kind || !text || (kind === 'answer' && !opts.question)) return []
    const why = plain(o.why, 300).replace(/[–—]/g, ',')
    const picks = Array.isArray(o.picks) ? o.picks.filter((p): p is string => typeof p === 'string' && opts.options.includes(p)) : []
    return [{ kind, text, ...(why ? { why } : {}), ...(kind === 'answer' && picks.length ? { picks } : {}) }]
  })
}

const clock = (ms: number) => `${String(Math.floor(ms / 60_000)).padStart(2, '0')}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`

let emptyDir: string | null = null

async function runAgent(s: Session, key: string, why: LiveTrigger): Promise<void> {
  const subject = s.subjects.get(key) ?? { key, kind: 'general' as const, about: 'The meeting' }
  s.busy = { key, about: subject.about, since: Date.now() }
  s.onChange()
  try {
    const claude = await findClaude(s.path)
    if (!claude) throw new Error('Claude Code was not found on this Mac')
    const ctx = subject.kind === 'general' ? { about: '(the meeting in general)', thread: '(nothing)', options: [] as string[], question: undefined, on: undefined } : await questionContext(s, subject)
    const lastEnd = s.heard.filter((h) => h.key === key).at(-1)?.end ?? 0
    const lines = s.heard.filter((h) => (subject.kind === 'general' ? true : h.key === key) && h.end >= lastEnd - WINDOW)
    const read = s.read.get(key) ?? -1
    const transcript = lines.map((h) => `[${clock(h.t)}]${h.end > read ? ' (new)' : ''} ${h.who ? `${h.who}: ` : ''}${h.text}`).join('\n') || '(nothing heard yet)'
    const log = await readFile(join(folder(s.gwDir, s.id), 'log.jsonl'), 'utf8').catch(() => '')
    const screen = log.split('\n').filter(Boolean).slice(-8).flatMap((l) => {
      try {
        const e = JSON.parse(l) as LogLine
        return [`${clock(e.t)} ${onScreen(e)}`]
      } catch {
        return []
      }
    }).join('\n') || '(nothing)'
    const before = (await readLive(s.gwDir, s.id)).suggestions.filter((x) => x.key === key).slice(-8)
    const earlier = before.map((x) => `- ${x.kind}: ${x.text}`).join('\n') || '(nothing)'
    const language = plain((await readProject(s.gwDir)).data.language, 60)
    const question = subject.kind === 'question' ? (ctx.question ?? subject.question ?? '') : ''
    const subjectText = question
      ? `A question they go through now${why === 'moved' ? ' (they just moved on from it: suggest what is still worth taking back to it)' : ''}:\n${question}${ctx.options.length ? `\n\nOptions to pick from:\n${ctx.options.map((o) => `- ${o}`).join('\n')}` : ''}`
      : `No question: they talk about what is on screen (${subject.about}). Suggest only follow-up questions and explanations, no answers.`
    const prompt = await livePrompt({
      LANGUAGE: language ? (language === 'ASD-STE100' ? 'Simplified Technical English (ASD-STE100)' : language) : 'the language they speak in the transcript',
      SUBJECT: subjectText,
      ABOUT: ctx.about,
      THREAD: ctx.thread,
      SCREEN: screen,
      EARLIER: earlier,
      TRANSCRIPT: transcript,
    })
    // An empty folder of this user's own (never the shared /tmp on Linux, where someone else could put a CLAUDE.md above it).
    if (!emptyDir) {
      await mkdirOwn(join(stateDir(), 'live'), { recursive: true, mode: 0o700 })
      emptyDir = await mkdtemp(join(stateDir(), 'live', 'run-'))
    }
    // Stopped while getting ready: nothing is started after Stop.
    if (s.stopped) return
    // The prompt goes in on stdin, never as an argument another user of this Mac could read in the process list.
    const child = spawn(claude, liveArgs(), { cwd: emptyDir, env: agentEnv(s.path), stdio: ['pipe', 'pipe', 'pipe'], shell: false, windowsHide: true })
    s.child = child
    if (s.busy) s.busy.child = child
    child.stdin?.on('error', () => {})
    child.stdin?.end(prompt)
    const readTo = lastEnd
    let out = ''
    let err = ''
    child.stdout?.on('data', (b: Buffer) => (out = (out + b.toString('utf8')).slice(-200_000)))
    child.stderr?.on('data', (b: Buffer) => (err = (err + b.toString('utf8')).slice(-4000)))
    const timer = setTimeout(() => child.kill('SIGKILL'), s.timeout)
    const code = await new Promise<number | null>((done) => {
      child.once('error', () => done(-1))
      child.once('close', (c) => done(c))
    })
    clearTimeout(timer)
    if (s.child === child) s.child = null
    if (s.stopped) return
    if (code !== 0) throw new Error(code === null ? `it took more than ${Math.round(s.timeout / 1000)} seconds` : plain(err.split('\n').filter(Boolean).slice(-1)[0] ?? `exited with ${code}`, 200))
    s.read.set(key, readTo)
    const got = readAnswer(out, { options: ctx.options, question: !!question })
    if (s.problem?.startsWith('Your agent')) delete s.problem
    if (got.length) {
      const f = await readLive(s.gwDir, s.id)
      const at = Date.now() - s.info.started
      for (const g of got) {
        f.suggestions.push({ id: `ls_${randomBytes(4).toString('hex')}`, ...g, key, ...(ctx.on ? { on: ctx.on } : {}), about: plain(subject.about, 200), ...(question ? { question: questionLine(question).slice(0, 300) } : {}), at, trigger: why, state: 'new' })
      }
      await writeLive(s.gwDir, s.id, { ...f, heard: s.heard.slice(-200), done: s.done })
    }
  } catch (err) {
    if (!s.stopped) s.problem = `Your agent could not help this time: ${plain((err as Error).message, 200)}`
  } finally {
    if (!s.stopped) {
      s.busy = null
      const next = s.pending
      s.pending = null
      s.onChange()
      if (next) trigger(s, next.key, next.trigger)
    }
  }
}

/** A suggestion used (put in the answer box) or dismissed. */
export async function markSuggestion(gwDir: string, id: string, sid: string, state: 'used' | 'dismissed'): Promise<LiveSuggestion | null> {
  const f = await readLive(gwDir, id)
  const x = f.suggestions.find((y) => y.id === sid)
  if (!x) return null
  x.state = state
  await writeLive(gwDir, id, f)
  return x
}

/**
 * A follow-up question added to the map, on the press of the one at the
 * keyboard: a question from the agent (`claude-asks`) in the thread of what
 * the question was on, saying where it came from.
 */
export async function addFollowUp(gwDir: string, store: NodeStore, id: string, sid: string): Promise<{ on: string } | null> {
  const f = await readLive(gwDir, id)
  const x = f.suggestions.find((y) => y.id === sid)
  if (x?.kind !== 'followup' || x.state === 'added') return null
  if (!x.on) throw new Error('It is about no thought, screen or feature to ask it on')
  const o = await owner(gwDir, store, x.on)
  if (!o) throw new Error(`${x.on} is not in the map`)
  const info = await meetingInfo(gwDir, id)
  const from = `Suggested live in the meeting "${info?.title ?? id}"${info?.date ? ` on ${info.date}` : ''}${x.question ? `, while you talked about "${x.question}"` : ''}.`
  await o.write(appendEntry(o.body, 'claude-asks', defuse(`${from}\n\n${x.text}`), today()))
  x.state = 'added'
  await writeLive(gwDir, id, f)
  return { on: o.id }
}

/** For tests: what was heard, as if Whisper had heard it now, on what was in front at that moment. */
export function heardForTests(gwDir: string, id: string, said: { t: number; end: number; text: string }[]): void {
  const s = sessions.get(keyOf(gwDir, id))
  if (!s) return
  for (const x of said) s.heard.push({ ...x, key: keyAt(s, x.t) })
}

/** For tests: wait until no agent runs for a meeting. */
export async function liveSettled(gwDir: string, id: string, timeout = 10_000): Promise<void> {
  const until = Date.now() + timeout
  const s = () => sessions.get(keyOf(gwDir, id))
  while ((s()?.busy || s()?.pending || s()?.passing) && Date.now() < until) await new Promise((r) => setTimeout(r, 20))
  await new Promise((r) => setTimeout(r, 30))
}
