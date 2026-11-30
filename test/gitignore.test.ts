import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { honors, keepOutOfGit } from '../src/store/gitignore.js'

let gw: string
beforeEach(async () => {
  gw = await mkdtemp(join(tmpdir(), 'gw-ignore-'))
})
afterEach(() => rm(gw, { recursive: true, force: true }))

describe('keeping machine files out of git', () => {
  it('counts an entry as there only as git reads it', () => {
    expect(honors('lan-code\n', 'lan-code')).toBe(true)
    // Git drops a trailing \r and trailing spaces.
    expect(honors('lan-code\r\n', 'lan-code')).toBe(true)
    expect(honors('lan-code   \n', 'lan-code')).toBe(true)
    // Git keeps leading spaces, tabs and other whitespace: these lines ignore nothing called lan-code.
    expect(honors(' lan-code\n', 'lan-code')).toBe(false)
    expect(honors('lan-code\t\n', 'lan-code')).toBe(false)
    expect(honors('lan-code \n', 'lan-code')).toBe(false)
    // A later negation takes it back; one before it does not.
    expect(honors('lan-code\n!lan-code\n', 'lan-code')).toBe(false)
    expect(honors('lan-code\n!*\n', 'lan-code')).toBe(false)
    expect(honors('!lan-code\nlan-code\n', 'lan-code')).toBe(true)
  })

  it('appends the entry last when a committed .gitignore only looks as if it had it (security audit run-5)', async () => {
    await writeFile(join(gw, '.gitignore'), 'lan-devices.json \nlan-code\n!lan-code\n')
    await keepOutOfGit(gw, 'lan-devices.json')
    await keepOutOfGit(gw, 'lan-code')
    const lines = (await readFile(join(gw, '.gitignore'), 'utf8')).split('\n')
    expect(lines.slice(-3)).toEqual(['lan-devices.json', 'lan-code', ''])
    // Once honored, nothing more is added.
    await keepOutOfGit(gw, 'lan-code')
    expect((await readFile(join(gw, '.gitignore'), 'utf8')).split('\n').filter((l) => l === 'lan-code')).toHaveLength(2)
  })
})
