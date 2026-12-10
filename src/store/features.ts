import { LinkRefused, mkdir, readdir, readFile, rename, unlink, writeFile } from './fs.js'
import { join } from 'node:path'
import { readMatter } from './matter.js'
import { scalar, today } from './frontmatter.js'
import { newId } from './nodes.js'
import { setField } from './stories.js'
import { readEntryFiles, removeEntries, saveBody, withEntries } from './threads.js'
import { sameName } from '../shared/personas.js'
import type { Feature } from '../shared/types.js'

/**
 * Features: what a person does with the product, across the screens it
 * touches, one file each in `features/` (n_hzef23). Written by /sitemap or
 * added and renamed in the map's Sitemap, Features view.
 *
 *   ---
 *   id: f_k2m4ab
 *   name: Book a visit
 *   purpose: A pet owner books a visit in a few steps.
 *   screens: [p_search, p_booking, p_confirm]
 *   source: code
 *   verdict: not ready        # what /readiness <feature> said last, with checked:
 *   checked: 2026-12-08
 *   created: 2026-12-01
 *   ---
 *   Notes, and a thread.
 *
 * Only the lines that change are written, so edits merge.
 */
const ID = /^f_[A-Za-z0-9_-]{1,60}$/
const SCREEN = /^p_[A-Za-z0-9_-]{1,60}$/
export const isFeatureId = (id: string) => ID.test(id)

export async function listFeatures(gwDir: string): Promise<Feature[]> {
  const dir = join(gwDir, 'features')
  let files: string[]
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort()
  } catch {
    return []
  }
  const out: Feature[] = []
  for (const file of files) {
    const id = file.slice(0, -3)
    if (!ID.test(id)) {
      out.push({ ...empty(id), error: `The file name must be f_ and letters or digits, like f_k2m4ab.md, not ${file}.` })
      continue
    }
    try {
      const f = parseFeature(id, await readFile(join(dir, file), 'utf8'))
      out.push(f.error ? f : { ...f, body: withEntries(f.body, await readEntryFiles(gwDir, id)) })
    } catch (err) {
      if (err instanceof LinkRefused) out.push({ ...empty(id), error: err.message })
    }
  }
  return out
}

export function parseFeature(id: string, raw: string): Feature {
  let data: Record<string, unknown>
  let content: string
  try {
    const parsed = readMatter(raw)
    data = parsed.data
    content = parsed.content
  } catch (err) {
    return { ...empty(id), body: raw, error: `The frontmatter is not valid YAML: ${(err as Error).message.split('\n')[0]}` }
  }
  if (!Object.keys(data).length) return { ...empty(id), body: raw, error: 'No frontmatter: the file must start with a --- line, the fields, and another --- line.' }
  return {
    id,
    name: text(data.name) || id,
    purpose: text(data.purpose),
    screens: [...new Set(list(data.screens).filter((s) => SCREEN.test(s)))],
    source: text(data.source),
    created: dateText(data.created),
    ...(VERDICTS.includes(text(data.verdict).toLowerCase()) ? { verdict: text(data.verdict).toLowerCase(), checked: dateText(data.checked) } : {}),
    body: content,
  }
}

export interface FeatureEdit {
  name?: string
  purpose?: string
  screens?: string[]
  body?: string
}

export async function updateFeature(gwDir: string, id: string, edit: FeatureEdit): Promise<Feature | null> {
  if (!ID.test(id)) return null
  const path = join(gwDir, 'features', `${id}.md`)
  let raw: string
  try {
    raw = await readFile(path, 'utf8')
  } catch {
    return null
  }
  const before = parseFeature(id, raw)
  if (before.error) throw new Error(`features/${id}.md cannot be read: ${before.error}`)
  const m = /^---[^\n]*\n([\s\S]*?)\n---[^\n]*\n?/.exec(raw.replace(/\r\n?/g, '\n'))
  if (!m) throw new Error(`features/${id}.md has no frontmatter`)
  let front = m[1] + '\n'
  let content = raw.replace(/\r\n?/g, '\n').slice(m[0].length)
  const name = oneLine(edit.name, 80)
  if (name !== undefined) {
    if (!name) throw new Error('A feature needs a name')
    if (name !== before.name) {
      const taken = (await listFeatures(gwDir)).find((f) => f.id !== id && sameName(f.name, name))
      if (taken) throw new Error(`There is already a feature called ${taken.name}`)
      front = setField(front, 'name', scalar(name))
    }
  }
  const purpose = oneLine(edit.purpose, 200)
  if (purpose !== undefined && purpose !== before.purpose) front = setField(front, 'purpose', purpose ? scalar(purpose) : null)
  if (edit.screens !== undefined) {
    const screens = [...new Set(edit.screens.filter((s) => SCREEN.test(s)))].slice(0, 100)
    if (screens.join(',') !== before.screens.join(',')) front = setField(front, 'screens', screens.length ? `[${screens.join(', ')}]` : null)
  }
  if (edit.body !== undefined) content = await saveBody(gwDir, id, content, edit.body)
  const next = `---\n${front.replace(/\n$/, '')}\n---\n${content}`
  if (next !== raw) await writeFile(path, next)
  const f = parseFeature(id, await readFile(path, 'utf8'))
  return { ...f, body: withEntries(f.body, await readEntryFiles(gwDir, id)) }
}

export async function createFeature(gwDir: string, input: { name: string; screens?: string[]; purpose?: string; source?: 'inferred'; meeting?: string; body?: string }): Promise<Feature> {
  const name = oneLine(input.name, 80) ?? ''
  if (!name) throw new Error('A feature needs a name')
  const taken = (await listFeatures(gwDir)).find((f) => sameName(f.name, name))
  if (taken) throw new Error(`There is already a feature called ${taken.name}`)
  const screens = [...new Set((input.screens ?? []).filter((s) => SCREEN.test(s)))].slice(0, 100)
  const dir = join(gwDir, 'features')
  await mkdir(dir, { recursive: true })
  const id = newId('f_')
  const purpose = oneLine(input.purpose, 200)
  // From a meeting: a guess until the person confirms it, and which meeting it came from.
  const meeting = input.meeting && /^[A-Za-z0-9_-]{1,64}$/.test(input.meeting) ? input.meeting : ''
  const body = input.body ? `${input.body.trim()}\n` : ''
  const text = `---\nid: ${id}\nname: ${scalar(name)}\n${purpose ? `purpose: ${scalar(purpose)}\n` : ''}${screens.length ? `screens: [${screens.join(', ')}]\n` : ''}${input.source === 'inferred' ? 'source: inferred\n' : ''}${meeting ? `meeting: ${meeting}\n` : ''}created: ${today()}\n---\n${body}`
  const tmp = join(dir, `.${id}.md.tmp`)
  await writeFile(tmp, text, { flag: 'wx' })
  await rename(tmp, join(dir, `${id}.md`))
  return parseFeature(id, text)
}

/** Remove a feature and its thread. Thoughts keep the name in `feature:`, as words a screen may still use. */
export async function deleteFeature(gwDir: string, id: string): Promise<boolean> {
  if (!ID.test(id)) return false
  try {
    await unlink(join(gwDir, 'features', `${id}.md`))
  } catch {
    return false
  }
  await removeEntries(gwDir, id)
  return true
}

const VERDICTS = ['ready to build', 'ready to prototype', 'not ready']
const dateText = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : text(v))

/** A name or a sentence as typed: one line, no control characters, at most `max`; undefined when not given. */
function oneLine(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined
  return v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

function empty(id: string): Feature {
  return { id, name: id, purpose: '', screens: [], source: '', created: '', body: '' }
}

function text(v: unknown): string {
  return v == null ? '' : String(v).trim()
}

function list(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean)
  return typeof v === 'string' && v.trim() ? v.split(',').map((x) => x.trim()).filter(Boolean) : []
}
