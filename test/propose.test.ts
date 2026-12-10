import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { handleApi } from '../src/server/api.js'
import { NodeSync } from '../src/server/events.js'
import { phoneMeeting } from '../src/server/meeting.js'
import { agentArgs, findClaude, meetingPrompt, isMeetingId, proposalsSettled, proposeMeeting, ProposeRefused, proposeState, stopProposal } from '../src/server/propose.js'
import { NodeStore } from '../src/store/nodes.js'

// Make proposals (n_izim2g): the Inbox's button runs the person's own agent. Never the real claude here:
// a fake one on a PATH of its own, which records how it was started and does what the test asks.
let tmp: string
let gw: string
let bin: string
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'gw-propose-'))
  gw = join(tmp, 'clinic', '.grndwrk')
  bin = join(tmp, 'bin')
  await mkdir(gw, { recursive: true })
  await mkdir(bin)
  process.env.GRNDWRK_TEST_SECRET = 'never-passed-on'
})
afterEach(async () => {
  await proposalsSettled()
  delete process.env.GRNDWRK_TEST_SECRET
  await rm(tmp, { recursive: true, force: true })
})

/** A fake `claude`: writes what it was given next to the meeting, then acts as `how` says. */
async function fakeClaude(how: 'propose' | 'fail' | 'nothing' | 'slow' | 'old') {
  const script = `#!${process.execPath}
const fs = require('node:fs'), path = require('node:path')
if (process.argv[2] === '--help') { process.stdout.write(${JSON.stringify(how)} === 'old' ? '  --print\\n' : '  --print\\n  --restricted   Restricted mode\\n'); process.exit(0) }
const own = /\\.grndwrk\\/meetings\\/[a-z0-9-]+/.exec(process.argv[3])[0]
fs.writeFileSync(path.join(process.cwd(), own, 'started.json'), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: process.env }))
const how = ${JSON.stringify(how)}
if (how === 'propose') fs.writeFileSync(path.join(process.cwd(), own, 'proposals.json'), JSON.stringify({ title: 'Booking', date: '2026-12-10', items: [{ id: 'p1', kind: 'thought', title: 'Free times first', text: '', quote: '', at: '00:02' }] }))
if (how === 'fail') { process.stderr.write('working\\nYou are not logged in. Run claude and log in.\\n'); process.exit(3) }
if (how === 'nothing') process.stdout.write('I could not find the transcript.\\n')
if (how === 'slow') setTimeout(() => {}, 60000)
`
  const file = join(bin, process.platform === 'win32' ? 'claude.exe' : 'claude')
  await writeFile(file, script)
  await chmod(file, 0o755)
}

const transcribed = async (key = 'phone-meeting-propose-0001') => (await phoneMeeting(gw, { key, title: 'Booking walkthrough', started: Date.UTC(2026, 11, 10, 9), platform: 'ios', lines: [{ t: 2000, text: 'Free times first.' }] })).id
const started = async (id: string) => JSON.parse(await readFile(join(gw, 'meetings', id, 'started.json'), 'utf8')) as { argv: string[]; cwd: string; env: Record<string, string> }
const posix = process.platform !== 'win32'

describe('Make proposals', () => {
  it.runIf(posix)('refuses a Claude Code without restricted mode, and says to update it', async () => {
    await fakeClaude('old')
    const id = await transcribed('phone-meeting-propose-old1')
    const s = await proposeMeeting(gw, id, { path: bin })
    expect(s.state).toBe('failed')
    expect(s.problem).toMatch(/too old/)
  })
  it.runIf(posix)('runs the agent in the project root with only what it needs, and is done when proposals.json appears', async () => {
    await fakeClaude('propose')
    const id = await transcribed()
    let changes = 0
    const s = await proposeMeeting(gw, id, { path: bin, onChange: () => changes++ })
    expect(s.state).toBe('proposing')
    expect((await proposeState(gw, id))?.state).toBe('proposing')
    await proposalsSettled()
    const run = await started(id)
    expect(run.argv).toEqual(agentArgs(id, await meetingPrompt(id)))
    expect(run.argv[0]).toBe('-p')
    // The shipped command's own words, for this meeting: restricted mode reads no project commands.
    expect(run.argv[1]).toMatch(/^Read the transcript of a meeting/)
    expect(run.argv[1]).toContain(`.grndwrk/meetings/${id}`)
    expect(run.argv[1]).not.toContain('$ARGUMENTS')
    expect(run.argv).toContain('dontAsk')
    // The person's own settings never widen it, and it never writes what grndwrk trusts or the .gitignore.
    expect(run.argv).toContain('--restricted')
    expect(run.argv[run.argv.indexOf('--tools') + 1]).toBe('Read,Glob,Grep,Edit,Write')
    expect(run.argv.join(' ')).not.toMatch(/gitignore/)
    expect(run.argv.slice(run.argv.indexOf('--disallowedTools'))).toContain(`Edit(.grndwrk/meetings/${id}/state.json)`)
    expect(await readFile(join(gw, '.gitignore'), 'utf8')).toMatch(/^meetings\/$/m)
    expect(run.argv.join(' ')).toMatch(/Bash,WebFetch,WebSearch/)
    expect(await realpath(run.cwd)).toBe(await realpath(join(tmp, 'clinic')))
    // Not grndwrk's whole environment: a secret it holds never reaches the agent.
    expect(run.env.GRNDWRK_TEST_SECRET).toBeUndefined()
    expect(run.env.PATH).toBe(bin)
    expect(run.env.HOME).toBe(process.env.HOME)
    expect(await proposeState(gw, id)).toBeNull()
    expect(changes).toBeGreaterThanOrEqual(2)
    // Proposed already: not again.
    await expect(proposeMeeting(gw, id, { path: bin })).rejects.toThrow(/already/)
  })

  it.runIf(posix)('says why it failed: the exit code and the last lines the agent wrote', async () => {
    await fakeClaude('fail')
    const id = await transcribed()
    await proposeMeeting(gw, id, { path: bin })
    await proposalsSettled()
    const s = await proposeState(gw, id)
    expect(s?.state).toBe('failed')
    expect(s).toMatchObject({ why: 'failed' })
    expect(s?.problem).toBe('Your agent stopped before it finished: exited with code 3, You are not logged in. Run claude and log in.')
  })

  it.runIf(posix)('says so when the agent ended without proposals, and when it took too long', async () => {
    await fakeClaude('nothing')
    const id = await transcribed()
    await proposeMeeting(gw, id, { path: bin })
    await proposalsSettled()
    expect((await proposeState(gw, id))?.problem).toMatch(/stopped before it finished: it wrote no proposals, I could not find the transcript/)
    await fakeClaude('slow')
    const slow = await transcribed('phone-meeting-propose-0002')
    await proposeMeeting(gw, slow, { path: bin, timeout: 300 })
    await proposalsSettled()
    expect(await proposeState(gw, slow)).toMatchObject({ why: 'timeout', problem: 'It took more than ten minutes.' })
  })

  it.runIf(posix)('runs one agent at a time in a project, and stops at the person\'s press', async () => {
    await fakeClaude('slow')
    const id = await transcribed()
    const other = await transcribed('phone-meeting-propose-0003')
    await proposeMeeting(gw, id, { path: bin, timeout: 5000 })
    await expect(proposeMeeting(gw, id, { path: bin })).rejects.toBeInstanceOf(ProposeRefused)
    await expect(proposeMeeting(gw, other, { path: bin })).rejects.toThrow(/another meeting/)
    expect(await stopProposal(gw, id)).toBe(true)
    await proposalsSettled()
    expect(await proposeState(gw, id)).toMatchObject({ why: 'stopped', problem: 'Stopped. Nothing was added.' })
  })

  it.runIf(posix)('runs again only when asked, with what it proposed before set aside', async () => {
    await fakeClaude('propose')
    const id = await transcribed()
    await proposeMeeting(gw, id, { path: bin })
    await proposalsSettled()
    await expect(proposeMeeting(gw, id, { path: bin })).rejects.toThrow(/already/)
    await proposeMeeting(gw, id, { path: bin, again: true })
    await proposalsSettled()
    const earlier = await readdir(join(gw, 'meetings', id, 'earlier'))
    expect(earlier).toHaveLength(1)
    expect(await readFile(join(gw, 'meetings', id, 'proposals.json'), 'utf8')).toContain('Free times first')
  })

  it('says when claude is not on the PATH', async () => {
    const id = await transcribed()
    await proposeMeeting(gw, id, { path: bin })
    expect(await proposeState(gw, id)).toMatchObject({ why: 'missing', problem: 'Claude Code was not found on this Mac. Run the command in your agent.' })
    expect(await findClaude(`relative${process.platform === 'win32' ? ';' : ':'}${bin}`)).toBeNull()
  })

  it('takes only a transcribed meeting, by a strict id', async () => {
    expect(isMeetingId('2026-12-10-booking-walkthrough-x2')).toBe(true)
    for (const bad of ['../x', '2026-12-10-Booking', '2026-12-10--a', 'x', '2026-12-10-a/b', `2026-12-10-${'a'.repeat(60)}`]) expect(isMeetingId(bad)).toBe(false)
    await expect(proposeMeeting(gw, '2026-12-10-nothing-here', { path: bin })).rejects.toThrow(/No such meeting/)
    const id = await transcribed()
    const info = JSON.parse(await readFile(join(gw, 'meetings', id, 'meeting.json'), 'utf8'))
    await writeFile(join(gw, 'meetings', id, 'meeting.json'), JSON.stringify({ ...info, state: 'transcribing' }))
    await expect(proposeMeeting(gw, id, { path: bin })).rejects.toThrow(/Only a transcribed meeting/)
  })

  it('one left running by a grndwrk that stopped shows as failed, with Try again', async () => {
    const id = await transcribed()
    await writeFile(join(gw, 'meetings', id, 'propose.json'), JSON.stringify({ state: 'proposing', since: Date.now(), pid: 1 }))
    expect((await proposeState(gw, id))?.problem).toMatch(/stopped before it finished: grndwrk stopped/)
  })
})

describe('POST /api/meetings/<id>/propose', () => {
  let server: Server
  let base: string
  beforeEach(async () => {
    const store = new NodeStore(gw)
    server = createServer((req, res) => void handleApi(req, res, { gwDir: gw, store, nodes: new NodeSync(() => store.list()) }))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterEach(() => new Promise<void>((r) => server.close(() => r())))
  const post = (path: string, headers: Record<string, string> = {}, type = 'application/json') => fetch(base + path, { method: 'POST', headers: { 'Content-Type': type, ...headers }, body: '{}' })

  it('is for the map’s own page only, and names the meeting strictly', async () => {
    const id = await transcribed()
    const own = { Origin: base }
    expect((await post(`/api/meetings/${id}/propose`)).status).toBe(403)
    expect((await post(`/api/meetings/${id}/propose`, { Origin: 'http://evil.example' })).status).toBe(403)
    expect((await post(`/api/meetings/${id}/propose`, { ...own, 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403)
    expect((await post(`/api/meetings/${id}/propose`, own, 'text/plain')).status).toBe(415)
    expect((await post('/api/meetings/..%2F..%2Fx/propose', own)).status).toBe(404)
    expect((await post('/api/meetings/2026-12-10-not-here/propose', own)).status).toBe(409)
  })

  it.runIf(posix)('starts the agent, and the Inbox reads that it runs, then what it proposed', async () => {
    await fakeClaude('propose')
    const id = await transcribed()
    const was = process.env.PATH
    process.env.PATH = bin
    try {
      const res = await post(`/api/meetings/${id}/propose`, { Origin: base, 'Sec-Fetch-Site': 'same-origin' })
      expect(res.status).toBe(202)
      expect(await res.json()).toMatchObject({ id, proposing: true })
    } finally {
      process.env.PATH = was
    }
    await proposalsSettled()
    const [m] = (await (await fetch(`${base}/api/meetings`)).json()) as { id: string; proposed: boolean; proposing?: boolean; items: unknown[] }[]
    expect(m).toMatchObject({ id, proposed: true })
    expect(m.proposing).toBeUndefined()
    expect(m.items).toHaveLength(1)
  })
})
