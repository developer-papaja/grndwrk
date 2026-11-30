/**
 * The team map (n_f4z880, step 1): a map of its own on the same store, which
 * every project that names it reads a small part of. The store's `hello`
 * names it (`shared`); this keeps that part in `.grndwrk/shared/`, with the
 * map's own layout, so agents have it as files and the map shows it marked
 * Shared:
 *
 * - `project.md` (the team map's name and its products),
 * - every segment (`segments/`) and its thread,
 * - guiding principles (`status: principle` in `nodes/`) for every product,
 *   or for this project's product (`product:` on the principle), with their
 *   threads and pictures.
 *
 * Fetch only: nothing is ever sent to the team map from here, and the folder
 * is git ignored (it is the team's, and two branches holding different
 * copies of a file nobody here edits would conflict). A file the team map no
 * longer holds, or that no longer belongs to this project, is removed here.
 * What it fetched and at which version is kept in `.grndwrk/shared-sync.json`
 * (git ignored, this machine only).
 *
 * The token is the project's own, and goes only to the same store: over
 * HTTP, a project address on the store's own origin; through an adapter, the
 * same allowed adapter asked for the team map's id.
 */
import { createHash, randomBytes } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { mkdir, readdir, readFile, rename, unlink, writeFile } from '../store/fs.js'
import { keepOutOfGit } from '../store/gitignore.js'
import { readMatter } from '../store/matter.js'
import { readProject } from '../store/project.js'
import { loadAdapter, readStoreConfig, tokenFor } from './config.js'
import { HttpStore } from './http.js'
import { bytesProblem, type Changes, checkChanges, CursorGone, isMapPath, type StoreClient } from './protocol.js'

export const SHARED_DIR = 'shared'
export const SHARED_STATE = 'shared-sync.json'

const MAP_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/
const SEGMENT = /^segments\/(sg_[A-Za-z0-9_-]{1,60})\.md$/
const NODE = /^nodes\/(n_[A-Za-z0-9_-]{1,60})\.md$/
const OWNED = /^(threads|files)\/((?:n|sg)_[A-Za-z0-9_-]{1,60})\/[^/]+$/
/** At most this many files are kept from a team map: a store that names more is not believed. */
const MAX_FILES = 5_000

/**
 * The team map's address, when the store's `shared` names one on the same
 * store: an id beside this project's address, or an address on its origin.
 * Null for anything else, which is never reached with this project's token.
 */
export function sharedAddress(projectUrl: string, shared: string): string | null {
  let base: URL
  try {
    base = new URL(projectUrl.replace(/\/?$/, '/'))
  } catch {
    return null
  }
  let u: URL
  try {
    u = MAP_ID.test(shared) ? new URL(`../${shared}/`, base) : new URL(shared)
  } catch {
    return null
  }
  if (u.origin !== base.origin || u.username || u.password || u.search || u.hash) return null
  const href = u.href.replace(/\/?$/, '/')
  if (href === base.href) return null
  return href
}

/** Which product a project is a platform of: `product:` in its project.md, or its own name when it says none. */
export function productOf(data: Record<string, unknown>, folder: string): string {
  const own = typeof data.product === 'string' ? data.product.trim() : ''
  if (own) return own
  return typeof data.name === 'string' && data.name.trim() ? data.name.trim() : folder
}

/** `product:` on a thing in the team map, always read as a list (one name, or several). */
export function productsOf(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? [v] : []
  return list.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim())
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

interface NodeInfo {
  version: string
  principle: boolean
  products: string[]
}
interface State {
  /** Which team map these came from: the project store, and the team map's address or id. */
  store?: string
  cursor?: string
  /** Every path the team map holds that this could want, and its version. */
  remote: Record<string, string>
  /** What a node's header says, by its version, so it is read once. */
  nodes: Record<string, NodeInfo>
  /** What is in `.grndwrk/shared/` now: its version and a hash of the bytes. */
  local: Record<string, { version: string; hash: string }>
}

const empty = (): State => ({ remote: {}, nodes: {}, local: {} })
const hashOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

/** Whether the team map may hold this path for a project: the kinds step 1 reads. */
const wantedKind = (path: string) => path === 'project.md' || SEGMENT.test(path) || NODE.test(path) || OWNED.test(path)
/** A path the team map sync may fetch, keep state for, or remove: a map path of a kind it reads. */
const fetchable = (path: string) => typeof path === 'string' && isMapPath(path) && wantedKind(path)

export interface SharedOptions {
  log?: (line: string) => void
  /** Seconds between rounds. */
  every?: number
}

/** Opens the team map's store: the same store and token as the project's, never another. */
export type SharedOpener = (shared: string) => Promise<{ client: StoreClient; identity: string } | null>

export class SharedSync {
  private state: State = empty()
  private loaded = false
  private client?: StoreClient
  private opened = ''
  private running = false
  private wake?: () => void
  private said = ''
  private log: (line: string) => void
  /** The team map in use: its name, and what the store called it. */
  team?: { name: string; shared: string }
  /** The last failure, said once. */
  error?: string

  constructor(
    private gwDir: string,
    private projectStore: StoreClient,
    private open: SharedOpener,
    private options: SharedOptions = {},
  ) {
    this.log = options.log ?? ((line) => console.log(line))
  }

  private get dir() {
    return join(this.gwDir, SHARED_DIR)
  }

  private async load() {
    if (this.loaded) return
    // The team's files and this machine's state never go into the project's git.
    await keepOutOfGit(this.gwDir, `${SHARED_DIR}/`)
    await keepOutOfGit(this.gwDir, SHARED_STATE)
    try {
      const v = JSON.parse(await readFile(join(this.gwDir, SHARED_STATE), 'utf8')) as State
      if (v && typeof v === 'object' && v.remote && v.nodes && v.local) {
        // The state file can come through git (force-added), so it never names a file outside what the team map fetches:
        // a path it lists is later read, compared and removed (security audit run-5).
        const keep = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o ?? {}).filter(([path]) => fetchable(path)))
        this.state = { ...empty(), ...v, remote: keep(v.remote), nodes: keep(v.nodes), local: keep(v.local) }
      }
    } catch {
      // None yet: everything is fetched.
    }
    this.loaded = true
  }

  private async save() {
    const file = join(this.gwDir, SHARED_STATE)
    const tmp = join(this.gwDir, `.${SHARED_STATE}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`)
    await writeFile(tmp, `${JSON.stringify(this.state, null, 1)}\n`)
    await rename(tmp, file)
  }

  /** One round: which team map the store names, what changed in it, and the folder made to match. */
  async round(): Promise<{ fetched: number; removed: number }> {
    await this.load()
    const hello = await this.projectStore.hello()
    const shared = typeof hello.shared === 'string' ? hello.shared : ''
    if (!shared) {
      // The store names no team map (any more): what was fetched goes, nothing else changes.
      this.team = undefined
      this.client = undefined
      this.opened = ''
      const removed = await this.clear()
      if (removed) this.log(`The store names no team map for this project any more: the ${removed} shared files were removed from .grndwrk/shared.`)
      return { fetched: 0, removed }
    }
    if (shared !== this.opened || !this.client) {
      const opened = await this.open(shared)
      if (!opened) {
        this.sayOnce(`The store names "${shared.slice(0, 80)}" as the team map, which is not a map on the same store. It is not read.`)
        return { fetched: 0, removed: 0 }
      }
      this.client = opened.client
      this.opened = shared
      if (this.state.store !== opened.identity) {
        // Another team map: start afresh. The folder is only a copy, so what was there may go.
        await this.clear()
        this.state = { ...empty(), store: opened.identity }
      }
    }
    const team = await this.client.hello()
    if (team.role === 'comment') throw new Error('The token may not read the team map')
    await this.pullChanges(this.client)
    const counts = await this.match(this.client)
    // Its own name, as its project.md says; without one, what the store calls it.
    const named = await readFile(join(this.dir, 'project.md'), 'utf8').then((raw) => readMatter(raw).data.name, () => undefined)
    this.team = { name: typeof named === 'string' && named.trim() ? named.trim() : team.project || shared, shared }
    await this.save()
    return counts
  }

  /** What changed in the team map, into `remote`, and the headers of nodes that changed. */
  private async pullChanges(client: StoreClient) {
    let page: Changes
    try {
      page = checkChanges(await client.changes(this.state.cursor ? { since: this.state.cursor } : {}))
    } catch (err) {
      if (!(err instanceof CursorGone)) throw err
      this.state.cursor = undefined
      this.state.remote = {}
      page = checkChanges(await client.changes({}))
    }
    if (!this.state.cursor) this.state.remote = {}
    for (let i = 0; ; i++) {
      for (const c of page.changes) {
        if (!isMapPath(c.path) || !wantedKind(c.path)) continue
        if (c.deleted) delete this.state.remote[c.path]
        else this.state.remote[c.path] = c.version as string
      }
      this.state.cursor = page.cursor
      if (!page.more || i > 1000) break
      page = checkChanges(await client.changes({ since: page.cursor }))
    }
    if (Object.keys(this.state.remote).length > MAX_FILES) throw new Error(`The team map holds more than ${MAX_FILES} files this project could read; it is not read`)
    for (const id of Object.keys(this.state.nodes)) if (!this.state.remote[`nodes/${id}.md`]) delete this.state.nodes[id]
    for (const [path, version] of Object.entries(this.state.remote)) {
      const id = NODE.exec(path)?.[1]
      if (!id || this.state.nodes[id]?.version === version) continue
      const r = await client.read(path)
      if (!r) {
        delete this.state.remote[path]
        continue
      }
      let data: Record<string, unknown> = {}
      try {
        data = readMatter(Buffer.from(r.bytes).toString('utf8')).data
      } catch {
        // A header that does not read: not a principle, so not fetched.
      }
      this.state.nodes[id] = { version: r.version, principle: data.status === 'principle', products: productsOf(data.product) }
    }
  }

  /** What this project reads of the team map now, by path and version. */
  private async wanted(): Promise<Map<string, string>> {
    const { data } = await readProject(this.gwDir)
    const product = productOf(data, basename(dirname(this.gwDir)))
    const owners = new Set<string>()
    for (const [id, n] of Object.entries(this.state.nodes)) if (n.principle && (!n.products.length || n.products.some((p) => same(p, product)))) owners.add(id)
    const out = new Map<string, string>()
    for (const path of Object.keys(this.state.remote)) {
      const segment = SEGMENT.exec(path)?.[1]
      if (segment) owners.add(segment)
    }
    for (const [path, version] of Object.entries(this.state.remote)) {
      const node = NODE.exec(path)?.[1]
      const owned = OWNED.exec(path)?.[2]
      if (path === 'project.md' || SEGMENT.test(path) || (node && owners.has(node)) || (owned && owners.has(owned))) out.set(path, version)
    }
    return out
  }

  /** The folder made to match what this project reads: fetched where it is new or changed, removed where it is gone. */
  private async match(client: StoreClient) {
    const want = await this.wanted()
    let fetched = 0
    let removed = 0
    for (const [path, version] of want) {
      const had = this.state.local[path]
      if (had?.version === version && (await this.localHash(path)) === had.hash) continue
      const r = await client.read(path)
      if (!r) continue
      const problem = bytesProblem(path, r.bytes)
      if (problem) {
        this.log(`The team map's ${path} is not fetched: ${problem}.`)
        continue
      }
      await this.writeLocal(path, r.bytes)
      this.state.local[path] = { version: r.version, hash: hashOf(r.bytes) }
      fetched++
    }
    for (const path of Object.keys(this.state.local)) {
      if (want.has(path)) continue
      if (await this.removeLocal(path)) removed++
      delete this.state.local[path]
    }
    return { fetched, removed }
  }

  private async localHash(path: string): Promise<string | null> {
    try {
      return hashOf(new Uint8Array(await readFile(join(this.dir, path))))
    } catch {
      return null
    }
  }

  /** Whole or not at all, through src/store/fs.ts, so no link is followed. */
  private async writeLocal(path: string, bytes: Uint8Array) {
    if (!isMapPath(path)) throw new Error(`${path} is not part of a map`)
    const full = join(this.dir, path)
    await mkdir(dirname(full), { recursive: true })
    const tmp = join(dirname(full), `.${basename(full)}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`)
    await writeFile(tmp, bytes)
    await rename(tmp, full)
  }

  private async removeLocal(path: string): Promise<boolean> {
    // Only a file this sync could have fetched, inside .grndwrk/shared/: never anything else, whatever the state says.
    if (!fetchable(path)) return false
    try {
      await unlink(join(this.dir, path))
      return true
    } catch {
      return false
    }
  }

  /** Every file fetched before, removed; files someone else put in the folder are left. */
  private async clear(): Promise<number> {
    let n = 0
    for (const path of Object.keys(this.state.local)) if (await this.removeLocal(path)) n++
    const store = this.state.store
    this.state = { ...empty(), ...(store ? { store } : {}) }
    if (n || this.loaded) await this.save().catch(() => {})
    return n
  }

  /** Files in `.grndwrk/shared/` that this sync did not fetch: written by hand or by an agent, never sent. */
  async strays(): Promise<string[]> {
    const out: string[] = []
    const walk = async (rel: string, depth: number): Promise<void> => {
      if (depth > 4) return
      for (const e of await readdir(join(this.dir, rel), { withFileTypes: true }).catch(() => [])) {
        if (e.name.startsWith('.') || e.isSymbolicLink()) continue
        const p = rel ? `${rel}/${e.name}` : e.name
        if (e.isDirectory()) await walk(p, depth + 1)
        else if (!this.state.local[p]) out.push(p)
      }
    }
    await walk('', 0)
    return out
  }

  /** Again soon: the project's product may have changed. */
  poke() {
    this.wake?.()
  }

  start() {
    if (this.running) return
    this.running = true
    void this.loop()
  }

  stop() {
    this.running = false
    this.wake?.()
  }

  private async loop() {
    let pause = 0
    while (this.running) {
      try {
        const c = await this.round()
        if (c.fetched || c.removed) this.log(`From the team map${this.team ? ` (${this.team.name})` : ''}: ${[c.fetched && `${c.fetched} fetched`, c.removed && `${c.removed} removed`].filter(Boolean).join(', ')}.`)
        if (this.error) this.log('The team map answers again.')
        this.error = undefined
        pause = 0
      } catch (err) {
        const said = err instanceof Error ? err.message : String(err)
        if (said !== this.error) this.log(`The team map: ${said}. The map shows what was fetched before.`)
        this.error = said
        pause = Math.min(120_000, pause ? pause * 2 : 5_000)
      }
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, pause || (this.options.every ?? 20) * 1000)
        t.unref?.()
        this.wake = () => {
          clearTimeout(t)
          resolve()
        }
      })
      this.wake = undefined
    }
  }

  private sayOnce(line: string) {
    if (this.said === line) return
    this.said = line
    this.log(line)
  }
}

/**
 * The opener for a project's store.json: the same store over HTTP (an
 * address on its own origin, the project's token), or the same allowed
 * adapter asked for the team map's id.
 */
export function storeOpener(gwDir: string): SharedOpener {
  const root = dirname(gwDir)
  return async (shared) => {
    const config = await readStoreConfig(gwDir)
    if (!config) return null
    if ('adapter' in config) {
      if (!MAP_ID.test(shared)) return null
      return { client: await loadAdapter(root, config.adapter, shared, { shared: true }), identity: `adapter:${config.adapter}|${shared}` }
    }
    const url = sharedAddress(config.url, shared)
    if (!url) return null
    const token = await tokenFor(config.url)
    if (!token) return null
    return { client: new HttpStore(url, token), identity: url }
  }
}
