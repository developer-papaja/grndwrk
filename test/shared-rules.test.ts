import { readdirSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkMap, disguised } from '../src/check.js'
import { PACKAGE_ROOT } from '../src/root.js'
import { fillShared, ruleNames, sharedParagraphs, shippedText } from '../src/rules.js'
import { meetingPrompt } from '../src/server/propose.js'
import { namedRules, rulesDoNotFitEntries } from '../src/server/rules-report.js'
import { ENTRY_KINDS, entryKind, entryTable } from '../src/shared/entries.js'
import { progressOfNode } from '../src/shared/progress.js'
import { questions } from '../src/shared/thread.js'
import type { GNode } from '../src/shared/types.js'

const commands = readdirSync(join(PACKAGE_ROOT, 'commands')).filter((f) => f.endsWith('.md'))
const raw = [...commands.map((f) => `commands/${f}`), 'templates/CLAUDE.md'].map((rel) => ({ rel, text: readFileSync(join(PACKAGE_ROOT, rel), 'utf8') }))
const shared = sharedParagraphs()

describe('one source for the shared paragraphs (n_d4yjtm)', () => {
  it('names only paragraphs that exist, and fills every one in', () => {
    for (const { rel, text } of raw) {
      for (const m of text.matchAll(/<!-- grndwrk:shared ([a-z-]+) -->/g)) expect(shared.has(m[1]), `${rel} names ${m[1]}`).toBe(true)
      const filled = shippedText(rel)
      expect(filled, rel).not.toMatch(/grndwrk:shared|\{\{/)
    }
  })

  it('fails when a shared paragraph is copied by hand into a command or the rules again', () => {
    for (const [name, p] of shared) {
      const title = /^\*\*([^*]+)\*\*/.exec(p)?.[1]
      // Sentences long enough that they only come from that paragraph.
      const sentences = p.replace(/\{\{[^}]*\}\}/g, '').split(/(?<=[.!?])\s+/).filter((s) => s.length >= 60)
      for (const { rel, text } of raw) {
        if (title) expect(text.includes(`**${title}**`), `${rel} holds "${title}" by hand: use <!-- grndwrk:shared ${name} -->`).toBe(false)
        for (const s of sentences) expect(text.includes(s), `${rel} holds a sentence of templates/shared/${name}.md by hand: ${s.slice(0, 60)}`).toBe(false)
      }
    }
  })

  it('writes the table of thread entries into the rules from the same table the map reads by', () => {
    const rules = shippedText('templates/CLAUDE.md')
    expect(rules).toContain(entryTable())
    for (const k of ENTRY_KINDS) expect(rules).toContain(`| ${k.name} |`)
    expect(shippedText('commands/feedback.md')).toContain(entryTable())
    expect(rules).toContain('Rules do not fit:')
  })

  it('leaves the pointer to /questions out of /questions itself only', () => {
    expect(shippedText('commands/questions.md')).not.toContain('`/questions` gathers')
    expect(shippedText('commands/brief.md')).toContain('`/questions` gathers what a chat left out.')
  })

  it('refuses a paragraph that is not there, so a half written command never ships', () => {
    expect(() => fillShared('<!-- grndwrk:shared nothing-here -->\n', 'x')).toThrow(/nothing-here/)
  })

  it('gives Make proposals the meeting command filled in', async () => {
    const prompt = await meetingPrompt('m_abc')
    expect(prompt).toContain('**Language.**')
    expect(prompt).not.toContain('grndwrk:shared')
  })

  it('ships the shared paragraphs in the package', () => {
    const files: string[] = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8')).files
    expect(files).toContain('templates')
  })

  it('knows the rules by the names the rules give them', () => {
    const names = ruleNames()
    for (const n of ['Work to test', 'Several questions', 'When rules do not fit', '/feedback', 'Questions for the person']) expect(names).toContain(n)
  })
})

const thread = (...entries: [string, string, string][]) => `## Thread\n\n${entries.map(([who, date, text]) => `**${who}** · ${date}\n${text}\n`).join('\n')}`

describe('one table for what each thread entry does', () => {
  it('tells the kinds apart', () => {
    expect(entryKind('claude-asks', 'Which one?')).toBe('asks')
    expect(entryKind('you', '> Which one?\n\nThis')).toBe('answer')
    expect(entryKind('you', 'Nice')).toBe('remark')
    expect(entryKind('claude', 'Built.\n\nTo test:\n1. Open it.')).toBe('hands-over')
    expect(entryKind('claude', 'Rules do not fit: "Work to test" and "Questions for the person".')).toBe('rules-do-not-fit')
    expect(entryKind('claude', 'Done.')).toBe('moves-on')
  })

  it('keeps questions open after a hand-over and after "Rules do not fit", and closes them after anything else', () => {
    const asked = ['Claude asks', '2026-12-11', 'Which screen?'] as [string, string, string]
    expect(questions(thread(asked, ['Claude', '2026-12-11', 'Rules do not fit: "Work to test" and "Several questions".\n\nOne says...'])).map((q) => q.open)).toEqual([true])
    expect(questions(thread(asked, ['Claude', '2026-12-11', 'Built.\n\nTo test:\n1. Open it.'])).map((q) => q.open)).toEqual([true])
    expect(questions(thread(asked, ['Claude', '2026-12-11', 'Settled in the code.'])).map((q) => q.open)).toEqual([false])
  })

  it('shows a hand-over written as a question under Ready to test anyway', () => {
    const n = { id: 'n_abcdef', title: 'x', type: 'idea', status: 'open', links: [], body: thread(['Claude asks', '2026-12-11', 'Built it.\n\nTo test:\n1. Open the map.\n2. See the card.']) } as unknown as GNode
    expect(progressOfNode(n)).toBe('ready')
  })
})

describe('"Rules do not fit" back to grndwrk', () => {
  it('lists the entries, and reports only the version and the rules grndwrk names, nothing from the project', async () => {
    const gw = await mkdtemp(join(tmpdir(), 'gw-fit-'))
    try {
      await mkdir(join(gw, 'threads', 'n_abcdef'), { recursive: true })
      await writeFile(join(gw, 'threads', 'n_abcdef', '1796000000000-a1.md'), '---\nwho: claude\ndate: 2026-12-11\n---\nRules do not fit: "Work to test" and "the secret vet clinic billing rule".\n\nThe booking screen for Dr. Smith...\n')
      const [r] = await rulesDoNotFitEntries(gw)
      expect(r.rules).toEqual(['Work to test', null])
      const issue = new URL(r.issue)
      expect(issue.origin + issue.pathname).toBe('https://github.com/developer-papaja/grndwrk/issues/new')
      const sent = `${issue.searchParams.get('title')}\n${issue.searchParams.get('body')}`
      expect(sent).toContain('Work to test')
      expect(sent).toMatch(/grndwrk version: \d+\.\d+\.\d+/)
      expect(sent).not.toMatch(/secret|vet|Smith|booking/i)
    } finally {
      await rm(gw, { recursive: true, force: true })
    }
  })

  it('matches the rules by the names grndwrk gives them, whatever the quotes and case', () => {
    expect(namedRules('Rules do not fit: “work to test” and "Several questions."')).toEqual(['Work to test', 'Several questions'])
  })
})

describe('grndwrk check names entries written as another kind', () => {
  it('flags steps to test in a question, a question without a question, and an option named only by an id', () => {
    expect(disguised('a', 'Built.\n\nTo test:\n1. Open it.').map((f) => f.message)).toEqual([expect.stringMatching(/holds steps to test/)])
    expect(disguised('a', 'Here is what I did.').map((f) => f.message)).toEqual([expect.stringMatching(/asks nothing/)])
    expect(disguised('a', 'Which one?\n\nOptions:\n- n_k2m4ab\n- The booking screen (p_k2m4)').map((f) => f.message)).toEqual([expect.stringMatching(/only by its id \(n_k2m4ab\)/)])
    expect(disguised('a', 'Which one should go first?\n\nOptions:\n- The booking screen\n- Visits')).toEqual([])
  })

  it('reads only questions still open, so answered history stays as it is', async () => {
    const gw = await mkdtemp(join(tmpdir(), 'gw-check-'))
    try {
      await mkdir(join(gw, 'threads', 'n_abcdef'), { recursive: true })
      const entry = (who: string, text: string) => `---\nwho: ${who}\ndate: 2026-12-11\n---\n${text}\n`
      await writeFile(join(gw, 'threads', 'n_abcdef', '1796000000000-a1.md'), entry('claude-asks', 'Built it.\n\nTo test:\n1. Open it.'))
      expect((await checkMap(gw)).filter((f) => f.kind === 'disguised')).toHaveLength(1)
      await writeFile(join(gw, 'threads', 'n_abcdef', '1796000000001-a2.md'), entry('you', 'Tested on the Mac: it works. Marked done.'))
      expect((await checkMap(gw)).filter((f) => f.kind === 'disguised')).toHaveLength(0)
    } finally {
      await rm(gw, { recursive: true, force: true })
    }
  })
})
