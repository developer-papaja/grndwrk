import { createHash } from 'node:crypto'
import { mkdir, readFile as readOwn, rename, writeFile as writeOwn } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { stateDir } from './root.js'

const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16)

/**
 * Keep mine is remembered on this Mac, never in the project (security review
 * before 0.7.3): commands.json is committed, so a pull request could add a
 * keep, or change a kept file, and silence every warning about the rules
 * agents follow. Per project path, per file: the version that asked, a hash of
 * grndwrk's text then, and a hash of the project's copy then. It holds only
 * while both still match: a kept file changed since is asked about again.
 */
export const keptFile = () => process.env.GRNDWRK_RULES_KEPT_FILE || join(stateDir(), 'rules-kept.json')
type Kept = Record<string, Record<string, string>>
async function readKeptAll(): Promise<Kept> {
  try {
    const all = JSON.parse(await readOwn(keptFile(), 'utf8')) as unknown
    return all && typeof all === 'object' && !Array.isArray(all) ? (all as Kept) : {}
  } catch {
    return {}
  }
}
export async function readKept(projectRoot: string): Promise<Record<string, string>> {
  const mine = (await readKeptAll())[projectRoot]
  return mine && typeof mine === 'object' ? mine : {}
}
export async function writeKept(projectRoot: string, kept: Record<string, string>): Promise<void> {
  const all = await readKeptAll()
  all[projectRoot] = kept
  const file = keptFile()
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeOwn(tmp, JSON.stringify(all, null, 2) + '\n', { mode: 0o600 })
  await rename(tmp, file)
}
export const keptFor = (kept: Record<string, string>, key: string, shipped: string, current: string | null) => {
  const [, theirs, mine] = (kept[key] ?? '').split(' ')
  return current !== null && theirs === hash(shipped) && mine === hash(current)
}

