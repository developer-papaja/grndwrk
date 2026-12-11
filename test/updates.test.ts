import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hash, init, packageVersion } from '../src/init.js'
import { askAboutRules, changedRulesDetail, chooseRule, differenceSummary, isNewer, latestVersion, npmNotice, outdatedRules, ruleDifference, ruleFiles, rulesNotice, updateCheckOff } from '../src/updates.js'
import { lineDiff } from '../src/shared/diff.js'

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'gw-updates-'))
  // Keep mine lives in the per-user folder: a file of the test's own, never the person's.
  process.env.GRNDWRK_RULES_KEPT_FILE = join(root, 'rules-kept.json')
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(async () => {
  vi.restoreAllMocks()
  delete process.env.GRNDWRK_RULES_KEPT_FILE
  await rm(root, { recursive: true, force: true })
})

const manifest = () => join(root, '.grndwrk', 'commands.json')

describe('rules older than this grndwrk', () => {
  it('says nothing right after init, and records which grndwrk installed them', async () => {
    await init(root)
    expect((await outdatedRules(root)).files).toEqual([])
    expect(JSON.parse(await readFile(manifest(), 'utf8')).grndwrk).toBe(packageVersion())
  })

  it('lists a file init wrote and nobody changed, when this grndwrk ships another', async () => {
    await init(root)
    // As an older grndwrk left it: other words, recorded as installed.
    const old = 'Older rules.\n'
    await writeFile(join(root, '.grndwrk', 'CLAUDE.md'), old)
    const m = JSON.parse(await readFile(manifest(), 'utf8'))
    await writeFile(manifest(), JSON.stringify({ ...m, '.grndwrk/CLAUDE.md': hash(old), grndwrk: '0.4.1' }))
    const out = await outdatedRules(root)
    expect(out).toEqual({ files: ['.grndwrk/CLAUDE.md'], installedBy: '0.4.1', changed: [] })
    expect(rulesNotice(out, '0.4.3')).toMatch(/older than this grndwrk \(0\.4\.3, installed by grndwrk 0\.4\.1\): 1 file\. Run grndwrk init/)
  })

  it('leaves out a file the person changed, and one they deleted', async () => {
    await init(root)
    await writeFile(join(root, '.grndwrk', 'CLAUDE.md'), 'My own rules.\n')
    await unlink(join(root, '.claude', 'commands', 'readiness.md'))
    expect(await outdatedRules(root)).toMatchObject({ files: [], changed: [] })
  })

  it('keeps a file the person changed, and says when grndwrk has a newer one than it first installed (n_8xlz1f)', async () => {
    await init(root)
    // Installed by an older grndwrk, then changed by the person.
    const m = JSON.parse(await readFile(manifest(), 'utf8'))
    await writeFile(manifest(), JSON.stringify({ ...m, 'readiness.md': hash('Older readiness.\n') }))
    await writeFile(join(root, '.claude', 'commands', 'readiness.md'), 'My own readiness.\n')
    const out = await outdatedRules(root)
    expect(out.files).toEqual([])
    expect(out.changed.map((c) => c.file)).toEqual(['.claude/commands/readiness.md'])
    expect(out.changed[0].source).toMatch(/commands[\\/]readiness\.md$/)
    expect(rulesNotice(out)).toMatch(/You changed a file of grndwrk's, and this grndwrk has a newer one: \.claude\/commands\/readiness\.md\. Yours is kept\./)
    expect(changedRulesDetail(out.changed)).toContain("grndwrk's: ")
    // Changed, but grndwrk ships what it first installed: nothing to say.
    await init(root)
    await writeFile(join(root, '.claude', 'commands', 'readiness.md'), 'Mine again.\n')
    const m2 = JSON.parse(await readFile(manifest(), 'utf8'))
    expect(m2['readiness.md']).not.toBe(hash('Mine again.\n'))
  })

  it('lists a command new in this grndwrk', async () => {
    await init(root)
    await unlink(join(root, '.claude', 'commands', 'readiness.md'))
    const m = JSON.parse(await readFile(manifest(), 'utf8'))
    delete m['readiness.md']
    await writeFile(manifest(), JSON.stringify(m))
    expect((await outdatedRules(root)).files).toEqual(['.claude/commands/readiness.md'])
  })
})

describe('a newer grndwrk on npm', () => {
  const env = {} as NodeJS.ProcessEnv
  const answer = (version: unknown) => vi.fn(async () => new Response(JSON.stringify({ version }), { status: 200 })) as unknown as typeof fetch

  it('asks at most once a day, and keeps the answer', async () => {
    const file = join(root, 'update-check.json')
    const f = answer('0.9.0')
    expect(await latestVersion({ file, now: 1000, fetch: f, env, root })).toBe('0.9.0')
    expect(await latestVersion({ file, now: 2000, fetch: f, env, root })).toBe('0.9.0')
    expect(f).toHaveBeenCalledTimes(1)
    await latestVersion({ file, now: 1000 + 25 * 3600_000, fetch: f, env, root })
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('keeps nothing that is not a plain version, and survives npm being away', async () => {
    const file = join(root, 'update-check.json')
    expect(await latestVersion({ file, now: 1, fetch: answer('\u001b[31m9.9.9'), env, root })).toBeNull()
    const away = vi.fn(async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    expect(await latestVersion({ file, now: 1 + 25 * 3600_000, fetch: away, env, root })).toBeNull()
  })

  it('is never asked when turned off, in CI, or from the source', async () => {
    const f = answer('0.9.0')
    const file = join(root, 'update-check.json')
    expect(await latestVersion({ file, fetch: f, env: { GRNDWRK_NO_UPDATE_CHECK: '1' }, root })).toBeNull()
    expect(await latestVersion({ file, fetch: f, env: { NO_UPDATE_NOTIFIER: '1' }, root })).toBeNull()
    expect(await latestVersion({ file, fetch: f, env: { CI: 'true' }, root })).toBeNull()
    expect(updateCheckOff({}, join(__dirname, '..'))).toBe('running from the source')
    expect(updateCheckOff({ GRNDWRK_NO_UPDATE_CHECK: '0' }, root)).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })

  it('says so only for a later version', () => {
    expect(isNewer('0.4.10', '0.4.9')).toBe(true)
    expect(isNewer('0.4.3', '0.4.3')).toBe(false)
    expect(isNewer('0.4.2', '0.4.3')).toBe(false)
    expect(npmNotice('0.5.0', '0.4.3')).toMatch(/grndwrk 0\.5\.0 is out \(this is 0\.4\.3\)\. Update with npm install -g grndwrk, then run grndwrk init/)
    expect(npmNotice('0.4.3', '0.4.3')).toBeNull()
    expect(npmNotice(null, '0.4.3')).toBeNull()
  })
})

describe('rule files that differ, looked at and chosen file by file (n_d4yjtm)', () => {
  it('lists the person\'s own change too, shows the difference, and updates it with a backup', async () => {
    await init(root)
    const file = join(root, '.grndwrk', 'CLAUDE.md')
    const shipped = await readFile(file, 'utf8')
    await writeFile(file, `${shipped}\nMy own line for the vet clinic.\n`)
    const rows = await ruleFiles(root)
    expect(rows.map((r) => [r.file, r.state])).toEqual([['.grndwrk/CLAUDE.md', 'changed']])
    const d = await ruleDifference(root, '.grndwrk/CLAUDE.md')
    expect(lineDiff(d!.mine, d!.theirs).filter((l) => l.op !== ' ')).toEqual([{ op: '-', text: '' }, { op: '-', text: 'My own line for the vet clinic.' }])
    await chooseRule(root, '.grndwrk/CLAUDE.md', 'update')
    expect(await readFile(file, 'utf8')).toBe(shipped)
    expect(await readFile(join(root, '.grndwrk', 'backup', 'rules', '.grndwrk', 'CLAUDE.md'), 'utf8')).toContain('My own line')
    expect(await ruleFiles(root)).toEqual([])
  })

  it('remembers Keep mine on this Mac, for that copy, until grndwrk\'s changes, and init keeps it too', async () => {
    await init(root)
    const file = join(root, '.claude', 'commands', 'topics.md')
    await writeFile(file, 'My topics.\n')
    await chooseRule(root, '.claude/commands/topics.md', 'keep')
    expect((await ruleFiles(root)).map((r) => r.kept)).toEqual([true])
    // Never in the project: commands.json is committed, so a pull request could forge a keep.
    expect(Object.keys(JSON.parse(await readFile(manifest(), 'utf8'))).filter((k) => k.startsWith('keep:'))).toEqual([])
    const kept = JSON.parse(await readFile(join(root, 'rules-kept.json'), 'utf8'))[root]
    expect(Object.values(kept)[0]).toMatch(new RegExp(`^${packageVersion().replace(/\./g, '\\.')} [0-9a-f]{16} [0-9a-f]{16}$`))
    expect(await outdatedRules(root)).toMatchObject({ files: [], changed: [] })
    await init(root)
    expect(await readFile(file, 'utf8')).toBe('My topics.\n')
    // The kept copy changed since (by a pull request, say): asked again.
    await writeFile(file, 'My topics, and something else.\n')
    expect((await ruleFiles(root)).map((r) => r.kept)).toEqual([false])
    await writeFile(file, 'My topics.\n')
    expect((await ruleFiles(root)).map((r) => r.kept)).toEqual([true])
    // A keep written into commands.json counts for nothing.
    await rm(join(root, 'rules-kept.json'))
    const m = JSON.parse(await readFile(manifest(), 'utf8'))
    await writeFile(manifest(), JSON.stringify({ ...m, 'keep:topics.md': `${packageVersion()} 0123456789abcdef` }))
    expect((await ruleFiles(root)).map((r) => r.kept)).toEqual([false])
  })

  it('never prints control or direction characters from a rule file to the terminal', () => {
    const out = differenceSummary('a\u001b]52;c;aGk=\u0007b\u202ec\n', 'x\n')
    // Newlines join the summary's own lines; nothing else below a space, no C1, no direction marks.
    expect(out).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e]/)
  })

  it('touches only the files grndwrk installs', async () => {
    await init(root)
    expect(await chooseRule(root, '../outside.md', 'update')).toBeNull()
    expect(await chooseRule(root, '.grndwrk/project.md', 'update')).toBeNull()
    expect(await ruleDifference(root, 'package.json')).toBeNull()
  })

  it('asks at a terminal, one file at a time, and Later changes nothing', async () => {
    await init(root)
    await writeFile(join(root, '.claude', 'commands', 'topics.md'), 'Mine.\n')
    await writeFile(join(root, '.claude', 'commands', 'brief.md'), 'Mine too.\n')
    const answers = ['l', 'u']
    const asked: string[] = []
    await askAboutRules(root, async (q) => {
      asked.push(q)
      return answers.shift() ?? ''
    })
    expect(asked).toHaveLength(2)
    expect(await readFile(join(root, '.claude', 'commands', 'brief.md'), 'utf8')).toBe('Mine too.\n')
    expect(await readFile(join(root, '.claude', 'commands', 'topics.md'), 'utf8')).not.toBe('Mine.\n')
    expect(differenceSummary('a\nb\n', 'a\nc\n')).toMatch(/grndwrk's has 1 line yours does not, yours 1/)
  })
})
