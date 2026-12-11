import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, readFile as readFileFs } from 'node:fs/promises'
import { delimiter, dirname, isAbsolute, join } from 'node:path'
import { readFile, rename, rm, writeFile } from '../store/fs.js'
import { cleanText } from '../shared/text.js'
import { meetingInfo } from './meeting.js'
import { setAsideProposals } from '../store/meetings.js'
import { keepOutOfGit } from '../store/gitignore.js'
import { PACKAGE_ROOT } from '../root.js'
import { fillShared } from '../rules.js'

/**
 * Make proposals (n_izim2g): the Inbox's button runs the person's own agent,
 * `claude -p "/meeting .grndwrk/meetings/<id>"`, on a transcribed meeting.
 * Only when pressed, never by itself, on this Mac with the person's own
 * Claude Code login (no API key). The agent reads a transcript, which is a
 * report from whoever was in the meeting, so it runs with as little as it
 * needs: reading the project, writing inside that meeting's folder only, no
 * shell and no web. What it is doing is kept in the meeting's folder,
 * `propose.json`: running, or why it failed; proposals.json appearing is done.
 */
export const MEETING_ID = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/
const MAX_ID = 64
export const PROPOSE_TIMEOUT = 10 * 60_000
/** Kept of what the agent printed, from the end. */
const KEEP_OUTPUT = 64 * 1024

export interface ProposeState {
  state: 'proposing' | 'failed'
  since: number
  /** The grndwrk that started it: one left by a grndwrk that stopped is no longer running. */
  pid: number
  problem?: string
  /** Why it is not running: Claude Code not found, it failed, it took too long, or the person stopped it. */
  why?: 'missing' | 'failed' | 'timeout' | 'stopped'
}

export interface ProposeOptions {
  /** Where to look for `claude`, the PATH given to it too. The shell's PATH by default. */
  path?: string
  timeout?: number
  /** Told when the state changed, to update the Inbox. */
  onChange?: () => void
  /** Run again on a meeting it made proposals from before (More, Run your agent on it again). */
  again?: boolean
}

const running = new Map<string, ChildProcess>()
/** Runs the person stopped: ended by Stop, not failed. */
const stopping = new Set<string>()
const starting = new Set<string>()
let watchingExit = false

const folder = (gwDir: string, id: string) => join(gwDir, 'meetings', id)
const stateFile = (gwDir: string, id: string) => join(folder(gwDir, id), 'propose.json')
const keyOf = (gwDir: string, id: string) => `${gwDir}\n${id}`

export const isMeetingId = (id: unknown): id is string => typeof id === 'string' && id.length <= MAX_ID && MEETING_ID.test(id)

/** What Make proposals is doing for a meeting, as the Inbox shows it. One left running by a grndwrk that stopped failed. */
export async function proposeState(gwDir: string, id: string): Promise<ProposeState | null> {
  if (!isMeetingId(id)) return null
  let s: ProposeState
  try {
    s = JSON.parse(await readFile(stateFile(gwDir, id), 'utf8')) as ProposeState
  } catch {
    return null
  }
  if (s.state === 'proposing' && (s.pid !== process.pid || !running.has(keyOf(gwDir, id)))) {
    return { ...s, state: 'failed', why: 'failed', problem: 'Your agent stopped before it finished: grndwrk stopped while it ran.' }
  }
  const why = ['missing', 'failed', 'timeout', 'stopped'].includes(String(s.why)) ? s.why : 'failed'
  if (s.state === 'proposing') return { state: 'proposing', since: Number(s.since) || 0, pid: Number(s.pid) || 0 }
  return s.state === 'failed' ? { state: 'failed', since: Number(s.since) || 0, pid: Number(s.pid) || 0, why, ...(s.problem ? { problem: plain(s.problem, 600) } : {}) } : null
}

async function writeState(gwDir: string, id: string, s: ProposeState | null): Promise<void> {
  const path = stateFile(gwDir, id)
  if (!s) return void (await rm(path, { force: true }))
  await writeFile(`${path}.tmp`, JSON.stringify(s, null, 2) + '\n')
  await rename(`${path}.tmp`, path)
}

const plain = (v: string, max: number) => cleanText(v).replace(/\s+/g, ' ').trim().slice(0, max)

/** The last few lines of what the agent printed, short and as plain text. */
function lastLines(text: string, n = 4): string {
  return plain(text.split('\n').map((l) => l.trim()).filter(Boolean).slice(-n).join(' / '), 400)
}

/** `claude` on that PATH, as an absolute path to a file this user may run; never a relative folder. */
export async function findClaude(path = process.env.PATH ?? ''): Promise<string | null> {
  const names = process.platform === 'win32' ? ['claude.exe'] : ['claude']
  for (const place of path.split(delimiter)) {
    if (!place || !isAbsolute(place)) continue
    for (const name of names) {
      const file = join(place, name)
      try {
        await access(file, constants.X_OK)
        return file
      } catch {}
    }
  }
  return null
}

/** Only what the agent needs to run with the person's own login: never the rest of grndwrk's environment. */
const PASSED = ['HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM', 'CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME', 'HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy', 'NODE_EXTRA_CA_CERTS', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SystemRoot', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP']

export function agentEnv(path: string, from: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: path }
  for (const k of PASSED) if (typeof from[k] === 'string') env[k] = from[k]
  return env
}

/**
 * What the agent is given: read the project and write this meeting's
 * proposals, nothing else. Restricted mode ignores the person's own settings
 * files (an allow rule there would widen what an injected transcript can make
 * it do) and keeps the file tools inside the project; only the file tools are
 * there at all. The files grndwrk trusts in the meeting's folder stay grndwrk's.
 */
export function agentArgs(id: string, prompt = `/meeting .grndwrk/meetings/${id}`): string[] {
  const own = `.grndwrk/meetings/${id}`
  return [
    '-p',
    prompt,
    '--restricted',
    '--tools',
    'Read,Glob,Grep,Edit,Write',
    '--permission-mode',
    'dontAsk',
    '--allowedTools',
    'Read,Glob,Grep',
    // Edit rules cover every tool that writes a file, Write included; paths are from the project's root.
    `Edit(${own}/proposals.json)`,
    `Edit(${own}/transcript.md)`,
    '--disallowedTools',
    'Bash,WebFetch,WebSearch,NotebookEdit,mcp__*',
    `Edit(${own}/meeting.json)`,
    `Edit(${own}/state.json)`,
    `Edit(${own}/propose.json)`,
    `Edit(${own}/earlier/**)`,
    '--strict-mcp-config',
  ]
}

/**
 * The /meeting command's own words for this meeting, from the grndwrk that
 * runs: restricted mode reads no project commands, and a repository can then
 * never change what the agent is told.
 */
export async function meetingPrompt(id: string): Promise<string> {
  // With the shared paragraphs filled in, as init installs it (src/rules.ts).
  const text = fillShared(await readFileFs(join(PACKAGE_ROOT, 'commands', 'meeting.md'), 'utf8'), 'meeting')
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '')
  return body.replaceAll('$ARGUMENTS', `.grndwrk/meetings/${id}`).trim()
}

const restricted = new Set<string>()
/** Whether this Claude Code has restricted mode (2.1.340 and later); without it the agent is not started. */
export async function hasRestricted(claude: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  // Only a yes is kept: Claude Code updated while grndwrk runs is asked again.
  if (restricted.has(claude)) return true
  const yes = await new Promise<boolean>((done) => {
    execFile(claude, ['--help'], { env, timeout: 20_000, maxBuffer: 1_000_000, windowsHide: true }, (error, stdout) => done(!error && /--restricted\b/.test(String(stdout))))
  })
  if (yes) restricted.add(claude)
  return yes
}

/**
 * Start the agent on a meeting, only when it is transcribed, has no proposals
 * yet and no agent works on it now. Returns at once; the state follows in
 * propose.json and through `onChange`.
 */
export async function proposeMeeting(gwDir: string, id: string, opts: ProposeOptions = {}): Promise<ProposeState> {
  if (!isMeetingId(id)) throw new ProposeRefused('No such meeting')
  const key = keyOf(gwDir, id)
  if (running.has(key) || starting.has(key)) throw new ProposeRefused('Your agent is already making proposals from this meeting')
  // One run at a time in a project: a second meeting waits for the other.
  if ([...running.keys(), ...starting].some((k) => k.startsWith(`${gwDir}\n`))) throw new ProposeRefused('Your agent is making proposals from another meeting. Try again when it is done.')
  starting.add(key)
  try {
    const info = await meetingInfo(gwDir, id)
    // A meeting /meeting made from a pasted transcript has no meeting.json, only the transcript.
    const pasted = !info && (await readFile(join(folder(gwDir, id), 'transcript.md'), 'utf8').then(() => true, () => false))
    if (!pasted && (!info || info.id !== id)) throw new ProposeRefused('No such meeting')
    if (info && info.state !== 'transcribed') throw new ProposeRefused('Only a transcribed meeting can be given to your agent')
    if (await readFile(join(folder(gwDir, id), 'proposals.json'), 'utf8').then(() => true, () => false)) {
      if (!opts.again) throw new ProposeRefused('Your agent made proposals from this meeting already')
      // Run again, asked for: what it proposed before is kept aside, and what was added stays in the map.
      await setAsideProposals(gwDir, id)
    }
    const path = opts.path ?? process.env.PATH ?? ''
    const fail = async (problem: string): Promise<ProposeState> => {
      const s: ProposeState = { state: 'failed', since: Date.now(), pid: process.pid, why: 'missing', problem }
      await writeState(gwDir, id, s)
      opts.onChange?.()
      return s
    }
    const claude = await findClaude(path)
    if (!claude) return await fail('Claude Code was not found on this Mac. Run the command in your agent.')
    if (!(await hasRestricted(claude, agentEnv(path)))) return await fail('Your Claude Code is too old to be started from the map safely. Update it (claude update), or run the command in your agent.')
    // The meeting's folder stays out of git; grndwrk keeps it so, never the agent.
    await keepOutOfGit(gwDir, 'meetings/')
    const root = dirname(gwDir)
    const child = spawn(claude, agentArgs(id, await meetingPrompt(id)), { cwd: root, env: agentEnv(path), stdio: ['ignore', 'pipe', 'pipe'], shell: false, windowsHide: true })
    running.set(key, child)
    stopWithGrndwrk()
    const state: ProposeState = { state: 'proposing', since: Date.now(), pid: process.pid }
    await writeState(gwDir, id, state)
    opts.onChange?.()
    void watch(gwDir, id, child, opts)
    return state
  } finally {
    starting.delete(key)
  }
}

export class ProposeRefused extends Error {}

/** Follow the agent until it ends: done when proposals.json is there, otherwise why not, in plain words. */
async function watch(gwDir: string, id: string, child: ChildProcess, opts: ProposeOptions): Promise<void> {
  const key = keyOf(gwDir, id)
  let out = ''
  let err = ''
  const keep = (was: string, piece: Buffer) => (was + piece.toString('utf8')).slice(-KEEP_OUTPUT)
  child.stdout?.on('data', (b: Buffer) => (out = keep(out, b)))
  child.stderr?.on('data', (b: Buffer) => (err = keep(err, b)))
  let timedOut = false
  const limit = opts.timeout ?? PROPOSE_TIMEOUT
  const timer = setTimeout(() => {
    timedOut = true
    child.kill('SIGTERM')
    setTimeout(() => child.kill('SIGKILL'), 5000).unref()
  }, limit)
  timer.unref()
  const ended = await new Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: Error }>((done) => {
    child.once('error', (error) => done({ code: null, signal: null, error }))
    child.once('close', (code, signal) => done({ code, signal }))
  })
  clearTimeout(timer)
  running.delete(key)
  const made = await readFile(join(folder(gwDir, id), 'proposals.json'), 'utf8').then(() => true, () => false)
  const stopped = stopping.delete(key)
  let problem: string | undefined
  let why: ProposeState['why'] = 'failed'
  const last = (text: string) => lastLines(text, 1).replace(/[.!?]+$/, '')
  if (stopped) {
    // Stopped half way: whatever it wrote is set aside, so nothing half done waits to be added.
    if (made) await setAsideProposals(gwDir, id).catch(() => {})
    why = 'stopped'
    problem = 'Stopped. Nothing was added.'
  } else if (timedOut) {
    why = 'timeout'
    problem = `It took more than ${Math.round(limit / 60_000) || 'ten'} minutes.`
  } else if (ended.error) {
    why = (ended.error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'failed'
    problem = why === 'missing' ? 'Claude Code was not found on this Mac. Run the command in your agent.' : `Your agent stopped before it finished: it could not be started, ${plain(ended.error.message, 300)}.`
  } else if (!made && ended.code !== 0) problem = `Your agent stopped before it finished: exited with code ${ended.code ?? ended.signal}${last(err) || last(out) ? `, ${last(err) || last(out)}` : ''}.`
  else if (!made) problem = `Your agent stopped before it finished: it wrote no proposals${last(out) ? `, ${last(out)}` : ''}.`
  try {
    await writeState(gwDir, id, problem && (!made || stopped) ? { state: 'failed', since: Date.now(), pid: process.pid, why, problem } : null)
  } catch {}
  opts.onChange?.()
}

/** Stop the agent on a meeting, at the person's press. Nothing it wrote is kept as proposals. */
export async function stopProposal(gwDir: string, id: string): Promise<boolean> {
  const key = keyOf(gwDir, id)
  const child = running.get(key)
  if (!child) return false
  stopping.add(key)
  child.kill('SIGTERM')
  setTimeout(() => child.kill('SIGKILL'), 5000).unref()
  return true
}

/** Every agent ends with grndwrk: none keeps running on its own. */
export function stopProposals(): void {
  for (const child of running.values()) child.kill('SIGTERM')
}

function stopWithGrndwrk() {
  if (watchingExit) return
  watchingExit = true
  process.once('exit', stopProposals)
}

/** For tests: wait until no agent runs. */
export async function proposalsSettled(timeout = 10_000): Promise<void> {
  const until = Date.now() + timeout
  while (running.size && Date.now() < until) await new Promise((r) => setTimeout(r, 20))
  // The state is written just after the process ends.
  await new Promise((r) => setTimeout(r, 50))
}
