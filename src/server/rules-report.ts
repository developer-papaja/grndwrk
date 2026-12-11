import { join } from 'node:path'
import { packageVersion } from '../init.js'
import { ruleNames } from '../rules.js'
import { rulesDoNotFit } from '../shared/entries.js'
import { readdir } from '../store/fs.js'
import { readEntryFiles } from '../store/threads.js'

/**
 * "Rules do not fit:" entries agents wrote in the map (n_d4yjtm), for Status,
 * each with a link to report it to grndwrk as a GitHub issue. The issue holds
 * only the grndwrk version and the two rules, by the names grndwrk's own rules
 * give them: a name the agent wrote that grndwrk does not use is left out, so
 * nothing from the project goes into a report the person may send.
 */
export interface RulesDoNotFit {
  /** The thought, screen or persona whose thread holds it. */
  owner: string
  run: string
  date: string
  /** The rules as grndwrk names them, or null for a name grndwrk does not know. */
  rules: (string | null)[]
  /** Its first line, as the agent wrote it, for the map only. */
  line: string
  issue: string
}

export const ISSUES = 'https://github.com/developer-papaja/grndwrk/issues/new'

const plain = (t: string) => t.toLowerCase().replace(/[`*_"'“”‘’.:]/g, '').replace(/\s+/g, ' ').trim()

/** The rules a first line names, in quotes: each matched to a name grndwrk's rules use, else null. */
export function namedRules(line: string, known = ruleNames()): (string | null)[] {
  const named = [...line.matchAll(/["“]([^"”\n]{1,120})["”]/g)].map((m) => m[1])
  const byPlain = new Map(known.map((k) => [plain(k), k]))
  const out = named.slice(0, 2).map((n) => byPlain.get(plain(n)) ?? null)
  while (out.length < 2) out.push(null)
  return out
}

export function issueUrl(rules: (string | null)[], version = packageVersion()): string {
  const name = (r: string | null) => r ?? '(a rule the agent named in its own words)'
  const title = `Rules do not fit: ${name(rules[0])} and ${name(rules[1])}`
  const body = [
    `grndwrk version: ${version}`,
    '',
    'An agent found that two of grndwrk\'s rules ask for different things:',
    `- ${name(rules[0])}`,
    `- ${name(rules[1])}`,
    '',
    'Sent from Status in the map. Nothing from the project is in this issue; add what you want to share.',
  ].join('\n')
  return `${ISSUES}?${new URLSearchParams({ title, body }).toString()}`
}

export async function rulesDoNotFitEntries(gwDir: string): Promise<RulesDoNotFit[]> {
  const known = ruleNames()
  const out: RulesDoNotFit[] = []
  for (const owner of await readdir(join(gwDir, 'threads')).catch(() => [] as string[])) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(owner)) continue
    for (const e of await readEntryFiles(gwDir, owner).catch(() => [])) {
      if (e.who !== 'claude' || !rulesDoNotFit(e.text)) continue
      const line = (e.text.split('\n').find((l) => l.trim()) ?? '').trim().slice(0, 300)
      const rules = namedRules(line, known)
      out.push({ owner, run: e.run ?? e.file, date: e.date, rules, line, issue: issueUrl(rules) })
    }
  }
  return out.sort((a, b) => (a.run < b.run ? 1 : -1))
}
