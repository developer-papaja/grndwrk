import { describe, expect, it } from 'vitest'
import { checkStore } from '../src/shared-store/check.js'
import { HttpStore } from '../src/shared-store/http.js'
import { CursorGone, pathProblem as grndwrkPathProblem, bytesProblem as grndwrkBytesProblem, INBOX, MAX_INBOX, MAX_PICTURE, MAX_TEXT, type StoreClient } from '../src/shared-store/protocol.js'
import { bytesProblem, INLINE, pathProblem, storeOver, MAX_INBOX as FB_MAX_INBOX, MAX_PICTURE as FB_MAX_PICTURE, MAX_TEXT as FB_MAX_TEXT, INBOX as FB_INBOX } from '../stores/firebase/adapter.mjs'
import { keyHash, loginCommenter, loginKey, noticeOf, signedLogin, signLogin, slackNotify, slackSafe, storeFunction } from '../stores/firebase/functions.mjs'
import { expectServesPage, PAGE_FILES } from './page-fixture.js'

type Doc = Record<string, unknown>

/**
 * Firestore and Storage in memory, as the store uses them: documents by
 * path, transactions that run one at a time and apply their writes at the
 * end (reads first, as Firestore insists), a query by `at`, and blobs.
 */
function fakeFirebase() {
  const docs = new Map<string, Doc>()
  const blobs = new Map<string, Uint8Array>()
  const copy = (d: Doc | undefined) => (d ? structuredClone(d) : null)
  let queue: Promise<unknown> = Promise.resolve()
  const backend = {
    docs,
    blobs,
    get: async (path: string) => copy(docs.get(path)),
    transaction<T>(fn: (tx: { get(p: string): Promise<Doc | null>; set(p: string, d: Doc): void; delete(p: string): void }) => Promise<T>): Promise<T> {
      const run = queue.then(async () => {
        const writes: [string, Doc | null][] = []
        const result = await fn({
          get: async (p) => {
            if (writes.length) throw new Error('Firestore transactions read everything before they write')
            return copy(docs.get(p))
          },
          set: (p, d) => void writes.push([p, structuredClone(d)]),
          delete: (p) => void writes.push([p, null]),
        })
        for (const [p, d] of writes) d ? docs.set(p, d) : docs.delete(p)
        return result
      })
      queue = run.catch(() => {})
      return run
    },
    after: async (collection: string, at: number, limit: number) =>
      [...docs]
        .filter(([p, d]) => p.startsWith(`${collection}/`) && !p.slice(collection.length + 1).includes('/') && (d.at as number) > at)
        .map(([, d]) => structuredClone(d))
        .sort((a, b) => (a.at as number) - (b.at as number))
        .slice(0, limit),
    save: async (name: string, bytes: Uint8Array) => void blobs.set(name, new Uint8Array(bytes)),
    load: async (name: string) => blobs.get(name) ?? null,
    drop: async (name: string) => void blobs.delete(name),
    maps: async () => [...new Set([...docs.keys()].filter((p) => p.startsWith('projects/')).map((p) => p.split('/')[1]))],
  }
  return backend
}

/** What grndwrk's loader should do with an adapter's unknown cursor: its own CursorGone cannot reach an adapter. */
function asGrndwrk(store: ReturnType<typeof storeOver>): StoreClient {
  return {
    ...store,
    changes: (o) =>
      store.changes(o).catch((err: Error) => {
        throw err.name === 'CursorGone' ? new CursorGone(err.message) : err
      }),
  }
}

const text = (s: string) => new TextEncoder().encode(s)

/** A function over a fake Firebase, with members, reached through fetch as grndwrk reaches it. */
function setup(options: Partial<Parameters<typeof storeFunction>[0]> = {}) {
  const fb = fakeFirebase()
  const page = async (name: string) => PAGE_FILES[name] ?? null
  const handle = storeFunction({ backend: fb, verify: async (t) => (t.startsWith('idtoken-') ? { uid: t.slice(8) } : null), page, baseUrl: 'https://europe-west1-vet-clinic.cloudfunctions.net/store', ...options })
  const members: Record<string, Doc> = {
    uid_writer01: { role: 'write' },
    uid_reader01: { role: 'read' },
    uid_phone001: { role: 'comment', name: 'Front desk iPad' },
    uid_web00001: { role: 'comment', commenter: 'dev_staging1' },
  }
  for (const [uid, m] of Object.entries(members)) fb.docs.set(`projects/clinic/members/${uid}`, m)
  fb.docs.set('projects/clinic', { name: 'Clinic', site: 'https://staging.vetclinic.example' })
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input, init))) as typeof fetch
  const url = 'https://europe-west1-vet-clinic.cloudfunctions.net/store/clinic/'
  return { fb, fetcher, url, as: (token: string) => new HttpStore(url, token, fetcher) }
}

describe('the Firebase store keeps the same rules as grndwrk', () => {
  it('serves the page at the map\'s address, and the Comment button to its staging site only', async () => {
    const { fetcher, url } = setup()
    await expectServesPage((path, referer) => fetcher(`${url.replace(/\/$/, '')}${path}`, { headers: referer ? { Referer: referer, 'X-Forwarded-Host': new URL(url).host } : {} }), 'clinic', url, 'https://staging.vetclinic.example')
    // A map that does not exist has no page.
    expect((await fetcher(url.replace('/clinic/', '/nowhere/'))).status).toBe(404)
  })

  it('has the same paths, types and sizes as src/shared-store/protocol.ts', () => {
    const paths = ['project.md', 'nodes/n_abc123.md', 'files/n_abc123/plan.png', 'files/n_x/p.JPEG', 'inbox/dev_phone01/c_00000001.json', 'status/dev_phone01.json', 'inbox/short/c_00000001.json', 'local.json', 'store.json', 'nodes/../local.json', '/nodes/x.md', 'nodes/.hidden.md', 'nodes\\x.md', 'nodes/x.svg', `nodes/${'a'.repeat(300)}.md`, 'a/b/c/d/e/f/g/h/i.md', '']
    for (const p of paths) expect(pathProblem(p), p).toBe(grndwrkPathProblem(p))
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])
    for (const [p, b] of [['files/n_x/a.png', png], ['files/n_x/a.png', text('<svg>')], ['files/n_x/a.jpg', png], ['nodes/n_x.md', new Uint8Array(MAX_TEXT + 1)], ['inbox/dev_phone01/c_00000001.json', new Uint8Array(MAX_TEXT + 1)]] as const) expect(bytesProblem(p, b)).toBe(grndwrkBytesProblem(p, b))
    expect([FB_MAX_TEXT, FB_MAX_PICTURE, FB_MAX_INBOX, FB_INBOX.source]).toEqual([MAX_TEXT, MAX_PICTURE, MAX_INBOX, INBOX.source])
  })
})

describe('the adapter over Firestore', () => {
  it('keeps every rule of the protocol', async () => {
    const results = await checkStore(asGrndwrk(storeOver(fakeFirebase(), 'clinic', { name: 'Clinic' })))
    expect(results.filter((r) => !r.ok)).toEqual([])
    expect(results.length).toBeGreaterThan(10)
  })

  it('keeps a large file in Storage, and drops the old blob when it is replaced or deleted', async () => {
    const fb = fakeFirebase()
    const store = storeOver(fb, 'clinic')
    const big = new Uint8Array(INLINE + 10).fill(65)
    const w = await store.write('outputs/brief/1794850638334-xl.md', big, { type: 'text/markdown', create: true })
    expect(w.ok).toBe(true)
    expect(fb.blobs.size).toBe(1)
    expect((await store.read('outputs/brief/1794850638334-xl.md'))?.bytes.length).toBe(INLINE + 10)
    // A refused write leaves no blob behind.
    expect((await store.write('outputs/brief/1794850638334-xl.md', big, { type: 'text/markdown', create: true })).ok).toBe(false)
    expect(fb.blobs.size).toBe(1)
    const w2 = await store.write('outputs/brief/1794850638334-xl.md', text('small now'), { type: 'text/markdown', ifVersion: w.ok ? w.version : '' })
    expect(fb.blobs.size).toBe(0)
    expect(new TextDecoder().decode((await store.read('outputs/brief/1794850638334-xl.md'))?.bytes)).toBe('small now')
    expect((await store.remove('outputs/brief/1794850638334-xl.md', w2.ok ? w2.version : '')).ok).toBe(true)
  })

  it('lets only one of two writes from the same version through', async () => {
    const store = storeOver(fakeFirebase(), 'clinic')
    const w = await store.write('nodes/n_k2m4ab.md', text('Booking should feel like texting'), { type: 'text/markdown', create: true })
    const v = w.ok ? w.version : ''
    const [a, b] = await Promise.all([
      store.write('nodes/n_k2m4ab.md', text('One vet'), { type: 'text/markdown', ifVersion: v }),
      store.write('nodes/n_k2m4ab.md', text('Another vet'), { type: 'text/markdown', ifVersion: v }),
    ])
    expect([a.ok, b.ok].sort()).toEqual([false, true])
    const winner = a.ok ? a : b
    const loser = a.ok ? b : a
    expect(loser.version).toBe(winner.version)
    expect(new TextDecoder().decode((await store.read('nodes/n_k2m4ab.md'))?.bytes)).toBe(a.ok ? 'One vet' : 'Another vet')
  })

  it('pages the changes with more, and keeps each path once at its latest change', async () => {
    const store = storeOver(fakeFirebase(), 'clinic')
    const start = await store.changes({})
    for (let i = 0; i < 502; i++) await store.write(`nodes/n_p${String(i).padStart(5, '0')}.md`, text('x'), { type: 'text/markdown', create: true })
    const first = await store.changes({ since: start.cursor })
    expect(first.changes).toHaveLength(500)
    expect(first.more).toBe(true)
    const rest = await store.changes({ since: first.cursor })
    expect(rest.changes).toHaveLength(2)
    expect(rest.more).toBe(false)
    const r = await store.read('nodes/n_p00000.md')
    await store.remove('nodes/n_p00000.md', r?.version ?? '')
    const after = await store.changes({ since: rest.cursor })
    expect(after.changes).toEqual([{ path: 'nodes/n_p00000.md', deleted: true }])
    // Without a cursor, what exists, never what was deleted.
    let all = 0
    let page = await store.changes({})
    all += page.changes.length
    while (page.more) {
      page = await store.changes({ since: page.cursor })
      all += page.changes.filter((c) => !c.deleted).length
    }
    expect(all).toBe(501)
    await expect(store.changes({ since: 'c_999999' })).rejects.toThrow(/c_999999/)
  })
})

describe('the Cloud Function', () => {
  it('keeps every rule, the HTTP ones too, with an ID token and with a store key', async () => {
    const { fb, fetcher, url, as } = setup()
    expect((await checkStore(as('idtoken-uid_writer01'), { url, token: 'idtoken-uid_writer01', fetcher })).filter((r) => !r.ok)).toEqual([])
    fb.docs.set(`projects/clinic/keys/${keyHash('gk_frontdesk')}`, { uid: 'uid_writer01' })
    expect((await checkStore(as('gk_frontdesk'), { url, token: 'gk_frontdesk', fetcher })).filter((r) => !r.ok)).toEqual([])
    expect((await as('gk_frontdesk').hello()).project).toBe('Clinic')
  })

  it('lets a project\'s members read the team map it names, read only, and nobody else', async () => {
    const { fb, fetcher, url, as } = setup()
    const teamUrl = url.replace('/clinic/', '/team/')
    const team = (token: string) => new HttpStore(teamUrl, token, fetcher)
    fb.docs.set('projects/team', { name: 'Clinic group' })
    await storeOver(fb, 'team').write('segments/sg_chain1.md', text('---\nname: Clinic chains\n---\n'), { type: 'text/markdown', create: true })
    fb.docs.set(`projects/clinic/keys/${keyHash('gk_clinic.desk')}`, { uid: 'uid_writer01' })
    fb.docs.set(`projects/clinic/keys/${keyHash('gk_clinic.phone')}`, { uid: 'uid_phone001' })
    // Not named yet: the clinic's key reaches nothing there.
    await expect(team('gk_clinic.desk').hello()).rejects.toThrow(/401/)
    expect((await as('gk_clinic.desk').hello()).shared).toBeUndefined()
    fb.docs.set('projects/clinic', { name: 'Clinic', site: 'https://staging.vetclinic.example', shared: 'team' })
    expect((await as('gk_clinic.desk').hello()).shared).toBe('team')
    // A commenter never learns it, and never reads the team map.
    expect((await as('idtoken-uid_phone001').hello()).shared).toBeUndefined()
    await expect(team('gk_clinic.phone').hello()).rejects.toThrow(/401/)
    // A writer of the clinic reads the team map with the same key, never changes it.
    expect(await team('gk_clinic.desk').hello()).toMatchObject({ project: 'Clinic group', writable: false, role: 'read' })
    expect(new TextDecoder().decode((await team('gk_clinic.desk').read('segments/sg_chain1.md'))!.bytes)).toContain('Clinic chains')
    expect((await team('gk_clinic.desk').write('nodes/n_x00001.md', text('x'), { type: 'text/markdown', create: true }).catch((e) => String(e)))).toMatch(/403/)
    // With an ID token too, as a member of a map that names it.
    expect((await team('idtoken-uid_reader01').hello()).role).toBe('read')
    // A key whose map names another team map gets nothing.
    fb.docs.set('projects/kennel', { name: 'Kennel', shared: 'other' })
    fb.docs.set('projects/kennel/members/uid_writer01', { role: 'write' })
    fb.docs.set(`projects/kennel/keys/${keyHash('gk_kennel.desk')}`, { uid: 'uid_writer01' })
    await expect(team('gk_kennel.desk').hello()).rejects.toThrow(/401/)
  })

  it('lists the maps a member may read at the store\'s root, read only', async () => {
    const { fb, fetcher, url } = setup()
    fb.docs.set('projects/clinic-admin/members/uid_writer01', { role: 'read' })
    fb.docs.set('projects/kennel/members/uid_writer01', { role: 'comment' })
    fb.docs.set('projects/kennel', { name: 'Kennel' })
    const root = url.replace('/clinic/', '/')
    const list = (token?: string, method = 'GET') => fetcher(`${root}v1/projects`, { method, headers: { 'X-Forwarded-Host': new URL(url).host, ...(token ? { Authorization: `Bearer ${token}` } : {}) } })
    // An ID token reaches every map its user is a member of: those it may read.
    expect(await (await list('idtoken-uid_writer01')).json()).toEqual({ projects: [{ name: 'Clinic', url }, { name: 'clinic-admin', url: url.replace('/clinic/', '/clinic-admin/') }] })
    expect(await (await list('idtoken-uid_phone001')).json()).toEqual({ projects: [] })
    // A store key belongs to one map.
    fb.docs.set(`projects/clinic-admin/keys/${keyHash('gk_clinic-admin.admindesk')}`, { uid: 'uid_writer01' })
    expect(await (await list('gk_clinic-admin.admindesk')).json()).toEqual({ projects: [{ name: 'clinic-admin', url: url.replace('/clinic/', '/clinic-admin/') }] })
    expect((await list('gk_clinic.nobody')).status).toBe(401)
    // A key from before says no map: as a store without the call.
    expect((await list('gk_nobody')).status).toBe(404)
    expect((await list()).status).toBe(401)
    expect((await list('idtoken-uid_writer01', 'PUT')).status).toBe(405)
    // A map's own address is still the map's.
    expect((await fetcher(`${url}v1/projects`, { headers: { Authorization: 'Bearer idtoken-uid_writer01' } })).status).toBe(404)
  })

  it('refuses tokens of no member, and of another map', async () => {
    const { fetcher, url, as } = setup()
    await expect(as('idtoken-uid_stranger').hello()).rejects.toThrow(/401/)
    await expect(as('not-a-token').hello()).rejects.toThrow(/401/)
    await expect(as('gk_nobody').hello()).rejects.toThrow(/401/)
    const other = new HttpStore(url.replace('/clinic/', '/kennel/'), 'idtoken-uid_writer01', fetcher)
    await expect(other.hello()).rejects.toThrow(/401/)
  })

  it('lets a reader read, and refuses its writes and deletes with 403', async () => {
    const { as } = setup()
    const writer = as('idtoken-uid_writer01')
    const w = await writer.write('nodes/n_read01.md', text('Reminders by text'), { type: 'text/markdown', create: true })
    const reader = as('idtoken-uid_reader01')
    expect(await reader.hello()).toMatchObject({ writable: false, role: 'read' })
    expect(new TextDecoder().decode((await reader.read('nodes/n_read01.md'))?.bytes)).toBe('Reminders by text')
    await expect(reader.write('nodes/n_read02.md', text('x'), { type: 'text/markdown', create: true })).rejects.toThrow(/403/)
    await expect(reader.remove('nodes/n_read01.md', w.ok ? w.version : '')).rejects.toThrow(/403/)
  })

  it('takes a write with both conditions as a create', async () => {
    const { fetcher, url } = setup()
    const both = (body: string) => fetcher(new URL('v1/files/nodes/n_both01.md', url), { method: 'PUT', headers: { Authorization: 'Bearer idtoken-uid_writer01', 'If-None-Match': '*', 'If-Match': '"v1"' }, body })
    expect((await both('First')).status).toBe(201)
    expect((await both('Second')).status).toBe(412)
  })

  it('never takes a stale write over HTTP, and names the version there', async () => {
    const { as } = setup()
    const a = as('idtoken-uid_writer01')
    const w = await a.write('nodes/n_stale1.md', text('First'), { type: 'text/markdown', create: true })
    const v1 = w.ok ? w.version : ''
    const w2 = await a.write('nodes/n_stale1.md', text('Second'), { type: 'text/markdown', ifVersion: v1 })
    expect(await a.write('nodes/n_stale1.md', text('Stale'), { type: 'text/markdown', ifVersion: v1 })).toEqual({ ok: false, version: w2.ok ? w2.version : '' })
    expect(await a.remove('nodes/n_stale1.md', v1)).toEqual({ ok: false, version: w2.ok ? w2.version : '' })
    expect(new TextDecoder().decode((await a.read('nodes/n_stale1.md'))?.bytes)).toBe('Second')
  })

  describe('the comment role', () => {
    const put = (fetcher: typeof fetch, url: string, path: string, token: string, body = '{"text":"The weight field is too small","from":"Someone else"}', headers: Record<string, string> = { 'If-None-Match': '*' }) =>
      fetcher(new URL(`v1/files/${path}`, url), { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers }, body })
    const get = (fetcher: typeof fetch, url: string, path: string, token: string) => fetcher(new URL(path, url), { headers: { Authorization: `Bearer ${token}` } })

    it('leaves a comment only in its own inbox folder, with the name the store knows', async () => {
      const { fetcher, url, as } = setup()
      expect(await as('idtoken-uid_phone001').hello()).toMatchObject({ role: 'comment', commenter: 'uid_phone001' })
      expect((await as('idtoken-uid_writer01').hello()).commenter).toBeUndefined()
      expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000001.json', 'idtoken-uid_phone001')).status).toBe(201)
      const comment = JSON.parse(new TextDecoder().decode((await as('idtoken-uid_writer01').read('inbox/uid_phone001/c_00000001.json'))?.bytes))
      expect(comment).toEqual({ text: 'The weight field is too small', from: 'Front desk iPad' })
      // The same id again is refused, as for any create.
      expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000001.json', 'idtoken-uid_phone001')).status).toBe(412)
      // A member with a commenter id of its own writes under that id, never its uid; without a known name, the device's from is taken away.
      expect((await put(fetcher, url, 'inbox/dev_staging1/c_00000002.json', 'idtoken-uid_web00001')).status).toBe(201)
      expect(JSON.parse(new TextDecoder().decode((await as('idtoken-uid_writer01').read('inbox/dev_staging1/c_00000002.json'))?.bytes))).toEqual({ text: 'The weight field is too small' })
      expect((await put(fetcher, url, 'inbox/uid_web00001/c_00000003.json', 'idtoken-uid_web00001')).status).toBe(403)
    })

    it('refuses everything else with 403', async () => {
      const { fetcher, url } = setup()
      const t = 'idtoken-uid_phone001'
      expect((await put(fetcher, url, 'inbox/dev_other01/c_00000002.json', t)).status).toBe(403)
      expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000003.json', t, '{}', {})).status).toBe(403)
      expect((await put(fetcher, url, 'nodes/n_phone1.md', t, 'x')).status).toBe(403)
      expect((await put(fetcher, url, 'status/uid_phone001.json', t, '{}')).status).toBe(403)
      expect((await get(fetcher, url, 'v1/changes', t)).status).toBe(403)
      expect((await get(fetcher, url, 'v1/files/project.md', t)).status).toBe(403)
      expect((await get(fetcher, url, 'v1/files/status/dev_other01.json', t)).status).toBe(403)
      expect((await fetcher(new URL('v1/files/inbox/uid_phone001/c_00000001.json', url), { method: 'DELETE', headers: { Authorization: `Bearer ${t}`, 'If-Match': '"v1"' } })).status).toBe(403)
      expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000004.json', t, 'not json')).status).toBe(400)
    })

    it('reads its own status, written by grndwrk', async () => {
      const { fetcher, url, as } = setup()
      expect((await get(fetcher, url, 'v1/files/status/uid_phone001.json', 'idtoken-uid_phone001')).status).toBe(404)
      await as('idtoken-uid_writer01').write('status/uid_phone001.json', text('{"comments":[]}'), { type: 'application/json', create: true })
      const res = await get(fetcher, url, 'v1/files/status/uid_phone001.json', 'idtoken-uid_phone001')
      expect(res.status).toBe(200)
      expect(res.headers.get('etag')).toMatch(/^"v\d+"$/)
      expect(await res.text()).toBe('{"comments":[]}')
    })

    it('answers CORS for the map\'s staging site, only for what a comment token does', async () => {
      const { fetcher, url } = setup()
      const site = 'https://staging.vetclinic.example'
      const preflight = (path: string, method: string, origin = site) => fetcher(new URL(path, url), { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': method } })
      const ok = await preflight('v1/files/inbox/uid_phone001/c_00000009.json', 'PUT')
      expect(ok.status).toBe(204)
      expect(ok.headers.get('access-control-allow-origin')).toBe(site)
      expect(ok.headers.get('access-control-allow-methods')).toBe('GET, PUT')
      expect(ok.headers.get('access-control-allow-headers')).toBe('Authorization, Content-Type, If-None-Match')
      expect((await preflight('v1/hello', 'GET')).status).toBe(204)
      expect((await preflight('v1/files/status/uid_phone001.json', 'GET')).status).toBe(204)
      for (const [path, method, origin] of [['v1/changes', 'GET', site], ['v1/files/nodes/n_x.md', 'PUT', site], ['v1/files/inbox/uid_phone001/c_00000009.json', 'DELETE', site], ['v1/hello', 'GET', 'https://elsewhere.example']]) {
        const res = await preflight(path, method, origin)
        expect(res.status, path).toBe(403)
        expect(res.headers.get('access-control-allow-origin')).toBeNull()
      }
      const from = (token: string, path: string, init: RequestInit = {}) => fetcher(new URL(path, url), { ...init, headers: { Authorization: `Bearer ${token}`, Origin: site, 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) } })
      const left = await from('idtoken-uid_phone001', 'v1/files/inbox/uid_phone001/c_00000009.json', { method: 'PUT', body: '{"text":"Hi"}', headers: { 'If-None-Match': '*' } })
      expect(left.status).toBe(201)
      expect(left.headers.get('access-control-allow-origin')).toBe(site)
      expect((await from('idtoken-uid_phone001', 'v1/hello')).headers.get('access-control-allow-origin')).toBe(site)
      // A refusal on those calls carries it, so the page can say why; never on anything else.
      const refused = await from('idtoken-uid_phone001', 'v1/files/inbox/dev_other01/c_00000012.json', { method: 'PUT', body: '{}', headers: { 'If-None-Match': '*' } })
      expect([refused.status, refused.headers.get('access-control-allow-origin')]).toEqual([403, site])
      const expired = await from('idtoken-expired', 'v1/hello')
      expect([expired.status, expired.headers.get('access-control-allow-origin')]).toEqual([401, site])
      expect((await from('idtoken-uid_phone001', 'v1/changes')).headers.get('access-control-allow-origin')).toBeNull()
      expect((await from('idtoken-expired', 'v1/files/nodes/n_x.md')).headers.get('access-control-allow-origin')).toBeNull()
      // Never for a teammate's token, never *.
      expect((await from('idtoken-uid_writer01', 'v1/hello')).headers.get('access-control-allow-origin')).toBeNull()
      expect((await from('idtoken-uid_writer01', 'v1/files/project.md')).headers.get('access-control-allow-origin')).toBeNull()
    })

    it('treats inbox and status as files for teammates, and an inbox body must be a JSON object', async () => {
      const { fetcher, url, as } = setup()
      const writer = as('idtoken-uid_writer01')
      const { cursor } = await writer.changes({})
      expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000010.json', 'idtoken-uid_phone001')).status).toBe(201)
      const c = await writer.changes({ since: cursor })
      expect(c.changes.map((x) => x.path)).toEqual(['inbox/uid_phone001/c_00000010.json'])
      expect(await as('idtoken-uid_reader01').read('inbox/uid_phone001/c_00000010.json')).not.toBeNull()
      expect((await writer.remove('inbox/uid_phone001/c_00000010.json', c.changes[0].version ?? '')).ok).toBe(true)
      expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000011.json', 'idtoken-uid_writer01', '[1,2]')).status).toBe(400)
      expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000011.json', 'idtoken-uid_phone001', '"words"')).status).toBe(400)
      expect((await writer.write('status/uid_phone001.json', text('{"comments":[]}'), { type: 'application/json', create: true })).ok).toBe(true)
    })

    it('decides the type by the path, whatever Content-Type says', async () => {
      const { fetcher, url } = setup()
      const res = await fetcher(new URL('v1/files/nodes/n_type01.md', url), { method: 'PUT', headers: { Authorization: 'Bearer idtoken-uid_writer01', 'Content-Type': 'text/html', 'If-None-Match': '*' }, body: '<b>Weight in kg</b>' })
      expect(res.status).toBe(201)
      const back = await fetcher(new URL('v1/files/nodes/n_type01.md', url), { headers: { Authorization: 'Bearer idtoken-uid_writer01' } })
      expect(back.headers.get('content-type')).toBe('text/markdown')
      expect(back.headers.get('x-content-type-options')).toBe('nosniff')
    })

    it('takes a comment with its picture up to 14 MB, larger is 413', async () => {
      const { fb, fetcher, url } = setup()
      const picture = 'a'.repeat(INLINE)
      expect((await put(fetcher, url, 'inbox/uid_phone001/c_0000big1.json', 'idtoken-uid_phone001', JSON.stringify({ text: 'Blurry x-ray', image: picture }))).status).toBe(201)
      expect(fb.blobs.size).toBe(1)
      expect((await put(fetcher, url, 'inbox/uid_phone001/c_0000big2.json', 'idtoken-uid_phone001', JSON.stringify({ image: 'a'.repeat(MAX_INBOX) }))).status).toBe(413)
    })
  })
})

describe('the Cloud Function, after the security review', () => {
  const site = 'https://staging.vetclinic.example'
  const put = (fetcher: typeof fetch, url: string, path: string, token: string, body = '{"text":"The weight field is too small"}', origin?: string) =>
    fetcher(new URL(`v1/files/${path}`, url), { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'If-None-Match': '*', ...(origin ? { Origin: origin } : {}) }, body })

  it('takes at most so many comments and bytes an hour from one commenter, then 429 with plain words', async () => {
    let now = Date.UTC(2026, 10, 16, 9)
    const { fetcher, url } = setup({ limits: { filesPerHour: 3, bytesPerHour: 1000, waiting: 100, total: 100 }, now: () => now })
    for (let i = 1; i <= 3; i++) expect((await put(fetcher, url, `inbox/uid_phone001/c_0000000${i}.json`, 'idtoken-uid_phone001')).status).toBe(201)
    const refused = await put(fetcher, url, 'inbox/uid_phone001/c_00000004.json', 'idtoken-uid_phone001', undefined, site)
    expect(refused.status).toBe(429)
    expect(refused.headers.get('access-control-allow-origin')).toBe(site)
    expect(((await refused.json()) as { error: string }).error).toMatch(/an hour/)
    // Bytes, for another commenter.
    expect((await put(fetcher, url, 'inbox/dev_staging1/c_00000001.json', 'idtoken-uid_web00001', JSON.stringify({ text: 'x'.repeat(900) }))).status).toBe(201)
    expect((await put(fetcher, url, 'inbox/dev_staging1/c_00000002.json', 'idtoken-uid_web00001', JSON.stringify({ text: 'x'.repeat(200) }))).status).toBe(429)
    now += 3_600_001
    expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000004.json', 'idtoken-uid_phone001')).status).toBe(201)
  })

  it('keeps at most so many waiting per commenter and in the whole map, and counts a filed one off', async () => {
    const { fetcher, url, as } = setup({ limits: { waiting: 2, total: 3 } })
    const writer = as('idtoken-uid_writer01')
    expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000001.json', 'idtoken-uid_phone001')).status).toBe(201)
    expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000002.json', 'idtoken-uid_phone001')).status).toBe(201)
    expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000003.json', 'idtoken-uid_phone001')).status).toBe(429)
    expect((await put(fetcher, url, 'inbox/dev_staging1/c_00000001.json', 'idtoken-uid_web00001')).status).toBe(201)
    // Three wait in all: the map's inbox is full for every commenter, not for teammates.
    expect((await put(fetcher, url, 'inbox/dev_staging1/c_00000002.json', 'idtoken-uid_web00001')).status).toBe(429)
    expect((await writer.write('inbox/dev_staging1/c_00000009.json', text('{}'), { type: 'application/json', create: true })).ok).toBe(true)
    // grndwrk files two: there is room again.
    for (const p of ['inbox/uid_phone001/c_00000001.json', 'inbox/dev_staging1/c_00000009.json']) expect((await writer.remove(p, (await writer.read(p))!.version)).ok).toBe(true)
    expect((await put(fetcher, url, 'inbox/uid_phone001/c_00000003.json', 'idtoken-uid_phone001')).status).toBe(201)
  })

  it('checks the token before it lists or reads any map', async () => {
    const { fb, fetcher, url } = setup()
    const touched: string[] = []
    const get = fb.get
    fb.get = async (p: string) => (touched.push(p), get(p))
    fb.maps = async () => (touched.push('maps'), ['clinic'])
    const root = url.replace('/clinic/', '/')
    for (const token of ['not-a-token', 'gk_nobody', 'gk_clinic.nobody']) {
      touched.length = 0
      const res = await fetcher(`${root}v1/projects`, { headers: { Authorization: `Bearer ${token}` } })
      expect([401, 404]).toContain(res.status)
      // Only whether the address's names are maps (a page, or a map named store, keeps its route), and the key itself.
      expect(touched.filter((p) => p !== 'projects/store' && p !== 'projects/projects' && !p.includes('/keys/'))).toEqual([])
    }
  })

  it('builds addresses from its setting, never from the request', async () => {
    const { fetcher, url } = setup()
    const base = url.replace(/\/$/, '')
    const forged = { 'X-Forwarded-Host': 'evil.example', Host: 'evil.example' }
    const button = await fetcher(`${base}/store.js`, { headers: { Referer: `${site}/visits/42`, ...forged } })
    expect(await button.text()).toContain(JSON.stringify({ url, site }))
    const list = await fetcher(url.replace('/clinic/', '/v1/projects'), { headers: { Authorization: 'Bearer idtoken-uid_writer01', ...forged } })
    expect(JSON.stringify(await list.json())).not.toContain('evil')
    // Without the setting, no store.js and no list, rather than a guess.
    const none = setup({ baseUrl: undefined })
    expect((await none.fetcher(`${base}/store.js`, { headers: { Referer: `${site}/` } })).status).toBe(503)
    expect((await none.fetcher(url.replace('/clinic/', '/v1/projects'), { headers: { Authorization: 'Bearer idtoken-uid_writer01' } })).status).toBe(404)
  })

  it('gives CORS on a refusal only to a comment token or none, never to a teammate on the comment calls', async () => {
    const { fetcher, url } = setup()
    const refused = await put(fetcher, url, 'inbox/uid_phone001/c_00000001.json', 'idtoken-uid_reader01', undefined, site)
    expect(refused.status).toBe(403)
    expect(refused.headers.get('access-control-allow-origin')).toBeNull()
    const none = await put(fetcher, url, 'inbox/uid_phone001/c_00000001.json', 'idtoken-uid_stranger', undefined, site)
    expect([none.status, none.headers.get('access-control-allow-origin')]).toEqual([401, site])
    const read = await fetcher(new URL('v1/files/nodes/n_none01.md', url), { headers: { Authorization: 'Bearer idtoken-uid_stranger', Origin: site } })
    expect(read.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('tells teammates it vouches for from, and names the staging site; a commenter learns neither', async () => {
    const { fb, fetcher, url } = setup()
    const hello = async (token: string) => (await fetcher(new URL('v1/hello', url), { headers: { Authorization: `Bearer ${token}` } })).json()
    expect(await hello('idtoken-uid_writer01')).toMatchObject({ names: true, site })
    expect(await hello('idtoken-uid_reader01')).toMatchObject({ names: true, site })
    const phone = (await hello('idtoken-uid_phone001')) as Record<string, unknown>
    expect([phone.names, phone.site]).toEqual([undefined, undefined])
    fb.docs.set('projects/clinic', { name: 'Clinic', site: null })
    expect(await hello('idtoken-uid_writer01')).toEqual({ protocol: 1, project: 'Clinic', writable: true, role: 'write', names: true })
  })
})

describe("a product's own login as a commenter (n_14ess3)", () => {
  const secret = 'a-secret-the-product-and-function-share-0001'
  const now = 1_800_000_000_000
  const exp = now / 1000 + 3600
  const key = loginKey(secret, 'clinic')
  /** The function as index.mjs wires it: gl1. tokens through signedLogin, the rest as ID tokens. */
  const withLogin = () => {
    const login = signedLogin(secret, () => now)
    return setup({ verify: async (t, map) => (t.startsWith('gl1.') ? login(t, map) : t.startsWith('idtoken-') ? { uid: t.slice(8) } : null), now: () => now })
  }
  const call = (fetcher: typeof fetch, url: string, path: string, token: string, init: RequestInit = {}) =>
    fetcher(new URL(path, url), { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } })

  it('checks the signature, the map and the time', async () => {
    const login = signedLogin(secret, () => now)
    const good = signLogin(key, { map: 'clinic', sub: 'tester-42', name: 'Ada at the front desk', exp })
    expect(await login(good, 'clinic')).toEqual({ uid: 'clinic:tester-42', role: 'comment', name: 'Ada at the front desk' })
    expect(await login(good, 'other')).toBeNull()
    expect(await login(good, undefined)).toBeNull()
    expect(await login(signLogin(loginKey('another-secret-of-at-least-32-chars-000', 'clinic'), { map: 'clinic', sub: 'x', exp }), 'clinic')).toBeNull()
    // The store's secret itself is no key, and one map's key never signs for another map on the same store.
    expect(await login(signLogin(secret, { map: 'clinic', sub: 'x', exp }), 'clinic')).toBeNull()
    expect(await login(signLogin(key, { map: 'team', sub: 'x', exp }), 'team')).toBeNull()
    expect(await login(signLogin(loginKey(secret, 'team'), { map: 'team', sub: 'x', exp }), 'team')).toMatchObject({ uid: 'team:x' })
    expect(await login(signLogin(key, { map: 'clinic', sub: 'x', exp: now / 1000 - 1 }), 'clinic')).toBeNull()
    expect(await login(signLogin(key, { map: 'clinic', sub: 'x', exp: now / 1000 + 40 * 86400 }), 'clinic')).toBeNull()
    expect(await login(signLogin(key, { map: 'clinic', sub: '', exp }), 'clinic')).toBeNull()
    // The payload changed after signing.
    const [, , sig] = good.split('.')
    const forged = `gl1.${Buffer.from(JSON.stringify({ map: 'clinic', sub: 'uid_writer01', exp })).toString('base64url')}.${sig}`
    expect(await login(forged, 'clinic')).toBeNull()
    expect(() => signedLogin('short')).toThrow(/32 characters/)
  })

  it('makes a commenter id from the uid and cleans the name', () => {
    const a = loginCommenter({ uid: 'clinic:42', role: 'comment', name: ' Ada\u202e\u0007  Lovelace ' })
    expect(a).toEqual({ role: 'comment', commenter: expect.stringMatching(/^login_[0-9a-f]{32}$/), name: 'Ada Lovelace (staging login)' })
    expect(loginCommenter({ uid: 'clinic:42' })).toBeNull()
    // A long name, padded with fillers, never pushes the mark out: cut before it is added, and Slack keeps it whole.
    const long = loginCommenter({ uid: 'clinic:44', role: 'comment', name: `Ada Lovelace${'\u3164'.repeat(68)}${'x'.repeat(80)}` })
    expect(long?.name).toMatch(/^Ada Lovelacex{48} \(staging login\)$/)
    expect(slackSafe(long?.name ?? '', 100)).toMatch(/\(staging login\)$/)
    expect(loginCommenter({ uid: 'clinic:43', role: 'comment' })?.commenter).not.toBe(a?.commenter)
  })

  it('lets a signed-in tester comment and read their status, and nothing more', async () => {
    const { fetcher, url, as } = withLogin()
    const token = signLogin(key, { map: 'clinic', sub: 'tester-42', name: 'Ada', exp })
    const hello = await as(token).hello()
    expect(hello).toMatchObject({ role: 'comment', commenter: expect.stringMatching(/^login_/) })
    const me = hello.commenter as string
    const put = (path: string, t = token) => call(fetcher, url, `v1/files/${path}`, t, { method: 'PUT', body: '{"text":"The weight field is too small","from":"The vet"}', headers: { 'Content-Type': 'application/json', 'If-None-Match': '*' } })
    expect((await put(`inbox/${me}/c_00000001.json`)).status).toBe(201)
    // `from` is the name the login gave, marked as a login's, never the device's own.
    const kept = JSON.parse(new TextDecoder().decode((await as('idtoken-uid_writer01').read(`inbox/${me}/c_00000001.json`))?.bytes))
    expect(kept).toEqual({ text: 'The weight field is too small', from: 'Ada (staging login)' })
    expect((await put('inbox/uid_phone001/c_00000002.json')).status).toBe(403)
    expect((await call(fetcher, url, 'v1/changes', token)).status).toBe(403)
    expect((await call(fetcher, url, 'v1/files/project.md', token)).status).toBe(403)
    // Another map on the same store does not take it.
    expect((await call(fetcher, url.replace('/clinic/', '/other/'), 'v1/hello', token)).status).toBe(401)
    // It lists no map.
    expect(await (await call(fetcher, url.replace('/clinic/', '/'), 'v1/projects', token)).json()).toEqual({ error: 'A valid token is required' })
  })

  it("never takes a teammate's role, even when its sub is that teammate's uid", async () => {
    const { fb, fetcher, url } = withLogin()
    fb.docs.set('projects/clinic/members/clinic:uid_writer01', { role: 'write' })
    const token = signLogin(key, { map: 'clinic', sub: 'uid_writer01', exp })
    const hello = await (await call(fetcher, url, 'v1/hello', token)).json()
    expect(hello).toMatchObject({ role: 'comment', writable: false })
    expect((await call(fetcher, url, 'v1/files/nodes/n_x00001.md', token, { method: 'PUT', body: 'x', headers: { 'If-None-Match': '*' } })).status).toBe(403)
    // Nor reads a team map through a project that names it.
    fb.docs.set('projects/team', { name: 'Team' })
    fb.docs.set('projects/clinic', { name: 'Clinic', shared: 'team' })
    expect((await call(fetcher, url.replace('/clinic/', '/team/'), 'v1/hello', token)).status).toBe(401)
  })

  it('is held to the comment limits like any commenter', async () => {
    const { fetcher, url } = setup({ verify: async (t, map) => signedLogin(secret, () => now)(t, map), now: () => now, limits: { filesPerHour: 2 } })
    const token = signLogin(key, { map: 'clinic', sub: 'tester-42', exp })
    const me = ((await (await call(fetcher, url, 'v1/hello', token)).json()) as { commenter: string }).commenter
    const put = (n: number) => call(fetcher, url, `v1/files/inbox/${me}/c_0000000${n}.json`, token, { method: 'PUT', body: '{"text":"Hi"}', headers: { 'Content-Type': 'application/json', 'If-None-Match': '*' } })
    expect([(await put(1)).status, (await put(2)).status, (await put(3)).status]).toEqual([201, 201, 429])
  })
})

describe('members.mjs', () => {
  it('runs every action its usage line names', async () => {
    const { readFile } = await import('node:fs/promises')
    const text = await readFile(new URL('../stores/firebase/members.mjs', import.meta.url), 'utf8')
    const allowed = /!\[([^\]]+)\]\.includes\(action/.exec(text)?.[1].split(',').map((x) => x.trim().replace(/'/g, '')).sort()
    const named = /members\.mjs <map> ([a-z|-]+) /.exec(text)?.[1].split('|').sort()
    expect(allowed).toEqual(named)
  })
})

describe('the adapter vouches as the function does (n_14ess3)', () => {
  it("says names and the staging site in hello, so a login's name and page reach the card", async () => {
    const { mkdtemp, mkdir } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { StoreSync } = await import('../src/shared-store/sync.js')
    const { NodeStore } = await import('../src/store/nodes.js')
    const { NodeSync } = await import('../src/server/events.js')
    const secret = 'a-secret-the-product-and-function-share-0001'
    const login = signedLogin(secret)
    const { fb, fetcher, url } = setup({ verify: async (t, map) => (t.startsWith('gl1.') ? login(t, map) : t.startsWith('idtoken-') ? { uid: t.slice(8) } : null) })
    // A tester signed in on staging leaves a comment through the function.
    const token = signLogin(loginKey(secret, 'clinic'), { map: 'clinic', sub: 'tester-42', name: 'Ada', exp: Math.floor(Date.now() / 1000) + 3600 })
    const me = ((await (await fetcher(new URL('v1/hello', url), { headers: { Authorization: `Bearer ${token}` } })).json()) as { commenter: string }).commenter
    const body = JSON.stringify({ text: 'Save visit is hidden', screen: '/visits/3', key: 'k-login-000000001', url: 'https://staging.vetclinic.example/visits/3', from: 'Someone else' })
    expect((await fetcher(new URL(`v1/files/inbox/${me}/c_0000000001.json`, url), { method: 'PUT', body, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'If-None-Match': '*' } })).status).toBe(201)

    // Without vouching, the adapter's hello says neither; with it (as the adapter's default export does), both.
    expect(await storeOver(fb, 'clinic').hello()).not.toHaveProperty('names')
    expect(await storeOver(fb, 'clinic', { vouches: true }).hello()).toMatchObject({ names: true, site: 'https://staging.vetclinic.example' })
    // A site that is no https origin is never said.
    fb.docs.set('projects/clinic', { ...fb.docs.get('projects/clinic'), site: 'http://staging.vetclinic.example' })
    expect(await storeOver(fb, 'clinic', { vouches: true }).hello()).not.toHaveProperty('site')
    fb.docs.set('projects/clinic', { ...fb.docs.get('projects/clinic'), site: 'https://staging.vetclinic.example' })

    // A teammate's grndwrk syncing through the adapter files it with the login's name and its page.
    const gw = join(await mkdtemp(join(tmpdir(), 'gw-adapter-')), '.grndwrk')
    await mkdir(gw, { recursive: true })
    const nodes = new NodeStore(gw)
    const sync = new StoreSync(gw, asGrndwrk(storeOver(fb, 'clinic', { vouches: true })), { gwDir: gw, store: nodes, nodes: new NodeSync(() => nodes.list()), project: 'Clinic', uiUrl: '' }, { log: () => {} })
    expect(await sync.fullPass()).toMatchObject({ comments: 1 })
    const [n] = (await nodes.list()).filter((x) => x.extra?.source === 'app')
    expect(n.extra).toMatchObject({ from: 'Ada (staging login)', store_commenter: me, url: 'https://staging.vetclinic.example/visits/3' })
  })
})

describe('telling the team in Slack (n_05kty7)', () => {
  const hook = 'https://hooks.slack.com/services/T000/B000/xyz'
  const sent: { url: string; body: { text: string; unfurl_links: boolean } }[] = []
  const send = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) })
    return new Response('ok')
  }) as unknown as typeof fetch

  it('makes untrusted words safe: no mentions, links, control characters or long text', () => {
    expect(slackSafe('<!channel> look <https://evil.example|here> & @here', 200)).toBe('&lt;!channel&gt; look &lt;https:/\u2060/evil.\u2060example|here&gt; &amp; @\u200bhere')
    expect(slackSafe('one\nline\u202e', 200)).toBe('one line')
    expect(slackSafe('x'.repeat(500), 10)).toBe(`${'x'.repeat(9)}…`)
    // Bare addresses, domains and emails stay plain text: Slack makes no link of them.
    expect(slackSafe('log in at https://evil.example/login or evil.example', 200)).toBe('log in at https:/\u2060/evil.\u2060example/login or evil.\u2060example')
    expect(slackSafe('mail ada@clinic.example', 200)).toBe('mail ada@\u200bclinic.\u2060example')
    // Direction and invisible characters the first list missed.
    expect(slackSafe('a\u061cb\u2060c\u3164d\u180ee', 200)).toBe('a b c d e')
  })

  it('says what is new: a comment, a fix that works or not, and nothing else', () => {
    expect(noticeOf({ text: 'Save is hidden', screen: '/visits/3' })).toEqual({ kind: 'comment', page: '/visits/3', text: 'Save is hidden' })
    expect(noticeOf({ text: 'Hi', url: 'https://staging.vetclinic.example/visits/3?x=1' })).toMatchObject({ page: '/visits/3' })
    const round = { comments: [{ id: 'n_abc123', key: 'k-0000000001', round: '0123456789abcdef' }] }
    expect(noticeOf({ path: '/api/feedback/tested', body: { ...round, works: true } })).toEqual({ kind: 'works', page: '', text: '' })
    expect(noticeOf({ path: '/api/feedback/tested', body: { ...round, works: false, note: 'Still hidden' } })).toEqual({ kind: 'rejected', page: '', text: 'Still hidden' })
    // A result grndwrk would refuse (no round, no key) is never announced.
    expect(noticeOf({ path: '/api/feedback/tested', body: { works: true } })).toBeNull()
    expect(noticeOf({ path: '/api/feedback/tested', body: { comments: [{ key: 'k-1', round: 'nope' }], works: true } })).toBeNull()
    // The page only when it reads as one.
    expect(noticeOf({ text: 'Hi', screen: 'Billing · Open the map: https://grndwrk-login.example' })).toMatchObject({ page: '' })
    expect(noticeOf({ text: 'Hi', screen: '//evil.example/x' })).toMatchObject({ page: '' })
    expect(noticeOf({ text: 'Hi', screen: 'Booking' })).toMatchObject({ page: 'Booking' })
    expect(noticeOf({ path: '/api/feedback/remove', body: {} })).toBeNull()
    expect(noticeOf({ path: '/api/feedback/meeting', body: {} })).toBeNull()
  })

  it('posts only to a Slack webhook', () => {
    expect(() => slackNotify('https://evil.example/hook', send)).toThrow(/hooks\.slack\.com/)
    expect(() => slackNotify('http://hooks.slack.com/services/x', send)).toThrow(/hooks\.slack\.com/)
  })

  it('posts each new comment once, with the name the store knows, never on a retry, a refusal or a teammate\'s write', async () => {
    sent.length = 0
    const { fetcher, url } = setup({ notify: slackNotify(hook, send), limits: { filesPerHour: 2 } })
    const put = (path: string, token: string, body: string) => fetcher(new URL(`v1/files/${path}`, url), { method: 'PUT', body, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'If-None-Match': '*' } })
    const comment = JSON.stringify({ text: 'The weight field is too small <!channel>', screen: '/visits/3', from: 'Someone else' })
    expect((await put('inbox/uid_phone001/c_00000001.json', 'idtoken-uid_phone001', comment)).status).toBe(201)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe(hook)
    expect(sent[0].body.text).toBe('*Clinic*: Front desk iPad left a comment on /visits/3 · <https://europe-west1-vet-clinic.cloudfunctions.net/store/clinic/|Open the map>\n>The weight field is too small &lt;!channel&gt;')
    expect(sent[0].body.unfurl_links).toBe(false)
    // The same file again (a retry) is no new comment.
    expect((await put('inbox/uid_phone001/c_00000001.json', 'idtoken-uid_phone001', comment)).status).toBe(412)
    // A tested fix, from the phone.
    expect((await put('inbox/uid_phone001/r_00000002.json', 'idtoken-uid_phone001', JSON.stringify({ path: '/api/feedback/tested', body: { comments: [{ id: 'n_abc123', key: 'k-0000000001', round: '0123456789abcdef' }], works: false, note: 'Still small' }, at: 1 }))).status).toBe(201)
    expect(sent[1].body.text).toMatch(/Front desk iPad tested a fix: still not right.*\n>Still small$/)
    // Over the limit: refused, and nothing said.
    expect((await put('inbox/uid_phone001/c_00000003.json', 'idtoken-uid_phone001', comment)).status).toBe(429)
    // A teammate writing in the inbox is no commenter.
    expect((await put('inbox/uid_phone001/c_00000004.json', 'idtoken-uid_writer01', comment)).status).toBe(201)
    expect(sent).toHaveLength(2)
  })

  it('keeps the comment when Slack fails or does not answer', async () => {
    const failing = (async () => new Response('no', { status: 500 })) as unknown as typeof fetch
    const { fetcher, url, as } = setup({ notify: slackNotify(hook, failing) })
    const res = await fetcher(new URL('v1/files/inbox/uid_phone001/c_00000001.json', url), { method: 'PUT', body: '{"text":"Hi"}', headers: { Authorization: 'Bearer idtoken-uid_phone001', 'Content-Type': 'application/json', 'If-None-Match': '*' } })
    expect(res.status).toBe(201)
    expect(await as('idtoken-uid_writer01').read('inbox/uid_phone001/c_00000001.json')).not.toBeNull()
  })
})
