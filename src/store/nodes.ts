import { randomInt } from 'node:crypto'
import { LinkRefused, mkdir, readdir, readFile, rename, stat, unlink, writeFile } from './fs.js'
import { join } from 'node:path'
import { NODE_TYPES, STATUSES, type GNode, type NodeInput } from '../shared/types.js'
import { DEFAULTS, isValidId, oneOf, parseNode, serializeNode, toAltitude, today } from './frontmatter.js'
import { readEntryFiles, removeEntries, saveBody, withEntries } from './threads.js'
import { needsSeen } from '../shared/unseen.js'
import { splitBody } from '../shared/thread.js'

export class NotFound extends Error {}
export class ReadOnly extends Error {}
export class BadInput extends Error {}

/** What a mutation changed, so the caller can broadcast it. */
export interface Change {
  upserted: GNode[]
  deleted: string[]
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

export class NodeStore {
  readonly dir: string
  private readonly gwDir: string
  private queue: Promise<unknown> = Promise.resolve()

  constructor(grndwrkDir: string) {
    this.gwDir = grndwrkDir
    this.dir = join(grndwrkDir, 'nodes')
  }

  pathFor(id: string): string {
    if (!isValidId(id)) throw new BadInput(`Invalid id: ${id}`)
    return join(this.dir, `${id}.md`)
  }

  /** All nodes, with links made symmetric in memory. Files are not touched. */
  async list(): Promise<GNode[]> {
    return (await this.read()).nodes
  }

  /**
   * All nodes, and the links each file holds itself. A link is written only
   * on the card that made it, so linking to a card everyone links to never
   * changes that card's file, and two people doing it never conflict in git.
   * In memory, links go both ways.
   */
  private async read(): Promise<{ nodes: GNode[]; own: Map<string, string[]>; bodies: Map<string, string> }> {
    let files: string[]
    try {
      files = await readdir(this.dir)
    } catch {
      return { nodes: [], own: new Map(), bodies: new Map() }
    }
    // The body each card's own file holds, without the entries kept in files of their own.
    const bodies = new Map<string, string>()
    // Every card and its thread read at once, not one after another: a map of a few hundred
    // files took seconds in a row. Each read still goes through the link checks in fs.ts.
    const read = async (file: string): Promise<GNode | null> => {
      const id = file.slice(0, -3)
      try {
        const path = join(this.dir, file)
        const [text, info, entries] = await Promise.all([readFile(path, 'utf8'), stat(path), readEntryFiles(this.gwDir, id)])
        const node = parseNode(id, text)
        node.modified = info.mtime.toISOString()
        if (!node.error) {
          bodies.set(id, node.body)
          node.body = withEntries(node.body, entries)
        }
        return node
      } catch (err) {
        // A link (from a pull request) shows as unreadable, with why, never followed and never hidden.
        if (err instanceof LinkRefused) return { ...parseNode(id, ''), error: err.message }
        // Otherwise deleted between readdir and readFile.
        return null
      }
    }
    const nodes = (await Promise.all(files.filter((f) => f.endsWith('.md') && isValidId(f.slice(0, -3))).map(read))).filter((n): n is GNode => n !== null)
    const own = new Map(nodes.map((n) => [n.id, [...n.links]]))
    return { nodes: mergeLinks(nodes), own, bodies }
  }

  async get(id: string): Promise<GNode> {
    const node = (await this.list()).find((n) => n.id === id)
    if (!node) throw new NotFound(id)
    return node
  }

  /** Create a node. `extra` is for fields the server sets itself, never taken from a request. */
  create(input: NodeInput, extra: Record<string, unknown> = {}, fixedId?: string): Promise<Change> {
    return this.serial(async () => {
      const title = input.title?.trim()
      if (!title) throw new BadInput('A title is required')
      const { nodes: all, own } = await this.read()
      const byId = new Map(all.map((n) => [n.id, n]))
      let id: string
      // An id the caller derived, so two machines making the same card make the same file (a store keeps one).
      if (fixedId !== undefined) {
        if (!/^n_[a-z0-9]{6}$/.test(fixedId) || byId.has(fixedId)) throw new BadInput(`Cannot make ${fixedId}`)
        id = fixedId
      } else {
        do id = newId('n_')
        while (byId.has(id))
      }

      const node: GNode = {
        id,
        type: DEFAULTS.type,
        title,
        topic: '',
        page: '',
        altitude: DEFAULTS.altitude,
        links: [],
        status: DEFAULTS.status,
        created: today(),
        body: '',
        extra: {},
      }
      Object.assign(node, clean(input))
      // A thought written as the answer to a gap remembers which gap, even after the gap closes.
      if (typeof input.answers === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(input.answers)) node.extra = { answers: input.answers }
      if (typeof input.screen === 'string' && SCREEN_ID.test(input.screen)) node.extra = { ...node.extra, screen: input.screen }
      if (featureName(input.feature)) node.extra = { ...node.extra, feature: featureName(input.feature) }
      // A comment on a document in the product: a Markdown path inside the project, and the heading.
      if (typeof input.doc === 'string' && /^(?!\/)(?!.*(^|\/)\.\.(\/|$))[A-Za-z0-9_./ -]{1,160}\.(md|markdown)$/i.test(input.doc)) {
        node.extra = { ...node.extra, doc: input.doc }
        if (typeof input.doc_section === 'string' && input.doc_section.trim()) node.extra = { ...node.extra, doc_section: input.doc_section.replace(/\s+/g, ' ').trim().slice(0, 120) }
      }
      node.extra = { ...node.extra, ...extra }
      node.links = [...new Set(input.links ?? [])].filter((l) => byId.has(l))
      own.set(id, node.links)
      await this.write(node, own, node.body)
      return this.changed([id, ...node.links])
    })
  }

  update(id: string, input: NodeInput): Promise<Change> {
    return this.serial(async () => {
      const { nodes: all, own, bodies } = await this.read()
      const byId = new Map(all.map((n) => [n.id, n]))
      const current = byId.get(id)
      if (!current) throw new NotFound(id)
      if (current.error) throw new ReadOnly(`${id}.md could not be parsed: ${current.error}`)
      if (input.title !== undefined && !input.title.trim()) throw new BadInput('A title is required')

      const next: GNode = { ...current, ...clean(input), links: [...current.links] }
      // A topic set here is the person's own. Claude may only revise topics it set itself.
      if (input.topic !== undefined) {
        const { topic_by: _, ...rest } = current.extra
        next.extra = rest
      }
      if (input.screen !== undefined) {
        const { screen: _, ...rest } = next.extra
        next.extra = typeof input.screen === 'string' && SCREEN_ID.test(input.screen) ? { ...rest, screen: input.screen } : rest
      }
      if (input.feature !== undefined) {
        const { feature: _, ...rest } = next.extra
        next.extra = featureName(input.feature) ? { ...rest, feature: featureName(input.feature) } : rest
      }
      if (input.summary !== undefined) {
        const { summary: _, ...rest } = next.extra
        const line = summaryLine(input.summary)
        next.extra = line ? { ...rest, summary: line } : rest
      }
      // Only the person marks a comment fixed, from the panel. A date sets it, empty takes it back.
      if (input.fixed !== undefined) {
        const { fixed: _, ...rest } = next.extra
        next.extra = typeof input.fixed === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.fixed) ? { ...rest, fixed: input.fixed } : rest
      }
      if (input.built !== undefined) {
        const { built: _, ...rest } = next.extra
        next.extra = typeof input.built === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.built) ? { ...rest, built: input.built } : rest
      }
      if (input.proposed !== undefined) {
        const { proposed: _, ...rest } = next.extra
        next.extra = typeof input.proposed === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.proposed) ? { ...rest, proposed: input.proposed } : rest
      }
      // A principle steers everything, so a change to its words is dated: the agent can see it moved.
      if (next.status === 'principle' && current.status === 'principle') {
        const notes = input.body !== undefined ? splitBody(String(input.body)).notes.trim() !== splitBody(current.body).notes.trim() : false
        if (next.title !== current.title || notes) next.extra = { ...next.extra, changed: today() }
      }
      const touched = [id]
      if (input.links) {
        const wanted = [...new Set(input.links)].filter((l) => l !== id && byId.has(l))
        const added = wanted.filter((l) => !current.links.includes(l))
        const removed = current.links.filter((l) => !wanted.includes(l))
        // A new link is written on this card only. A link taken away is taken
        // off whichever card holds it, which may be the other one.
        own.set(id, [...(own.get(id) ?? []).filter((l) => !removed.includes(l)), ...added])
        for (const other of removed) {
          const theirs = own.get(other) ?? []
          if (!theirs.includes(id)) continue
          own.set(other, theirs.filter((l) => l !== id))
          const node = byId.get(other)
          if (node && !node.error) await this.write(node, own, bodies.get(other) ?? '')
        }
        touched.push(...added, ...removed)
      }
      // New thread entries go to files of their own; the card's file keeps its own body.
      const body = input.body !== undefined ? await saveBody(this.gwDir, id, bodies.get(id) ?? '', String(input.body)) : (bodies.get(id) ?? '')
      // Only a thread entry added: the card's own file stays exactly as it is, so
      // nothing in it can clash with someone else's change in git.
      const onlyBody = Object.entries(input).every(([k, v]) => k === 'body' || v === undefined)
      // The panel may send the notes without their last newline: that is no change either.
      const same = body.trimEnd() === (bodies.get(id) ?? '').trimEnd()
      if (!(onlyBody && same)) await this.write(next, own, body)
      return this.changed(touched)
    })
  }

  /**
   * Someone opened a comment that came through the relay: `seen: <date>` is
   * added as one line at the end of its header, the rest of the file left as
   * it is, so it merges with any other change. Only the first opening writes;
   * after that, and for anything else, nothing changes (an empty Change).
   */
  markSeen(id: string, date = today()): Promise<Change> {
    return this.serial(async () => {
      const current = (await this.read()).nodes.find((n) => n.id === id)
      if (!current) throw new NotFound(id)
      if (!needsSeen(current)) return { upserted: [], deleted: [] }
      const path = this.pathFor(id)
      const raw = await readFile(path, 'utf8')
      const m = /^(---\r?\n[\s\S]*?)(\r?\n)(---[ \t]*(\r?\n|$))/.exec(raw)
      if (!m) throw new ReadOnly(`${id}.md has no header to mark`)
      const tmp = join(this.dir, `.${id}.md.tmp`)
      await writeFile(tmp, `${m[1]}${m[2]}seen: ${date}${m[2]}${raw.slice(m[1].length + m[2].length)}`, 'utf8')
      await rename(tmp, path)
      return this.changed([id])
    })
  }

  /**
   * Mark a comment as reading like orders to an agent: one `suspicious:`
   * line in its header, added or widened, never taken away. Written in place,
   * like `seen:`, so the rest of the file stays as it is.
   */
  markSuspicious(id: string, reasons: string[]): Promise<Change> {
    return this.serial(async () => {
      const current = (await this.read()).nodes.find((n) => n.id === id)
      if (!current) throw new NotFound(id)
      const had = Array.isArray(current.extra?.suspicious) ? (current.extra.suspicious as unknown[]).filter((x): x is string => typeof x === 'string') : []
      const all = [...new Set([...had, ...reasons])]
      if (all.length === had.length) return { upserted: [], deleted: [] }
      const path = this.pathFor(id)
      const raw = await readFile(path, 'utf8')
      const m = /^(---\r?\n[\s\S]*?)(\r?\n)(---[ \t]*(\r?\n|$))/.exec(raw)
      if (!m) throw new ReadOnly(`${id}.md has no header to mark`)
      const nl = m[2]
      const header = m[1].split(/\r?\n/).filter((l) => !/^suspicious:/.test(l)).join(nl)
      const tmp = join(this.dir, `.${id}.md.tmp`)
      await writeFile(tmp, `${header}${nl}suspicious: ${JSON.stringify(all)}${nl}${raw.slice(m[1].length + nl.length)}`, 'utf8')
      await rename(tmp, path)
      return this.changed([id])
    })
  }

  delete(id: string): Promise<Change> {
    return this.serial(async () => {
      const { nodes: all, own, bodies } = await this.read()
      const current = all.find((n) => n.id === id)
      if (!current) throw new NotFound(id)
      await unlink(this.pathFor(id))
      await removeEntries(this.gwDir, id)
      // Cards that held a link to it no longer do.
      for (const other of all) {
        const theirs = own.get(other.id) ?? []
        if (other.id === id || other.error || !theirs.includes(id)) continue
        own.set(other.id, theirs.filter((l) => l !== id))
        await this.write(other, own, bodies.get(other.id) ?? '')
      }
      const change = await this.changed(current.links)
      return { upserted: change.upserted, deleted: [id] }
    })
  }

  /**
   * The nodes a change touched, as they read now, with links both ways, in
   * the order given: the node created or changed comes first, since callers
   * take `upserted[0]` as that one.
   */
  private async changed(ids: string[]): Promise<Change> {
    const byId = new Map((await this.list()).map((n) => [n.id, n]))
    const upserted = [...new Set(ids)].map((id) => byId.get(id)).filter((n): n is GNode => !!n)
    return { upserted, deleted: [] }
  }

  /** Write a node with the links its own file holds, not the ones other cards point back with. */
  private async write(node: GNode, own: Map<string, string[]>, body: string): Promise<void> {
    const path = this.pathFor(node.id)
    const content = serializeNode({ ...node, links: own.get(node.id) ?? [], body })
    await mkdir(this.dir, { recursive: true })
    const tmp = join(this.dir, `.${node.id}.md.tmp`)
    await writeFile(tmp, content, 'utf8')
    await rename(tmp, path)
  }

  /** Run mutations one at a time so read, modify, write never interleaves. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => {})
    return run
  }
}

/** Normalize client input the same way a file is normalized. Bad values fall back to defaults. */
/** A feature's name as written on a thought: one line, plain words. Empty when there is none. */
function featureName(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
}

/** A screen id from screens/, like p_k2m4. */
const SCREEN_ID = /^p_[A-Za-z0-9_-]{1,60}$/

function clean(input: NodeInput): Partial<GNode> {
  const out: Partial<GNode> = {}
  if (input.title !== undefined) out.title = String(input.title).trim()
  if (input.topic !== undefined) out.topic = String(input.topic ?? '').trim()
  if (input.page !== undefined) out.page = String(input.page ?? '').trim()
  if (input.type !== undefined) out.type = oneOf(input.type, NODE_TYPES, DEFAULTS.type)
  if (input.altitude !== undefined) out.altitude = toAltitude(input.altitude)
  if (input.status !== undefined) out.status = oneOf(input.status, STATUSES, DEFAULTS.status)
  if (input.body !== undefined) out.body = String(input.body)
  return out
}

/** If A lists B, B lists A too. Links to nodes that do not exist are kept as is. */
export function mergeLinks(nodes: GNode[]): GNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  for (const n of nodes) {
    for (const l of n.links) {
      const other = byId.get(l)
      if (other && !other.links.includes(n.id)) other.links.push(n.id)
    }
  }
  return nodes
}

export function newId(prefix: string): string {
  let s = prefix
  // Six characters: two people adding a hundred cards each on their own
  // branches pick the same id about once in 460,000 merges.
  for (let i = 0; i < 6; i++) s += ALPHABET[randomInt(ALPHABET.length)]
  return s
}

/** A summary as kept: one line, no control characters, at most 200 characters. */
export function summaryLine(v: unknown): string {
  if (typeof v !== 'string') return ''
  const line = v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return line.length > 200 ? line.slice(0, 197) + '...' : line
}
