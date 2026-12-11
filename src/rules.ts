import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PACKAGE_ROOT } from './root.js'
import { entryTable } from './shared/entries.js'

/**
 * One source for the paragraphs every command and the map's rules share
 * (n_d4yjtm). Each lives once, in `templates/shared/<name>.md`; a command or
 * `templates/CLAUDE.md` names it on a line of its own:
 *
 *   <!-- grndwrk:shared threads -->
 *
 * and whatever installs or reads them (init, the skills, Make proposals'
 * prompt) fills it in here, so the copies an agent reads are plain text as
 * before. Copied by hand, they drifted apart (one paragraph had five
 * wordings, and one still held a rule that had changed).
 *
 * In a shared file, `{{entry table}}` is the table of thread entries, written
 * from src/shared/entries.ts, and `{{unless questions: words}}` leaves the
 * words out of the file named (here the /questions command, which would
 * otherwise point at itself); `{{only questions: words}}` keeps them for that
 * file alone.
 */

export const SHARED_DIR = join(PACKAGE_ROOT, 'templates', 'shared')
export const MARKER = /^<!-- grndwrk:shared ([a-z-]+) -->$/gm

/** The shared paragraphs grndwrk ships, by name. */
export function sharedParagraphs(dir = SHARED_DIR): Map<string, string> {
  const out = new Map<string, string>()
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.md')).sort()) out.set(f.slice(0, -3), readFileSync(join(dir, f), 'utf8').replace(/\r\n?/g, '\n').trim())
  return out
}

/**
 * A command's or the rules' shipped text with every shared paragraph filled
 * in. `name` is the file it is for (`questions`, `CLAUDE`). An unknown name
 * is an error: a command shipped naming a paragraph that is not there must
 * never reach an agent half written.
 */
export function fillShared(text: string, name: string, paragraphs = sharedParagraphs()): string {
  return text.replace(/\r\n?/g, '\n').replace(MARKER, (_m, key: string) => {
    const p = paragraphs.get(key)
    if (p === undefined) throw new Error(`templates/shared/${key}.md is missing (named in ${name})`)
    return p
      .replace(/\{\{entry table\}\}/g, entryTable())
      .replace(/\{\{unless ([a-z, -]+): ([^}]*)\}\}/g, (_u, names: string, words: string) => (names.split(',').map((n) => n.trim()).includes(name) ? '' : ` ${words.trim()}`))
      .replace(/\{\{only ([a-z, -]+): ([^}]*)\}\}/g, (_u, names: string, words: string) => (names.split(',').map((n) => n.trim()).includes(name) ? ` ${words.trim()}` : ''))
  })
}

/** A file in grndwrk's package, filled in: `commands/feedback.md`, `templates/CLAUDE.md`. */
export function shippedText(rel: string): string {
  const name = rel.split('/').pop()!.replace(/\.md$/, '')
  return fillShared(readFileSync(join(PACKAGE_ROOT, rel), 'utf8'), name)
}

/**
 * What the rules call their rules, to name two that do not fit: the map's
 * rules' sections, the shared paragraphs' titles, the bold leads of the
 * rules' own lines, and the commands. Only these go into a report to grndwrk,
 * so it never carries words from the project.
 */
export function ruleNames(): string[] {
  const names = new Set<string>()
  const rules = shippedText('templates/CLAUDE.md')
  for (const m of rules.matchAll(/^##\s+(.+)$/gm)) names.add(m[1].trim())
  for (const m of rules.matchAll(/^\s*(?:-\s+)?\*\*([^*\n]{2,80}?)[.:]?\*\*/gm)) names.add(m[1].replace(/`/g, '').trim())
  for (const f of readdirSync(join(PACKAGE_ROOT, 'commands')).filter((f) => f.endsWith('.md'))) names.add(`/${f.slice(0, -3)}`)
  return [...names].filter(Boolean)
}
