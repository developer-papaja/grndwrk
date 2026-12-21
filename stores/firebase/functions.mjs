// @ts-check
/**
 * The store over HTTP, as docs/store-protocol.md says, on web Request and
 * Response, so it runs the same in Cloud Functions (index.mjs) and in tests.
 *
 * Who may do what: the Bearer token is either a Firebase Auth ID token or a
 * store key (`gk_...`, for grndwrk on a Mac and for phones, which keep one
 * token for good while an ID token lasts an hour). Either names a user; the
 * user's role on a map is `projects/{map}/members/{uid}`:
 *   { role: 'write' | 'read' | 'comment', commenter?: 'dev_ab12cd34', name?: 'Front desk iPad' }
 * A commenter without `commenter` uses its uid. To use your own login, replace `verify`.
 *
 * A product's own login (n_14ess3): `verify` may also answer
 * `{ uid, role: 'comment', name? }` for a token the product's login made, so
 * testers signed in to the staging site comment without being added as
 * members. Such a user is a commenter and nothing more: no member document is
 * read for it (a token naming a teammate's uid gets no teammate's role), and
 * its commenter id is made from its uid. `verify` is given the map, and must
 * check the token is for it. `signedLogin` below checks one such token format.
 *
 * A staging site's Comment button calls the store from the browser: the map's
 * `site` (`projects/{map}`, an https origin such as https://staging.vetclinic.example)
 * gets CORS, and only for what a comment token does: hello, PUT inbox/... and GET status/....
 * A 401 or 403 on those calls carries it too, so the page can say why.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { bytesProblem, COMMENTER, CursorGone, INBOX, INBOX_LIMITS, MAP_ID, MAX_INBOX, pathProblem, storeOver, typeOf } from './adapter.mjs'

/**
 * @typedef {import('./adapter.mjs').Backend} Backend
 * @typedef {import('./adapter.mjs').InboxLimits} InboxLimits
 * @typedef {{ uid: string, role?: 'comment', name?: string }} Verified
 * @typedef {(token: string, map?: string) => Promise<Verified | null>} Verify
 * @typedef {{ map: string, project: string, kind: 'comment' | 'works' | 'rejected', from: string, page: string, text: string, link: string }} Notice
 * @typedef {(notice: Notice) => Promise<void>} Notify
 *   Told when a commenter leaves something new (n_05kty7): a comment, or a fix tested on a device.
 *   Who a token belongs to (a Firebase ID token: firebase-admin's verifyIdToken), or null.
 *   With `role: 'comment'`, a commenter of the product's own login on `map`, never more.
 */

/**
 * A product's own login as a commenter: what `verify` answered, when it named
 * the comment role, as the member it stands for; else null. Its commenter id
 * comes from a hash of its uid, so any uid the product uses fits the inbox's
 * pattern and never lands on a member's own commenter id.
 * @param {Verified | null} user
 */
export function loginCommenter(user) {
  if (user?.role !== 'comment' || typeof user.uid !== 'string' || !user.uid || user.uid.length > 256) return null
  const name = typeof user.name === 'string' ? user.name.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim().slice(0, 60) : ''
  // The name is the product's word, not the store's: marked, so it never reads as a teammate's.
  return { role: 'comment', commenter: `login_${createHash('sha256').update(user.uid).digest('hex').slice(0, 32)}`, ...(name ? { name: `${name} (staging login)` } : {}) }
}

/**
 * The key a product signs its testers' tokens with for one map: derived from
 * the store's secret and the map, so a product holds only its own map's key
 * and can never sign for another map on the same store. A map whose key was
 * never handed out takes no login at all. `node members.mjs <map> login-key`.
 * @param {string} secret the store's, at least 32 characters
 * @param {string} map
 */
export function loginKey(secret, map) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('The login secret must be at least 32 characters')
  return createHmac('sha256', secret).update(`grndwrk-login:${map}`).digest('base64url')
}

/**
 * A verify for one token format a product's server can sign for its signed-in
 * testers: `gl1.<payload>.<signature>`, both base64url, the payload JSON
 * `{ map, sub, name?, exp }` (exp in seconds), the signature HMAC-SHA256 of
 * `gl1.<payload>` with that map's key (`loginKey`). Refused unless the map is
 * the one asked for and exp is in the future, at most 31 days on. Any other
 * token gets null, so the next check runs.
 * @param {string} secret the store's, at least 32 characters
 * @param {() => number} [now]
 * @returns {Verify}
 */
export function signedLogin(secret, now = Date.now) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('The login secret must be at least 32 characters')
  return async (token, map) => {
    const m = /^gl1\.([A-Za-z0-9_-]{1,4000})\.([A-Za-z0-9_-]{43})$/.exec(token)
    if (!m || !map) return null
    const want = createHmac('sha256', loginKey(secret, map)).update(`gl1.${m[1]}`).digest()
    const got = Buffer.from(m[2], 'base64url')
    if (got.length !== want.length || !timingSafeEqual(got, want)) return null
    /** @type {any} */
    let p
    try {
      p = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'))
    } catch {
      return null
    }
    const s = now() / 1000
    if (!p || p.map !== map || typeof p.sub !== 'string' || !p.sub || typeof p.exp !== 'number' || p.exp <= s || p.exp > s + 31 * 86400) return null
    return { uid: `${map}:${p.sub}`, role: 'comment', ...(typeof p.name === 'string' ? { name: p.name } : {}) }
  }
}

/**
 * Makes a `gl1.` token, as the product's server would: for tests, and as the
 * reference for a product written in another language.
 * @param {string} key the map's key (`loginKey`), never the store's secret
 * @param {{ map: string, sub: string, name?: string, exp: number }} payload
 */
export function signLogin(key, payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `gl1.${body}.${createHmac('sha256', key).update(`gl1.${body}`).digest('base64url')}`
}

/** Control, direction and invisible characters, taken out of untrusted names and words before anyone reads them. */
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0]/g

/** @param {string} key */
export const keyHash = (key) => createHash('sha256').update(key).digest('hex')

/**
 * @typedef {(name: string) => Promise<string | Uint8Array | null>} PageRead
 *   A file of the folder `grndwrk store assets page` wrote, by its name there, or null.
 */

/**
 * The store's own address, where its maps are `<base>/<map>/`: an https address
 * ending in `/`, or '' when it is not one. Never worked out from a request's
 * Host or X-Forwarded-Host, which whoever sends the request chooses.
 * @param {string | undefined} value
 */
export function baseUrlOf(value) {
  if (!value) return ''
  try {
    const u = new URL(value)
    if (u.protocol !== 'https:' || u.search || u.hash || u.username || u.password) return ''
    return u.href.endsWith('/') ? u.href : `${u.href}/`
  } catch {
    return ''
  }
}

/**
 * @param {{ backend: Backend, verify: Verify, page?: PageRead, baseUrl?: string, limits?: Partial<InboxLimits>, now?: () => number, notify?: Notify }} options
 *   baseUrl: the store's address (GRNDWRK_STORE_URL in index.mjs), for store.js and GET /v1/projects.
 *   limits: what one comment token may leave (adapter.mjs, INBOX_LIMITS).
 * @returns {(request: Request) => Promise<Response>}
 */
export function storeFunction({ backend, verify, page, baseUrl: base, limits: own, now = Date.now, notify }) {
  const baseUrl = baseUrlOf(base)
  /** @type {InboxLimits} */
  const limits = { ...INBOX_LIMITS, ...own }
  /**
   * @param {number} status
   * @param {unknown} body
   */
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

  /**
   * The user behind a token. A store key is kept only as its hash, per map.
   * @param {string} map
   * @param {string} bearer
   */
  const userOf = async (map, bearer) => {
    if (bearer.startsWith('gk_')) {
      const k = await backend.get(`projects/${map}/keys/${keyHash(bearer)}`)
      return typeof k?.uid === 'string' ? { uid: k.uid } : null
    }
    return verify(bearer, map).catch(() => null)
  }

  /**
   * A team map (n_f4z880) is read by the members of every map that names it
   * (`projects/{map}.shared`): with the same token, read only. A store key says
   * its map, so only that one is looked at; an ID token, every map there is.
   * @param {string} map the team map asked for
   * @param {string} bearer
   */
  const readerVia = async (map, bearer) => {
    /** @type {string[]} */
    let from = []
    let uid = ''
    if (bearer.startsWith('gk_')) {
      const own = /^gk_([A-Za-z0-9][A-Za-z0-9_-]{0,62})\./.exec(bearer)?.[1]
      if (!own || own === map) return null
      const k = await backend.get(`projects/${own}/keys/${keyHash(bearer)}`)
      if (typeof k?.uid !== 'string') return null
      uid = k.uid
      from = [own]
    } else {
      const u = await verify(bearer, map).catch(() => null)
      // A product's own login is a commenter on its map only, never a reader of another.
      if (!u || u.role === 'comment' || !backend.maps) return null
      uid = u.uid
      from = (await backend.maps()).filter((id) => MAP_ID.test(id)).slice(0, 500)
    }
    for (const own of from) {
      if (own === map || (await backend.get(`projects/${own}`))?.shared !== map) continue
      const m = await backend.get(`projects/${own}/members/${uid}`)
      if (m?.role === 'read' || m?.role === 'write') return { uid }
    }
    return null
  }

  /**
   * The map's staging site when this request comes from it, or ''.
   * @param {string} map
   * @param {Request} request
   */
  const siteOf = async (map, request) => {
    const origin = request.headers.get('origin')
    if (!origin) return ''
    const site = (await backend.get(`projects/${map}`))?.site
    return typeof site === 'string' && isHttpsOrigin(site) && site === origin ? site : ''
  }

  /**
   * @param {Request} request
   * @param {{ role?: string }} seen the role of the token, once known
   * @returns {Promise<Response>}
   */
  const answer = async (request, seen) => {
    const url = new URL(request.url)
    const shown = page && (request.method === 'GET' || request.method === 'HEAD') ? await pageAnswer(page, request, url, async (map) => backend.get(`projects/${map}`), baseUrl) : null
    if (shown) return shown
    const m = ROUTE.exec(url.pathname)
    // The store's own root, not a map's (a map may be named anything, so one that exists keeps its route).
    const listing = PROJECTS.exec(url.pathname)
    if (listing && !(m && (await backend.get(`projects/${m[1]}`)))) return projects(request)
    if (!m) return json(404, { error: 'Not found' })
    const [, map, route] = m
    // The preflight carries no token: answer it for the comment calls only, and only for the map's site.
    if (request.method === 'OPTIONS') {
      const site = await siteOf(map, request)
      if (!site || !commentCall(route, request.headers.get('access-control-request-method') ?? '')) return json(403, { error: 'Not allowed' })
      return new Response(null, { status: 204, headers: { ...cors(site), 'Access-Control-Allow-Methods': 'GET, PUT', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-None-Match', 'Access-Control-Max-Age': '600' } })
    }
    const bearer = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''
    if (!bearer) return json(401, { error: 'A valid token is required' })
    try {
      let user = await userOf(map, bearer)
      const login = loginCommenter(user)
      // A product's own login never reads a member document: its uid is the product's word, not the store's.
      let member = login ?? (user ? await backend.get(`projects/${map}/members/${user.uid}`) : null)
      /** @type {'read' | 'write' | 'comment' | null} */
      let may = member && ['read', 'write', 'comment'].includes(member.role) ? member.role : null
      // Not a member here: a member of a map that reads this one as its team map may read it.
      if (!may && !login) {
        const via = await readerVia(map, bearer)
        if (via) [user, member, may] = [via, { role: 'read' }, 'read']
      }
      if (!user || !may) return json(401, { error: 'A valid token of a member of this map is required' })
      seen.role = may
      const commenter = may !== 'comment' ? '' : typeof member?.commenter === 'string' ? member.commenter : user.uid
      const store = storeOver(backend, map)
      const method = request.method

      if (route === 'hello' && method === 'GET') {
        if (may === 'comment') {
          // A commenter learns nothing of the map, the team map it reads included.
          const { shared: _shared, ...hello } = await store.hello()
          return withSite(json(200, { ...hello, writable: false, role: may, commenter }), await siteOf(map, request))
        }
        // Teammates learn that this store vouches for `from` on every comment, and the staging site comments come from.
        const site = (await backend.get(`projects/${map}`))?.site
        return json(200, { ...(await store.hello()), writable: may === 'write', role: may, names: true, ...(typeof site === 'string' && isHttpsOrigin(site) ? { site } : {}) })
      }

      let path = ''
      if (route.startsWith('files/')) {
        try {
          path = decodeURIComponent(route.slice(6))
        } catch {
          return json(400, { error: 'Not a path' })
        }
      }

      // A commenter sees nothing of the map: only its own status, and new files in its own inbox folder.
      if (may === 'comment') {
        const site = await siteOf(map, request)
        if (!COMMENTER.test(commenter)) return withSite(json(403, { error: 'This member has no commenter id' }), site)
        if (method === 'GET' && path === `status/${commenter}.json`) {
          const f = await store.read(path)
          return withSite(f ? file(f) : json(404, { error: 'No status yet' }), site)
        }
        if (!(method === 'PUT' && INBOX.exec(path)?.[1] === commenter && request.headers.get('if-none-match') === '*')) return json(403, { error: 'This token may only leave comments' })
        const body = await bodyOf(request)
        if (!body) return withSite(json(413, { error: 'Too large' }), site)
        const comment = commentOf(body)
        if (!comment) return withSite(json(400, { error: 'A comment is a JSON object' }), site)
        // `from` is always the store's word: the name it knows, or none at all, never the device's own.
        delete comment.from
        if (typeof member?.name === 'string' && member.name) comment.from = member.name
        const bytes = new TextEncoder().encode(JSON.stringify(comment))
        const problem = bytesProblem(path, bytes)
        if (problem) return withSite(json(413, { error: problem }), site)
        const w = await store.write(path, bytes, { type: 'application/json', create: true, limits, now: now() })
        if ('limited' in w && w.limited) return withSite(json(429, { error: w.limited }), site)
        // A new one (not a retry of one already there) is said to the team, when the store has somewhere to say it.
        if (w.ok && notify) {
          const notice = noticeOf(comment)
          if (notice) {
            const doc = await backend.get(`projects/${map}`).catch(() => null)
            const project = typeof doc?.name === 'string' && doc.name ? doc.name : map
            await notify({ ...notice, map, project, from: typeof comment.from === 'string' && comment.from ? comment.from : 'Someone', link: baseUrl ? `${baseUrl}${map}/` : '' }).catch((err) => console.error(`Telling the team failed: ${err?.message ?? err}`))
          }
        }
        return withSite(w.ok ? json(201, { version: w.version }) : json(412, { version: w.version }), site)
      }

      if (route === 'changes' && method === 'GET') {
        try {
          return json(200, await store.changes({ since: url.searchParams.get('since') ?? undefined }))
        } catch (err) {
          if (err instanceof CursorGone) return json(410, { error: 'Unknown cursor: read everything again' })
          throw err
        }
      }
      if (!route.startsWith('files/')) return json(404, { error: 'Not found' })
      const bad = pathProblem(path)
      if (bad) return json(400, { error: bad })
      if (method === 'GET') {
        const f = await store.read(path)
        return f ? file(f) : json(404, { error: 'No such file' })
      }
      if (method !== 'PUT' && method !== 'DELETE') return json(405, { error: 'Not allowed' })
      if (may !== 'write') return json(403, { error: 'This token may only read' })
      const match = /^"(.*)"$/.exec(request.headers.get('if-match') ?? '')?.[1]
      const create = request.headers.get('if-none-match') === '*'
      if (method === 'PUT') {
        if (!create && match === undefined) return json(428, { error: 'Send If-Match or If-None-Match: *' })
        const bytes = await bodyOf(request)
        if (!bytes) return json(413, { error: 'Too large' })
        const problem = bytesProblem(path, bytes)
        if (problem) return json(/at most/.test(problem) ? 413 : 415, { error: problem })
        if (INBOX.test(path) && !commentOf(bytes)) return json(400, { error: 'A comment is a JSON object' })
        // The path decides the type; a Content-Type sent with the write is only a hint.
        const w = await store.write(path, bytes, { type: typeOf(path), create, ifVersion: match })
        return w.ok ? json(create ? 201 : 200, { version: w.version }) : json(412, { version: w.version })
      }
      if (match === undefined) return json(428, { error: 'Send If-Match' })
      const r = await store.remove(path, match)
      if (r.ok) return json(200, {})
      if ('gone' in r) return json(404, { error: 'No such file' })
      return json(412, { version: r.version })
    } catch (err) {
      console.error(err)
      return json(500, { error: 'The store failed; see the function log' })
    }
  }
  /**
   * GET /v1/projects: the maps this person may read, for All projects on the
   * page. Read only. The token is checked before any map is listed or read.
   * A Firebase ID token reaches every map its user is a member of, so all of
   * those where the role is read or write; a store key says its one map
   * (`gk_<map>.<secret>`; older keys do not, and get 404, as a store without
   * the call), so that one. The addresses come from the configured baseUrl;
   * without one, 404 too.
   * @param {Request} request
   */
  const projects = async (request) => {
    if (request.method !== 'GET') return json(405, { error: 'Not allowed' })
    const bearer = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''
    if (!bearer) return json(401, { error: 'A valid token is required' })
    if (!backend.maps || !baseUrl) return json(404, { error: 'Not found' })
    try {
      /** @type {{ uid: string, only?: string } | null} */
      let user = null
      if (bearer.startsWith('gk_')) {
        const only = /^gk_([A-Za-z0-9][A-Za-z0-9_-]{0,62})\./.exec(bearer)?.[1]
        if (!only) return json(404, { error: 'This key does not say its map. A new one does.' })
        const k = await backend.get(`projects/${only}/keys/${keyHash(bearer)}`)
        if (typeof k?.uid === 'string') user = { uid: k.uid, only }
      } else {
        const u = await verify(bearer).catch(() => null)
        // A product's own login reads no map, so it lists none.
        user = u && u.role !== 'comment' ? u : null
      }
      if (!user) return json(401, { error: 'A valid token is required' })
      const maps = user.only ? [user.only] : (await backend.maps()).filter((id) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/.test(id)).slice(0, 500)
      const out = []
      for (const map of maps) {
        const member = await backend.get(`projects/${map}/members/${user.uid}`)
        if (member?.role !== 'read' && member?.role !== 'write') continue
        const doc = await backend.get(`projects/${map}`)
        out.push({ name: typeof doc?.name === 'string' && doc.name ? doc.name : map, url: `${baseUrl}${map}/` })
      }
      return json(200, { projects: out })
    } catch (err) {
      console.error(err)
      return json(500, { error: 'The store failed; see the function log' })
    }
  }

  return async (request) => {
    /** @type {{ role?: string }} */
    const seen = {}
    const res = await answer(request, seen)
    if ((res.status !== 401 && res.status !== 403) || request.method === 'OPTIONS' || res.headers.has('access-control-allow-origin')) return res
    // A refusal the staging page must read: on the three comment calls, for a comment token or no valid token, never a teammate's.
    if (seen.role && seen.role !== 'comment') return res
    const m = ROUTE.exec(new URL(request.url).pathname)
    if (!m || !commentCall(m[2], request.method)) return res
    return withSite(res, await siteOf(m[1], request).catch(() => ''))
  }
}

// The page and the Comment button, as grndwrk's src/shared-store/page.ts serves them. Keep them the same.
const PAGE_ROUTE = /^\/((?:[^/]+\/)*?)([A-Za-z0-9][A-Za-z0-9_-]{0,62})(|\/|\/index\.html|\/assets\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(?:js|css|woff2|svg|png)|\/store\.js|\/screenshot\.js)$/
const PAGE_TYPES = /** @type {Record<string, string>} */ ({ html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png' })
const PAGE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'self'; frame-ancestors 'none'"

/**
 * The page at a map's address, and store.js and screenshot.js for a page on
 * the map's staging site (by Referer). Null when the request is none of these,
 * or the map does not exist.
 * @param {PageRead} read
 * @param {Request} request
 * @param {URL} url
 * @param {(map: string) => Promise<Record<string, unknown> | null | undefined>} mapOf
 * @param {string} baseUrl the store's configured address, or ''
 * @returns {Promise<Response | null>}
 */
async function pageAnswer(read, request, url, mapOf, baseUrl) {
  const m = PAGE_ROUTE.exec(url.pathname)
  if (!m) return null
  const [, , map, rest] = m
  const doc = await mapOf(map).catch(() => null)
  if (!doc) return null
  if (rest === '') return new Response(null, { status: 301, headers: { Location: `${map}/` } })
  const name = rest === '/' ? 'index.html' : rest.slice(1)
  const headers = {
    'Content-Type': PAGE_TYPES[/\.([a-z0-9]+)$/.exec(name)?.[1] ?? ''] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': PAGE_CSP,
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  }
  const body = (/** @type {string | Uint8Array | null} */ b) => (b === null ? null : typeof b === 'string' ? b : new TextDecoder().decode(b))
  if (name !== 'store.js' && name !== 'screenshot.js') {
    const b = await read(name)
    return b === null ? null : new Response(request.method === 'HEAD' ? null : typeof b === 'string' ? b : new Uint8Array(b), { headers })
  }
  let referer = ''
  try {
    referer = new URL(request.headers.get('referer') ?? '').origin
  } catch {}
  const site = typeof doc.site === 'string' && isHttpsOrigin(doc.site) && doc.site === referer ? doc.site : ''
  if (!site) return new Response('Only for the staging site', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } })
  if (name === 'screenshot.js') {
    const js = body(await read(name))
    return js === null ? null : new Response(js, { headers: { ...headers, Vary: 'Referer' } })
  }
  const [store, feedback] = [body(await read('overlay/store.js')), body(await read('overlay/feedback.js'))]
  if (store === null || feedback === null) return null
  // The map's address from the store's own setting, never from the request's Host or X-Forwarded-Host.
  if (!baseUrl) return new Response('Set GRNDWRK_STORE_URL, the address of the store, first', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } })
  const config = { url: `${baseUrl}${map}/`, site }
  return new Response(`window.__grndwrkStoreConfig = ${JSON.stringify(config)};\n${store}\n${feedback}\n`, { headers: { ...headers, Vary: 'Referer' } })
}

/** The store's own root: .../store/v1/projects */
const PROJECTS = /^\/((?:[^/]+\/)*?)v1\/projects$/

/** The map's id is the part before the first /v1/: .../store/clinic/v1/hello */
const ROUTE = /^\/(?:[^/]+\/)*?([A-Za-z0-9][A-Za-z0-9_-]{0,62})\/v1\/(.*)$/

/**
 * Whether this is one of the calls a staging page makes with a comment token.
 * @param {string} route
 * @param {string} method
 */
const commentCall = (route, method) => (route === 'hello' ? method === 'GET' : route.startsWith('files/inbox/') ? method === 'PUT' : route.startsWith('files/status/') ? method === 'GET' : false)

/** @param {string} site */
const cors = (site) => ({ 'Access-Control-Allow-Origin': site, Vary: 'Origin' })

/**
 * A comment-token answer, with CORS when it came from the map's staging site.
 * @param {Response} res
 * @param {string} site
 */
function withSite(res, site) {
  if (site) for (const [k, v] of Object.entries(cors(site))) res.headers.set(k, v)
  return res
}

/** @param {string} s */
export const isHttpsOrigin = (s) => {
  try {
    const u = new URL(s)
    return u.protocol === 'https:' && u.origin === s
  } catch {
    return false
  }
}

/**
 * What a new inbox file is worth telling the team (n_05kty7): a comment, or a fix tested on a device;
 * nothing for anything else a device sends (a removal, Show on my Mac, a meeting).
 * @param {Record<string, unknown>} c
 * @returns {{ kind: Notice['kind'], page: string, text: string } | null}
 */
export function noticeOf(c) {
  const str = (/** @type {unknown} */ v) => (typeof v === 'string' ? v : '')
  const pathOf = (/** @type {unknown} */ u) => {
    try {
      return typeof u === 'string' ? new URL(u).pathname : ''
    } catch {
      return ''
    }
  }
  // The page only when it reads as one: a path, or a screen's plain name; never something that could carry a link.
  const pageOf = (/** @type {string} */ p) => (/^(?:\/[\w\-./{}%]*|[\p{L}\p{N} _-]{1,60})$/u.test(p) && !p.includes('//') ? p : '')
  if (!('path' in c)) return { kind: 'comment', page: pageOf(str(c.screen) || pathOf(c.url)), text: str(c.text) }
  if (c.path !== '/api/feedback/tested' || !c.body || typeof c.body !== 'object') return null
  const b = /** @type {Record<string, unknown>} */ (c.body)
  // Only a result grndwrk may take: for a round of a fix ready to test, of a comment of its own (StoreSync checks the rest).
  const one = Array.isArray(b.comments) ? /** @type {Record<string, unknown>} */ (b.comments[0] ?? {}) : b
  if (!/^[0-9a-f]{16}$/.test(str(one.round)) || !str(one.key)) return null
  return { kind: b.works === true ? 'works' : 'rejected', page: '', text: b.works === true ? '' : str(b.note) }
}

/**
 * Untrusted words made safe for a Slack message: no control or direction characters, `&`, `<` and `>`
 * escaped as Slack asks (so no `<!channel>`, no `<link|words>`), `@` kept from mentioning, one line, capped.
 * @param {string} s
 * @param {number} max
 */
export function slackSafe(s, max) {
  const one = s.replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim()
  const cut = one.length > max ? `${one.slice(0, max - 1)}…` : one
  // Slack makes links of bare addresses and domains: a word joiner after each "://" and each dot between
  // letters keeps them plain text, so a comment can never put a link in the team's channel.
  return cut
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/@/g, '@\u200b')
    .replace(/:\/\//g, ':/\u2060/')
    .replace(/([\p{L}\p{N}])\.(?=[\p{L}\p{N}])/gu, '$1.\u2060')
}

/**
 * A Notify that posts to a Slack incoming webhook (`https://hooks.slack.com/services/...`): one plain
 * line and the comment's words quoted, never a picture. Gives up after five seconds.
 * @param {string} webhook
 * @param {typeof fetch} [send]
 * @returns {Notify}
 */
export function slackNotify(webhook, send = fetch) {
  const u = new URL(webhook)
  if (u.protocol !== 'https:' || u.hostname !== 'hooks.slack.com') throw new Error('The Slack webhook is an https://hooks.slack.com/ address')
  return async (n) => {
    const who = slackSafe(n.from, 100)
    const where = n.page ? ` on ${slackSafe(n.page, 120)}` : ''
    const what = n.kind === 'comment' ? `${who} left a comment${where}` : n.kind === 'works' ? `${who} tested a fix: it works` : `${who} tested a fix: still not right`
    const words = n.text ? `\n>${slackSafe(n.text, 400)}` : ''
    const link = n.link && /^https:\/\//.test(n.link) ? ` · <${n.link.replace(/[<>|]/g, '')}|Open the map>` : ''
    const res = await send(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `*${slackSafe(n.project, 80)}*: ${what}${link}${words}`, unfurl_links: false, unfurl_media: false }),
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) throw new Error(`Slack answered ${res.status}`)
  }
}

/**
 * An inbox file's body as an object, or null when it is not a JSON object.
 * @param {Uint8Array} bytes
 * @returns {Record<string, unknown> | null}
 */
export function commentOf(bytes) {
  try {
    const v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

/**
 * A file's bytes, never to be run or rendered by a browser.
 * @param {{ bytes: Uint8Array, version: string, type: string }} f
 */
const file = (f) =>
  new Response(new Uint8Array(f.bytes), {
    status: 200,
    headers: { 'Content-Type': f.type, ETag: `"${f.version}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" },
  })

/**
 * The request's bytes, or null when larger than any file a store keeps.
 * @param {Request} request
 */
async function bodyOf(request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_INBOX) return null
  const bytes = new Uint8Array(await request.arrayBuffer())
  return bytes.length > MAX_INBOX ? null : bytes
}
