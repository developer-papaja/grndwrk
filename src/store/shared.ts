import { basename, dirname, join } from 'node:path'
import { readMatter } from './matter.js'
import { NodeStore } from './nodes.js'
import { listPersonas, updatePersona } from './personas.js'
import { readProject } from './project.js'
import { deleteSegment, listSegments } from './segments.js'
import { readFile } from './fs.js'
import { isPrinciple } from '../shared/progress.js'
import { suspiciousSigns } from '../shared/suspicious.js'
import type { GNode, Segment, Shared, SharedPrinciple } from '../shared/types.js'

/**
 * What this project reads of the team map (n_f4z880), from `.grndwrk/shared/`,
 * which the shared sync fills (`src/shared-store/shared.ts`). Read only here:
 * it is changed in the team map itself. Written by people in other projects,
 * so marked when it reads like orders to an agent, as comments are.
 */
const DIR = 'shared'
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const listOf = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim())

export async function readShared(gwDir: string): Promise<Shared> {
  const { data } = await readProject(gwDir)
  const said = typeof data.product === 'string' && data.product.trim() ? data.product.trim() : ''
  const product = said || (typeof data.name === 'string' && data.name.trim() ? data.name.trim() : basename(dirname(gwDir)))
  const except = listOf(data.shared_except)
  const none: Shared = { team: null, product, productSaid: !!said, principles: [], segments: [], except }
  const dir = join(gwDir, DIR)
  let team: Record<string, unknown>
  try {
    team = readMatter(await readFile(join(dir, 'project.md'), 'utf8')).data
  } catch {
    return none
  }
  const products = listOf(team.products)
  const nodes = await new NodeStore(dir).list().catch(() => [] as GNode[])
  const principles: SharedPrinciple[] = nodes
    .filter((n) => isPrinciple(n) && !n.error)
    .map((n) => ({ n, products: listOf(n.extra?.product) }))
    // The sync fetched these for the product it knew; project.md may have changed since.
    .filter(({ products: p }) => !p.length || p.some((x) => same(x, product)))
    .map(({ n, products: p }) => {
      const signs = suspiciousSigns(n.title, n.body)
      return { ...n, links: [], shared: true as const, products: p, excepted: except.includes(n.id), ...(signs.length ? { suspicious: signs } : {}) }
    })
    .sort((a, b) => a.created.localeCompare(b.created) || a.title.localeCompare(b.title))
  const segments = (await listSegments(dir).catch(() => [] as Segment[]))
    .filter((s) => !s.error)
    .map((s) => {
      const signs = suspiciousSigns(s.name, s.industry, s.admins.join(', '), s.body)
      return { ...s, shared: true, ...(signs.length ? { suspicious: signs } : {}) }
    })
  return { team: { name: typeof team.name === 'string' && team.name.trim() ? team.name.trim() : 'Team map', products }, product, productSaid: !!said, principles, segments, except }
}

/** The project's segments and the team map's together, the project's own first; an id both have is the project's. */
export async function segmentsWithShared(gwDir: string): Promise<Segment[]> {
  const own = await listSegments(gwDir)
  const shared = (await readShared(gwDir)).segments
  const ids = new Set(own.map((s) => s.id))
  return [...own, ...shared.filter((s) => !ids.has(s.id))]
}

/**
 * One of the project's segments is the same as one in the team map: every
 * persona here that names it names the team's instead, and the project's
 * file (and its thread) is removed. Asked of the person one segment at a
 * time, never guessed.
 */
export async function sameAsShared(gwDir: string, own: string, shared: string): Promise<{ personas: number } | null> {
  const ours = (await listSegments(gwDir)).find((s) => s.id === own)
  const theirs = (await readShared(gwDir)).segments.find((s) => s.id === shared)
  if (!ours || !theirs) return null
  let personas = 0
  for (const p of await listPersonas(gwDir)) {
    if (p.error || !p.segments[own]) continue
    // A persona that already names the team's segment keeps what it says there.
    const next = Object.fromEntries(Object.entries(p.segments).filter(([id]) => id !== own))
    next[shared] ??= p.segments[own]
    await updatePersona(gwDir, p.id, { segments: next })
    personas++
  }
  await deleteSegment(gwDir, own)
  return { personas }
}
