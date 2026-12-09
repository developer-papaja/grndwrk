import { join } from 'node:path'
import { createReadStream } from 'node:fs'
import { open, readdir, readFile, stat } from './fs.js'

/**
 * What the agent recorded while it tried its own work (n_1mp8q0): videos and
 * pictures in `.grndwrk/proof/<thought id>/`, kept on this machine (git leaves
 * the folder out, and a team's store never syncs it). `step-2.webm` belongs to
 * step 2, anything else (`run.webm`) to the whole run. Only files whose bytes
 * are a WebM, an MP4, a PNG or a JPEG are listed or served.
 */
const ID = /^[a-z]{1,3}_[A-Za-z0-9_-]{1,60}$/
const NAME = /^[A-Za-z0-9_-]{1,80}\.(webm|mp4|png|jpe?g)$/i

export interface ProofFile {
  name: string
  /** A clip, a picture (a step's picture is its poster: the moment the result was seen), or a step's result. */
  kind: 'video' | 'picture' | 'result'
  /** The step it shows, 1 based, or null for the whole run. */
  step: number | null
  /** When it was written, ms: which round of testing it belongs to. */
  at: number
  size: number
  /** A result (`step-<n>.json`): what the agent checked, what it saw, and whether that was what it should be. */
  checking?: string
  seen?: string
  ok?: boolean
}

const RESULT = /^step-?(\d{1,2})\.json$/i
const words = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')

const TYPES: Record<string, string> = { webm: 'video/webm', mp4: 'video/mp4', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' }

/** The media type its first bytes say it is, or null. */
export function proofType(head: Buffer): string | null {
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'video/webm'
  if (head.length >= 8 && head.subarray(4, 8).toString('latin1') === 'ftyp') return 'video/mp4'
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (head.length > 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg'
  return null
}

export async function listProof(gwDir: string, id: string): Promise<ProofFile[]> {
  if (!ID.test(id)) return []
  const dir = join(gwDir, 'proof', id)
  let names: string[]
  try {
    names = (await readdir(dir)).filter((n) => NAME.test(n) || RESULT.test(n)).sort()
  } catch {
    return []
  }
  const out: ProofFile[] = []
  for (const name of names.slice(0, 200)) {
    try {
      const s = await stat(join(dir, name))
      if (!s.isFile()) continue
      const r = RESULT.exec(name)
      if (r) {
        // A step's result, as the agent wrote it beside its clip: shown as text, never run.
        if (s.size > 20_000) continue
        const data = JSON.parse(await readFile(join(dir, name), 'utf8')) as Record<string, unknown>
        out.push({ name, kind: 'result', step: Number(r[1]), at: Math.round(s.mtimeMs), size: s.size, checking: words(data.checking, 300), seen: words(data.seen, 300), ok: data.result !== 'not seen' && data.ok !== false })
        continue
      }
      const ext = name.split('.').pop()!.toLowerCase()
      const step = /^step-?(\d{1,2})(?:\D|$)/i.exec(name)
      out.push({ name, kind: TYPES[ext].startsWith('video') ? 'video' : 'picture', step: step ? Number(step[1]) : null, at: Math.round(s.mtimeMs), size: s.size })
    } catch {
      // A link, or a file gone meanwhile: not listed.
    }
  }
  return out
}

/**
 * One file to serve, checked by its first bytes, or null: its type, size, and a
 * way to read a part of it, so a video that seeks never reads the whole file
 * again. The path is checked for links (`fs.ts`) before anything is opened.
 */
export async function openProof(gwDir: string, id: string, name: string): Promise<{ type: string; size: number; stream: (start: number, end: number) => NodeJS.ReadableStream } | null> {
  if (!ID.test(id) || !NAME.test(name)) return null
  const path = join(gwDir, 'proof', id, name)
  try {
    const s = await stat(path)
    if (!s.isFile()) return null
    const fh = await open(path, 'r')
    const head = Buffer.alloc(16)
    try {
      await fh.read(head, 0, 16, 0)
    } finally {
      await fh.close()
    }
    const type = proofType(head)
    return type ? { type, size: s.size, stream: (start, end) => createReadStream(path, { start, end }) } : null
  } catch {
    return null
  }
}
