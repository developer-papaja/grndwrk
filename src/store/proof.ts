import { join } from 'node:path'
import { LinkRefused, readdir, readFile, stat } from './fs.js'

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
  kind: 'video' | 'picture'
  /** The step it shows, 1 based, or null for the whole run. */
  step: number | null
  /** When it was written, ms: which round of testing it belongs to. */
  at: number
  size: number
}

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
    names = (await readdir(dir)).filter((n) => NAME.test(n)).sort()
  } catch {
    return []
  }
  const out: ProofFile[] = []
  for (const name of names.slice(0, 200)) {
    try {
      const s = await stat(join(dir, name))
      if (!s.isFile()) continue
      const ext = name.split('.').pop()!.toLowerCase()
      const step = /^step-?(\d{1,2})(?:\D|$)/i.exec(name)
      out.push({ name, kind: TYPES[ext].startsWith('video') ? 'video' : 'picture', step: step ? Number(step[1]) : null, at: Math.round(s.mtimeMs), size: s.size })
    } catch (err) {
      if (!(err instanceof LinkRefused)) continue
    }
  }
  return out
}

/** One file to serve, checked by its bytes, or null. */
export async function readProof(gwDir: string, id: string, name: string): Promise<{ type: string; data: Buffer } | null> {
  if (!ID.test(id) || !NAME.test(name)) return null
  try {
    const data = await readFile(join(gwDir, 'proof', id, name))
    const type = proofType(data.subarray(0, 16))
    return type ? { type, data } : null
  } catch {
    return null
  }
}
