import { appendFile, readFile } from './fs.js'
import { join } from 'node:path'

/**
 * Keep a path inside `.grndwrk/` out of git, through `.grndwrk/.gitignore`.
 *
 * The file is committed, so a line in it may look like the entry and still
 * not be one git honors (security audit run-5): git keeps leading spaces and
 * other whitespace, dropping only a trailing \r and unescaped trailing spaces,
 * and a later `!` line can take an entry back. So an entry counts as there
 * only when a line reads exactly as it, read the way git reads it, and no
 * negation comes after its last one; otherwise it is appended, last, where it
 * wins (in a .gitignore the last matching line decides).
 */
export async function keepOutOfGit(gwDir: string, entry: string): Promise<void> {
  const ignore = join(gwDir, '.gitignore')
  const before = await readFile(ignore, 'utf8').catch(() => '')
  if (honors(before, entry)) return
  await appendFile(ignore, `${before && !before.endsWith('\n') ? '\n' : ''}${entry}\n`)
}

/** Whether a .gitignore's text keeps `entry` out of git as grndwrk wrote it: an exact line, with no negation after it. */
export function honors(text: string, entry: string): boolean {
  const lines = text.split('\n').map(asGitReads)
  const last = lines.lastIndexOf(entry)
  return last >= 0 && !lines.slice(last + 1).some((l) => l.startsWith('!'))
}

/** A line as git reads it: a trailing \r and trailing spaces dropped, unless the last space is escaped. */
function asGitReads(line: string): string {
  const l = line.replace(/\r$/, '')
  const m = /^(.*?)((?:\\ )?)( *)$/.exec(l)
  return m ? m[1] + m[2] : l
}
