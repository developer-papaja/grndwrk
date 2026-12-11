import type { ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'

/**
 * Starting and stopping a meeting from the product's Comment button (n_izim2g).
 * The map's tab records (its MediaRecorder lives through the product's page
 * loads), so the button asks it. A tab in the background has no live
 * connection and its timers are slowed, so each map tab (one at a time, by a
 * Web Lock, and the tab that records) keeps a held request here, answered at
 * once when the button asks and after a while with nothing. A held request's
 * answer reaches a background tab at once: only timers are slowed, never the
 * network. The tab answers what came of it, which goes back to the button.
 */
export type Mic = 'granted' | 'prompt' | 'denied' | 'unknown'
export const MICS: readonly Mic[] = ['granted', 'prompt', 'denied', 'unknown']
export const isMic = (v: unknown): v is Mic => MICS.includes(v as Mic)

/** What the button is told: started, stopped, or why not, in a word it turns into words of its own. */
export type RemoteResult = 'started' | 'stopped' | 'recording' | 'no-tab' | 'mic-ask' | 'mic-denied' | 'timeout' | 'failed'
export const RESULTS: readonly RemoteResult[] = ['started', 'stopped', 'recording', 'no-tab', 'mic-ask', 'mic-denied', 'timeout', 'failed']

export interface Command { rid: string; kind: 'start' | 'stop'; title?: string; path?: string; id?: string }

interface Waiter { res: ServerResponse; recording: string; timer: ReturnType<typeof setTimeout> }

const waiters = new Set<Waiter>()
const answers = new Map<string, (r: { result: RemoteResult; id?: string; problem?: string }) => void>()
/** The microphone permission the map's tabs last said they have (one origin, so one for all). */
let mic: Mic = 'unknown'
let micAt = 0
/** When a tab last waited while recording each meeting: a recording without its tab went away. */
const recSeen = new Map<string, number>()
const upSince = Date.now()

export const HOLD_MS = 25_000
export const ANSWER_MS = 6_000
const FIND_MS = 2_000

export function noteMic(m: unknown): void {
  if (!isMic(m)) return
  mic = m
  micAt = Date.now()
}

/** Whether a map tab waits now (or did a moment ago), and its microphone, for the button before it asks. */
export function mapTab(): { tab: boolean; mic: Mic } {
  const now = Date.now()
  return { tab: waiters.size > 0 || now - lastLeft < 5_000, mic: now - micAt < 10 * 60_000 ? mic : 'unknown' }
}
let lastLeft = 0

/** A map tab waits for the button's Start or Stop; `recording` names the meeting it records, if any. */
export function waitForCommand(res: ServerResponse, recording: string, holdMs = HOLD_MS): void {
  const rec = /^[A-Za-z0-9_-]{1,64}$/.test(recording) ? recording : ''
  if (rec) recSeen.set(rec, Date.now())
  const w: Waiter = {
    res,
    recording: rec,
    timer: setTimeout(() => {
      if (!waiters.delete(w)) return
      lastLeft = Date.now()
      res.writeHead(204).end()
    }, holdMs),
  }
  waiters.add(w)
  res.on('close', () => {
    clearTimeout(w.timer)
    if (waiters.delete(w)) lastLeft = Date.now()
    if (rec) recSeen.set(rec, Date.now())
  })
}

/** The recording tab of a meeting has not waited for a while: it was closed or the browser stopped it. */
export function recordingLost(id: string, now = Date.now()): boolean {
  if ([...waiters].some((w) => w.recording === id)) return false
  const seen = Math.max(recSeen.get(id) ?? 0, upSince)
  return now - seen > 45_000
}

async function pickWaiter(want: (w: Waiter) => boolean, withinMs: number): Promise<Waiter | null> {
  const until = Date.now() + withinMs
  for (;;) {
    const w = [...waiters].find(want)
    if (w) return w
    if (Date.now() >= until) return null
    await new Promise((ok) => setTimeout(ok, 100))
  }
}

/**
 * Hand a command to a map tab and wait for what came of it. Start goes to any
 * tab that does not record, only when the microphone was allowed (a prompt in a
 * tab nobody looks at would wait for ever); Stop goes to the tab recording it.
 */
export async function askTab(cmd: Omit<Command, 'rid'>, answerMs = ANSWER_MS): Promise<{ result: RemoteResult; id?: string; problem?: string }> {
  if (cmd.kind === 'start') {
    const m = mapTab().mic
    if (m === 'denied') return { result: 'mic-denied' }
    if (m === 'prompt') return { result: 'mic-ask' }
  }
  const t0 = Date.now()
  const w = await pickWaiter(cmd.kind === 'stop' ? (x) => x.recording === cmd.id : (x) => !x.recording, Math.min(FIND_MS, answerMs))
  if (!w) return { result: cmd.kind === 'stop' ? 'timeout' : 'no-tab' }
  waiters.delete(w)
  clearTimeout(w.timer)
  const rid = `rq_${randomBytes(8).toString('hex')}`
  const answered = new Promise<{ result: RemoteResult; id?: string; problem?: string }>((ok) => {
    const timer = setTimeout(() => (answers.delete(rid), ok({ result: 'timeout' })), Math.max(500, answerMs - (Date.now() - t0)))
    answers.set(rid, (r) => (clearTimeout(timer), answers.delete(rid), ok(r)))
  })
  w.res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ command: { ...cmd, rid } }))
  return answered
}

/** What a tab says came of a command. False when nothing waits for that answer (too late, or made up). */
export function answerCommand(rid: string, body: { result?: unknown; id?: unknown; problem?: unknown }): boolean {
  const done = answers.get(rid)
  if (!done || !RESULTS.includes(body.result as RemoteResult)) return false
  done({
    result: body.result as RemoteResult,
    ...(typeof body.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(body.id) ? { id: body.id } : {}),
    ...(typeof body.problem === 'string' ? { problem: body.problem.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ').slice(0, 200) } : {}),
  })
  return true
}

/** How many map tabs wait now. */
export const waitingNow = (): number => waiters.size

/** For tests: forget every tab and answer. */
export function resetRemote(): void {
  for (const w of waiters) clearTimeout(w.timer)
  waiters.clear()
  answers.clear()
  recSeen.clear()
  mic = 'unknown'
  micAt = 0
  lastLeft = 0
}
