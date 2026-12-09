import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listProof, readProof } from '../src/store/proof.js'
import { proofSetting, setProof } from '../src/store/local.js'

let gw: string
beforeEach(async () => {
  // Named as in a project, so the guard against links applies as it does there.
  gw = join(await mkdtemp(join(tmpdir(), 'gw-proof-')), '.grndwrk')
  await mkdir(gw)
})
afterEach(() => rm(join(gw, '..'), { recursive: true, force: true }))

const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4])
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])

describe('what the agent recorded of its own test runs (n_1mp8q0)', () => {
  it('lists videos and pictures per thought, with the step each shows', async () => {
    const dir = join(gw, 'proof', 'n_book01')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'run.webm'), webm)
    await writeFile(join(dir, 'step-2.png'), png)
    await writeFile(join(dir, 'notes.txt'), 'not proof')
    await writeFile(join(dir, '../../evil.webm'), webm)
    const list = await listProof(gw, 'n_book01')
    expect(list.map((f) => [f.name, f.kind, f.step])).toEqual([['run.webm', 'video', null], ['step-2.png', 'picture', 2]])
    expect(await listProof(gw, '../nodes')).toEqual([])
  })

  it('serves a file only when its bytes are what its name says it is, and follows no link', async () => {
    const dir = join(gw, 'proof', 'n_book01')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'run.webm'), webm)
    await writeFile(join(dir, 'fake.webm'), '<script>alert(1)</script>')
    expect((await readProof(gw, 'n_book01', 'run.webm'))?.type).toBe('video/webm')
    expect(await readProof(gw, 'n_book01', 'fake.webm')).toBeNull()
    expect(await readProof(gw, 'n_book01', '../run.webm')).toBeNull()
    await writeFile(join(gw, 'secret.png'), png)
    await symlink(join(gw, 'secret.png'), join(dir, 'linked.png'))
    expect(await readProof(gw, 'n_book01', 'linked.png')).toBeNull()
  })

  it('keeps the setting on this machine, and the folder out of git', async () => {
    expect(await proofSetting(gw)).toBeNull()
    await setProof(gw, 'video')
    expect(await proofSetting(gw)).toBe('video')
    expect(await readFile(join(gw, '.gitignore'), 'utf8')).toMatch(/^proof\/$/m)
  })
})
