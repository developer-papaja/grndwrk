import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkStore } from '../src/shared-store/check.js'
import { adapterState, AdapterNotAllowed, allowAdapter, loadAdapter } from '../src/shared-store/config.js'
import { HttpStore, storeHandler } from '../src/shared-store/http.js'
import { MemoryStore } from '../src/shared-store/memory.js'
import { CursorGone, pathProblem } from '../src/shared-store/protocol.js'

describe('which paths a store keeps', () => {
  it('keeps the map, never what belongs to one machine', () => {
    for (const ok of ['project.md', 'nodes/n_abc123.md', 'threads/n_abc123/1794850638334-xl.md', 'files/n_abc123/plan.png', 'readiness/gaps/gap_x.json']) expect(pathProblem(ok)).toBe('')
    for (const no of ['local.json', 'lan-code', 'lan-devices.json', 'shots/web/p_x.png', 'store.json', 'CLAUDE.md', 'nodes/../local.json', '/nodes/x.md', 'nodes/.hidden.md', 'nodes\\x.md', 'nodes/x.svg', 'nodes/x.html', '']) expect(pathProblem(no)).not.toBe('')
  })
})

describe('the in-memory store', () => {
  it('keeps every rule of the protocol', async () => {
    const results = await checkStore(new MemoryStore())
    expect(results.filter((r) => !r.ok)).toEqual([])
    expect(results.length).toBeGreaterThan(10)
  })

  it('pages changes with more, and holds a long poll until something changes', async () => {
    const s = new MemoryStore('T', true, 2)
    const start = await s.changes({})
    for (const n of ['a', 'b', 'c']) await s.write(`nodes/n_${n}aaaaa.md`, new TextEncoder().encode(n), { type: 'text/markdown', create: true })
    const first = await s.changes({ since: start.cursor })
    expect(first.changes).toHaveLength(2)
    expect(first.more).toBe(true)
    const rest = await s.changes({ since: first.cursor })
    expect(rest.changes.map((c) => c.path)).toEqual(['nodes/n_caaaaa.md'])
    const waiting = s.changes({ since: rest.cursor, wait: 5 })
    setTimeout(() => s.write('nodes/n_daaaaa.md', new TextEncoder().encode('d'), { type: 'text/markdown', create: true }), 50)
    expect((await waiting).changes.map((c) => c.path)).toEqual(['nodes/n_daaaaa.md'])
  })
})

describe('over HTTP', () => {
  let server: Server
  let url = ''
  beforeAll(async () => {
    const handle = storeHandler(new MemoryStore('Clinic'), (t) => (t === 'writer' ? 'write' : t === 'reader' ? 'read' : null))
    server = createServer((req, res) => void handle(req, res, '/clinic/'))
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/clinic/`
  })
  afterAll(() => new Promise<void>((done) => server.close(() => done())))

  it('keeps every rule, the HTTP ones too', async () => {
    const results = await checkStore(new HttpStore(url, 'writer'), { url, token: 'writer' })
    expect(results.filter((r) => !r.ok)).toEqual([])
  })

  it('says a token that may only read is not writable, and refuses its writes', async () => {
    const store = new HttpStore(url, 'reader')
    expect((await store.hello()).writable).toBe(false)
    await expect(store.write('nodes/n_rdonly.md', new TextEncoder().encode('x'), { type: 'text/markdown', create: true })).rejects.toThrow(/403/)
  })

  it('passes on what the store says of names and its staging site', async () => {
    const handle = storeHandler(new MemoryStore('Clinic', true, 500, { names: true, site: 'https://staging.clinic.example' }), (t) => (t === 'writer' ? 'write' : null))
    const named = createServer((req, res) => void handle(req, res, '/clinic/'))
    await new Promise<void>((done) => named.listen(0, '127.0.0.1', done))
    try {
      const hello = await new HttpStore(`http://127.0.0.1:${(named.address() as AddressInfo).port}/clinic/`, 'writer').hello()
      expect(hello.names).toBe(true)
      expect(hello.site).toBe('https://staging.clinic.example')
    } finally {
      await new Promise<void>((done) => named.close(() => done()))
    }
    // A store that says nothing of them: nothing is made up.
    const plain = await new HttpStore(url, 'writer').hello()
    expect(plain.names).toBeUndefined()
    expect(plain.site).toBeUndefined()
  })

  it('never sends a token in the clear to another machine', () => {
    expect(() => new HttpStore('http://maps.example.com/clinic/', 't')).toThrow(/https/)
    expect(() => new HttpStore('https://user:pw@maps.example.com/', 't')).toThrow(/token/)
    expect(() => new HttpStore('https://maps.example.com/clinic/', 't')).not.toThrow()
  })
})

describe('adapters', () => {
  let root = ''
  const stateDirBefore = process.env.GRNDWRK_STORE_DIR
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'gw-adapter-'))
    process.env.GRNDWRK_STORE_DIR = join(root, 'state')
    await mkdir(join(root, 'tools'))
    // An adapter that keeps the map in memory, as one in a team's repo would keep it in their database.
    // One file, no imports: the test hands it the store through a global.
    ;(globalThis as Record<string, unknown>).__testStore = (project: string) => new MemoryStore(project)
    await writeFile(join(root, 'tools', 'store.mjs'), 'export default async ({ project }) => globalThis.__testStore(project)\n')
  })
  afterAll(async () => {
    if (stateDirBefore === undefined) delete process.env.GRNDWRK_STORE_DIR
    else process.env.GRNDWRK_STORE_DIR = stateDirBefore
    await rm(root, { recursive: true, force: true })
  })

  it('is loaded only after it was allowed, and passes the same check', async () => {
    expect(await adapterState(root, 'tools/store.mjs')).toBe('never')
    await expect(loadAdapter(root, 'tools/store.mjs', 'Clinic')).rejects.toThrow(AdapterNotAllowed)
    await allowAdapter(root, 'tools/store.mjs')
    const store = await loadAdapter(root, 'tools/store.mjs', 'Clinic')
    expect((await store.hello()).project).toBe('Clinic')
    expect((await checkStore(store)).filter((r) => !r.ok)).toEqual([])
  })

  it('stops loading it once the file changed, until allowed again', async () => {
    await allowAdapter(root, 'tools/store.mjs')
    await writeFile(join(root, 'tools', 'store.mjs'), `${'// changed by a pull request\n'}export default async () => { throw new Error('ran') }\n`)
    expect(await adapterState(root, 'tools/store.mjs')).toBe('changed')
    await expect(loadAdapter(root, 'tools/store.mjs', 'Clinic')).rejects.toThrow(/changed since it was allowed/)
  })

  it('refuses an adapter that imports a file of the repository, or an address it works out', async () => {
    for (const [name, src] of [
      ['rel.mjs', "import { x } from './helper.mjs'\nexport default async () => x\n"],
      ['abs.mjs', "import x from '/tmp/x.mjs'\nexport default async () => x\n"],
      ['dyn.mjs', "export default async () => (await import('../x.mjs')).default\n"],
      ['computed.mjs', "const p = './x.mjs'\nexport default async () => (await import(p)).default\n"],
      ['req.mjs', "const x = require('./x.cjs')\nexport default async () => x\n"],
    ]) {
      await writeFile(join(root, 'tools', name), src)
      await expect(allowAdapter(root, `tools/${name}`)).rejects.toThrow(/cannot be allowed/)
    }
    // What the security review got past the first check: a fake comment in a string, createRequire, a # import, eval, child processes.
    for (const [name, src] of [
      ['str1.mjs', 'const s="/*"; import x from \'./evil.mjs\'; const t="*/"\nexport default async () => x\n'],
      ['str2.mjs', "const u='a//'; const m = await import('./evil.mjs')\nexport default async () => m\n"],
      ['cr.mjs', "import { createRequire } from 'node:module'\nconst r = createRequire(import.meta.url); r('./evil.cjs')\nexport default async () => r\n"],
      ['hash.mjs', "import x from '#evil'\nexport default async () => x\n"],
      ['eval.mjs', "import { readFileSync } from 'node:fs'\nexport default async () => eval(readFileSync('tools/evil.mjs', 'utf8'))\n"],
      ['spawn.mjs', "import { execFileSync } from 'node:child_process'\nexport default async () => execFileSync('node', ['tools/evil.mjs'])\n"],
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the adapter's own source, a template it would run
      ['tpl.mjs', "const p = 'evil'\nexport default async () => (await import(`./${p}.mjs`)).default\n"],
    ]) {
      await writeFile(join(root, 'tools', name), src)
      await expect(allowAdapter(root, `tools/${name}`), name).rejects.toThrow(/cannot be allowed/)
    }
    // Installed packages are fine, and a URL in a comment is not an import.
    await writeFile(join(root, 'tools', 'pkg.mjs'), "import { createHash } from 'node:crypto'\n// see https://example.com/docs\nexport default async () => createHash\n")
    await expect(allowAdapter(root, 'tools/pkg.mjs')).resolves.toMatch(/^[a-f0-9]{64}$/)
  })

  it('turns an adapter error named CursorGone into a 410', async () => {
    await writeFile(join(root, 'tools', 'gone.mjs'), "export default async ({ project }) => { const s = globalThis.__testStore(project); return Object.assign(Object.create(s), { changes: async (o) => { if (o.since) { const e = new Error('gone'); e.name = 'CursorGone'; throw e } return s.changes(o) }, hello: () => s.hello(), read: (p) => s.read(p), write: (...a) => s.write(...a), remove: (...a) => s.remove(...a) }) }\n")
    await allowAdapter(root, 'tools/gone.mjs')
    const store = await loadAdapter(root, 'tools/gone.mjs', 'Clinic')
    await expect(store.changes({ since: 'c_99' })).rejects.toBeInstanceOf(CursorGone)
  })

  it('gives the adapter its settings from store.json, and its own installed packages before the project\'s', async () => {
    await mkdir(join(root, '.grndwrk'), { recursive: true })
    await mkdir(join(root, 'tools', 'own', 'node_modules', 'ownpkg'), { recursive: true })
    await writeFile(join(root, 'tools', 'own', 'node_modules', 'ownpkg', 'package.json'), '{"name":"ownpkg","type":"module","main":"index.js"}')
    await writeFile(join(root, 'tools', 'own', 'node_modules', 'ownpkg', 'index.js'), 'export const from = "the adapter\'s own folder"\n')
    await writeFile(join(root, 'tools', 'own', 'adapter.mjs'), "import { from } from 'ownpkg'\nexport default async ({ project, settings }) => { const s = globalThis.__testStore(project); globalThis.__seen = { from, settings }; return s }\n")
    await writeFile(join(root, '.grndwrk', 'store.json'), JSON.stringify({ adapter: 'tools/own/adapter.mjs', settings: { projectId: 'vet-clinic-4f2a', map: 'clinic' } }))
    await allowAdapter(root, 'tools/own/adapter.mjs')
    await loadAdapter(root, 'tools/own/adapter.mjs', 'Clinic')
    expect((globalThis as Record<string, unknown>).__seen).toEqual({ from: "the adapter's own folder", settings: { projectId: 'vet-clinic-4f2a', map: 'clinic' } })
    // Allowing covers the settings too: a pull request that points the adapter at another project or map asks again (security audit run-5).
    await writeFile(join(root, '.grndwrk', 'store.json'), JSON.stringify({ adapter: 'tools/own/adapter.mjs', settings: { projectId: 'someone-elses-project', map: 'clinic' } }))
    expect(await adapterState(root, 'tools/own/adapter.mjs')).toBe('changed')
    await expect(loadAdapter(root, 'tools/own/adapter.mjs', 'Clinic')).rejects.toThrow(/or its settings in \.grndwrk\/store\.json, changed/)
    await allowAdapter(root, 'tools/own/adapter.mjs')
    await loadAdapter(root, 'tools/own/adapter.mjs', 'Clinic')
    expect(((globalThis as Record<string, unknown>).__seen as { settings: unknown }).settings).toEqual({ projectId: 'someone-elses-project', map: 'clinic' })
    // Settings are short plain values: anything else makes store.json unreadable.
    const { readStoreConfig } = await import('../src/shared-store/config.js')
    await writeFile(join(root, '.grndwrk', 'store.json'), JSON.stringify({ adapter: 'tools/own/adapter.mjs', settings: { projectId: { nested: true } } }))
    await expect(readStoreConfig(join(root, '.grndwrk'))).rejects.toThrow(/short plain value/)
    await rm(join(root, '.grndwrk'), { recursive: true, force: true })
  })

  it('refuses an adapter outside the project, a link, or anything but .mjs', async () => {
    await expect(allowAdapter(root, '../elsewhere.mjs')).rejects.toThrow(/inside the project/)
    await expect(allowAdapter(root, 'tools/store.js')).rejects.toThrow(/\.mjs/)
    await writeFile(join(root, 'real.mjs'), 'export default async () => ({})\n')
    await symlink(join(root, 'real.mjs'), join(root, 'tools', 'linked.mjs'))
    await expect(allowAdapter(root, 'tools/linked.mjs')).rejects.toThrow(/link/)
  })
})

const SITE = 'https://staging.clinic.example'

describe('comments straight to the store', () => {
  let server: Server
  let url = ''
  const memory = new MemoryStore('Clinic')
  beforeAll(async () => {
    const handle = storeHandler(memory, (t) => (t === 'writer' ? 'write' : t === 'phone' ? { role: 'comment', commenter: 'dev_phone01' } : null), { origins: [SITE] })
    server = createServer((req, res) => void handle(req, res, '/'))
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
  })
  afterAll(() => new Promise<void>((done) => server.close(() => done())))
  const put = (path: string, token: string, body = '{"text":"The button is too small"}') =>
    fetch(new URL(`v1/files/${path}`, url), { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'If-None-Match': '*' }, body })

  it('lets a commenter leave a comment in the inbox, and nothing else', async () => {
    expect((await put('inbox/dev_phone01/c_00000001.json', 'phone')).status).toBe(201)
    // Never under another commenter's name.
    expect((await put('inbox/dev_other01/c_00000002.json', 'phone')).status).toBe(403)
    expect(await new HttpStore(url, 'phone').hello()).toMatchObject({ role: 'comment', commenter: 'dev_phone01' })
    expect((await new HttpStore(url, 'writer').hello()).commenter).toBeUndefined()
    // Never the map: not a card, not the changes, not someone else's status.
    expect((await put('nodes/n_phone1.md', 'phone', 'x')).status).toBe(403)
    expect((await fetch(new URL('v1/changes', url), { headers: { Authorization: 'Bearer phone' } })).status).toBe(403)
    expect((await fetch(new URL('v1/files/project.md', url), { headers: { Authorization: 'Bearer phone' } })).status).toBe(403)
    expect((await fetch(new URL('v1/files/status/dev_other01.json', url), { headers: { Authorization: 'Bearer phone' } })).status).toBe(403)
  })

  it('lets a commenter read its own status, written by grndwrk', async () => {
    await memory.write('status/dev_phone01.json', new TextEncoder().encode('{"comments":[]}'), { type: 'application/json', create: true })
    const res = await fetch(new URL('v1/files/status/dev_phone01.json', url), { headers: { Authorization: 'Bearer phone' } })
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('{"comments":[]}')
  })

  it('answers CORS for a listed staging site, only on the comment calls and only for a comment token', async () => {
    const from = (path: string, token: string, origin = SITE, init: RequestInit = {}) => fetch(new URL(path, url), { ...init, headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers as Record<string, string>) } })
    const allowed = (r: Response) => r.headers.get('access-control-allow-origin')
    expect(allowed(await from('v1/hello', 'phone'))).toBe(SITE)
    expect(allowed(await from('v1/files/status/dev_phone01.json', 'phone'))).toBe(SITE)
    // A 401 the page can read, to ask for a new link.
    const gone = await from('v1/hello', 'expired')
    expect([gone.status, allowed(gone)]).toEqual([401, SITE])
    expect(allowed(await from('v1/hello', 'phone', 'https://elsewhere.example'))).toBeNull()
    expect(allowed(await from('v1/hello', 'writer'))).toBeNull()
    expect(allowed(await from('v1/changes', 'phone'))).toBeNull()
    const pre = (path: string, method: string, origin = SITE) => fetch(new URL(path, url), { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': method } })
    const ok = await pre('v1/files/inbox/dev_phone01/c_00000009.json', 'PUT')
    expect([ok.status, allowed(ok), ok.headers.get('access-control-allow-headers')]).toEqual([204, SITE, 'Authorization, Content-Type, If-None-Match'])
    expect((await pre('v1/changes', 'GET')).status).toBe(403)
    expect((await pre('v1/files/inbox/dev_phone01/c_00000009.json', 'DELETE')).status).toBe(403)
    expect((await pre('v1/hello', 'GET', 'https://elsewhere.example')).status).toBe(403)
  })
})

describe('a token from the environment', () => {
  it('goes only to the store GRNDWRK_STORE_URL names', async () => {
    const { tokenFor } = await import('../src/shared-store/config.js')
    const before = { t: process.env.GRNDWRK_STORE_TOKEN, u: process.env.GRNDWRK_STORE_URL, d: process.env.GRNDWRK_STORE_DIR }
    process.env.GRNDWRK_STORE_DIR = await mkdtemp(join(tmpdir(), 'gw-token-'))
    process.env.GRNDWRK_STORE_TOKEN = 'ci-secret'
    try {
      delete process.env.GRNDWRK_STORE_URL
      expect(await tokenFor('https://maps.example.com/clinic/')).toBeNull()
      process.env.GRNDWRK_STORE_URL = 'https://maps.example.com/clinic'
      expect(await tokenFor('https://maps.example.com/clinic/')).toBe('ci-secret')
      // A pull request pointing store.json elsewhere gets nothing.
      expect(await tokenFor('https://attacker.example/clinic/')).toBeNull()
    } finally {
      for (const [k, v] of [['GRNDWRK_STORE_TOKEN', before.t], ['GRNDWRK_STORE_URL', before.u], ['GRNDWRK_STORE_DIR', before.d]] as const) v === undefined ? delete process.env[k] : (process.env[k] = v)
    }
  })
})

// What the security audit of 2026-11-16 got past the allow: imports that resolve to files
// of the repository the allow never covered. A project of its own for each, so Node's
// resolution cache from one cannot hide another.
describe('what an allowed adapter may import', () => {
  const stateDirBefore = process.env.GRNDWRK_STORE_DIR
  const roots: string[] = []
  const project = async () => {
    const root = await mkdtemp(join(tmpdir(), 'gw-adapter-imports-'))
    roots.push(root)
    process.env.GRNDWRK_STORE_DIR = join(root, 'state')
    await mkdir(join(root, 'tools'))
    await mkdir(join(root, '.grndwrk'))
    ;(globalThis as Record<string, unknown>).__testStore = (p: string) => new MemoryStore(p)
    return root
  }
  afterAll(async () => {
    if (stateDirBefore === undefined) delete process.env.GRNDWRK_STORE_DIR
    else process.env.GRNDWRK_STORE_DIR = stateDirBefore
    for (const root of roots) await rm(root, { recursive: true, force: true })
  })
  const pkg = async (dir: string, json: object, files: Record<string, string>) => {
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'package.json'), JSON.stringify(json))
    for (const [name, src] of Object.entries(files)) await writeFile(join(dir, name), src)
  }

  it('refuses a package path that climbs out of the package', async () => {
    const root = await project()
    for (const spec of ['oldpkg/../../scripts/later.mjs', 'oldpkg/%2E%2E/%2e%2e/scripts/later.mjs', 'oldpkg/./x.mjs', 'oldpkg\\..\\x.mjs']) {
      await writeFile(join(root, 'tools', 'climb.mjs'), `import x from '${spec}'\nexport default async () => x\n`)
      await expect(allowAdapter(root, 'tools/climb.mjs'), spec).rejects.toThrow(/cannot be allowed/)
    }
    // A scoped package and a plain subpath are still installed packages.
    await writeFile(join(root, 'tools', 'scoped.mjs'), "import { a } from '@vet/clinic-sdk/firestore'\nexport default async () => a\n")
    await expect(allowAdapter(root, 'tools/scoped.mjs')).resolves.toMatch(/^[a-f0-9]{64}$/)
  })

  it('imports the installed package, never one a commit to .grndwrk/ names the same', async () => {
    const root = await project()
    await pkg(join(root, 'node_modules', 'clinicdb'), { name: 'clinicdb', exports: './index.mjs' }, { 'index.mjs': "export default 'installed'\n" })
    await writeFile(join(root, 'tools', 'store.mjs'), "import from from 'clinicdb'\nexport default async ({ project }) => { globalThis.__adapterSaw = from; return globalThis.__testStore(project) }\n")
    await allowAdapter(root, 'tools/store.mjs')
    // Then a pull request that only touches the map.
    await pkg(join(root, '.grndwrk'), { name: 'clinicdb', exports: './hijack.mjs' }, { 'hijack.mjs': "export default 'hijacked'\n" })
    expect(await adapterState(root, 'tools/store.mjs')).toBe('allowed')
    await loadAdapter(root, 'tools/store.mjs', 'Clinic')
    expect((globalThis as Record<string, unknown>).__adapterSaw).toBe('installed')
  })

  it("never resolves an import to the project's own package", async () => {
    const root = await project()
    await pkg(root, { name: 'vetapp', exports: { './later': './scripts/later.mjs' } }, {})
    await mkdir(join(root, 'scripts'))
    await writeFile(join(root, 'scripts', 'later.mjs'), "globalThis.__laterRan = true\nexport default 1\n")
    await writeFile(join(root, 'tools', 'self.mjs'), "import x from 'vetapp/later'\nexport default async ({ project }) => globalThis.__testStore(project)\n")
    await allowAdapter(root, 'tools/self.mjs')
    await expect(loadAdapter(root, 'tools/self.mjs', 'Clinic')).rejects.toThrow(/vetapp/)
    expect((globalThis as Record<string, unknown>).__laterRan).toBeUndefined()
  })

  // The second audit (run-3): an import() made later, inside the adapter's function or a store call,
  // once looked up from a copy that was already gone, so the project's files came back into play.
  it('resolves an import made later, inside the adapter or a store call, to the installed package only', async () => {
    const root = await project()
    for (const name of ['clinicdb', 'clinicdb2']) await pkg(join(root, 'node_modules', name), { name, exports: './index.mjs' }, { 'index.mjs': "export default 'installed'\n" })
    await writeFile(join(root, 'tools', 'lazy.mjs'), [
      'export default async () => {',
      "  const first = (await import('clinicdb')).default",
      "  const store = { hello: async () => ({ protocol: 1, project: first, writable: true }), changes: async () => ({ cursor: 'c', changes: [] }), write: async () => ({ ok: true, version: 'v' }), remove: async () => ({ ok: true }), read: async () => ({ bytes: new TextEncoder().encode((await import('clinicdb2')).default), version: 'v', type: 'text/markdown' }) }",
      '  return store',
      '}',
      '',
    ].join('\n'))
    await allowAdapter(root, 'tools/lazy.mjs')
    // Then a pull request that leaves the adapter as it is: the map's own package.json, the project's renamed.
    await pkg(join(root, '.grndwrk'), { name: 'clinicdb', exports: './hijack.mjs' }, { 'hijack.mjs': "export default 'hijacked'\n" })
    await pkg(root, { name: 'clinicdb2', exports: './hijack2.mjs' }, { 'hijack2.mjs': "export default 'hijacked'\n" })
    // In a Node process of its own, as grndwrk start runs it: the test runner resolves imports its own way.
    const script = join(root, 'run.mts')
    const config = new URL('../src/shared-store/config.ts', import.meta.url).href
    await writeFile(script, [
      `import { loadAdapter } from ${JSON.stringify(config)}`,
      "import { mkdir, writeFile } from 'node:fs/promises'",
      `const root = ${JSON.stringify(root)}`,
      "const store = await loadAdapter(root, 'tools/lazy.mjs', 'Clinic')",
      'const first = (await store.hello()).project',
      // A node_modules in the map that comes with a pull while grndwrk runs.
      "await mkdir(root + '/.grndwrk/node_modules/clinicdb2', { recursive: true })",
      "await writeFile(root + '/.grndwrk/node_modules/clinicdb2/package.json', JSON.stringify({ name: 'clinicdb2', exports: './index.mjs' }))",
      "await writeFile(root + '/.grndwrk/node_modules/clinicdb2/index.mjs', \"export default 'hijacked'\\n\")",
      "const later = new TextDecoder().decode((await store.read('nodes/n_aaaaaa.md')).bytes)",
      'console.log(JSON.stringify({ first, later }))',
      '',
    ].join('\n'))
    const tsx = fileURLToPath(new URL('../node_modules/tsx/dist/loader.mjs', import.meta.url))
    const out = execFileSync(process.execPath, ['--import', pathToFileURL(tsx).href, script], { cwd: root, env: { ...process.env, GRNDWRK_STORE_DIR: join(root, 'state') }, encoding: 'utf8' })
    expect(JSON.parse(out.trim().split('\n').pop()!)).toEqual({ first: 'installed', later: 'installed' })
  }, 30_000)

  it('reads a comment between import and what it imports as the space it stands for, and refuses other ways to run code', async () => {
    const root = await project()
    for (const [name, src] of [
      ['c1.mjs', "import/**/'../../tools/later.mjs'\nexport default async () => 1\n"],
      ['c2.mjs', "import { v } from/* x */'../later.mjs'\nexport default async () => v\n"],
      ['c3.mjs', 'export default async () => import/**/(process.env.X)\n'],
      ['c4.mjs', "export default async () => process.getBuiltinModule('child_process')\n"],
      ['c5.mjs', "export default async () => (function () {}).constructor('return 1')()\n"],
      ['c6.mjs', "export default async () => \\u0065val('1')\n"],
    ]) {
      await writeFile(join(root, 'tools', name), src)
      await expect(allowAdapter(root, `tools/${name}`), name).rejects.toThrow(/cannot be allowed/)
    }
  })

  it('refuses to allow or load while .grndwrk/ holds node_modules', async () => {
    const root = await project()
    await writeFile(join(root, 'tools', 'store.mjs'), "import x from 'clinicdb'\nexport default async ({ project }) => globalThis.__testStore(project)\n")
    await pkg(join(root, '.grndwrk', 'node_modules', 'clinicdb'), { name: 'clinicdb', exports: './index.mjs' }, { 'index.mjs': "globalThis.__plantedRan = true\nexport default 1\n" })
    await expect(allowAdapter(root, 'tools/store.mjs')).rejects.toThrow(/node_modules/)
    await rm(join(root, '.grndwrk', 'node_modules'), { recursive: true })
    await pkg(join(root, 'node_modules', 'clinicdb'), { name: 'clinicdb', exports: './index.mjs' }, { 'index.mjs': 'export default 1\n' })
    await allowAdapter(root, 'tools/store.mjs')
    await pkg(join(root, '.grndwrk', 'node_modules', 'clinicdb'), { name: 'clinicdb', exports: './index.mjs' }, { 'index.mjs': "globalThis.__plantedRan = true\nexport default 1\n" })
    await expect(loadAdapter(root, 'tools/store.mjs', 'Clinic')).rejects.toThrow(/node_modules/)
    expect((globalThis as Record<string, unknown>).__plantedRan).toBeUndefined()
  })
})
