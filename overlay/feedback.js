// grndwrk comment overlay. Added to each page by `grndwrk --app`.
// Press Comment (or Alt+C, Option+C on a Mac), point at anything, click it, and write a line.
// The comment lands in the grndwrk map, on the Feedback page.

// Where a comment was made, and whether that place still looks as it did
// (n_ycyesy). Pure, so test/overlay-place.test.ts checks it on Node, and the
// same rules as the phones' `Place.classify`.
;(() => {
  /** One text or id as the look keeps it: lowercase, spaces joined, digits as `#` (src/shared/place.ts). */
  const lookText = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim().replace(/[0-9]+/g, '#')
  // SHA-256 in plain JavaScript, for a page that is no secure context (http://shop.test, a Tailscale address), where crypto.subtle is missing.
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]
  function sha256Plain(bytes) {
    const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
    const len = bytes.length
    const total = Math.ceil((len + 9) / 64) * 64
    const m = new Uint8Array(total)
    m.set(bytes)
    m[len] = 0x80
    const bits = len * 8
    m[total - 4] = bits >>> 24; m[total - 3] = bits >>> 16; m[total - 2] = bits >>> 8; m[total - 1] = bits
    m[total - 8] = Math.floor(bits / 2 ** 32)
    const w = new Uint32Array(64)
    const rot = (x, n) => (x >>> n) | (x << (32 - n))
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = (m[o + i * 4] << 24) | (m[o + i * 4 + 1] << 16) | (m[o + i * 4 + 2] << 8) | m[o + i * 4 + 3]
      for (let i = 16; i < 64; i++) {
        const s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)
        const s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10)
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0
      }
      let [a, b, c, d, e, f, g, k] = h
      for (let i = 0; i < 64; i++) {
        const t1 = (k + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0
        const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
        k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + k) | 0
    }
    return h.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('')
  }
  /** A look hash: the first 8 hex characters of SHA-256 of lookText(s) in UTF-8, the same on the web, iOS and Android. */
  async function lookHash(s) {
    const bytes = new TextEncoder().encode(lookText(s))
    const subtle = globalThis.crypto?.subtle
    if (subtle) {
      try {
        const d = new Uint8Array(await subtle.digest('SHA-256', bytes))
        return [...d.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('')
      } catch {}
    }
    return sha256Plain(bytes).slice(0, 8)
  }
  /** Up to `max` distinct hashes of these texts, in their order; empty ones left out. */
  async function lookHashes(texts, max = 40) {
    const out = []
    const seen = new Set()
    for (const t of texts) {
      if (out.length >= max) break
      if (!lookText(t)) continue
      const h = await lookHash(t)
      if (!seen.has(h)) (seen.add(h), out.push(h))
    }
    return out
  }
  const looks = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(' ') : []).filter((h) => /^[0-9a-f]{8}$/.test(h))
  /** How much two looks share: the hashes in both over the hashes in either. */
  function jaccard(a, b) {
    const x = new Set(looks(a)), y = new Set(looks(b))
    if (!x.size && !y.size) return 1
    let both = 0
    for (const h of x) if (y.has(h)) both++
    return both / (x.size + y.size - both)
  }
  /** How much of the recorded look is still somewhere on the page. */
  function kept(recorded, page) {
    const x = new Set(looks(recorded)), y = new Set(looks(page))
    if (!x.size) return 1
    let both = 0
    for (const h of x) if (y.has(h)) both++
    return both / x.size
  }

  const WORDS = {
    changed: (was, now) => (was && now !== undefined && lookText(was) !== lookText(now) ? `Changed since the comment. It said “${was}”, now “${now}”.` : 'Changed since the comment.'),
    mayBeFix: 'That may be the fix.',
    moved: 'Moved or resized since the comment.',
    notHere: 'Not on this page now. It may be further down, in a dialog or a tab, or gone.',
    inDialog: 'It was in a dialog. Open it to see it.',
    looksDifferent: 'This page looks different from when these were made.',
    status: { incoming: 'Incoming', proposed: 'Fix proposed', ready: 'Ready to test', fixed: 'Fixed' },
    spoken: { incoming: 'incoming', proposed: 'fix proposed', ready: 'fix ready to test', fixed: 'fixed' },
  }
  const nums = (v, n) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x))

  /**
   * Has it changed since? The rules every platform follows, the first that holds wins.
   * `found`: the element now, `{ box, label, role, strong }` (strong: by id, test id or the
   * selector), or null. `comment`: `{ label, role, state, place }`. `now`: `{ view, lookView,
   * lookPage, dialogOpen }`. Returns `{ kind, lines }`, kind one of matches, changed, moved,
   * notInView, screenChanged.
   */
  function classify(found, comment, now = {}) {
    const place = comment.place && typeof comment.place === 'object' ? comment.place : null
    const area = !!(place && nums(place.area, 4)) || comment.role === 'area'
    if (found) {
      const wordsDiffer = !!comment.label && typeof found.label === 'string' && lookText(comment.label) !== lookText(found.label)
      const roleDiffers = !!comment.role && !!found.role && comment.role !== found.role
      if (found.strong && !area && (wordsDiffer || roleDiffers)) {
        const lines = [WORDS.changed(wordsDiffer ? comment.label : '', found.label)]
        if (comment.state === 'ready') lines.push(WORDS.mayBeFix)
        return { kind: 'changed', lines }
      }
      if (place && nums(place.box, 4) && nums(found.box, 4)) {
        const [x0, y0, w0, h0] = place.box, [x1, y1, w1, h1] = found.box
        const resized = (w0 > 0 && Math.abs(w1 - w0) > w0 / 4) || (h0 > 0 && Math.abs(h1 - h0) > h0 / 4)
        const sameWidth = nums(place.view, 2) && nums(now.view, 2) && Math.abs(now.view[0] - place.view[0]) <= place.view[0] * 0.1
        const shifted = Math.hypot(x1 - x0, y1 - y0) > 24
        if (resized || (sameWidth && shifted)) return { kind: 'moved', lines: [WORDS.moved] }
      }
      return { kind: 'matches', lines: [] }
    }
    const recorded = place ? looks(place.look) : []
    // Old comments without a place are never "screen changed".
    const alike = !place || !recorded.length || jaccard(now.lookView, recorded) >= 0.5 || kept(recorded, now.lookPage) >= 0.5
    const line = place?.dialog && !now.dialogOpen ? WORDS.inDialog : WORDS.notHere
    return { kind: alike ? 'notInView' : 'screenChanged', lines: [line] }
  }

  /**
   * Found by its words only (no id, test id or selector that holds): exactly one
   * element with the same label and role, or, of several, the one within 24 of
   * where it was when the look still matches. Otherwise none: never pin a guess.
   * `cands`: `[{ box, label, role }]`. Returns the index, or -1.
   */
  function pickByWords(cands, comment, lookAlike) {
    if (!comment.label || !lookText(comment.label)) return -1
    const want = lookText(comment.label)
    const same = cands.map((c, i) => [c, i]).filter(([c]) => lookText(c.label || '') === want && (!comment.role || !c.role || c.role === comment.role))
    if (same.length === 1) return same[0][1]
    const old = comment.place && nums(comment.place.box, 4) ? comment.place.box : null
    if (same.length < 2 || !lookAlike || !old) return -1
    const near = same.filter(([c]) => nums(c.box, 4) && Math.hypot(c.box[0] - old[0], c.box[1] - old[1]) <= 24)
    return near.length === 1 ? near[0][1] : -1
  }

  globalThis.__grndwrkPlace = { lookText, lookHash, lookHashes, sha256Plain, jaccard, kept, classify, pickByWords, WORDS }
})()

// The menu's This screen card: its words, as the phones' menus say them. Pure, so
// test/overlay-screen.test.ts checks them on Node.
;(() => {
  const names = (sc) => (sc?.personas || []).map((p) => String(p.name || '').trim()).filter(Boolean)
  /** The row that opens who the screen is for, and why: "Who it is for", the names as its value. */
  const WHO = 'Who it is for'
  const JOBS = 'What they come here to do'
  /** "Clinic coordinator, Vet", or nothing when the screen names nobody. */
  const whoValue = (sc) => names(sc).join(', ')
  /** "Who it is for, Clinic coordinator, Vet", the row's label. */
  const whoAria = (sc) => [WHO, ...names(sc)].join(', ')
  /** What it says when it has nothing: no purpose written yet. */
  const purposeOf = (sc) => String(sc?.purpose || '').trim() || 'No purpose written yet.'
  const stop = (t) => (/[.!?]$/.test(t) ? t : `${t}.`)
  /** As a screen reader reads the card's text: "This screen, Appointments. See the day." Who it is for is the row. */
  const screenAria = (sc) => `This screen, ${stop(String(sc?.title || 'Untitled').trim())} ${stop(purposeOf(sc))}`
  /** It opens only when someone is named: who it is for, and why. Without, the purpose shows in full. */
  const opens = (sc) => names(sc).length > 0
  globalThis.__grndwrkScreenCard = { WHO, JOBS, whoValue, whoAria, purposeOf, screenAria, opens }
})()

;(() => {
  if (typeof window === 'undefined' || window.__grndwrkFeedback) return
  // On the team's staging site, loaded from the team's relay (overlay/relay.js
  // in front of this file) or the team's store (overlay/store.js): comments
  // go there, and only on the one site the team named, so a tag left in
  // production does nothing. `relay` is either; `store` says which.
  const remote = window.__grndwrkRelayConfig || window.__grndwrkStoreConfig
  const relay = window.__grndwrkRelayConfig ? window.__grndwrkRelay : window.__grndwrkStoreConfig ? window.__grndwrkStore : undefined
  const store = !!relay?.store
  if (remote) {
    if (!relay || location.origin !== relay.site) {
      console.warn(`grndwrk comments through the team's ${window.__grndwrkRelayConfig ? 'relay' : 'store'} only run on ${remote.site}. Remove this script from the page.`)
      return
    }
  } else if (!/^(localhost|127\.0\.0\.1|\[::1\])$|\.(test|localhost|ts\.net)$|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(location.hostname)) {
    // A tool for your own machine: localhost, or a local development name like
    // shop.test (Herd, Valet) or shop.localhost, or this Mac on the person's
    // Tailscale network (grndwrk --tailscale: a 100.64.0.0/10 address or a
    // *.ts.net name). On any other address it does nothing and says why, so it
    // never reaches the people using the product.
    console.warn('grndwrk comments only run on this machine (localhost, *.test, *.localhost) or over Tailscale. Remove this script from the page.')
    return
  }
  // Comments go back to the grndwrk the script came from: the proxy, or the
  // map's server when the product's own layout loads it.
  const base = document.currentScript?.src ? new URL(document.currentScript.src).origin : location.origin
  window.__grndwrkFeedback = true

  // The key is Option on a Mac's keyboard, Alt elsewhere: say it the way the keyboard does.
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
  const ALT = MAC ? 'Option' : 'Alt'
  const host = document.createElement('grndwrk-feedback')
  // all: initial keeps the page's styles out; font and color are set again after it.
  host.style.cssText = 'all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; font: 13px/1.4 Inter, system-ui, -apple-system, sans-serif; color: #e8e6e3;'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `
    <style>
      * { box-sizing: border-box; }
      .pill { position: fixed; right: 16px; bottom: 16px; pointer-events: auto; display: flex; align-items: center; gap: 6px;
        padding: 8px 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,.12); background: #2c2c2c; color: #e8e6e3;
        font: inherit; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,.25); }
      .pill:hover { background: #383838; }
      .pill.on { background: #0d99ff; border-color: #0d99ff; color: #fff; }
      .pill svg { width: 16px; height: 16px; }
      .pill.dragging { cursor: grabbing; opacity: .9; }
      .dock-target { position: fixed; left: 0; right: 0; bottom: 0; height: 36px; background: rgba(13,153,255,.25); border-top: 2px dashed #0d99ff; display: none; pointer-events: none; }
      .bar { position: fixed; left: 0; right: 0; bottom: 0; height: 36px; pointer-events: auto; display: none; align-items: center; gap: 4px; padding: 0 6px 0 12px;
        background: #2c2c2c; border-top: 1px solid rgba(255,255,255,.12); box-shadow: 0 -4px 14px rgba(0,0,0,.2); }
      .bar .name { font-weight: 600; margin-right: 8px; display: flex; align-items: center; gap: 6px; }
      .bar .dot { width: 7px; height: 7px; border-radius: 50%; background: #3ecf8e; }
      .bar button { font: inherit; font-size: 12px; height: 26px; padding: 0 10px; border-radius: 6px; border: 0; cursor: pointer; background: transparent; color: rgba(232,230,227,.8); display: flex; align-items: center; gap: 5px; }
      .bar button:hover { background: rgba(255,255,255,.08); color: #e8e6e3; }
      .bar button.go { background: #0d99ff; color: #fff; }
      .bar button.go.on { background: #2aa5ff; }
      .bar .grow { flex: 1; }
      .bar svg, .tab svg { width: 14px; height: 14px; }
      .tab { position: fixed; left: 0; bottom: 0; height: 26px; padding: 0 10px; pointer-events: auto; display: none; align-items: center; gap: 5px; border: 0;
        border-top-right-radius: 8px; background: #2c2c2c; color: #e8e6e3; font: inherit; font-size: 12px; cursor: pointer; box-shadow: 0 -2px 8px rgba(0,0,0,.2); }
      .box { position: fixed; pointer-events: none; border: 2px solid #0d99ff; background: rgba(13,153,255,.08); border-radius: 4px; display: none; }
      .tip { position: fixed; pointer-events: none; padding: 3px 6px; border-radius: 4px; background: #0d99ff; color: #fff; font-size: 11px; display: none; white-space: nowrap; }
      .hint { position: fixed; left: 50%; top: 14px; transform: translateX(-50%); padding: 6px 12px; border-radius: 8px; background: #2c2c2c;
        border: 1px solid rgba(255,255,255,.12); display: none; }
      .card { position: fixed; width: 300px; pointer-events: auto; padding: 12px; border-radius: 10px; background: #2c2c2c;
        border: 1px solid rgba(255,255,255,.12); box-shadow: 0 8px 24px rgba(0,0,0,.35); display: none; }
      .card .on-what { font-size: 11px; color: rgba(232,230,227,.55); margin-bottom: 6px; }
      textarea { width: 100%; min-height: 64px; resize: none; padding: 8px; border-radius: 6px; border: 1px solid rgba(255,255,255,.12);
        background: #1e1e1e; color: inherit; font: inherit; outline: none; }
      textarea:focus { border-color: #0d99ff; }
      .row { display: flex; justify-content: flex-end; gap: 6px; margin-top: 8px; }
      button.b { font: inherit; font-size: 12px; padding: 5px 10px; border-radius: 6px; border: 0; cursor: pointer; background: transparent; color: rgba(232,230,227,.7); }
      button.b:hover { background: rgba(255,255,255,.08); color: #e8e6e3; }
      button.send { background: #0d99ff; color: #fff; }
      button.send:hover { background: #2aa5ff; }
      button.send:disabled { opacity: .4; cursor: default; }
      .save { position: fixed; right: 16px; bottom: 60px; pointer-events: auto; font: inherit; font-size: 12px; padding: 5px 10px; border-radius: 999px;
        border: 1px solid rgba(255,255,255,.12); background: #2c2c2c; color: rgba(232,230,227,.8); cursor: pointer; display: none; }
      .save:hover { color: #e8e6e3; background: #383838; }
      .h { position: fixed; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: #fff; border: 2.5px solid #0d99ff;
        box-shadow: 0 1px 3px rgba(0,0,0,.3); pointer-events: auto; display: none; }
      .h.tl, .h.br { cursor: nwse-resize; } .h.tr, .h.bl { cursor: nesw-resize; }
      .box.edit { pointer-events: auto; cursor: move; }
      .steps { display: flex; gap: 4px; margin: 0 0 8px; }
      .steps button { flex: 1; display: flex; align-items: center; justify-content: center; gap: 5px; font: inherit; font-size: 12px; padding: 6px 8px;
        border-radius: 6px; border: 1px solid rgba(255,255,255,.12); background: transparent; color: rgba(232,230,227,.8); cursor: pointer; }
      .steps button:hover:not(:disabled) { background: rgba(255,255,255,.08); color: #e8e6e3; }
      .steps button:disabled { opacity: .35; cursor: default; }
      .steps svg { width: 14px; height: 14px; }
      .card .on-what { font-size: 12px; color: #e8e6e3; margin-bottom: 8px; line-height: 1.35; }
      .rec-dot { display: none; width: 8px; height: 8px; border-radius: 4px; background: #f43f5e; animation: gwpulse 1.4s ease-in-out infinite; }
      @keyframes gwpulse { 50% { opacity: .35; } }
      .pill-test { display: none; align-items: center; gap: 5px; margin: -8px -12px -8px 2px; padding: 8px 12px 8px 9px; border-left: 1px solid rgba(255,255,255,.18); border-radius: 0 999px 999px 0; }
      .pill-test:hover { background: rgba(255,255,255,.08); }
      .pill.on .pill-test { border-left-color: rgba(255,255,255,.4); }
      .bar button.bar-test { display: none; }
      .panel { position: fixed; width: 340px; max-height: min(70vh, 560px); overflow: auto; pointer-events: auto; padding: 12px; border-radius: 10px; background: #2c2c2c;
        border: 1px solid rgba(255,255,255,.12); box-shadow: 0 8px 24px rgba(0,0,0,.35); display: none; }
      .panel h3, .tcard h3 { margin: 0; font-size: 13px; font-weight: 600; }
      .panel .head, .tcard .head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
      .panel .head h3, .tcard .head h3 { flex: 1; }
      .x { font: inherit; border: 0; background: transparent; color: rgba(232,230,227,.5); cursor: pointer; border-radius: 6px; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; }
      .x:hover { background: rgba(255,255,255,.08); color: #e8e6e3; }
      .x svg { width: 14px; height: 14px; }
      .item { padding: 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,.08); margin-top: 6px; display: flex; gap: 8px; align-items: flex-start; }
      .item .t { flex: 1; min-width: 0; }
      .item .t b { display: block; font-weight: 500; }
      .item .t span { display: block; font-size: 11px; color: rgba(232,230,227,.5); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .muted { font-size: 12px; color: rgba(232,230,227,.55); }
      .tcard { position: fixed; right: 16px; top: 16px; width: 340px; max-height: calc(100vh - 32px); overflow: auto; pointer-events: auto; padding: 0 12px 12px; border-radius: 10px;
        background: #2c2c2c; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 8px 24px rgba(0,0,0,.35); display: none; }
      .tcard .grab { display: flex; justify-content: center; padding: 6px 0 4px; cursor: grab; touch-action: none; }
      .tcard .grab i { width: 36px; height: 4px; border-radius: 2px; background: rgba(255,255,255,.25); }
      .tcard .label { font-size: 11px; font-weight: 600; color: rgba(232,230,227,.5); margin: 10px 0 3px; text-transform: uppercase; letter-spacing: .04em; }
      .tcard .text { white-space: pre-wrap; font-size: 12.5px; }
      .tcard .quote { border-left: 2px solid rgba(255,255,255,.2); padding-left: 8px; color: rgba(232,230,227,.8); }
      .tcard .row { justify-content: flex-start; margin-top: 12px; }
      .tcard .row .grow { flex: 1; }
      button.ok { background: #14ae5c; color: #fff; }
      button.ok:hover { background: #1bc06a; }
      button.no { border: 1px solid rgba(255,255,255,.15); }
      button.mac { display: flex; align-items: center; gap: 5px; }
      button.mac svg { width: 14px; height: 14px; }
      .mark { position: fixed; pointer-events: none; border: 2px solid #14ae5c; background: rgba(20,174,92,.08); border-radius: 4px; display: none; }
      .tcard textarea { margin-top: 8px; }
      .t-dots { display: flex; gap: 4px; flex-wrap: wrap; margin: 6px 0 8px; }
      .t-dots button { width: 22px; height: 22px; border-radius: 11px; border: 0; font: 600 10.5px/1 inherit; cursor: pointer; background: rgba(255,255,255,.08); color: rgba(232,230,227,.7); }
      .t-dots button.on { outline: 2px solid #0d99ff; outline-offset: 1px; }
      .t-dots button.ok { background: rgba(20,174,92,.25); color: #6ee7a8; }
      .t-dots button.bad { background: rgba(244,63,94,.25); color: #fda4af; }
      .t-dots button.end { width: auto; padding: 0 8px; }
      .t-step { white-space: pre-wrap; font-size: 13px; line-height: 1.45; }
      .t-place { margin-top: 6px; }
      .t-step .chk-note { display: flex; gap: 4px; align-items: center; margin-top: 4px; font-size: 11px; }
      .t-step .chk-icon { display: inline-grid; }
      .t-step .chk-icon svg { width: 14px; height: 14px; }
      .t-place.lost { color: #fbbf24; }
      .steps { list-style: none; margin: 4px 0 0; padding: 0; border: 1px solid rgba(255,255,255,.1); border-radius: 8px; overflow: hidden; }
      .steps li { display: flex; gap: 8px; align-items: flex-start; padding: 7px 8px; font-size: 12.5px; }
      .steps li + li { border-top: 1px solid rgba(255,255,255,.06); }
      .steps li.bad { background: rgba(244,63,94,.08); }
      .steps li.ok .s { color: rgba(232,230,227,.55); }
      .steps .n { flex: none; width: 18px; height: 18px; border-radius: 9px; display: grid; place-items: center; font-size: 10.5px; font-weight: 600; background: rgba(255,255,255,.08); color: rgba(232,230,227,.65); }
      .steps li.ok .n { background: rgba(20,174,92,.25); color: #6ee7a8; }
      .steps li.bad .n { background: rgba(244,63,94,.25); color: #fda4af; }
      .steps .s { flex: 1; min-width: 0; white-space: pre-wrap; }
      .steps .chk-slot { flex: none; width: 20px; height: 20px; display: grid; place-items: center; }
      .steps .chk-icon { display: grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 4px; background: none; cursor: pointer; }
      .steps .chk-icon:hover { background: rgba(255,255,255,.08); }
      .steps .chk-icon svg { width: 14px; height: 14px; }
      .steps .chk-note { display: block; margin-top: 2px; font-size: 11px; }
      .steps .chk-note[hidden] { display: none; }
      .automated { color: #6ee7b7; }
      .agent { color: #7dd3fc; }
      .outdated { color: #fcd34d; }
      .steps .m { flex: none; display: flex; gap: 2px; }
      .steps .m button { padding: 2px 6px; font-size: 11px; border-radius: 5px; background: none; color: rgba(232,230,227,.55); }
      .steps .m button:hover { background: rgba(255,255,255,.08); color: #e8e6e3; }
      .steps .m button.on.w { background: rgba(20,174,92,.25); color: #a7f3c9; }
      .steps .m button.on.f { background: rgba(244,63,94,.25); color: #fecdd3; }
      .t-count { float: right; text-transform: none; letter-spacing: 0; font-weight: 400; }
      .gmenu { position: fixed; width: 260px; pointer-events: auto; padding: 6px; border-radius: 10px; background: #2c2c2c;
        border: 1px solid rgba(255,255,255,.12); box-shadow: 0 8px 24px rgba(0,0,0,.35); display: none; font-size: 12.5px; }
      .gmenu .g-status { display: flex; align-items: center; gap: 7px; padding: 6px 8px 2px; color: #e8e6e3; font-weight: 600; }
      .gmenu .g-dot { width: 7px; height: 7px; border-radius: 50%; background: #3ecf8e; flex: none; }
      .gmenu .g-dot.wait { background: #f5b14c; } .gmenu .g-dot.off { background: #888; }
      .gmenu .g-lines { padding: 0 8px 6px 22px; color: rgba(232,230,227,.6); font-size: 12px; }
      .gmenu .g-lines div + div { margin-top: 2px; }
      .gmenu hr { border: 0; border-top: 1px solid rgba(255,255,255,.1); margin: 4px 0; }
      .gmenu button { display: flex; width: 100%; align-items: center; gap: 8px; text-align: left; font: inherit; padding: 6px 8px; border: 0; border-radius: 6px;
        background: transparent; color: rgba(232,230,227,.85); cursor: pointer; }
      .gmenu button:hover, .gmenu button:focus-visible { background: rgba(255,255,255,.08); color: #e8e6e3; outline: none; }
      .gmenu button .tick { margin-left: auto; color: #0d99ff; }
      .gmenu button:disabled { color: rgba(232,230,227,.45); cursor: default; background: transparent; }
      .gmenu button.danger { color: #ff8a80; }
      .gmenu .g-hint { padding: 4px 8px 2px; color: rgba(232,230,227,.4); font-size: 11px; }
      .gmenu .g-card { margin: 2px 0 4px; border-radius: 8px; background: rgba(255,255,255,.05); font-size: 12px; line-height: 1.4; color: rgba(232,230,227,.75); }
      .gmenu .g-card-top { display: block; padding: 8px; }
      .gmenu .g-card-text { display: block; min-width: 0; }
      .gmenu .g-card-text > span { display: block; }
      .gmenu .g-cap { color: rgba(232,230,227,.55); font-size: 11px; }
      .gmenu .g-title { color: #e8e6e3; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .gmenu .g-purpose { color: #e8e6e3; margin-top: 2px; }
      .gmenu .g-purpose.cut { display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; }
      .gmenu .g-purpose.none { color: rgba(232,230,227,.55); }
      .gmenu button.g-who-row { display: flex; align-items: center; gap: 6px; width: 100%; padding: 7px 8px; border-top: 1px solid rgba(255,255,255,.08);
        border-radius: 0 0 8px 8px; background: transparent; color: #e8e6e3; text-align: left; font: inherit; line-height: inherit; }
      .gmenu .g-card.open button.g-who-row { border-radius: 0; }
      .gmenu button.g-who-row:hover, .gmenu button.g-who-row:focus-visible { background: rgba(255,255,255,.08); color: #e8e6e3; }
      .gmenu .g-who-label { flex: none; }
      .gmenu .g-names { flex: 1; min-width: 0; text-align: right; color: rgba(232,230,227,.6); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .gmenu .g-card.open .g-names { visibility: hidden; }
      .gmenu .g-chev { flex: none; width: 14px; height: 14px; color: rgba(232,230,227,.6); transition: transform .12s; }
      .gmenu .g-card.open .g-chev { transform: rotate(180deg); }
      .gmenu .g-more { max-height: 40vh; overflow-y: auto; padding: 2px 8px 8px; }
      .gmenu .g-who + .g-who { margin-top: 10px; }
      .gmenu .g-who h3 { margin: 0; font-size: 12px; color: #e8e6e3; font-weight: 600; }
      .gmenu .g-who .g-sum { color: rgba(232,230,227,.6); }
      .gmenu .g-who .g-jobs { margin-top: 4px; color: rgba(232,230,227,.55); font-size: 11px; }
      .gmenu .g-who ul { margin: 1px 0 0; padding-left: 16px; color: #e8e6e3; }
      .gmenu .g-who li + li { margin-top: 1px; }
      @media (prefers-reduced-motion: reduce) { .gmenu .g-chev { transition: none; } }
      .jcard { position: fixed; right: 16px; bottom: 64px; width: 300px; pointer-events: auto; padding: 12px; border-radius: 10px; background: #2c2c2c;
        border: 1px solid rgba(255,255,255,.12); box-shadow: 0 8px 24px rgba(0,0,0,.35); display: none; }
      .jcard p { margin: 0 0 8px; }
      .jcard .digits { font-size: 22px; font-weight: 600; letter-spacing: .15em; margin: 4px 0 8px; }
      .jcard .err { color: #ff8a80; font-size: 12px; margin-top: 6px; display: none; }
      .toast { position: fixed; right: 16px; bottom: 64px; padding: 6px 12px; border-radius: 8px; background: #2c2c2c; border: 1px solid rgba(255,255,255,.12); display: none; }
      /* Comments here (n_ycyesy): pins on the page, the strip, the card and the list. The outline has a thin light edge, so it shows on dark pages too. */
      .hbox { position: fixed; pointer-events: none; border: 2px solid #0d99ff; border-radius: 4px; background: rgba(13,153,255,.06);
        box-shadow: 0 0 0 1px rgba(255,255,255,.9), inset 0 0 0 1px rgba(255,255,255,.9); display: none; }
      .hbox.dashed { border-style: dashed; }
      .pin { position: fixed; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; border: 1.5px solid #fff; background: #0d99ff; color: #fff;
        font: 600 11px/1 Inter, system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; gap: 3px; cursor: pointer;
        pointer-events: auto; box-shadow: 0 1px 4px rgba(0,0,0,.35); }
      .pin:hover, .pin:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
      .pin.proposed::after { content: ''; position: absolute; right: -3px; top: -3px; width: 8px; height: 8px; border-radius: 50%; background: #f5b14c; border: 1.5px solid #fff; }
      .pin.ready { background: #14ae5c; }
      .pin.ready svg { width: 12px; height: 12px; }
      .pin.dashed::before { content: ''; position: absolute; inset: -6px; border-radius: 999px; border: 2px dashed #0d99ff; box-shadow: 0 0 0 1px rgba(255,255,255,.9), inset 0 0 0 1px rgba(255,255,255,.9); pointer-events: none; }
      .pin.fixed { opacity: .5; }
      .pin .more { font-size: 9.5px; font-weight: 600; padding: 1px 3px; border-radius: 6px; background: rgba(0,0,0,.25); }
      .pin.on { outline: 2px solid #fff; outline-offset: 1px; }
      .hchip { position: fixed; left: 50%; transform: translateX(-50%); pointer-events: auto; font: inherit; font-size: 12px; padding: 5px 12px; border-radius: 999px;
        border: 1px solid rgba(255,255,255,.14); background: #2c2c2c; color: #e8e6e3; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,.25); display: none; }
      .hchip:hover { background: #383838; }
      .hchip.up { top: 12px; }
      .hstrip { display: none; align-items: center; gap: 6px; pointer-events: auto; font-size: 12px; color: #e8e6e3; }
      .hstrip.float { position: fixed; left: 50%; bottom: 16px; transform: translateX(-50%); padding: 4px 4px 4px 12px; border-radius: 999px; background: #2c2c2c;
        border: 1px solid rgba(255,255,255,.12); box-shadow: 0 4px 14px rgba(0,0,0,.25); white-space: nowrap; }
      .hstrip .h-sum { color: rgba(232,230,227,.85); }
      .hstrip button { font: inherit; font-size: 12px; height: 26px; padding: 0 10px; border-radius: 999px; border: 0; cursor: pointer; background: rgba(255,255,255,.08); color: #e8e6e3; }
      .hstrip button:hover { background: rgba(255,255,255,.14); }
      .hstrip button.h-done { background: #0d99ff; color: #fff; }
      .bar .hstrip button { border-radius: 6px; }
      .bar button.bar-here { display: none; }
      .hcard { position: fixed; right: 16px; top: 16px; width: 340px; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px); overflow: auto; pointer-events: auto;
        padding: 0 12px 12px; border-radius: 10px; background: #2c2c2c; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 8px 24px rgba(0,0,0,.35); display: none; }
      .hcard .grab { display: flex; justify-content: center; padding: 6px 0 4px; cursor: grab; touch-action: none; }
      .hcard .grab i { width: 36px; height: 4px; border-radius: 2px; background: rgba(255,255,255,.25); }
      .hcard .head { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
      .hcard .h-of { flex: 1; font-size: 11px; font-weight: 600; color: rgba(232,230,227,.55); }
      .hcard .h-on { font-weight: 600; margin-bottom: 6px; overflow-wrap: anywhere; }
      .hcard .h-words { white-space: pre-wrap; overflow-wrap: anywhere; border-left: 2px solid rgba(255,255,255,.2); padding-left: 8px; color: rgba(232,230,227,.9); }
      .hcard .h-meta { margin-top: 6px; font-size: 12px; color: rgba(232,230,227,.6); }
      .hcard .h-sus { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 4px; background: rgba(245,177,76,.2); color: #fcd34d; font-size: 11px; }
      .hcard .h-lines div { margin-top: 6px; font-size: 12px; color: #fcd34d; }
      .hcard figure { margin: 10px 0 0; }
      .hcard figure img, .hlist img { display: block; max-width: 100%; max-height: 140px; border-radius: 6px; border: 1px solid rgba(255,255,255,.12); cursor: zoom-in; background: #1e1e1e; }
      .hcard figcaption { font-size: 11px; color: rgba(232,230,227,.5); margin-top: 3px; }
      .hcard .label { font-size: 11px; font-weight: 600; color: rgba(232,230,227,.5); margin: 10px 0 3px; text-transform: uppercase; letter-spacing: .04em; }
      .hcard .h-fix { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12.5px; }
      .hcard .row { justify-content: flex-start; flex-wrap: wrap; align-items: center; margin-top: 12px; }
      .hcard .row .grow { flex: 1; }
      .hlist { position: fixed; width: 360px; max-width: calc(100vw - 16px); max-height: min(70vh, 600px); overflow: auto; pointer-events: auto; padding: 12px; border-radius: 10px;
        background: #2c2c2c; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 8px 24px rgba(0,0,0,.35); display: none; }
      .hlist .head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
      .hlist .head h3 { flex: 1; margin: 0; font-size: 13px; font-weight: 600; }
      .hlist h4 { margin: 12px 0 4px; font-size: 11px; font-weight: 600; color: rgba(232,230,227,.5); text-transform: uppercase; letter-spacing: .04em; }
      .hlist .h-row { display: flex; gap: 8px; align-items: flex-start; width: 100%; text-align: left; font: inherit; color: inherit; padding: 6px; border: 0; border-radius: 6px;
        background: transparent; cursor: pointer; }
      .hlist .h-row:hover, .hlist .h-row:focus-visible { background: rgba(255,255,255,.07); outline: none; }
      .hlist .h-n { flex: none; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; background: #0d99ff; color: #fff; font-size: 10.5px; font-weight: 600;
        display: grid; place-items: center; }
      .hlist .h-t { flex: 1; min-width: 0; }
      .hlist .h-t b { display: block; font-weight: 500; overflow-wrap: anywhere; }
      .hlist .h-t span { display: block; font-size: 11px; color: rgba(232,230,227,.55); }
      .hlist .h-st { flex: none; font-size: 11px; color: rgba(232,230,227,.6); }
      .hlist .h-row.fixed { opacity: .6; }
      .hlist .h-pic { flex: none; width: 64px; }
      .hlist .h-pic img { max-height: 48px; }
      .hlist .h-page { display: flex; align-items: center; gap: 8px; padding: 4px 6px; }
      .hlist .h-page span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .hlist .h-warn { margin: 4px 0; font-size: 12px; color: #fcd34d; }
      .hlist .h-fixed { display: flex; align-items: center; gap: 6px; margin-top: 12px; font-size: 12px; color: rgba(232,230,227,.75); cursor: pointer; }
      .hbig { position: fixed; inset: 0; background: rgba(0,0,0,.8); display: none; align-items: center; justify-content: center; pointer-events: auto; cursor: zoom-out; }
      .hbig img { max-width: 92vw; max-height: 88vh; border-radius: 6px; }
      @media (max-width: 420px) { .hcard .row button { flex: 1 1 auto; } }
    </style>
    <div class="box"></div><div class="tip"></div>
    <div class="h tl"></div><div class="h tr"></div><div class="h bl"></div><div class="h br"></div>
    <div class="hint">Click what you want to comment on. Esc to stop.</div>
    <div class="card">
      <div class="on-what"></div>
      <div class="steps">
        <button class="smaller" title="Smaller: the part inside it ( ${ALT} ↓ )"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 9V4.5M9 9H4.5M9 9 3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5 5.25 5.25" /></svg>Smaller</button>
        <button class="bigger" title="Bigger: what it sits in ( ${ALT} ↑ )"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" /></svg>Bigger</button>
      </div>
      <textarea placeholder="What should change? Enter sends"></textarea>
      <div class="row"><button class="b cancel">Cancel</button><button class="b send">Send to grndwrk</button></div>
    </div>
    <div class="toast"></div>
    <div class="gmenu" role="menu" aria-label="grndwrk"></div>
    <div class="jcard" role="dialog" aria-label="Join the team's comments">
      <div class="j-ask">
        <p>Comments from this site go to your team's grndwrk. Paste the invite you were sent, once, in this browser.</p>
        <textarea class="j-link" placeholder="grndwrk:invite/…" rows="2"></textarea>
        <div class="err j-err"></div>
        <div class="row"><button class="b j-cancel">Not now</button><button class="b send j-go">Join</button></div>
      </div>
      <div class="j-wait" style="display:none">
        <p>Tell whoever invited you these digits. They allow this browser in grndwrk's map.</p>
        <div class="digits j-digits"></div>
        <p class="j-state" style="color: rgba(232,230,227,.6); font-size: 12px">Your comments wait here until then.</p>
        <div class="row"><button class="b j-leave">Leave</button><button class="b send j-ok">Close</button></div>
      </div>
    </div>
    <button class="save" title="Save the waiting comments as a file to send to whoever runs grndwrk">Save as file</button>
    <div class="dock-target"></div>
    <div class="bar">
      <span class="name"><span class="dot"></span>grndwrk</span>
      <button class="go" title="Comment on this page (${ALT}+C)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" /></svg><span class="bar-label">Comment</span></button>
      <button class="bar-test" title="Fixes ready to test on this site"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.75 3.104v5.714a2.25 2.25 0 0 1-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 0 1 4.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0 1 12 15a9.065 9.065 0 0 0-6.23-.693L5 14.5m14.8.8 1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0 1 12 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5" /></svg><span class="bar-count"></span></button>
      <button class="bar-here" title="Comments on this page, shown where they were made (${ALT}+Shift+C)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /><path d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" /></svg><span class="bar-here-label"></span></button>
      <button class="bar-save" title="Save the waiting comments as a file to send to whoever runs grndwrk" style="display:none">Save as file</button>
      <span class="grow"></span>
      <button class="bar-more" title="More: where comments go, waiting ones, where the button sits (or right-click)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" /></svg></button>
      <button class="float" title="Float the button over the page instead"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" /></svg>Float</button>
      <button class="fold" title="Fold into a small tab"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m19.5 8.25-7.5 7.5-7.5-7.5" /></svg></button>
    </div>
    <button class="tab" title="grndwrk: open the bar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" /></svg>grndwrk</button>
    <button class="pill" title="Comment on this page (${ALT}+C). Drag to move it; drop it on the bottom edge for a bar. Hold it down, or right-click, for more."><span class="rec-dot" title="A meeting is recording on this Mac"></span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" /></svg>
      <span>Comment</span>
      <span class="pill-test" title="Fixes ready to test on this site"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.75 3.104v5.714a2.25 2.25 0 0 1-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 0 1 4.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0 1 12 15a9.065 9.065 0 0 0-6.23-.693L5 14.5m14.8.8 1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0 1 12 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5" /></svg><span class="pill-count"></span></span>
    </button>
    <div class="mark"></div>
    <div class="panel">
      <div class="head"><h3>Ready to test</h3><button class="x panel-close" title="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18 18 6M6 6l12 12" /></svg></button></div>
      <div class="muted">Everything your agent built that waits for you to test. Test one: it takes you through the steps, one at a time.</div>
      <div class="items"></div>
    </div>
    <div class="tcard" role="dialog" aria-label="Test a fix">
      <div class="grab" title="Drag to move"><i></i></div>
      <div class="head"><h3 class="t-title"></h3><button class="x t-close" title="Close, test later"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18 18 6M6 6l12 12" /></svg></button></div>
      <div class="label">You wrote</div><div class="text quote t-said"></div>
      <div class="label">What changed</div><div class="text t-fix"></div>
      <div class="t-test-wrap"><div class="label">To test <span class="t-count"></span></div><div class="text t-test"></div><ol class="steps t-steps"></ol>
        <div class="t-one" style="display:none">
          <div class="t-dots"></div>
          <div class="t-step"></div>
          <div class="t-place muted"></div>
          <textarea class="t-step-note" style="display:none" placeholder="What is wrong in this step?"></textarea>
          <label class="t-step-pic muted" style="display:none"><input type="checkbox" checked> Add a picture of the page</label>
          <div class="row t-step-row"><button class="b t-skip" title="Leave this step unmarked">Skip</button><span class="grow"></span><button class="b no t-sno">No</button><button class="b ok t-sok">Works</button></div>
        </div>
        <div class="t-end text" style="display:none"></div>
      </div>
      <div class="t-reject" style="display:none"><textarea class="t-note" placeholder="What is still wrong?"></textarea></div>
      <div class="row">
        <button class="b mac t-show" title="Show this comment in grndwrk's map"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17.25v1.007a3 3 0 0 1-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0 1 15 18.257V17.25m6-12V15a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 15V5.25m18 0A2.25 2.25 0 0 0 18.75 3H5.25A2.25 2.25 0 0 0 3 5.25m18 0V12a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 12V5.25" /></svg>Map</button>
        <span class="grow"></span>
        <button class="b t-back" style="display:none" title="Back, without rejecting">Back</button>
        <button class="b no t-no">Reject</button>
        <button class="b ok t-ok">Approve</button>
      </div>
    </div>
    <div class="hbox"></div>
    <div class="pins" role="group" aria-label="Comments on this page"></div>
    <button class="hchip up" type="button"></button><button class="hchip down" type="button"></button>
    <div class="hstrip float" role="group"><span class="h-sum" aria-live="polite"></span><button class="h-list" type="button">List</button><button class="h-done" type="button">Done</button></div>
    <div class="hcard" role="dialog" aria-label="Comment">
      <div class="grab" title="Drag to move"><i></i></div>
      <div class="head"><span class="h-of"></span><button class="x h-close" title="Close (Esc)" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18 18 6M6 6l12 12" /></svg></button></div>
      <div class="h-on"></div>
      <div class="h-words"></div>
      <div class="h-meta"></div>
      <div class="h-lines"></div>
      <figure class="h-fig" style="display:none"><img class="h-img" alt=""><figcaption class="h-cap"></figcaption></figure>
      <div class="h-fixwrap"><div class="label h-fixlabel"></div><div class="h-fix"></div></div>
      <div class="row">
        <button class="b send h-test" type="button">Test</button>
        <button class="b mac h-map" type="button" title="Show this comment in grndwrk's map"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17.25v1.007a3 3 0 0 1-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0 1 15 18.257V17.25m6-12V15a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 15V5.25m18 0A2.25 2.25 0 0 0 18.75 3H5.25A2.25 2.25 0 0 0 3 5.25m18 0V12a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 12V5.25" /></svg>Map</button>
        <span class="grow"></span>
        <button class="x h-prev" type="button" title="Previous (K)" aria-label="Previous comment"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.75 19.5 8.25 12l7.5-7.5" /></svg></button>
        <button class="x h-next" type="button" title="Next (J)" aria-label="Next comment"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg></button>
      </div>
    </div>
    <div class="hlist" role="dialog" aria-label="Comments here">
      <div class="head"><h3>Comments here</h3><button class="x hl-close" title="Close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18 18 6M6 6l12 12" /></svg></button></div>
      <div class="hl-body"></div>
      <label class="h-fixed"><input type="checkbox" class="hl-fixed"> Show fixed</label>
    </div>
    <div class="hbig" role="dialog" aria-label="As it looked then"><img alt=""></div>`
  const $ = (s) => root.querySelector(s)
  const pill = $('.pill'), box = $('.box'), tip = $('.tip'), hint = $('.hint'), card = $('.card'), field = $('textarea'), toast = $('.toast')
  const sendBtn = $('.send'), saveBtn = $('.save'), pillLabel = $('.pill span')
  // Through the relay or the store the comment goes to the team, not to one Mac's grndwrk.
  if (relay) sendBtn.textContent = store ? 'Send to your team\'s store' : 'Send to your team'
  const bar = $('.bar'), tab = $('.tab'), dockTarget = $('.dock-target'), barGo = $('.bar .go'), barLabel = $('.bar-label'), barSave = $('.bar-save')

  // Where the button sits: floating where it was dragged, as a bar along the
  // bottom edge (the page gets room for it, like Laravel's debug bar), or
  // folded into a tab. Kept per site in this browser.
  const PLACE = 'grndwrk.place'
  // The place and the unsent comments kept before the rename to grndwrk carry over once.
  try {
    for (const k of ['place', 'outbox']) {
      const before = localStorage.getItem('groundwork.' + k)
      if (before !== null && localStorage.getItem('grndwrk.' + k) === null) localStorage.setItem('grndwrk.' + k, before)
      localStorage.removeItem('groundwork.' + k)
    }
  } catch {}
  const isHidden = () => {
    try { return !!sessionStorage.getItem('grndwrk.hidden') } catch { return false }
  }
  let seat = { mode: 'float', x: null, y: null }
  try { seat = { ...seat, ...JSON.parse(localStorage.getItem(PLACE) || '{}') } } catch {}
  const pagePadding = document.documentElement.style.paddingBottom
  function applyPlace() {
    // Hidden in this tab (the menu's Hide): none of the three, and the page keeps its own padding.
    const shown = !isHidden()
    pill.style.display = shown && seat.mode === 'float' ? 'flex' : 'none'
    bar.style.display = shown && seat.mode === 'bar' ? 'flex' : 'none'
    tab.style.display = shown && seat.mode === 'tab' ? 'flex' : 'none'
    document.documentElement.style.paddingBottom = shown && seat.mode === 'bar' ? '36px' : pagePadding
    if (seat.mode === 'float' && seat.x !== null) {
      const x = Math.max(4, Math.min(window.innerWidth - pill.offsetWidth - 4, seat.x))
      const y = Math.max(4, Math.min(window.innerHeight - pill.offsetHeight - 4, seat.y))
      Object.assign(pill.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' })
    }
    try { localStorage.setItem(PLACE, JSON.stringify(seat)) } catch {}
    placeStrip()
  }

  // Dragging the button: a short move is still a click.
  let moved = null
  // Held down without moving: the menu, as a long press on the phone's button.
  let press = 0
  pill.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    const r = pill.getBoundingClientRect()
    moved = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, dragging: false }
    pill.setPointerCapture(e.pointerId)
    clearTimeout(press)
    press = setTimeout(() => {
      if (!moved || moved.dragging || moved.swallow) return
      moved = { swallow: true }
      openMenu()
    }, 550)
  })
  pill.addEventListener('pointermove', (e) => {
    if (!moved || moved.swallow) return
    if (!moved.dragging && Math.hypot(e.clientX - moved.x, e.clientY - moved.y) < 5) return
    clearTimeout(press)
    moved.dragging = true
    pill.classList.add('dragging')
    Object.assign(pill.style, { left: `${e.clientX - moved.dx}px`, top: `${e.clientY - moved.dy}px`, right: 'auto', bottom: 'auto' })
    dockTarget.style.display = e.clientY > window.innerHeight - 40 ? 'block' : 'none'
  })
  pill.addEventListener('pointerup', (e) => {
    clearTimeout(press)
    // The menu opened while it was held: the click that follows does nothing more.
    if (!moved || moved.swallow) return
    const dragged = moved.dragging
    pill.classList.remove('dragging')
    dockTarget.style.display = 'none'
    if (dragged) {
      if (e.clientY > window.innerHeight - 40) seat = { ...seat, mode: 'bar' }
      else seat = { mode: 'float', x: e.clientX - moved.dx, y: e.clientY - moved.dy }
      applyPlace()
    }
    // Swallow the click that follows a drag.
    moved = dragged ? { swallow: true } : null
  })

  // Comments that could not be sent wait in this browser, and go once grndwrk answers.
  const OUTBOX = 'grndwrk.outbox'
  const outbox = {
    read() {
      try { return JSON.parse(localStorage.getItem(OUTBOX) || '[]') } catch { return [] }
    },
    write(list) {
      try { localStorage.setItem(OUTBOX, JSON.stringify(list)) } catch {}
      pillLabel.textContent = list.length ? `Comment · ${list.length}` : 'Comment'
      saveBtn.style.display = list.length && seat.mode === 'float' ? 'block' : 'none'
      if (typeof barLabel !== 'undefined') {
        barLabel.textContent = pillLabel.textContent
        barSave.style.display = list.length ? 'flex' : 'none'
      }
    },
  }
  // Whether the map is asking the person to allow this site.
  let asked = false, tick = 0
  // Pictures too large for the browser's storage, kept while this page is open, by when the comment was written.
  const held = new Map()
  /** 'sent', 'rejected' (do not retry), 'asked' (wait for the person to allow this site), or 'waiting' (try again later). */
  async function post(comment) {
    if (!comment.image && held.has(comment.written)) comment = { ...comment, image: held.get(comment.written) }
    if (relay) {
      const result = await relay.post(comment)
      return result === 'join' ? 'asked' : result
    }
    try {
      const res = await fetch(`${base}/__grndwrk/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(comment) })
      if (res.status === 201) return 'sent'
      // The map asks the person to allow this site first; the comment waits here until then.
      if (res.status === 403 && (await res.json().catch(() => ({}))).ask) return 'asked'
      return res.status === 404 || res.status === 429 || res.status >= 500 ? 'waiting' : 'rejected'
    } catch {
      return 'waiting'
    }
  }
  async function flush() {
    let list = outbox.read()
    while (list.length) {
      const result = await post(list[0])
      asked = result === 'asked'
      if (result === 'waiting' || result === 'asked') break
      list = list.slice(1)
      outbox.write(list)
    }
  }
  outbox.write(outbox.read())
  flush()
  // Every 20 seconds; every 5 while the map is asked to allow this site, so the comment arrives soon after.
  setInterval(() => outbox.read().length && (asked || ++tick % 4 === 0) && flush(), 5000)

  let picking = false
  /** What is picked: the element, and the chain from the clicked element out to the page, to step through. */
  let picked = null
  let chain = []
  let at = 0
  /** An area framed by hand with the handles, in page coordinates, instead of an element. */
  let area = null
  const handles = [...root.querySelectorAll('.h')]

  // Where the button lives: at the end of the page, or inside a modal dialog
  // while one is open (a sheet or slide-over opened with showModal). Such a
  // dialog sits above everything, whatever its z-index, and makes the rest of
  // the page unclickable: the button would be under it, and a click on it
  // would land on the dialog's backdrop and close it. Inside it, the button
  // stays on top and the dialog stays open. It moves back when it closes.
  const container = () => {
    const modal = [...document.querySelectorAll('dialog[open]')].filter((d) => {
      try { return d.matches(':modal') } catch { return false }
    })
    return modal[modal.length - 1] || document.body || document.documentElement
  }
  const mount = () => {
    const where = container()
    if (host.parentNode !== where) where.appendChild(host)
    // Inside a dialog the button is also a popover, on the browser's top layer
    // above the dialog: a dialog that clips or scrolls its content (most
    // sheets) would otherwise cut the comment card off and scroll away from
    // what is being commented on. Being inside it, it stays clickable.
    const onTop = where.tagName === 'DIALOG' && typeof host.showPopover === 'function'
    try {
      if (onTop) {
        if (!host.hasAttribute('popover')) host.setAttribute('popover', 'manual')
        if (!host.matches(':popover-open')) host.showPopover()
      } else if (host.hasAttribute('popover')) {
        if (host.matches(':popover-open')) host.hidePopover()
        host.removeAttribute('popover')
      }
    } catch {}
  }
  if (document.body) mount()
  else document.addEventListener('DOMContentLoaded', mount)
  // A dialog opening or closing, or the page (Livewire, a framework) taking the button out again.
  new MutationObserver(() => mount()).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
  // What happens on the button and its cards stays there: a menu or panel that
  // closes on a click or focus outside it stays open while you comment on it.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchend', 'focusin', 'focusout', 'keydown', 'keyup', 'keypress']) {
    host.addEventListener(type, (e) => e.stopPropagation())
  }

  // What a person would call an element, and what kind it is.
  const ROLES = { a: 'link', button: 'button', img: 'image', select: 'menu', textarea: 'text field', h1: 'heading', h2: 'heading', h3: 'heading', nav: 'navigation', li: 'list item', ul: 'list', ol: 'list', form: 'form', label: 'label', p: 'text', span: 'text', div: 'box', section: 'section', article: 'card', main: 'page', header: 'header', footer: 'footer', aside: 'side panel', table: 'table', tr: 'row', td: 'cell', svg: 'icon' }
  function roleOf(el) {
    const r = el.getAttribute('role')
    if (r) return r
    const tag = el.tagName.toLowerCase()
    if (tag === 'input') return ['button', 'submit', 'checkbox', 'radio'].includes(el.type) ? el.type : 'text field'
    return ROLES[tag] || tag
  }
  function labelOf(el) {
    const by = el.getAttribute('aria-labelledby')
    const labelled = by && document.getElementById(by)?.textContent
    const text = el.getAttribute('aria-label') || labelled || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder') || el.innerText || buttonValue(el) || ''
    return String(text).replace(/\s+/g, ' ').trim().slice(0, 80)
  }
  /** What a field holds is never sent, only what a button input says on it (a typed card number or password stays in the page; the picture leaves fields empty too). */
  function buttonValue(el) {
    return el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type) ? el.value : ''
  }
  function idOf(el) {
    return el.getAttribute('data-testid') || el.getAttribute('data-test') || el.id || ''
  }
  /** The nearest named component, for React and Vue. */
  function componentOf(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const fiberKey = Object.keys(n).find((k) => k.startsWith('__reactFiber$'))
      if (fiberKey) {
        for (let f = n[fiberKey]; f; f = f.return) {
          const t = f.type
          const name = t && typeof t !== 'string' && (t.displayName || t.name)
          if (name && /^[A-Z]/.test(name)) return name
        }
      }
      const vue = n.__vueParentComponent
      if (vue) {
        const t = vue.type
        const name = t && (t.name || t.__name)
        if (name) return name
      }
    }
    return ''
  }
  function selectorOf(el) {
    const parts = []
    for (let n = el; n && n.nodeType === 1 && parts.length < 4; n = n.parentElement) {
      if (n.id) {
        parts.unshift(`#${CSS.escape(n.id)}`)
        break
      }
      let part = n.tagName.toLowerCase()
      const cls = [...n.classList].filter((c) => !/^(css|sc|jsx|svelte)-/.test(c)).slice(0, 2)
      if (cls.length) part += '.' + cls.map((c) => CSS.escape(c)).join('.')
      const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : []
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(n) + 1})`
      parts.unshift(part)
    }
    return parts.join(' > ')
  }
  // Prefer the element a person means: a button over the icon inside it.
  function meaningful(el) {
    const hit = el.closest('a, button, input, select, textarea, label, [role], img, h1, h2, h3, li, [data-testid]')
    return hit || el
  }

  function place(el) {
    const r = el.getBoundingClientRect()
    Object.assign(box.style, { display: 'block', left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` })
    const name = labelOf(el)
    tip.textContent = roleOf(el) + (name ? ` "${name.slice(0, 40)}"` : '')
    Object.assign(tip.style, { display: 'block', left: `${Math.max(4, r.left)}px`, top: `${r.top > 24 ? r.top - 22 : r.bottom + 4}px` })
  }

  /** Where the selection is now, in the window: the framed area, or the picked element. */
  function selectionRect() {
    if (area) return { left: area.x - scrollX, top: area.y - scrollY, width: area.w, height: area.h }
    const r = picked.getBoundingClientRect()
    return { left: r.left - 2, top: r.top - 2, width: r.width + 4, height: r.height + 4 }
  }
  /** The box and its four handles around the selection, while it is being edited. */
  function showSelection() {
    const r = selectionRect()
    Object.assign(box.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
    box.classList.add('edit')
    tip.style.display = 'none'
    const corners = [[r.left, r.top], [r.left + r.width, r.top], [r.left, r.top + r.height], [r.left + r.width, r.top + r.height]]
    handles.forEach((h, i) => {
      Object.assign(h.style, { display: 'block', left: `${corners[i][0]}px`, top: `${corners[i][1]}px` })
    })
  }
  function hideSelection() {
    box.classList.remove('edit')
    for (const h of handles) h.style.display = 'none'
  }

  /** From the clicked element out to the page, each step a box the eye sees as bigger. */
  function chainFrom(el) {
    const out = []
    let last = null
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const r = n.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) continue
      if (n === document.body) break
      const key = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`
      // The same box twice (a wrapper exactly around its child): keep the outer one, it says more.
      if (key === last) out[out.length - 1] = n
      else out.push(n)
      last = key
    }
    return out.length ? out : [el]
  }

  /** What an area framed by hand holds: the texts inside it, top to bottom. */
  function textsIn(rect) {
    const found = []
    const all = document.body.querySelectorAll('*')
    for (let i = 0; i < all.length && i < 5000; i++) {
      const n = all[i]
      if (n === host || n.children.length > 0 && [...n.childNodes].every((c) => c.nodeType !== 3 || !c.textContent.trim())) continue
      const t = (n.getAttribute('aria-label') || n.innerText || n.getAttribute('alt') || '').replace(/\s+/g, ' ').trim()
      if (!t) continue
      const r = n.getBoundingClientRect()
      if (r.width && r.left >= rect.left - 2 && r.top >= rect.top - 2 && r.right <= rect.left + rect.width + 2 && r.bottom <= rect.top + rect.height + 2) found.push({ t: t.slice(0, 60), y: r.top, x: r.left })
    }
    found.sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x))
    return [...new Set(found.map((f) => f.t))].slice(0, 4).join(' · ')
  }

  /** The smallest element around a framed area, for the comment's selector and component. */
  function anchorOf(rect) {
    box.style.pointerEvents = 'none'
    let n = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    box.style.pointerEvents = ''
    while (n && n !== document.body) {
      const r = n.getBoundingClientRect()
      if (r.left <= rect.left + 2 && r.top <= rect.top + 2 && r.right >= rect.left + rect.width - 2 && r.bottom >= rect.top + rect.height - 2) break
      n = n.parentElement
    }
    return n || document.body
  }

  /** The line in the card that says what is picked, and whether it can grow or shrink. */
  function describe() {
    if (area) {
      const texts = area.texts
      $('.on-what').textContent = `Your area${texts ? ` "${texts.slice(0, 90)}"` : ''}`
    } else {
      const name = labelOf(picked)
      $('.on-what').textContent = `On the ${roleOf(picked)}${name ? ` "${name.slice(0, 60)}"` : ''}`
    }
    $('.smaller').disabled = !area && at === 0
    $('.bigger').disabled = !area && at >= chain.length - 1
  }

  /** Smaller or bigger: along the chain. From a framed area, back to the elements. */
  function step(by) {
    if (!picked) return
    if (area) area = null
    else at = Math.max(0, Math.min(chain.length - 1, at + by))
    picked = chain[at]
    showSelection()
    describe()
  }


  function setPicking(on) {
    picking = on
    pill.classList.toggle('on', on)
    barGo.classList.toggle('on', on)
    hint.style.display = on ? 'block' : 'none'
    // A phone has no Esc and no clicks: say it the way it is used there.
    if (on) hint.textContent = TOUCH ? 'Tap what you want to comment on. Tap Comment again to stop.' : 'Click what you want to comment on. Esc to stop.'
    document.documentElement.style.cursor = on ? 'crosshair' : ''
    if (!on) {
      box.style.display = 'none'
      tip.style.display = 'none'
    }
  }
  function closeCard() {
    card.style.display = 'none'
    box.style.display = 'none'
    tip.style.display = 'none'
    hideSelection()
    picked = null
    area = null
    chain = []
    field.value = ''
  }

  /** The card next to the selection, out of its way. */
  function placeCard() {
    const r = selectionRect()
    const h = card.offsetHeight || 210
    const left = Math.min(window.innerWidth - 312, Math.max(12, r.left))
    const below = r.top + r.height + h + 16 < window.innerHeight
    const above = r.top - h - 16 > 0
    const top = below ? r.top + r.height + 8 : above ? r.top - h - 8 : Math.max(12, window.innerHeight - h - 12)
    Object.assign(card.style, { left: `${left}px`, top: `${top}px` })
  }

  function openCard(clicked) {
    setPicking(false)
    chain = chainFrom(clicked)
    const meant = meaningful(clicked)
    at = Math.max(0, chain.findIndex((n) => n === meant || n.contains(meant)))
    picked = chain[at]
    area = null
    card.style.display = 'block'
    describe()
    showSelection()
    placeCard()
    field.focus()
  }

  // Framing by hand: a corner resizes the box, the inside moves it.
  let drag = null
  handles.forEach((h, i) => {
    h.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      drag = { corner: i, start: selectionRect(), x: e.clientX, y: e.clientY }
    })
  })
  box.addEventListener('pointerdown', (e) => {
    if (!picked) return
    e.preventDefault()
    drag = { corner: -1, start: selectionRect(), x: e.clientX, y: e.clientY }
  })
  // Capture: the button's own events stop at it (above), and a drag goes on over the box and handles.
  window.addEventListener('pointermove', (e) => {
    if (!drag) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    let { left, top, width, height } = drag.start
    let right = left + width, bottom = top + height
    if (drag.corner === -1) {
      left += dx; right += dx; top += dy; bottom += dy
    } else {
      if (drag.corner % 2 === 0) left = Math.min(left + dx, right - 16)
      else right = Math.max(right + dx, left + 16)
      if (drag.corner < 2) top = Math.min(top + dy, bottom - 16)
      else bottom = Math.max(bottom + dy, top + 16)
    }
    area = { x: left + scrollX, y: top + scrollY, w: right - left, h: bottom - top, texts: area?.texts ?? '' }
    showSelection()
  }, true)
  window.addEventListener('pointerup', () => {
    if (!drag) return
    drag = null
    // What the area holds, read once the mouse lets go.
    if (area) area.texts = textsIn(selectionRect())
    describe()
    placeCard()
    field.focus()
  }, true)

  /** The drawing library, loaded from grndwrk the first time a picture is taken. */
  let shotLib = null
  function loadShotLib() {
    if (window.__grndwrkShot) return Promise.resolve(window.__grndwrkShot)
    if (!shotLib) {
      shotLib = new Promise((resolve, reject) => {
        const tag = document.createElement('script')
        tag.src = relay ? relay.shotUrl : `${base}/__grndwrk/screenshot.js`
        tag.onload = () => (window.__grndwrkShot ? resolve(window.__grndwrkShot) : reject(new Error('not loaded')))
        tag.onerror = reject
        document.head.appendChild(tag)
      })
      shotLib.catch(() => (shotLib = null))
    }
    return shotLib
  }

  /**
   * A picture of the spot: the page around the selection, with some margin,
   * drawn from the page itself (not a screenshot, so a font or an image from
   * another site can be missing). Without the box, the card or the button.
   * Null when it cannot be drawn: the comment goes without it.
   */
  /**
   * The page's fonts for the drawing. The library reads @font-face from the
   * page's own stylesheets only; a stylesheet from another server (Google
   * Fonts, Bunny, a CDN) cannot be read that way, so its fonts were missing
   * and the picture fell back to another font, with text overlapping. Such a
   * stylesheet is fetched here (it is public, and sent to anyone), and only
   * the faces the drawn part uses are kept. Null: nothing came from another
   * server, and the library does it as before.
   */
  async function fontCss(around) {
    const used = new Set()
    const els = [around, ...around.querySelectorAll('*')].slice(0, 3000)
    for (const el of els) for (const f of getComputedStyle(el).fontFamily.split(',')) used.add(f.trim().replace(/^["']|["']$/g, '').toLowerCase())
    const faces = []
    let foreign = false
    const absolute = (css, base) => css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, _q, u) => {
      try { return `url("${new URL(u, base).href}")` } catch { return all }
    })
    const keep = (css, base) => {
      const family = /font-family\s*:\s*(['"]?)([^;'"}]+)\1/i.exec(css)
      if (family && used.has(family[2].trim().toLowerCase())) faces.push(absolute(css, base))
    }
    const walk = async (sheet) => {
      const base = sheet.href || location.href
      let rules = null
      try { rules = sheet.cssRules } catch {}
      if (rules) {
        for (const r of rules) {
          if (r.type === 5) keep(r.cssText, base)
          else if (r.styleSheet) await walk(r.styleSheet)
          else if (r.cssRules) for (const inner of r.cssRules) if (inner.type === 5) keep(inner.cssText, base)
        }
        return
      }
      if (!sheet.href) return
      try {
        const text = await (await fetch(sheet.href, { mode: 'cors', credentials: 'omit' })).text()
        foreign = true
        for (const m of text.matchAll(/@font-face\s*{[^}]*}/g)) keep(m[0], sheet.href)
      } catch {}
    }
    for (const sheet of document.styleSheets) await walk(sheet)
    if (!foreign || !faces.length) return null
    // A drawing cannot load anything itself: each font file goes in as data, the first format of each face, a few MB at most.
    let budget = 6_000_000
    const inline = async (face) => {
      const m = /url\("([^"]+)"\)(\s*format\([^)]*\))?/.exec(face)
      if (!m || m[1].startsWith('data:')) return face
      try {
        const blob = await (await fetch(m[1], { mode: 'cors', credentials: 'omit' })).blob()
        if (blob.size > budget) return null
        budget -= blob.size
        const data = await new Promise((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(r.result)
          r.onerror = reject
          r.readAsDataURL(blob)
        })
        return face.replace(/src\s*:[^;}]*/i, `src: url("${data}")${m[2] || ''}`)
      } catch {
        return null
      }
    }
    const done = (await Promise.all(faces.map(inline))).filter(Boolean)
    return done.length ? done.join('\n') : null
  }

  async function pictureOf(rect) {
    try {
      const lib = await loadShotLib()
      // The page's own fonts, once loaded, so the picture is not drawn in a fallback font.
      if (document.fonts?.ready) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))])
      const margin = 48
      const want = { left: rect.left - margin, top: rect.top - margin, right: rect.left + rect.width + margin, bottom: rect.top + rect.height + margin }
      // The smallest element around the spot and its margin, so the whole page is not drawn.
      let around = area ? anchorOf(rect) : picked
      // Inside an open dialog the drawing stops at the dialog: the page under it is another layer, drawn without it.
      const layer = around?.closest?.('dialog[open]')
      while (around && around !== document.body && around !== layer) {
        const r = around.getBoundingClientRect()
        if (r.left <= want.left && r.top <= want.top && r.right >= want.right && r.bottom >= want.bottom) break
        around = around.parentElement
      }
      around = around || document.body
      const outer = around.getBoundingClientRect()
      const scale = Math.min(2, window.devicePixelRatio || 1)
      // What is inside an element wholly outside the spot is left out: a big
      // page (a calendar of thousands of cells) is otherwise slow to draw. The
      // element itself stays, as an empty box of its own size, so nothing
      // around it moves.
      const outside = (el) => {
        if (!el || el === around) return false
        const r = el.getBoundingClientRect()
        return r.right < want.left || r.left > want.right || r.bottom < want.top || r.top > want.bottom
      }
      const fonts = await Promise.race([fontCss(around).catch(() => null), new Promise((r) => setTimeout(() => r(null), 3000))])
      const drawing = lib.domToCanvas(around, {
        scale,
        ...(fonts ? { font: { cssText: fonts } } : {}),
        timeout: 4000,
        filter: (n) => n !== host && !outside(n.parentElement),
        onCloneEachNode: cleanAttributes,
        // A dialog drawn on its own: where the browser placed it on the screen does not carry over, so it is drawn in place.
        ...(around === layer ? { style: { position: 'static', margin: '0', inset: 'auto', transform: 'none', translate: 'none', maxHeight: 'none' } } : {}),
        // A scrolled list is drawn as scrolled, not from its top.
        features: { restoreScrollPosition: true },
      })
      // A page too big to draw in time sends its comment without a picture.
      const canvas = await Promise.race([drawing, new Promise((resolve) => setTimeout(() => resolve(null), 20000))])
      if (!canvas) return null
      // Cut the spot and its margin out of the drawing of the element around it.
      const x = Math.max(0, want.left - outer.left), y = Math.max(0, want.top - outer.top)
      const w = Math.min(outer.width - x, want.right - want.left), h = Math.min(outer.height - y, want.bottom - want.top)
      if (w < 4 || h < 4) return null
      const crop = document.createElement('canvas')
      crop.width = Math.round(w * scale)
      crop.height = Math.round(h * scale)
      const ctx = crop.getContext('2d')
      ctx.drawImage(canvas, x * scale, y * scale, w * scale, h * scale, 0, 0, crop.width, crop.height)
      // Nothing drawn at all: no picture, rather than a black one.
      if (blank(ctx, crop.width, crop.height)) return null
      // A JPEG has no transparency: what the page leaves see-through gets the page's own background, not black.
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = pageBackground()
      ctx.fillRect(0, 0, crop.width, crop.height)
      const jpeg = crop.toDataURL('image/jpeg', 0.75)
      return jpeg.length < 6_000_000 ? jpeg : null
    } catch {
      return null
    }
  }

  /**
   * Livewire's `wire:id`, Alpine's `@click`, `:class` and `x-on:click` are
   * fine in HTML but not in the SVG the picture is drawn through, where one
   * of them makes the browser draw nothing. They change nothing visible.
   */
  function cleanAttributes(clone) {
    if (clone.nodeType !== 1) return
    for (const attr of [...clone.attributes]) {
      if (!attr.namespaceURI && !/^[A-Za-z_][\w.-]*$/.test(attr.name)) clone.removeAttribute(attr.name)
    }
    // What a field holds stays in the page, in the picture too: the drawing copies typed values otherwise.
    const tag = clone.tagName
    if ((tag === 'INPUT' && !/^(button|submit|reset|checkbox|radio|image|color|range|hidden)$/i.test(clone.type)) || tag === 'TEXTAREA' || tag === 'SELECT') {
      clone.removeAttribute('value')
      try {
        clone.value = ''
      } catch {}
      if (tag === 'TEXTAREA') clone.textContent = ''
      if (tag === 'SELECT') for (const o of clone.options) o.removeAttribute('selected')
    }
  }

  function blank(ctx, w, h) {
    const data = ctx.getImageData(0, 0, w, h).data
    const step = Math.max(4, Math.floor(data.length / 4 / 20000) * 4)
    for (let i = 3; i < data.length; i += step) if (data[i]) return false
    return true
  }

  function pageBackground() {
    for (const el of [document.body, document.documentElement]) {
      const bg = el && getComputedStyle(el).backgroundColor
      if (bg && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(bg)) return bg
    }
    return '#fff'
  }

  const PLACE_LOGIC = globalThis.__grndwrkPlace
  /** In an open modal dialog (a sheet opened with showModal). */
  function inModal(el) {
    const d = el?.closest?.('dialog')
    try { return !!(d?.open && d.matches(':modal')) } catch { return false }
  }
  const LOOK_SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'OPTION', 'SELECT', 'INPUT', 'GRNDWRK-FEEDBACK'])
  /**
   * The page's visible texts and ids in reading order: what is in view, or the
   * whole page. Each element's own words (never what a field holds), its id and test id.
   */
  function lookTexts(whole) {
    const found = []
    const els = document.body ? document.body.getElementsByTagName('*') : []
    const vw = innerWidth, vh = innerHeight
    for (let i = 0; i < els.length && i < 8000; i++) {
      const n = els[i]
      if (LOOK_SKIP.has(n.tagName)) continue
      let own = ''
      for (const c of n.childNodes) if (c.nodeType === 3) own += `${c.textContent} `
      own = own.trim()
      const ids = [n.id, n.getAttribute('data-testid')].filter(Boolean)
      if (!own && !ids.length) continue
      const r = n.getBoundingClientRect()
      if (!r.width || !r.height) continue
      if (!whole && (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw)) continue
      try { if (n.checkVisibility && !n.checkVisibility({ visibilityProperty: true })) continue } catch {}
      for (const t of own ? [own, ...ids] : ids) found.push({ t, y: r.top, x: r.left })
    }
    found.sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x))
    return found.map((f) => f.t)
  }
  /** The page's look now: up to 40 hashes of what is in view (or up to 400 of the whole page). */
  const lookNow = (whole) => PLACE_LOGIC.lookHashes(lookTexts(whole), whole ? 400 : 40)
  /** The place of a comment: the element's box on the page, the view, the area framed in it, the look. */
  async function whereNow(el, areaRect) {
    const r = el.getBoundingClientRect()
    const out = { box: [r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round), view: [innerWidth, innerHeight], tag: el.tagName.toLowerCase() }
    if (areaRect && r.width > 0 && r.height > 0) {
      out.area = [(areaRect.left - r.left) / r.width, (areaRect.top - r.top) / r.height, areaRect.width / r.width, areaRect.height / r.height].map((x) => Math.round(x * 1000) / 1000)
    }
    const look = await lookNow(false)
    if (look.length) out.look = look
    if (inModal(el)) out.dialog = true
    return out
  }

  async function send() {
    const text = field.value.trim()
    if (!text || !picked) return
    // A framed area is described by what it holds, and placed by the element around it.
    const el = area ? anchorOf(selectionRect()) : picked
    const comment = {
      text,
      platform: 'Web',
      // To the team: a key of its own from the start, so a retry is the same comment.
      ...(relay ? { key: [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('') } : {}),
      screen: location.pathname,
      // Without the query and the hash, which can hold tokens or personal data.
      url: location.origin + location.pathname,
      written: new Date().toISOString(),
      element: area
        ? { label: area.texts, id: idOf(el), role: 'area', component: componentOf(el), selector: selectorOf(el) }
        : { label: labelOf(el), id: idOf(el), role: roleOf(el), component: componentOf(el), selector: selectorOf(el) },
    }
    sendBtn.disabled = true
    // Where on the page, so the comment can be shown there again (n_ycyesy). Never what a field holds.
    try {
      comment.place = await whereNow(el, area ? selectionRect() : null)
    } catch {}
    // Drawn while the selection is still on screen; the box and card are left out of it.
    const picture = await pictureOf(selectionRect())
    if (picture) comment.image = picture
    const result = await post(comment)
    sendBtn.disabled = false
    closeCard()
    if (result === 'sent') {
      flash(relay ? 'Sent to your team' : 'Sent to grndwrk')
      flush()
      loadTests()
    } else if (result === 'waiting' || result === 'asked') {
      // The browser keeps little: a large picture would lose the whole comment. Keep the words for sure.
      const keep = comment.image && comment.image.length > 400_000 ? { ...comment, image: undefined } : comment
      if (keep !== comment) held.set(comment.written, comment.image)
      const list = [...outbox.read(), keep]
      outbox.write(list)
      if (relay && result === 'asked') openJoin()
      flash(store && result === 'asked'
        ? 'Saved. It goes once this browser has a store link that works.'
        : relay && result === 'asked'
        ? 'Saved. It goes once this browser is allowed in grndwrk\'s map.'
        : result === 'asked'
        ? `Allow ${location.host} in grndwrk's map once. The comment goes then.`
        : `Saved. It goes to grndwrk when it is running (${list.length} waiting)`)
      asked = result === 'asked'
    } else {
      flash('grndwrk did not take it')
    }
  }

  /** One file with every waiting comment, for `grndwrk import-feedback <file>`. */
  function saveFile() {
    const list = outbox.read()
    if (!list.length) return
    const blob = new Blob([JSON.stringify({ grndwrk: 'feedback', comments: list }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `grndwrk-feedback-${new Date().toISOString().slice(0, 16).replace(':', '')}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    // Saved to a file: it travels that way now, so it no longer waits here.
    outbox.write([])
    flash('Saved. Send the file to whoever runs grndwrk.')
  }
  function flash(text) {
    toast.textContent = text
    toast.style.display = 'block'
    clearTimeout(flash.t)
    flash.t = setTimeout(() => (toast.style.display = 'none'), 2500)
  }

  const ours = (e) => e.composedPath().includes(host)
  /** A phone or tablet: a finger, no mouse to hover with. */
  const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches
  const OFF = ':disabled, [aria-disabled="true"]'
  /** What is under the pointer. A disabled control often takes no pointer events
   *  (`disabled:pointer-events-none`), so the event lands on what holds it: look inside that for one. */
  function hit(e) {
    const t = e.target
    if (!(t instanceof Element)) return document.body
    let best = null
    for (const el of t.querySelectorAll(OFF)) {
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2 || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) continue
      if (!best || best.contains(el)) best = el
    }
    return best || t
  }
  // While picking, the page underneath gets no clicks: the click picks. A disabled control
  // gets no click, mousedown or mouseup at all, only pointer events, so there pointerup picks.
  // So does a finger: iOS Safari sends no click for a tap on plain text (nothing it counts as
  // clickable), so a tap there picked nothing and the comment card never opened. A finger that
  // moved scrolled the page instead, and picks nothing.
  let pickedUp = 0
  let downAt = null
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    window.addEventListener(
      type,
      (e) => {
        if (type === 'click' && !ours(e) && Date.now() - pickedUp < 600) return (e.preventDefault(), e.stopImmediatePropagation())
        if (!picking || ours(e)) return
        const finger = e.pointerType === 'touch' || e.pointerType === 'pen'
        if (type === 'pointerdown') downAt = { x: e.clientX, y: e.clientY }
        // A finger's pointerdown is left alone, so the page can still scroll under it.
        if (!(finger && type === 'pointerdown')) {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
        if (type === 'click') openCard(meaningful(hit(e)))
        else if (type === 'pointerup' && finger) {
          const still = downAt && Math.abs(e.clientX - downAt.x) < 10 && Math.abs(e.clientY - downAt.y) < 10
          downAt = null
          if (!still) return
          pickedUp = Date.now()
          // What is under the finger, as it was lifted: show it, as the pointer does on hover.
          const el = meaningful(hit(e))
          place(el)
          openCard(el)
        } else if (type === 'pointerup' && e.target instanceof Element && e.target.closest(':disabled')) {
          pickedUp = Date.now()
          openCard(meaningful(hit(e)))
        }
      },
      true,
    )
  }
  // pointermove, not mousemove: browsers send no mouse events over a disabled control.
  window.addEventListener(
    'pointermove',
    (e) => {
      if (picking && !ours(e)) place(meaningful(hit(e)))
    },
    true,
  )
  window.addEventListener(
    'keydown',
    (e) => {
      // Alt+Shift+C is Comments here, below.
      if (e.altKey && !e.shiftKey && (e.key === 'c' || e.key === 'C' || e.code === 'KeyC' || e.keyCode === 67)) {
        e.preventDefault()
        if (isHidden()) showButton()
        closeCard()
        if (relay && !picking) relay.joined().then((yes) => (yes ? setPicking(true) : openJoin()))
        else setPicking(!picking)
      } else if (e.key === 'Escape' && (picking || picked)) {
        e.preventDefault()
        setPicking(false)
        closeCard()
      }
    },
    true,
  )
  window.addEventListener('scroll', () => picked && card.style.display === 'block' && showSelection(), true)
  window.addEventListener('resize', () => picked && card.style.display === 'block' && (showSelection(), placeCard()))
  $('.smaller').addEventListener('click', () => (step(-1), field.focus()))
  $('.bigger').addEventListener('click', () => (step(1), field.focus()))

  pill.addEventListener('click', async (e) => {
    if (moved?.swallow) {
      moved = null
      e.preventDefault()
      return
    }
    if (e.composedPath().includes(pillTest)) return openTests()
    closeCard()
    // Through the relay, a browser that has not joined yet joins first.
    if (relay && !picking && !(await relay.joined())) return openJoin()
    setPicking(!picking)
  })

  // Joining the team's comments with an invite, once per browser, on the staging site.
  const jcard = $('.jcard'), jLink = $('.j-link'), jErr = $('.j-err')
  async function openJoin() {
    if (!relay) return
    const digits = await relay.digits()
    if (store) {
      // A store link, from the team's store: its login, or a link someone sent.
      const had = await relay.hasLink()
      $('.j-ask p').textContent = had
        ? 'The store no longer takes this browser\'s link. Log in to your team\'s store again, and paste the new link here.'
        : 'Comments from this site go to your team\'s store. Paste the store link you got from it, once, in this browser.'
      jLink.placeholder = 'grndwrk:store/…'
    }
    $('.j-ask').style.display = digits ? 'none' : 'block'
    $('.j-wait').style.display = digits ? 'block' : 'none'
    $('.j-digits').textContent = digits
    jErr.style.display = 'none'
    jcard.style.display = 'block'
    if (!digits) jLink.focus()
    else relay.allowed().then((ok) => ($('.j-state').textContent = ok ? 'Allowed: your comments go to your team.' : 'Waiting to be allowed. Your comments wait here until then.'))
  }
  jLink.addEventListener('keydown', (e) => e.stopPropagation())
  $('.j-cancel').addEventListener('click', () => (jcard.style.display = 'none'))
  $('.j-ok').addEventListener('click', () => (jcard.style.display = 'none'))
  $('.j-go').addEventListener('click', async () => {
    try {
      await relay.join(jLink.value)
      jLink.value = ''
      if (store) {
        jcard.style.display = 'none'
        flush()
        loadTests()
        return flash('Joined. Your comments go to your team\'s store.')
      }
      openJoin()
    } catch (err) {
      jErr.textContent = err?.message ? err.message : String(err)
      jErr.style.display = 'block'
    }
  })
  $('.j-leave').addEventListener('click', async () => {
    await relay.leave()
    jcard.style.display = 'none'
    flash(store ? 'This browser left. A store link brings it back.' : 'This browser left. An invite brings it back.')
  })
  $('.cancel').addEventListener('click', closeCard)
  saveBtn.addEventListener('click', saveFile)
  barSave.addEventListener('click', saveFile)
  barGo.addEventListener('click', async () => {
    closeCard()
    if (relay && !picking && !(await relay.joined())) return openJoin()
    setPicking(!picking)
  })
  $('.float').addEventListener('click', () => ((seat = { mode: 'float', x: null, y: null }), applyPlace()))
  $('.fold').addEventListener('click', () => ((seat = { ...seat, mode: 'tab' }), applyPlace()))
  tab.addEventListener('click', () => ((seat = { ...seat, mode: 'bar' }), applyPlace()))
  window.addEventListener('resize', () => seat.mode === 'float' && seat.x !== null && applyPlace())
  applyPlace()
  sendBtn.addEventListener('click', send)
  field.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      step(e.key === 'ArrowUp' ? 1 : -1)
    } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      send()
    } else if (e.key === 'Escape') closeCard()
  })

  // Testing built fixes, as on the phone: the fixes Claude built for comments
  // made on this site, ready to test. Test one: its page opens, the element is
  // marked, and a card shows what changed and the steps, with Approve and
  // Reject. Only for a site the person allowed in the map. Text from the map
  // is only ever set as text, never as markup.
  const pillTest = $('.pill-test'), pillCount = $('.pill-count'), barTest = $('.bar-test'), barCount = $('.bar-count')
  const panel = $('.panel'), items = $('.items'), tcard = $('.tcard'), mark = $('.mark'), note = $('.t-note')
  const TESTING = 'grndwrk.testing'
  let tests = [], current = null, marked = null, siteAllowed = true
  /** Whether grndwrk answers this site: 'on', 'ask' (allow it in the map first) or 'off' (not running); for the menu. */
  let reach = 'off'
  async function loadTests() {
    if (relay) {
      // Through the relay: this browser's own comments made in a browser, built and ready to test.
      const own = await relay.status().catch(() => [])
      tests = own
        .filter((c) => c && c.state === 'ready' && c.web && typeof c.web.path === 'string' && /^\/(?![/\\])/.test(c.web.path))
        .map((c) => ({ id: c.id, key: c.key, round: c.round, title: c.title || '', fix: c.fix || '', test: c.test || '', steps: Array.isArray(c.steps) ? c.steps : [], checks: Array.isArray(c.checks) ? c.checks : [], check_summary: typeof c.check_summary === 'string' ? c.check_summary : '', ...c.web }))
      return showTestCount()
    }
    try {
      const res = await fetch(`${base}/__grndwrk/tests`, { cache: 'no-store' })
      // Not allowed yet: asked again only after a comment goes through.
      siteAllowed = res.status !== 403
      reach = res.ok ? 'on' : res.status === 403 ? 'ask' : 'off'
      tests = res.ok ? (await res.json()).tests || [] : []
    } catch {
      reach = 'off'
      tests = []
    }
    return showTestCount()
  }
  function showTestCount() {
    const n = tests.length
    pillTest.style.display = n ? 'flex' : 'none'
    pillCount.textContent = n
    barTest.style.display = n ? 'flex' : 'none'
    barCount.textContent = `Test · ${n}`
    tab.lastChild.textContent = n ? `grndwrk · ${n} to test` : 'grndwrk'
    if (panel.style.display === 'block') listTests()
    return tests
  }
  function listTests() {
    items.replaceChildren(...tests.map((t) => {
      const row = document.createElement('div')
      row.className = 'item'
      const words = document.createElement('div')
      words.className = 't'
      const b = document.createElement('b')
      b.textContent = t.title
      const where = document.createElement('span')
      where.textContent = t.path || 'Starts where you are'
      words.append(b, where)
      const go = document.createElement('button')
      go.className = 'b send'
      go.textContent = 'Test'
      go.addEventListener('click', () => startTest(t))
      row.append(words, go)
      return row
    }))
    if (!tests.length) {
      const none = document.createElement('div')
      none.className = 'muted'
      none.style.marginTop = '8px'
      none.textContent = 'Nothing to test right now.'
      items.append(none)
    }
  }
  function openTests() {
    if (panel.style.display === 'block') return (panel.style.display = 'none')
    closeCard()
    setPicking(false)
    listTests()
    const r = (seat.mode === 'float' ? pill : bar).getBoundingClientRect()
    Object.assign(panel.style, { display: 'block', left: `${Math.max(8, Math.min(window.innerWidth - 348, r.right - 340))}px`, top: 'auto', bottom: `${Math.max(8, window.innerHeight - r.top + 8)}px` })
    loadTests()
  }
  function startTest(t) {
    panel.style.display = 'none'
    try { sessionStorage.setItem(TESTING, t.id) } catch {}
    // On its own page: go there first; the card opens again when it has loaded.
    // Only ever a page on this site: anything else is not followed.
    // Nothing says where it starts: here, on the page the person is on.
    if (!t.path) return showTest(t)
    let to = null
    try { to = new URL(t.path, location.origin) } catch {}
    if (!to || to.origin !== location.origin || !/^\/(?![/\\])/.test(t.path)) return flash('That fix points outside this site')
    if (location.pathname !== to.pathname) return location.assign(to.pathname)
    showTest(t)
  }
  function showTest(t) {
    current = t
    $('.t-title').textContent = t.title
    $('.t-said').textContent = t.text
    // The words again only when they say more than the title.
    $('.t-said').style.display = $('.t-said').previousElementSibling.style.display = t.text !== t.title ? 'block' : 'none'
    $('.t-fix').textContent = t.fix || 'Your agent did not say.'
    $('.t-test').textContent = t.test
    $('.t-test-wrap').style.display = t.test ? 'block' : 'none'
    const steps = Array.isArray(t.steps) ? t.steps.filter((s) => typeof s === 'string') : []
    // How far the agent checked each step itself: a test that ran, a look, or out of date.
    checks = Array.isArray(t.checks) ? t.checks : []
    $('.t-test').style.display = steps.length ? 'none' : 'block'
    rejecting(false)
    note.value = ''
    tcard.style.display = 'block'
    marked = null
    if (steps.length) return guide(t, steps)
    // A grndwrk that sends no steps: the plain text, and Approve or Reject at once.
    $('.t-one').style.display = $('.t-end').style.display = 'none'
    $('.t-steps').style.display = 'none'
    $('.t-reject').parentElement.querySelector('.row:last-child').style.display = ''
    try { marked = t.selector ? document.querySelector(t.selector) : null } catch {}
    sideAndMark()
  }
  /** The card on the side away from what it marks, so it never covers it. */
  function sideAndMark() {
    if (marked) marked.scrollIntoView({ block: 'center', behavior: 'instant' })
    const r = marked?.getBoundingClientRect()
    const left = r && r.left + r.width / 2 > window.innerWidth / 2
    Object.assign(tcard.style, left ? { left: '16px', right: 'auto', top: '16px' } : { left: 'auto', right: '16px', top: '16px' })
    placeMark()
  }

  // One step at a time (n_exhy0w): the card goes to the step's page, marks what to
  // look at, and asks Works, No (with a note) or Skip. The run is kept in this
  // browser per test and round, so a page change, a reload or closing the card
  // and testing again later carries on where it stopped.
  let run = null
  const RUN = (t) => `grndwrk.run:${t.id}:${t.round || ''}`
  // Pictures of steps marked No, by run and step: in memory, and in the browser while it has room.
  const stepPics = {}
  let prefilled = ''
  function stepPic(t, i) {
    const k = `${RUN(t)}:${i}`
    if (stepPics[k]) return stepPics[k]
    try { return localStorage.getItem(`${RUN(t)}:pic:${i}`) || '' } catch { return '' }
  }
  function saveRun() {
    if (!current || !run) return
    try { localStorage.setItem(RUN(current), JSON.stringify(run)) } catch {}
  }
  function guide(t, steps) {
    run = null
    try { run = JSON.parse(localStorage.getItem(RUN(t)) || 'null') } catch {}
    if (!run || typeof run !== 'object' || !Array.isArray(run.marks)) run = { at: 0, marks: [], notes: [] }
    // Carry on at the first step not marked yet, unless the run stopped on another one.
    if (typeof run.at !== 'number' || run.at < 0 || run.at > steps.length) run.at = Math.max(0, run.marks.findIndex((m, i) => !m && i < steps.length))
    $('.t-steps').style.display = 'none'
    $('.t-one').style.display = 'block'
    showStep(t, steps)
  }
  function placeOf(t, i) {
    const p = Array.isArray(t.places) ? t.places[i] : null
    return p && typeof p === 'object' ? p : null
  }
  function showStep(t, steps) {
    const i = run.at
    const end = i >= steps.length
    const lastRow = tcard.querySelector(':scope > .row')
    $('.t-count').textContent = `${run.marks.filter((m) => m === 'ok').length} of ${steps.length} work`
    // The dots: each step, marked as it went, and the end.
    const dots = $('.t-dots')
    dots.replaceChildren(...steps.map((_, j) => {
      const d = document.createElement('button')
      d.type = 'button'
      d.textContent = run.marks[j] === 'ok' ? '✓' : run.marks[j] === 'bad' ? '✕' : String(j + 1)
      d.className = `${run.marks[j] || ''}${j === i ? ' on' : ''}`
      d.title = `Step ${j + 1}`
      d.addEventListener('click', () => go(t, steps, j))
      return d
    }), (() => {
      const d = document.createElement('button')
      d.type = 'button'
      d.className = `end${end ? ' on' : ''}`
      d.textContent = 'End'
      d.addEventListener('click', () => go(t, steps, steps.length))
      return d
    })())
    $('.t-step').style.display = $('.t-place').style.display = $('.t-step-row').style.display = end ? 'none' : ''
    $('.t-end').style.display = end ? 'block' : 'none'
    lastRow.style.display = end ? '' : 'none'
    $('.t-step-note').style.display = 'none'
    $('.t-step-pic').style.display = 'none'
    marked = null
    if (end) {
      const bad = run.marks.filter((m) => m === 'bad').length
      const ok = run.marks.filter((m) => m === 'ok').length
      const left = steps.length - bad - ok
      $('.t-end').textContent = [bad ? `${bad} of ${steps.length} do not work.` : ok === steps.length ? `All ${steps.length} work.` : `${ok} of ${steps.length} work.`, left ? `Not tried: ${left}.` : ''].filter(Boolean).join(' ')
      // Any No: sending it back comes first, with the notes already written.
      note.value = steps.map((s, j) => (run.marks[j] === 'bad' ? `Step ${j + 1} (${s.length > 60 ? s.slice(0, 57) + '...' : s}): ${run.notes[j] || 'does not work'}` : '')).filter(Boolean).join('\n')
      const works = steps.map((_, j) => j + 1).filter((j) => run.marks[j - 1] === 'ok')
      if (bad && works.length) note.value += `\nSteps that work: ${works.join(', ')}.`
      prefilled = note.value
      rejecting(bad > 0)
      mark.style.display = 'none'
      return
    }
    rejecting(false)
    $('.t-step').textContent = `${i + 1}. ${steps[i]}`
    const c = checks[i]
    if (c && typeof c === 'object' && Object.hasOwn(CHECKED, c.kind)) {
      // How far the agent checked this step itself, with the map's icon for it.
      const said = Object.assign(document.createElement('div'), { className: `muted chk-note ${c.kind}` })
      const icon = Object.assign(document.createElement('span'), { className: `chk-icon ${c.kind}` })
      icon.append(checkIcon(c.kind))
      said.append(icon, ` ${typeof c.note === 'string' && c.note ? `${CHECKED[c.kind]}: ${c.note}` : CHECKED[c.kind]}`)
      $('.t-step').append(said)
    }
    const p = placeOf(t, i) || (i === 0 && t.selector ? { kind: 'here', selector: t.selector } : null)
    const where = $('.t-place')
    where.classList.remove('lost')
    where.textContent = ''
    if (p && p.kind === 'terminal') where.textContent = 'Do this in the terminal.'
    else if (p && p.kind === 'map') where.textContent = 'Do this in grndwrk\'s map.'
    else if (p && p.kind === 'screen') where.textContent = `In the app: ${p.screen}.`
    else if (p && p.kind === 'web' && typeof p.path === 'string' && location.pathname !== p.path) {
      // Another page of this site: go there; the card carries on when it has loaded.
      if (!/^\/(?![/\\])[^\s?#%]*$/.test(p.path) || p.path.includes('..')) where.textContent = 'This step names a page outside this site; it is not followed.'
      else {
        saveRun()
        try { sessionStorage.setItem(TESTING, t.id) } catch {}
        return location.assign(p.path)
      }
    }
    if (p && (p.text || p.id || p.selector)) findAndMark(p, where)
    else sideAndMark()
    saveRun()
  }
  function go(t, steps, j) {
    run.at = Math.max(0, Math.min(steps.length, j))
    showStep(t, steps)
  }
  /** The element a step names: by id or test id, or by its visible words; tried for three seconds while the page draws. */
  function findAndMark(p, where) {
    const started = Date.now()
    const look = () => {
      let el = null
      try {
        if (p.selector) el = document.querySelector(p.selector)
        else if (p.id) el = document.getElementById(p.id) || document.querySelector(`[data-testid="${CSS.escape(p.id)}"]`)
        else if (p.text) {
          const want = p.text.trim().toLowerCase()
          const all = [...document.querySelectorAll('button, a, label, h1, h2, h3, h4, [role], input[type=submit], summary, th, li, p, span, td')]
            .filter((e) => !e.closest('grndwrk-feedback') && e.getClientRects().length)
          const name = (e) => (e.getAttribute('aria-label') || e.value || e.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase()
          const exact = all.filter((e) => name(e) === want)
          const some = exact.length ? exact : all.filter((e) => name(e).includes(want))
          el = some.sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height - b.getBoundingClientRect().width * b.getBoundingClientRect().height)[0] || null
        }
      } catch {}
      if (el) {
        marked = el
        where.textContent = p.text ? `"${p.text}" is marked.` : 'Marked on the page.'
        return sideAndMark()
      }
      if (Date.now() - started < 3000) return setTimeout(look, 250)
      where.classList.add('lost')
      where.textContent = p.text ? `Could not find "${p.text}" here. Look for it yourself.` : 'Could not find it here. Look for it yourself.'
      sideAndMark()
    }
    look()
  }
  function markStep(how) {
    if (!current || !run) return
    const steps = current.steps
    const i = run.at
    if (how === 'bad' && $('.t-step-note').style.display === 'none') {
      // No: say what is wrong first, then No again moves on.
      $('.t-step-note').style.display = 'block'
      $('.t-step-pic').style.display = relay ? 'none' : 'block'
      $('.t-step-note').value = run.notes[i] || ''
      $('.t-sno').textContent = 'Next'
      return $('.t-step-note').focus()
    }
    if (how === 'bad') {
      run.notes[i] = $('.t-step-note').value.trim()
      // A picture of what the step was about (its element, else the page in view), kept with the run until sent.
      if (!relay && $('.t-step-pic input').checked) {
        const t = current
        const rect = marked?.isConnected ? marked.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight }
        pictureOf(rect).then((jpeg) => {
          if (!jpeg) return
          stepPics[`${RUN(t)}:${i}`] = jpeg
          try { localStorage.setItem(`${RUN(t)}:pic:${i}`, jpeg) } catch {}
        }, () => {})
      }
    }
    run.marks[i] = how === 'skip' ? undefined : how
    $('.t-sno').textContent = 'No'
    run.at = i + 1
    showStep(current, steps)
  }
  $('.t-sok').addEventListener('click', () => markStep('ok'))
  $('.t-sno').addEventListener('click', () => markStep('bad'))
  $('.t-skip').addEventListener('click', () => markStep('skip'))
  $('.t-step-note').addEventListener('keydown', (e) => e.stopPropagation())
  let checks = []
  const CHECKED = { automated: 'Tested automatically', agent: 'Checked by your agent', outdated: 'Looks out of date' }
  // The map's icons: a beaker for a test that ran, sparkles for the agent's own look, a clock for out of date.
  const CHECK_ICON = {
    automated: 'M9.75 3.104v5.714a2.25 2.25 0 0 1-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 0 1 4.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0 1 12 15a9.065 9.065 0 0 0-6.23-.693L5 14.5m14.8.8 1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0 1 12 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5',
    agent: 'M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456Z',
    outdated: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  }
  function checkIcon(kind) {
    const NS = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(NS, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '1.8')
    svg.setAttribute('stroke-linecap', 'round')
    svg.setAttribute('stroke-linejoin', 'round')
    const path = document.createElementNS(NS, 'path')
    path.setAttribute('d', CHECK_ICON[kind])
    svg.append(path)
    return svg
  }
  function placeMark() {
    if (!marked?.isConnected || tcard.style.display !== 'block') return (mark.style.display = 'none')
    const r = marked.getBoundingClientRect()
    Object.assign(mark.style, { display: 'block', left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` })
  }
  function closeTest(done) {
    if (done && current) {
      try { localStorage.removeItem(RUN(current)) } catch {}
      for (let j = 0; j < 20; j++) try { localStorage.removeItem(`${RUN(current)}:pic:${j}`) } catch {}
    }
    current = null
    run = null
    tcard.style.display = 'none'
    mark.style.display = 'none'
    try { sessionStorage.removeItem(TESTING) } catch {}
  }
  async function answer(works) {
    if (!current) return
    if (!works && $('.t-reject').style.display === 'none') {
      // First press: ask what is still wrong, then Reject again sends it.
      rejecting(true)
      return note.focus()
    }
    if (relay) {
      const said = await relay.tested(current, works, note.value)
      if (said !== 'sent') return flash(store ? (said === 'asked' || said === 'join' ? 'The store did not take this browser\'s link. Paste a new one.' : 'The store did not take it. Try again.') : said === 'asked' ? 'This browser is not allowed yet.' : 'The relay did not take it. Try again.')
      flash(works ? 'Approved. It is marked fixed once your team\'s grndwrk reads it.' : 'Rejected. It goes back to your agent with your note.')
      tests = tests.filter((t) => t.id !== current.id)
      closeTest(true)
      return showTestCount()
    }
    try {
      // Step by step when it was gone through one step at a time: each No with its note and picture.
      const marks = run && Array.isArray(current.steps) ? run.marks : []
      const steps = current.steps && current.round ? current.steps.flatMap((_, j) => (marks[j] === 'ok' ? [{ n: j + 1, works: true }] : marks[j] === 'bad' ? [{ n: j + 1, works: false, note: run.notes[j] || '', ...(stepPic(current, j) ? { image: stepPic(current, j) } : {}) }] : [])) : []
      const said = works ? '' : steps.length && note.value === prefilled ? '' : note.value
      const res = await fetch(`${base}/__grndwrk/tested`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: current.id, works, note: said, ...(current.round ? { round: current.round } : {}), ...(steps.length ? { steps } : {}) }) })
      if (!res.ok) throw new Error()
      flash(works ? 'Approved. Marked fixed.' : 'Rejected. It goes back to your agent with your note.')
      closeTest(true)
      loadTests()
    } catch {
      flash('grndwrk did not take it. Try again.')
    }
  }
  pillTest.addEventListener('pointerdown', (e) => e.stopPropagation())
  barTest.addEventListener('click', openTests)
  $('.panel-close').addEventListener('click', () => (panel.style.display = 'none'))
  $('.t-close').addEventListener('click', () => closeTest())
  /**
   * Writing what is still wrong: Approve is out of reach until Back, so a
   * slip cannot approve what was being rejected, and the note is kept.
   */
  function rejecting(on) {
    $('.t-reject').style.display = on ? 'block' : 'none'
    $('.t-ok').style.display = on ? 'none' : ''
    $('.t-back').style.display = on ? '' : 'none'
    $('.t-no').textContent = on ? 'Send reject' : 'Reject'
    $('.t-no').classList.toggle('send', on)
    $('.t-no').classList.toggle('no', !on)
  }
  $('.t-back').addEventListener('click', () => rejecting(false))
  $('.t-ok').addEventListener('click', () => answer(true))
  $('.t-no').addEventListener('click', () => answer(false))
  // Show on my Mac is not offered through a store: nobody's map is asked to open anything.
  if (store) $('.t-show').style.display = 'none'
  $('.t-show').addEventListener('click', async () => {
    if (!current) return
    if (relay) return flash((await relay.show(current)) === 'sent' ? 'It opens in grndwrk on your team\'s Macs' : 'The relay did not take it')
    try {
      const res = await fetch(`${base}/__grndwrk/show`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: current.id }) })
      flash(res.ok ? 'Opened in grndwrk' : 'grndwrk could not open it')
    } catch {
      flash('grndwrk is not running')
    }
  })
  note.addEventListener('keydown', (e) => e.stopPropagation())
  // The card is moved by its grab handle, anywhere on the page.
  const grab = $('.grab')
  let lift = null
  grab.addEventListener('pointerdown', (e) => {
    const r = tcard.getBoundingClientRect()
    lift = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    grab.setPointerCapture(e.pointerId)
  })
  grab.addEventListener('pointermove', (e) => {
    if (!lift) return
    const x = Math.max(4, Math.min(window.innerWidth - tcard.offsetWidth - 4, e.clientX - lift.dx))
    const y = Math.max(4, Math.min(window.innerHeight - 60, e.clientY - lift.dy))
    Object.assign(tcard.style, { left: `${x}px`, top: `${y}px`, right: 'auto' })
  })
  grab.addEventListener('pointerup', () => (lift = null))
  window.addEventListener('scroll', placeMark, true)
  window.addEventListener('resize', placeMark)
  /**
   * The menu: hold the button down, right-click it, or the bar's dots. As the
   * phone's long press: where comments go, what waits, fixes to test, the
   * team's relay on a staging site, where the button sits, and hiding it.
   */
  const gmenu = $('.gmenu')
  function closeMenu() {
    gmenu.style.display = 'none'
  }
  async function openMenu() {
    closeCard()
    setPicking(false)
    if (relay) await loadTests()
    const waiting = outbox.read().length
    const lines = []
    let state = 'off', head = ''
    if (store) {
      const had = await relay.hasLink()
      const allowed = had && (await relay.allowed())
      state = allowed ? 'on' : had ? 'wait' : 'off'
      head = allowed ? 'Comments go to your team\'s store' : had ? 'The store did not take the link' : 'Not joined yet'
      lines.push(allowed ? 'Straight to your team\'s store, where grndwrk files them.' : had ? 'Log in to the store again, or it is not answering. Comments wait here until then.' : 'Paste the store link you got from your team\'s store.')
    } else if (relay) {
      const joined = await relay.joined()
      const allowed = joined && (await relay.allowed())
      state = allowed ? 'on' : joined ? 'wait' : 'off'
      head = allowed ? 'Comments go to your team' : joined ? 'Waiting to be allowed' : 'Not joined yet'
      lines.push(allowed ? 'Through your team\'s relay.' : joined ? `Whoever invited you allows this browser in grndwrk's map. It shows ${await relay.digits()}.` : 'Join with the invite you were sent.')
    } else {
      await loadTests()
      state = reach === 'on' ? 'on' : reach === 'ask' ? 'wait' : 'off'
      head = reach === 'on' ? 'Connected to grndwrk' : reach === 'ask' ? 'Allow this site in grndwrk' : 'grndwrk is not answering'
      lines.push(reach === 'on' ? `Comments from ${location.host} go to the map.` : reach === 'ask' ? 'Send a comment, then allow it in the map once.' : 'Start grndwrk on your Mac. Comments wait here until then.')
    }
    // The screen this page is in the map: what it is for and who it is for. Not through the relay yet.
    // Asked for now, never waited on: the card says Loading... and fills in when it comes.
    const screenAsk = !relay && reach === 'on' ? loadScreen() : null
    let here
    if (screenAsk) screenAsk.then((sc) => (here = sc))
    if (waiting) lines.push(`${waiting} ${waiting === 1 ? 'comment waits' : 'comments wait'} to be sent.`)
    if (tests.length) lines.push(`${tests.length} ${tests.length === 1 ? 'fix is' : 'fixes are'} ready to test.`)

    const items = []
    const item = (label, act, opts = {}) => {
      const b = document.createElement('button')
      b.setAttribute('role', opts.tick !== undefined ? 'menuitemradio' : 'menuitem')
      if (opts.danger) b.className = 'danger'
      b.textContent = label
      if (opts.disabled) {
        b.disabled = true
        b.setAttribute('aria-disabled', 'true')
      }
      if (opts.tick) {
        const t = document.createElement('span')
        t.className = 'tick'
        t.textContent = '✓'
        b.appendChild(t)
      }
      b.addEventListener('click', () => {
        closeMenu()
        act()
      })
      items.push(b)
    }
    const rule = () => items.push(document.createElement('hr'))
    if (tests.length) item(tests.length === 1 ? 'Test 1 fix' : `Test ${tests.length} fixes`, openTests)
    if (meeting) item('Mark this moment in the meeting', markMeeting)
    // The comments made on this page, shown where they were made (n_ycyesy).
    if (relay || reach === 'on') {
      await loadComments()
      const n = known.filter((c) => c.path === location.pathname && c.state !== 'fixed').length
      const other = known.filter((c) => c.path !== location.pathname && c.state !== 'fixed').length
      if (n) item(`Comments on this page · ${n}`, () => startHere())
      else item(other ? `No comments on this page · ${other} on other pages` : 'No comments on this page', () => startHere(null, true), { disabled: !other })
    }
    item('Comment on this page', () => setPicking(true))
    if (waiting) item(`Save ${waiting} waiting ${waiting === 1 ? 'comment' : 'comments'} as a file`, saveFile)
    if (store) {
      const had = await relay.hasLink()
      if (!had) item('Join with a store link', openJoin)
      else if (state !== 'on') item('Paste a new store link', openJoin)
      if (had) {
        item('Leave the team\'s store', async () => {
          await relay.leave()
          loadTests()
          flash('This browser left. A store link brings it back.')
        })
      }
    } else if (relay) {
      const joined = await relay.joined()
      if (!joined) item('Join with an invite', openJoin)
      else if (state !== 'on') item('Show the digits to be allowed', openJoin)
      if (joined) {
        item('Leave the team\'s comments', async () => {
          await relay.leave()
          loadTests()
          flash('This browser left. An invite brings it back.')
        })
      }
    }
    rule()
    item('Float over the page', () => ((seat = { mode: 'float', x: seat.x ?? null, y: seat.y ?? null }), applyPlace()), { tick: seat.mode === 'float' })
    item('Bar at the bottom', () => ((seat = { ...seat, mode: 'bar' }), applyPlace()), { tick: seat.mode === 'bar' })
    item('Small tab in the corner', () => ((seat = { ...seat, mode: 'tab' }), applyPlace()), { tick: seat.mode === 'tab' })
    rule()
    item('Hide in this tab', hideButton, { danger: true })

    const status = document.createElement('div')
    status.className = 'g-status'
    const dot = document.createElement('span')
    dot.className = `g-dot ${state === 'on' ? '' : state === 'wait' ? 'wait' : 'off'}`
    status.append(dot, document.createTextNode(head))
    const lineBox = document.createElement('div')
    lineBox.className = 'g-lines'
    for (const l of lines) {
      const d = document.createElement('div')
      d.textContent = l
      lineBox.appendChild(d)
    }
    const hint = document.createElement('div')
    hint.className = 'g-hint'
    hint.textContent = `${ALT}+C comments, and brings a hidden button back.`
    // This screen: closed every time the menu opens; still loading when the answer has not come.
    const card = screenAsk && here !== null ? screenCard(here) : null
    gmenu.replaceChildren(status, lineBox, ...(card ? [card.el] : []), document.createElement('hr'), ...items, hint)

    // Next to wherever the button is.
    gmenu.style.display = 'block'
    placeMenu()
    gmenu.querySelector('button:not(:disabled)')?.focus()
    if (card && here === undefined) {
      screenAsk.then((sc) => {
        if (gmenu.style.display !== 'block' || !card.el.isConnected) return
        const had = card.el.contains(root.activeElement)
        if (!sc) card.el.remove()
        else card.fill(sc)
        placeMenu()
        if (had || root.activeElement === null || !gmenu.contains(root.activeElement)) gmenu.querySelector('button:not(:disabled)')?.focus()
      })
    }
  }
  /** Next to wherever the button is, kept on screen; again when the card opens or closes. */
  function placeMenu() {
    const anchor = seat.mode === 'bar' ? bar : seat.mode === 'tab' ? tab : pill
    const r = anchor.getBoundingClientRect()
    const w = gmenu.offsetWidth, h = gmenu.offsetHeight
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, seat.mode === 'bar' ? window.innerWidth - w - 8 : r.right - w))
    const top = r.top - h - 8 >= 8 ? r.top - h - 8 : Math.max(8, Math.min(window.innerHeight - h - 8, r.bottom + 8))
    Object.assign(gmenu.style, { left: `${left}px`, top: `${top}px` })
  }
  /** The screen of this page, from the map: { title, purpose, personas: [{ name, summary, jobs }] }, or null. */
  async function loadScreen() {
    try {
      const res = await fetch(`${base}/__grndwrk/screen?path=${encodeURIComponent(location.pathname)}`, { cache: 'no-store' })
      return res.ok ? (await res.json()).screen || null : null
    } catch {
      return null
    }
  }
  /**
   * This screen, as the phones' menus show it (n_itzhv9): the title and the
   * purpose, shown clearly (up to five lines), plain text; under it a row "Who
   * it is for" with the names, the only thing that opens (a click, Enter, Space
   * or the right arrow), for the purpose in full and each persona with their
   * summary and jobs. Closed every time; no row when nobody is named.
   * `sc` undefined: still loading. Text only.
   */
  const SCREEN_CARD = globalThis.__grndwrkScreenCard
  let cardSeq = 0
  function screenCard(sc) {
    const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {})
    const wrap = el('div', 'g-card')
    const moreId = `g-card-more-${++cardSeq}`
    const fill = (s) => {
      const loading = s === undefined
      const opens = !loading && SCREEN_CARD.opens(s)
      const text = el('span', 'g-card-text')
      const purpose = el('span', `g-purpose${opens ? ' cut' : ''}${loading || !String(s?.purpose || '').trim() ? ' none' : ''}`, loading ? 'Loading...' : SCREEN_CARD.purposeOf(s))
      text.append(el('span', 'g-cap', 'This screen'), el('span', 'g-title', loading ? '…' : s.title || 'Untitled'), purpose)
      const top = el('div', 'g-card-top')
      top.append(text)
      if (!loading) {
        // Read as one piece of text, never a button.
        top.setAttribute('role', 'group')
        top.setAttribute('aria-label', SCREEN_CARD.screenAria(s))
      }
      wrap.replaceChildren(top)
      wrap.classList.remove('open')
      if (!opens) return
      const row = el('button', 'g-who-row')
      row.type = 'button'
      row.setAttribute('aria-label', SCREEN_CARD.whoAria(s))
      row.setAttribute('aria-expanded', 'false')
      row.setAttribute('aria-controls', moreId)
      row.append(el('span', 'g-who-label', SCREEN_CARD.WHO), el('span', 'g-names', SCREEN_CARD.whoValue(s)))
      const chev = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      chev.setAttribute('viewBox', '0 0 20 20')
      chev.setAttribute('fill', 'currentColor')
      chev.setAttribute('aria-hidden', 'true')
      chev.classList.add('g-chev')
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', 'M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z')
      chev.append(path)
      row.append(chev)
      const more = el('div', 'g-more')
      more.id = moreId
      more.hidden = true
      for (const p of s.personas || []) {
        if (!String(p.name || '').trim()) continue
        const box = el('div', 'g-who')
        box.append(el('h3', '', p.name))
        if (p.summary) box.append(el('div', 'g-sum', p.summary))
        if (p.jobs?.length) {
          box.append(el('div', 'g-jobs', SCREEN_CARD.JOBS))
          const ul = el('ul')
          for (const j of p.jobs) ul.append(el('li', '', j))
          box.append(ul)
        }
        more.append(box)
      }
      const setOpen = (on) => {
        wrap.classList.toggle('open', on)
        more.hidden = !on
        row.setAttribute('aria-expanded', on ? 'true' : 'false')
        // Open, the purpose shows in full too.
        purpose.classList.toggle('cut', !on)
        placeMenu()
      }
      row.addEventListener('click', () => setOpen(more.hidden))
      row.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' && more.hidden) (e.preventDefault(), setOpen(true))
        else if (e.key === 'ArrowLeft' && !more.hidden) (e.preventDefault(), setOpen(false))
      })
      wrap.append(row, more)
    }
    fill(sc)
    return { el: wrap, fill }
  }
  /** Out of the way in this tab, until Alt+C or a new tab. Comments that wait stay. */
  const HIDDEN = 'grndwrk.hidden'
  function hideButton() {
    try { sessionStorage.setItem(HIDDEN, '1') } catch {}
    setPicking(false)
    closeCard()
    applyPlace()
    // Said before it goes, so it is clear how it comes back.
    flash(`Hidden in this tab. ${ALT}+C brings it back.`)
  }
  function showButton() {
    try { sessionStorage.removeItem(HIDDEN) } catch {}
    applyPlace()
  }
  applyPlace()
  for (const el of [pill, bar, tab]) el.addEventListener('contextmenu', (e) => (e.preventDefault(), openMenu()))
  $('.bar-more').addEventListener('click', () => (gmenu.style.display === 'block' ? closeMenu() : openMenu()))
  gmenu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return (e.stopPropagation(), closeMenu())
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const all = [...gmenu.querySelectorAll('button:not(:disabled)')]
    const at = all.indexOf(root.activeElement)
    all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
  })
  // A click anywhere else closes it.
  window.addEventListener('pointerdown', (e) => gmenu.style.display === 'block' && !e.composedPath().includes(gmenu) && !e.composedPath().includes($('.bar-more')) && closeMenu(), true)

  // A test started on another page continues here, once its page has loaded.
  // Opened from the map's Test in the product: #grndwrk-test=<id>. The address carries no
  // authority: only a test this site's own list offers is started.
  // A meeting recording on this Mac (n_izim2g): a red dot on the button, and the pages opened and what was
  // clicked are logged with their time, so what is said is tied to what was on screen. Never a field's value.
  // Only on the product's own pages (the server answers nothing elsewhere), never through the relay or a store.
  let meeting = null
  let lastClick = ''
  const sendMeeting = (events) => {
    if (!meeting || relay) return
    fetch(`${base}/__grndwrk/meeting-log`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ events }) }).catch(() => {})
  }
  const logPage = () => sendMeeting([{ at: Date.now(), kind: 'page', path: location.pathname, title: document.title.slice(0, 120) }])
  async function checkMeeting() {
    if (relay || document.visibilityState !== 'visible') return
    let now = null
    try {
      const res = await fetch(`${base}/__grndwrk/meeting`, { cache: 'no-store' })
      now = res.ok ? (await res.json()).meeting : null
    } catch {}
    const started = !meeting && now
    meeting = now
    for (const d of root.querySelectorAll('.rec-dot')) d.style.display = meeting ? 'inline-block' : 'none'
    if (started) logPage()
  }
  function markMeeting() {
    sendMeeting([{ at: Date.now(), kind: 'mark', path: location.pathname, text: lastClick }])
    flash('Marked in the meeting')
  }
  document.addEventListener('click', (e) => {
    if (!meeting || e.composedPath().some((n) => n === host)) return
    const el = e.target instanceof Element ? e.target.closest('button, a, [role=button], [role=tab], [role=menuitem], label, summary, input[type=submit], input[type=button]') : null
    if (!el) return
    // What the person sees on it, never what a field holds.
    const words = (el.getAttribute('aria-label') || (el instanceof HTMLInputElement ? el.value : el.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 80)
    lastClick = words
    sendMeeting([{ at: Date.now(), kind: 'click', path: location.pathname, text: words }])
  }, true)
  addEventListener('popstate', logPage)
  for (const k of ['pushState', 'replaceState']) {
    const orig = history[k]
    history[k] = function (...args) {
      const before = location.pathname
      const out = orig.apply(this, args)
      if (location.pathname !== before) logPage()
      return out
    }
  }
  checkMeeting()
  setInterval(checkMeeting, 5000)
  document.addEventListener('visibilitychange', checkMeeting)

  // Comments here (n_ycyesy): the comments made on this site, shown where on the
  // page they were made, only when that place still looks as it did; when it
  // changed since, it says so. Read only. The menu's "Comments on this page", the
  // bar's Comments, or Alt+Shift+C; Done or Esc ends it. Comment words are shown
  // as text only, never as markup.
  const HERE = 'grndwrk.here', HERE_OPEN = 'grndwrk.hereOpen', HERE_FIXED = 'grndwrk.hereFixed'
  const W = PLACE_LOGIC.WORDS
  const pinsBox = $('.pins'), hbox = $('.hbox'), chipUp = $('.hchip.up'), chipDown = $('.hchip.down'), strip = $('.hstrip'), hsum = $('.h-sum')
  const hcard = $('.hcard'), hlist = $('.hlist'), hlBody = $('.hl-body'), hlFixed = $('.hl-fixed'), hbig = $('.hbig')
  const barHere = $('.bar-here'), barHereLabel = $('.bar-here-label')
  const session = {
    get(k) { try { return sessionStorage.getItem(k) } catch { return null } },
    set(k, v) { try { sessionStorage.setItem(k, v) } catch {} },
    del(k) { try { sessionStorage.removeItem(k) } catch {} },
  }
  const STATES = ['incoming', 'proposed', 'ready', 'fixed']
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4.5 12.75 6 6 9-13.5" /></svg>'
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const dayOf = (s) => {
    const d = new Date(typeof s === 'string' ? s : '')
    return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]}`
  }
  /** A path on this site only, as Test goes there. */
  const sitePath = (p) => {
    if (typeof p !== 'string' || !/^\/(?![/\\])/.test(p)) return null
    try {
      const to = new URL(p, location.origin)
      return to.origin === location.origin ? to.pathname : null
    } catch { return null }
  }
  let hereOn = false, hereTimer = 0, hereBusy = false
  /** Every comment of this site that this browser may show: from grndwrk (or the team's relay or store), and those waiting here. */
  let known = []
  /** 'ok', 'failed' (grndwrk answered no) or 'offline' (grndwrk is not answering). */
  let knownState = 'ok'
  let showFixed = session.get(HERE_FIXED) === '1'
  /** This page's comments as checked now, pinned ones top to bottom, then those not found: { c, el, rect(), kind, lines, n }. */
  let order = []
  /** The pins: comments on one element share one. */
  let groups = []
  let cardAt = -1, lastSig = '', hoverGroup = null
  const pics = new Map()

  const elementIdOf = (c) => c.elementId || /^#([A-Za-z_][\w-]*)$/.exec(c.selector || '')?.[1] || ''
  const roleWord = (c) => c.role || ROLES[c.place?.tag] || 'element'
  const isArea = (c) => c.role === 'area' || (Array.isArray(c.place?.area) && c.place.area.length === 4)

  function fromStatus(s) {
    const w = s.web
    return {
      id: s.id, key: s.key, title: typeof s.title === 'string' ? s.title : '', text: typeof w.text === 'string' && w.text ? w.text : s.title || '',
      state: STATES.includes(s.state) ? s.state : 'incoming', label: typeof w.label === 'string' ? w.label : '', selector: typeof w.selector === 'string' ? w.selector : '',
      path: w.path, place: w.place && typeof w.place === 'object' ? w.place : undefined, fix: typeof s.fix === 'string' ? s.fix : '', picture: false, own: true,
    }
  }
  function fromOutbox(w) {
    const path = sitePath((() => { try { return new URL(w.url).pathname } catch { return w.screen } })())
    const e = w.element || {}
    const image = w.image || held.get(w.written)
    return {
      id: `waiting:${w.written}`, waiting: true, title: String(w.text || '').split('\n')[0], text: String(w.text || ''), state: 'incoming', written: w.written,
      label: e.label || '', elementId: e.id || '', role: e.role, selector: e.selector || '', path, place: w.place, image, picture: !!image, own: true,
    }
  }
  async function loadComments() {
    let list = []
    knownState = 'ok'
    if (relay) {
      const own = await relay.status().catch(() => null)
      if (!Array.isArray(own)) knownState = 'failed'
      list = (own || []).filter((s) => s && typeof s.id === 'string' && !s.gone && s.web && sitePath(s.web.path)).map(fromStatus)
    } else {
      try {
        const res = await fetch(`${base}/__grndwrk/comments`, { cache: 'no-store' })
        if (res.ok) list = ((await res.json()).comments || []).filter((c) => c && typeof c.id === 'string' && sitePath(c.path) && STATES.includes(c.state))
        else knownState = res.status === 403 ? 'failed' : 'offline'
      } catch {
        knownState = 'offline'
      }
    }
    // What waits in this browser to be sent shows too: nothing written goes missing.
    const waiting = outbox.read().filter((w) => w && typeof w.text === 'string' && w.written).map(fromOutbox).filter((c) => c.path)
    known = [...list, ...waiting]
    showHereCount()
    return known
  }
  const visibleNow = (c) => showFixed || c.state !== 'fixed'
  const onThisPage = () => known.filter((c) => c.path === location.pathname && visibleNow(c))
  const elsewhere = () => {
    const by = new Map()
    for (const c of known) if (c.path !== location.pathname && visibleNow(c)) by.set(c.path, [...(by.get(c.path) || []), c])
    return [...by.entries()].map(([path, list]) => ({ path, list }))
  }
  const otherCount = () => elsewhere().reduce((n, p) => n + p.list.length, 0)
  function showHereCount() {
    const n = known.filter((c) => c.path === location.pathname && c.state !== 'fixed').length
    const any = n || known.some((c) => c.state !== 'fixed')
    barHere.style.display = any || hereOn ? 'flex' : 'none'
    barHereLabel.textContent = n ? `Comments · ${n}` : 'Comments'
    barHere.classList.toggle('on', hereOn)
  }

  const elKeys = new WeakMap()
  let elCount = 0
  const elKey = (el) => elKeys.get(el) || (elKeys.set(el, ++elCount), elCount)
  const usable = (el) => !!el && el.isConnected && el.getClientRects().length > 0
  const pageBox = (el) => {
    const r = el.getBoundingClientRect()
    return [r.left + scrollX, r.top + scrollY, r.width, r.height]
  }
  const WORD_TAGS = 'a, button, input, select, textarea, label, [role], img, h1, h2, h3, h4, h5, h6, li, td, th, p, span, summary, [data-testid]'
  /** The element a comment was made on, by the rules every platform follows: strong evidence, else its words alone, never a guess. */
  function findFor(c, lookAlike) {
    const id = elementIdOf(c)
    if (id) {
      let el = null
      try { el = document.getElementById(id) || document.querySelector(`[data-testid="${CSS.escape(id)}"], [data-test="${CSS.escape(id)}"]`) } catch {}
      if (usable(el)) return { el, strong: true }
    } else if (c.selector) {
      let list = []
      try { list = [...document.querySelectorAll(c.selector)] } catch {}
      if (list.length === 1 && usable(list[0])) return { el: list[0], strong: true }
    }
    if (isArea(c) || !c.label) return null
    const tag = typeof c.place?.tag === 'string' && /^[a-z][a-z0-9-]{0,30}$/.test(c.place.tag) ? c.place.tag : null
    let els = []
    try { els = [...document.querySelectorAll(tag || WORD_TAGS)].slice(0, 3000) } catch {}
    const want = PLACE_LOGIC.lookText(c.label)
    const cands = []
    for (const el of els) {
      if (!usable(el)) continue
      const label = labelOf(el)
      if (PLACE_LOGIC.lookText(label) !== want) continue
      cands.push({ el, box: pageBox(el), label, role: roleOf(el) })
    }
    const i = PLACE_LOGIC.pickByWords(cands, c, lookAlike)
    return i < 0 ? null : { el: cands[i].el, strong: false }
  }
  /** Where a comment shows now, in the window: the element, or the area framed in it. */
  function rectFor(entry) {
    const r = entry.el.getBoundingClientRect()
    const a = entry.c.place?.area
    if (!Array.isArray(a) || a.length !== 4) return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom }
    const left = r.left + a[0] * r.width, top = r.top + a[1] * r.height, width = a[2] * r.width, height = a[3] * r.height
    return { left, top, width, height, right: left + width, bottom: top + height }
  }

  /** Checks every comment on this page again: found, changed, moved, not in view. */
  async function checkHere() {
    if (!hereOn || hereBusy) return
    hereBusy = true
    try {
      const mine = onThisPage()
      const lookView = await lookNow(false)
      let lookPage = null
      const pageLook = async () => (lookPage ??= await lookNow(true))
      const alike = async (c) => {
        const rec = c.place?.look
        if (!rec) return true
        return PLACE_LOGIC.jaccard(lookView, rec) >= 0.5 || PLACE_LOGIC.kept(rec, await pageLook()) >= 0.5
      }
      const now = { view: [innerWidth, innerHeight], lookView, dialogOpen: !!document.querySelector('dialog[open]') }
      const entries = []
      for (const c of mine) {
        const hit = findFor(c, await alike(c))
        const found = hit ? { box: pageBox(hit.el), label: labelOf(hit.el), role: roleOf(hit.el), strong: hit.strong } : null
        const res = PLACE_LOGIC.classify(found, c, { ...now, lookPage: found ? [] : await pageLook() })
        entries.push({ c, el: hit?.el || null, kind: res.kind, lines: res.lines, nowLabel: found?.label || '' })
      }
      const pinned = entries.filter((e) => e.el)
      // Top to bottom, then left to right, as the page reads.
      pinned.sort((a, b) => {
        const ra = rectFor(a), rb = rectFor(b)
        return Math.abs(ra.top - rb.top) > 4 ? ra.top - rb.top : ra.left - rb.left
      })
      const fresh = [...pinned, ...entries.filter((e) => !e.el)]
      fresh.forEach((e, i) => {
        e.n = i + 1
      })
      // Drawn again only when something changed: another element (the page drew it again), result, state or order.
      const sig = JSON.stringify([location.pathname, showFixed, knownState, fresh.map((e) => [e.c.id, e.el ? elKey(e.el) : 0, e.kind, e.c.state, e.lines, e.nowLabel])])
      if (sig !== lastSig) {
        order = fresh
        groups = []
        for (const e of pinned) {
          const key = isArea(e.c) ? null : e.el
          const g = key && groups.find((x) => x.el === key)
          if (g) g.items.push(e)
          else groups.push({ el: e.el, items: [e] })
        }
        // The same comment open in the card stays open, wherever it is now.
        const openId = cardAt >= 0 && hcard.style.display === 'block' ? hereCardId : null
        lastSig = sig
        renderHere()
        if (openId) {
          const i = order.findIndex((e) => e.c.id === openId)
          if (i >= 0) openHereCard(i, false)
          else closeHereCard()
        }
      }
      positionHere()
    } finally {
      hereBusy = false
    }
  }

  const spokenOf = (e) => {
    const c = e.c
    const label = c.label || e.nowLabel
    const on = isArea(c) ? `on your area${label ? ` ${label}` : ''}` : `on the ${roleWord(c)}${label ? ` ${label}` : ''}`
    const since = e.kind === 'changed' ? ', changed since' : e.kind === 'moved' ? ', moved since' : ''
    return `Comment ${e.n} of ${order.length}, ${on}, ${W.spoken[c.state] || 'incoming'}${since}.`
  }
  function renderHere() {
    pinsBox.replaceChildren(...groups.map((g) => {
      const first = g.items[0]
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `pin ${first.c.state}${g.items.some((e) => e.kind === 'changed' || e.kind === 'moved') ? ' dashed' : ''}`
      if (first.c.state === 'ready') b.innerHTML = CHECK
      else b.textContent = String(first.n)
      if (g.items.length > 1) b.append(Object.assign(document.createElement('span'), { className: 'more', textContent: `+${g.items.length - 1}` }))
      b.setAttribute('aria-label', g.items.map(spokenOf).join(' '))
      b.title = g.items.map((e) => e.c.title).join('\n')
      b.addEventListener('click', () => openHereCard(order.indexOf(first)))
      b.addEventListener('pointerenter', () => outline(g))
      b.addEventListener('pointerleave', () => outline(null))
      b.addEventListener('focus', () => outline(g))
      b.addEventListener('blur', () => outline(null))
      g.pin = b
      return b
    }))
    const here = order.filter((e) => e.el).length, lost = order.length - here, other = otherCount()
    const parts = []
    if (here || !lost) parts.push(here || lost ? `${here} here` : 'No comments on this page')
    if (lost) parts.push(`${lost} not found`)
    if (other) parts.push(`${other} on other pages`)
    hsum.textContent = parts.join(' · ')
    strip.setAttribute('aria-label', `${here} ${here === 1 ? 'comment' : 'comments'} here, ${lost} not found.`)
    if (hlist.style.display === 'block') renderList()
  }
  /** The pins where their elements are now, and how many are above or below the view. */
  function positionHere() {
    if (!hereOn) return
    let up = [], down = []
    const scope = container()
    for (const g of groups) {
      const e = g.items[0]
      if (!g.pin) continue
      const ok = usable(e.el) && !picking && (scope.tagName !== 'DIALOG' || scope.contains(e.el))
      if (!ok) { g.pin.style.display = 'none'; continue }
      const r = rectFor(e)
      if (r.bottom < 0) { up.push(g); g.pin.style.display = 'none'; continue }
      if (r.top > innerHeight) { down.push(g); g.pin.style.display = 'none'; continue }
      g.pin.style.display = 'flex'
      const w = g.pin.offsetWidth || 22
      Object.assign(g.pin.style, { left: `${Math.max(4, Math.min(innerWidth - w - 4, r.right - w / 2 - 2))}px`, top: `${Math.max(4, r.top - 11)}px` })
    }
    up = up.sort((a, b) => rectFor(b.items[0]).bottom - rectFor(a.items[0]).bottom)
    down = down.sort((a, b) => rectFor(a.items[0]).top - rectFor(b.items[0]).top)
    const count = (gs) => gs.reduce((n, g) => n + g.items.length, 0)
    chipUp.textContent = `${count(up)} further up`
    chipDown.textContent = `${count(down)} further down`
    chipUp.style.display = up.length ? 'block' : 'none'
    chipDown.style.display = down.length ? 'block' : 'none'
    chipUp.onclick = () => up[0]?.items[0].el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    chipDown.onclick = () => down[0]?.items[0].el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // Above the strip, or above the bar.
    chipDown.style.bottom = `${seat.mode === 'bar' ? 48 : 60}px`
    outline(hoverGroup)
  }
  /** The blue outline around a comment's place: the one pointed at, else the one open in the card. */
  function outline(g) {
    hoverGroup = g
    const e = g ? g.items[0] : hcard.style.display === 'block' ? order[cardAt] : null
    if (!hereOn || !e?.el || !usable(e.el)) return (hbox.style.display = 'none')
    const r = rectFor(e)
    hbox.classList.toggle('dashed', e.kind === 'changed' || e.kind === 'moved')
    Object.assign(hbox.style, { display: 'block', left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` })
  }

  /** The strip at the bottom of the page, or inside the bar when the button is a bar. */
  function placeStrip() {
    const s = root.querySelector('.hstrip'), b = root.querySelector('.bar')
    if (!s || !b) return
    if (seat.mode === 'bar') {
      if (s.parentNode !== b) b.insertBefore(s, b.querySelector('.grow'))
      s.classList.remove('float')
    } else if (s.parentNode !== root) {
      root.append(s)
      s.classList.add('float')
    }
  }
  async function startHere(openId, withList) {
    if (isHidden()) showButton()
    closeCard()
    setPicking(false)
    closeMenu()
    panel.style.display = 'none'
    hereOn = true
    session.set(HERE, '1')
    lastSig = ''
    placeStrip()
    strip.style.display = 'flex'
    showHereCount()
    await loadComments()
    await checkHere()
    clearInterval(hereTimer)
    // Checked again while it is on: a dialog opening, a tab switched, the page drawn again.
    hereTimer = setInterval(checkHere, 1500)
    session.del(HERE_OPEN)
    const i = openId ? order.findIndex((e) => e.c.id === openId) : -1
    if (i >= 0) openHereCard(i)
    else if (withList || openId) openHereList()
    else (pinsBox.querySelector('.pin') || strip.querySelector('.h-list')).focus()
  }
  function endHere() {
    hereOn = false
    clearInterval(hereTimer)
    session.del(HERE)
    session.del(HERE_OPEN)
    closeHereCard()
    hlist.style.display = 'none'
    hbig.style.display = 'none'
    strip.style.display = 'none'
    chipUp.style.display = chipDown.style.display = 'none'
    hbox.style.display = 'none'
    pinsBox.replaceChildren()
    groups = []
    order = []
    showHereCount()
  }
  const toggleHere = () => (hereOn ? endHere() : startHere())

  let hereCardId = null
  function openHereCard(i, focus = true) {
    const e = order[i]
    if (!e) return
    cardAt = i
    hereCardId = e.c.id
    const c = e.c
    $('.h-of').textContent = `${i + 1} of ${order.length}`
    // Made on an element with an id, the words were not kept: what it says now, the same element.
    const label = (c.label || e.nowLabel || '').slice(0, 80)
    $('.h-on').textContent = isArea(c) ? `Your area${label ? ` “${label}”` : ''}` : `On the ${roleWord(c)}${label ? ` “${label}”` : elementIdOf(c) ? ` #${elementIdOf(c)}` : ''}`
    $('.h-words').textContent = c.text || c.title
    const meta = $('.h-meta')
    meta.textContent = [dayOf(c.written), W.status[c.state]].filter(Boolean).join(' · ')
    if (c.suspicious) meta.append(Object.assign(document.createElement('span'), { className: 'h-sus', textContent: 'Suspicious' }))
    $('.h-lines').replaceChildren(...e.lines.map((l) => Object.assign(document.createElement('div'), { textContent: l })))
    const fig = $('.h-fig'), img = $('.h-img')
    fig.style.display = 'none'
    img.removeAttribute('src')
    if (c.picture || c.image) {
      pictureFor(c).then((src) => {
        if (!src || hereCardId !== c.id) return
        img.src = src
        img.alt = `As it looked then: ${c.title}`
        $('.h-cap').textContent = 'As it looked then'
        fig.style.display = 'block'
      })
    }
    const fixLabel = c.state === 'proposed' ? 'What your agent proposes' : c.state === 'ready' || c.state === 'fixed' ? 'What changed' : ''
    $('.h-fixwrap').style.display = fixLabel && c.fix ? 'block' : 'none'
    $('.h-fixlabel').textContent = fixLabel
    $('.h-fix').textContent = c.fix || ''
    $('.h-test').style.display = c.state === 'ready' ? '' : 'none'
    $('.h-map').style.display = store || c.waiting ? 'none' : ''
    $('.h-prev').disabled = $('.h-next').disabled = order.length < 2
    for (const g of groups) g.pin?.classList.toggle('on', g.items.includes(e))
    // On the side away from what it is about, as the test card.
    hcard.style.display = 'block'
    if (e.el && usable(e.el)) {
      const r = rectFor(e)
      if (r.bottom < 0 || r.top > innerHeight) e.el.scrollIntoView({ block: 'center', behavior: 'instant' })
    }
    const r = e.el && usable(e.el) ? rectFor(e) : null
    const toLeft = r && r.left + r.width / 2 > innerWidth / 2
    Object.assign(hcard.style, toLeft ? { left: '16px', right: 'auto', top: '16px' } : { left: 'auto', right: '16px', top: '16px' })
    hoverGroup = null
    outline(null)
    positionHere()
    if (focus) $('.h-close').focus()
  }
  function closeHereCard() {
    const was = order[cardAt]
    hcard.style.display = 'none'
    cardAt = -1
    hereCardId = null
    for (const g of groups) g.pin?.classList.remove('on')
    outline(null)
    return was
  }
  function stepCard(by) {
    if (!order.length) return
    openHereCard(((cardAt < 0 ? 0 : cardAt + by) + order.length) % order.length)
  }
  async function pictureFor(c) {
    if (c.image) return c.image
    if (!c.picture || relay || c.waiting) return null
    if (!pics.has(c.id)) {
      pics.set(c.id, fetch(`${base}/__grndwrk/picture?id=${encodeURIComponent(c.id)}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => (j && typeof j.image === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(j.image) ? j.image : null))
        .catch(() => null))
    }
    return pics.get(c.id)
  }
  function showBig(src) {
    if (!src) return
    hbig.querySelector('img').src = src
    hbig.style.display = 'flex'
  }

  function openHereList() {
    if (hlist.style.display === 'block') return (hlist.style.display = 'none')
    renderList()
    hlist.style.display = 'block'
    const r = (seat.mode === 'bar' ? bar : strip).getBoundingClientRect()
    Object.assign(hlist.style, { left: `${Math.max(8, Math.min(innerWidth - hlist.offsetWidth - 8, r.left + r.width / 2 - hlist.offsetWidth / 2))}px`, top: 'auto', bottom: `${Math.max(8, innerHeight - r.top + 8)}px` })
    hlist.querySelector('button')?.focus()
  }
  function renderList() {
    const out = []
    const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {})
    const waiting = known.some((c) => c.waiting)
    if (knownState === 'offline' && waiting) out.push(el('div', 'h-warn', 'grndwrk is not answering. Showing the comments this browser sent.'))
    else if (knownState !== 'ok') out.push(el('div', 'h-warn', 'Could not get the comments. Try again.'))
    if (order.some((e) => e.kind === 'screenChanged')) out.push(el('div', 'h-warn', W.looksDifferent))
    const row = (e, withPic) => {
      const b = el('button', `h-row${e.c.state === 'fixed' ? ' fixed' : ''}`)
      b.type = 'button'
      const n = el('span', 'h-n')
      if (e.c.state === 'ready') n.innerHTML = CHECK
      else n.textContent = String(e.n)
      const t = el('span', 'h-t')
      t.append(el('b', '', e.c.title || e.c.text))
      if (!e.el) t.append(el('span', '', e.lines[0] || W.notHere))
      const st = el('span', 'h-st', e.kind === 'changed' ? 'Changed since' : e.kind === 'moved' ? 'Moved since' : W.status[e.c.state])
      if (withPic && (e.c.picture || e.c.image)) {
        const pic = el('span', 'h-pic')
        pictureFor(e.c).then((src) => {
          if (!src) return
          const img = el('img')
          img.src = src
          img.alt = `As it looked on ${dayOf(e.c.written) || 'the day'}`
          img.title = dayOf(e.c.written) ? `As it looked on ${dayOf(e.c.written)}` : 'As it looked then'
          pic.append(img)
        })
        b.append(pic, t, st)
      } else b.append(n, t, st)
      b.setAttribute('aria-label', `${spokenOf(e)} ${e.c.title}${e.el ? '' : `. ${e.lines[0] || ''}`}`)
      b.addEventListener('click', () => {
        hlist.style.display = 'none'
        openHereCard(order.indexOf(e))
      })
      return b
    }
    const pinned = order.filter((e) => e.el), lost = order.filter((e) => !e.el)
    if (pinned.length) out.push(el('h4', '', `This page · ${location.pathname}`), ...pinned.map((e) => row(e, false)))
    if (lost.length) out.push(el('h4', '', 'Not found on this page'), ...lost.map((e) => row(e, true)))
    if (!order.length) out.push(el('div', 'muted', 'No comments on this page'))
    const pages = elsewhere()
    if (pages.length) {
      out.push(el('h4', '', 'Other pages'))
      for (const p of pages) {
        const line = el('div', 'h-page')
        line.append(el('span', '', `${p.path} · ${p.list.length}`))
        const go = el('button', 'b send', 'Go there')
        go.type = 'button'
        go.setAttribute('aria-label', `Go there: ${p.path}, ${p.list.length} ${p.list.length === 1 ? 'comment' : 'comments'}`)
        go.addEventListener('click', () => goThere(p.path, p.list[0].id))
        line.append(go)
        out.push(line)
      }
    }
    hlBody.replaceChildren(...out)
    hlFixed.checked = showFixed
  }
  /** Another page of this site, with the mode kept on and the comment opened there. */
  function goThere(path, id) {
    const to = sitePath(path)
    if (!to || to !== path) return flash('That comment points outside this site')
    session.set(HERE, '1')
    if (id) session.set(HERE_OPEN, id)
    if (location.pathname === to) return startHere(id)
    location.assign(to)
  }

  hlFixed.addEventListener('change', () => {
    showFixed = hlFixed.checked
    session.set(HERE_FIXED, showFixed ? '1' : '')
    lastSig = ''
    checkHere()
  })
  $('.hl-close').addEventListener('click', () => (hlist.style.display = 'none'))
  $('.h-list').addEventListener('click', openHereList)
  $('.h-done').addEventListener('click', endHere)
  $('.h-close').addEventListener('click', () => {
    const was = closeHereCard()
    groups.find((g) => g.items.includes(was))?.pin?.focus()
  })
  $('.h-prev').addEventListener('click', () => stepCard(-1))
  $('.h-next').addEventListener('click', () => stepCard(1))
  $('.h-img').addEventListener('click', () => showBig($('.h-img').src))
  hbig.addEventListener('click', () => (hbig.style.display = 'none'))
  barHere.addEventListener('click', toggleHere)
  $('.h-test').addEventListener('click', async () => {
    const e = order[cardAt]
    if (!e) return
    let t = tests.find((x) => x.id === e.c.id)
    if (!t) t = (await loadTests()).find((x) => x.id === e.c.id)
    if (!t) return flash('Nothing to test for this one right now.')
    endHere()
    startTest(t)
  })
  $('.h-map').addEventListener('click', async () => {
    const e = order[cardAt]
    if (!e) return
    if (relay) return flash((await relay.show(e.c)) === 'sent' ? 'It opens in grndwrk on your team\'s Macs' : 'The relay did not take it')
    try {
      const res = await fetch(`${base}/__grndwrk/show`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: e.c.id }) })
      flash(res.ok ? 'Opened in grndwrk' : 'grndwrk could not open it')
    } catch {
      flash('grndwrk is not running')
    }
  })
  // The card is moved by its grab handle, as the test card.
  const hgrab = hcard.querySelector('.grab')
  let hlift = null
  hgrab.addEventListener('pointerdown', (e) => {
    const r = hcard.getBoundingClientRect()
    hlift = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    hgrab.setPointerCapture(e.pointerId)
  })
  hgrab.addEventListener('pointermove', (e) => {
    if (!hlift) return
    Object.assign(hcard.style, { left: `${Math.max(4, Math.min(innerWidth - hcard.offsetWidth - 4, e.clientX - hlift.dx))}px`, top: `${Math.max(4, Math.min(innerHeight - 60, e.clientY - hlift.dy))}px`, right: 'auto' })
  })
  hgrab.addEventListener('pointerup', () => (hlift = null))
  let hereFrame = 0
  const followHere = () => {
    if (!hereOn || hereFrame) return
    hereFrame = requestAnimationFrame(() => ((hereFrame = 0), positionHere()))
  }
  window.addEventListener('scroll', followHere, true)
  window.addEventListener('resize', followHere)
  /** A field on the page or in the button's cards, where J and K are letters. */
  const typingIn = (e) => {
    const t = ours(e) ? root.activeElement : e.target
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
  }
  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && (e.code === 'KeyC' || e.key === 'c' || e.key === 'C')) {
      e.preventDefault()
      e.stopImmediatePropagation()
      return toggleHere()
    }
    if (!hereOn || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Escape') {
      if (picking || picked) return
      e.preventDefault()
      if (hbig.style.display === 'flex') hbig.style.display = 'none'
      else if (hcard.style.display === 'block') $('.h-close').click()
      else if (hlist.style.display === 'block') hlist.style.display = 'none'
      else endHere()
      return
    }
    if (typingIn(e)) return
    const inOurs = ours(e)
    const next = e.key === 'j' || e.key === 'J' || (inOurs && (e.key === 'ArrowDown' || e.key === 'ArrowRight'))
    const prev = e.key === 'k' || e.key === 'K' || (inOurs && (e.key === 'ArrowUp' || e.key === 'ArrowLeft'))
    if (!next && !prev) return
    e.preventDefault()
    if (hcard.style.display === 'block') return stepCard(next ? 1 : -1)
    const pins = groups.map((g) => g.pin).filter((p) => p && p.style.display !== 'none')
    if (!pins.length) return
    const at = pins.indexOf(root.activeElement)
    pins[at < 0 ? (next ? 0 : pins.length - 1) : (at + (next ? 1 : -1) + pins.length) % pins.length].focus()
  }, true)

  const testAsked = /^#grndwrk-test=([A-Za-z0-9_-]{1,64})$/.exec(location.hash)
  if (testAsked) {
    try { history.replaceState(history.state, '', location.pathname + location.search) } catch {}
    try { sessionStorage.setItem(TESTING, testAsked[1]) } catch {}
  }
  loadTests().then((list) => {
    let id = null
    try { id = sessionStorage.getItem(TESTING) } catch {}
    const t = id && list.find((x) => x.id === id)
    if (t) setTimeout(() => showTest(t), 300)
    else if (id) closeTest()
    // Comments here, carried over from another page (Go there), else only counted for the bar.
    else if (session.get(HERE)) setTimeout(() => startHere(session.get(HERE_OPEN)), 300)
    if (!hereOn) loadComments()
  })
  setInterval(() => siteAllowed && (loadTests(), !hereOn && seat.mode !== 'float' && loadComments()), 20000)
})()
