import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createFeature, deleteFeature, listFeatures, updateFeature } from '../src/store/features.js'
import { isMapPath } from '../src/shared-store/protocol.js'

let gw: string
beforeEach(async () => {
  gw = await mkdtemp(join(tmpdir(), 'gw-features-'))
})
afterEach(() => rm(gw, { recursive: true, force: true }))

describe('features across screens (n_hzef23)', () => {
  it('adds one by name, gives it screens and a purpose, and renames it, writing only what changed', async () => {
    const f = await createFeature(gw, { name: '  Book   a visit ', screens: ['p_search', 'p_booking', 'not-a-screen'] })
    expect(f.id).toMatch(/^f_[a-z0-9]{6}$/)
    expect(f.name).toBe('Book a visit')
    expect(f.screens).toEqual(['p_search', 'p_booking'])
    const done = await updateFeature(gw, f.id, { purpose: 'A pet owner books a visit in a few steps.', screens: ['p_search', 'p_booking', 'p_confirm', 'p_confirm'] })
    expect(done?.purpose).toBe('A pet owner books a visit in a few steps.')
    expect(done?.screens).toEqual(['p_search', 'p_booking', 'p_confirm'])
    await updateFeature(gw, f.id, { name: 'Book a visit for a pet' })
    const raw = await readFile(join(gw, 'features', `${f.id}.md`), 'utf8')
    expect(raw).toMatch(/^name: Book a visit for a pet$/m)
    expect(raw).toMatch(/^screens: \[p_search, p_booking, p_confirm\]$/m)
    expect((await listFeatures(gw)).map((x) => x.name)).toEqual(['Book a visit for a pet'])
  })

  it('refuses a second feature of the same name, an empty name, and keeps control characters out', async () => {
    await createFeature(gw, { name: 'Answer questions' })
    await expect(createFeature(gw, { name: 'answer  questions' })).rejects.toThrow(/already a feature called Answer questions/)
    await expect(createFeature(gw, { name: '   ' })).rejects.toThrow(/needs a name/)
    const f = await createFeature(gw, { name: 'Invoice\u0007 a project‮' })
    expect(f.name).toBe('Invoice a project')
    await expect(updateFeature(gw, f.id, { name: 'Answer questions' })).rejects.toThrow(/already a feature/)
  })

  it('shows a file it cannot read, with why, instead of hiding it', async () => {
    await mkdir(join(gw, 'features'), { recursive: true })
    await writeFile(join(gw, 'features', 'book.md'), '---\nname: Book\n---\n')
    await writeFile(join(gw, 'features', 'f_broken.md'), '---\nname: [unclosed\n---\n')
    const list = await listFeatures(gw)
    expect(list.find((f) => f.id === 'book')?.error).toMatch(/must be f_/)
    expect(list.find((f) => f.id === 'f_broken')?.error).toMatch(/not valid YAML/)
  })

  it('travels with the map to a team store', () => {
    expect(isMapPath('features/f_k2m4ab.md')).toBe(true)
  })
})

describe('features: delete and what /readiness said (n_hzef23)', () => {
  it('deletes a feature and its thread, and refuses an id that is no feature', async () => {
    const f = await createFeature(gw, { name: 'Book a visit' })
    await mkdir(join(gw, 'threads', f.id), { recursive: true })
    await writeFile(join(gw, 'threads', f.id, '1796379490000-aa.md'), '---\nwho: claude-asks\ndate: 2026-12-08\n---\nWhich screen first?\n')
    expect(await deleteFeature(gw, f.id)).toBe(true)
    expect(await listFeatures(gw)).toEqual([])
    await expect(readFile(join(gw, 'threads', f.id, '1796379490000-aa.md'), 'utf8')).rejects.toThrow()
    expect(await deleteFeature(gw, f.id)).toBe(false)
    expect(await deleteFeature(gw, '../nodes/n_x')).toBe(false)
  })

  it('reads the verdict and the day it was checked, and only the three verdicts', async () => {
    await mkdir(join(gw, 'features'), { recursive: true })
    await writeFile(join(gw, 'features', 'f_aaaaaa.md'), '---\nid: f_aaaaaa\nname: Book a visit\nverdict: Not ready\nchecked: 2026-12-08\n---\n')
    await writeFile(join(gw, 'features', 'f_bbbbbb.md'), '---\nid: f_bbbbbb\nname: Move a visit\nverdict: maybe\n---\n')
    const [a, b] = await listFeatures(gw)
    expect(a).toMatchObject({ verdict: 'not ready', checked: '2026-12-08' })
    expect(b.verdict).toBeUndefined()
  })
})
