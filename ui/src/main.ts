import './rename'
import Alpine from '@alpinejs/csp'
import { fetchNodes, fetchProject, onSession, PAGE, session, subscribe, watchPictures } from './api'
import type { ServerEvent } from '../../src/shared/types'
import { bindKeys } from './keys'
import { applyTheme, state } from './state'
import './components'

applyTheme(state.theme)

// A handle for poking at the map from the browser console.
Object.assign(window, { grndwrk: { state } })

// The Add bar grows with what is typed: wider with each character up to a
// limit, then a line at a time up to five (its max-height), then it scrolls.
// Growing smoothly, never in a step, so the text does not jump.
const measure = document.createElement('canvas').getContext('2d')
function fitCapture(el: HTMLTextAreaElement) {
  if (measure) {
    measure.font = getComputedStyle(el).font
    const text = measure.measureText(el.value.replace(/\s+/g, ' ')).width
    el.style.width = `${Math.min(420, Math.max(260, Math.ceil(text) + 4))}px`
  }
  el.style.height = 'auto'
  // Hidden (the map opened on another view), it measures nothing: leave its own height, fitted again once shown.
  if (!el.scrollHeight || !el.offsetParent) return
  el.style.height = `${el.scrollHeight}px`
}

// Helpers the page's expressions call, since Alpine's CSP build reads no arrow functions or statements:
// $focusSoon() focuses the element once it is drawn, $focusSoon(true) selects its text too;
// $trackHeight('name') keeps the element's height in the store's field of that name;
// $focusId('id') focuses the element with that id once drawn; $fitCapture(text) fits the Add bar to it;
// $do(a, b, c) runs its arguments in order (they are evaluated as it is called), for a handler that does several things.
Alpine.magic('focusSoon', (el) => (select = false) =>
  Alpine.nextTick(() => {
    ;(el as HTMLElement).focus()
    if (select) (el as HTMLInputElement).select?.()
  }),
)

Alpine.magic('focusId', () => (id: string) => Alpine.nextTick(() => document.getElementById(id)?.focus()))
Alpine.magic('fitCapture', (el) => () => Alpine.nextTick(() => fitCapture(el as HTMLTextAreaElement)))
// x-markup puts markup into the element, as x-html did; the CSP build refuses x-html. Its values
// are only what md() made (Markdown sanitized with DOMPurify, no Alpine attributes), plain text
// escaped with its thought ids made links (idLinks), or the sitemap's lines drawn from numbers,
// so nothing in it is set up as Alpine.
Alpine.directive('markup', (el, { expression }, { effect, evaluateLater }) => {
  const read = evaluateLater(expression)
  effect(() => read((value) => {
    el.innerHTML = String(value ?? '')
  }))
})
Alpine.magic('do', () => (...done: unknown[]) => done[done.length - 1])
Alpine.magic('trackHeight', (el) => (field: string) => {
  const set = () => Object.assign(state, { [field]: (el as HTMLElement).offsetHeight })
  new ResizeObserver(set).observe(el)
})

// Text fields grow with what is typed (style.css, field-sizing). A browser without
// field-sizing (Firefox) gets the same here, on each keystroke; max-height still caps it.
if (!CSS.supports('field-sizing', 'content')) {
  document.addEventListener('input', (event) => {
    const el = event.target
    if (!(el instanceof HTMLTextAreaElement) || !el.classList.contains('field') || el.id === 'prompt-text') return
    const border = el.offsetHeight - el.clientHeight
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + border}px`
  })
}

bindKeys(() => document.querySelector<HTMLTextAreaElement>('#capture'), {
  layout: () => state.cycleLayout(),
})
Alpine.start()

// The page on a store: signing in, and pictures read from the store with the token.
if (PAGE) {
  onSession(() => {
    state.session = { ...session }
    if (!session.signedIn) state.live = false
  })
  watchPictures(document.body)
}

// Remember where the details were opened, so another view in the rail does not show them (detailsVisible).
let openedKey = ''
Alpine.effect(() => {
  const key = [state.selectedId, state.selectedGapId, state.selectedStoryId, state.reportOpen].join('|')
  if (key === openedKey) return
  openedKey = key
  state.detailsFrom = state.view
})

// The tab says when a phone or a site waits to be allowed, like a count of
// unread messages, so it is seen from another tab: "(1) Allow to send comments · Clinic".
// Its name is the project's, so several maps open at once can be told apart.
// The icon is the project's badge (its initials and color, as on the rail),
// grey while grndwrk is not connected, with a red dot while someone waits to be
// allowed (a number was too small to read at a tab's size; the title has the count).
const xml = (text: string) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)
// The meeting review was a view of its own (n_izim2g): #meeting-review and #meeting-review=<id> now open the Inbox with that meeting's pill.
const review = /^#meeting-review(?:=([A-Za-z0-9_-]{1,64}))?$/.exec(location.hash)
if (review) {
  history.replaceState(null, '', location.pathname + location.search)
  state.setView('focus')
  if (review[1]) state.showMeeting(review[1])
}
// The Inbox opened with proposals and nothing focused: the first meeting item takes the focus, so Enter and J work at once.
let inboxShown = false
Alpine.effect(() => {
  const here = state.view === 'focus' && state.meetingGroups.length > 0
  if (here && !inboxShown) setTimeout(() => state.focusFirstMeetingItem(), 50)
  inboxShown = here
})
// While a meeting records in this tab, what comes on screen is logged with its time (n_izim2g).
let lastOnScreen = ''
Alpine.effect(() => {
  const key = [state.view, state.selectedId, state.screenId, state.featureId, state.sitemapPanel, state.rec?.id].join('|')
  if (key === lastOnScreen) return
  lastOnScreen = key
  if (state.rec) state.logOnScreen()
})
function badgeIcon(initials: string, color: string, connected: boolean, waiting: number): string {
  const letters = initials.slice(0, 3)
  const size = letters.length > 2 ? 11 : letters.length > 1 ? 14 : 18
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
    `<rect x="1" y="1" width="30" height="30" rx="8" fill="${xml(connected ? color : '#9ca3af')}"/>`,
    `<text x="16" y="16.5" text-anchor="middle" dominant-baseline="central" font-family="-apple-system,system-ui,sans-serif" font-weight="700" font-size="${size}" fill="${connected ? '#fff' : '#f3f4f6'}">${xml(letters)}</text>`,
    waiting ? '<circle cx="25" cy="7" r="7" fill="#f24822" stroke="#fff" stroke-width="2"/>' : '',
    '</svg>',
  ].join('')
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
Alpine.effect(() => {
  const waiting = state.pairRequests.length + state.siteRequests.length + state.tailnet.asking.length + (state.relay.waiting?.length ?? 0)
  const name = typeof state.project.name === 'string' && state.project.name ? state.project.name : ''
  const base = name ? `${name} · grndwrk` : 'grndwrk'
  document.title = tabTitle(waiting ? `(${waiting}) Allow to send comments · ${name || 'grndwrk'}` : base)
  const icon = document.querySelector<HTMLLinkElement>('link[rel=icon]')
  if (icon) icon.href = badgeIcon(state.projectInitials || 'G', state.projectColor, state.live, waiting)
})

// New comments through the relay join the tab's title: "(2 new) Clinic · grndwrk".
// Opening one in the panel marks it seen (src/shared/unseen.ts).
function tabTitle(title: string): string {
  const fresh = state.newComments.length
  if (!fresh) return title
  return title.startsWith('(') ? title.replace(/ · /, ` · ${fresh} new · `) : `(${fresh} new) ${title}`
}
Alpine.effect(() => {
  const n = state.selectedId ? state.nodes[state.selectedId] : null
  if (n) queueMicrotask(() => state.markSeen(n))
})
/** Nodes were loaded once, so any that show up later arrived while this tab was open. */
let loadedOnce = false

/**
 * A comment to open once nodes are loaded: from a node:open event, or
 * #write=<id> (its title, to write it) or #reply=<id> (its reply box, to say
 * what is still wrong after a reject) when grndwrk opened this tab.
 */
const opening = /^#(write|reply|open)=([A-Za-z0-9_-]+)$/.exec(location.hash)
let writeWhenLoaded = opening?.[2] ?? ''
let replyWhenLoaded = opening?.[1] === 'reply'
/** #open=<id>: a thought found in All projects, opened on its own project's page. */
let onlyOpen = opening?.[1] === 'open'
if (writeWhenLoaded) history.replaceState(null, '', location.pathname + location.search)

async function reload() {
  try {
    const nodes = await fetchNodes()
    const before = loadedOnce ? new Set(Object.keys(state.nodes)) : null
    state.replaceAll(nodes)
    if (before) state.noteArrived(nodes.map((n) => n.id).filter((id) => !before.has(id)))
    loadedOnce = true
    if (writeWhenLoaded && state.nodes[writeWhenLoaded]) {
      if (onlyOpen) state.goToNode(writeWhenLoaded)
      else state.writeComment(writeWhenLoaded, replyWhenLoaded)
      writeWhenLoaded = ''
      replyWhenLoaded = false
      onlyOpen = false
    }
  } catch (err) {
    state.flash(err instanceof Error ? err.message : String(err))
  }
}

const handlers = {
  // On every (re)connect, fetch the full list, since events may have been missed while away.
  onOpen: () => {
    state.live = true
    state.retryUnsaved()
    void reload()
    void fetchProject().then((p) => (state.project = p))
    void state.loadReadiness()
    void state.loadDeliverables()
    void state.loadScreens()
    void state.loadFeatures()
    void state.loadMeetings()
    void state.loadRecording()
    void state.loadPersonas()
    void state.loadPairRequests()
    void state.loadSiteRequests()
    void state.loadRelay()
    void state.loadAuthors()
    void state.loadViews()
    void state.loadReleases()
    void state.loadShared()
    void state.loadWaiting()
    void state.loadDiscuss()
    void state.loadShots()
    void state.loadRuntime()
    void state.loadRulesDoNotFit()
    if (state.view === 'docs') void state.loadDocs()
  },
  onError: () => {
    state.live = false
  },
  onEvent: (event: ServerEvent) => {
    if (event.type === 'node:upsert') {
      const arrived = loadedOnce && !state.nodes[event.node.id]
      state.upsert(event.node)
      // A thread may have gained a "Rules do not fit" entry, listed on Status.
      state.rulesDoNotFitSoon()
      if (arrived) state.noteArrived([event.node.id])
      // Thoughts that came by git (a pull) have no `by:`: who committed them is read again shortly.
      if (!state.authorOf(event.node)) {
        clearTimeout(authorsTimer)
        authorsTimer = setTimeout(() => void state.loadAuthors(), 5000)
      }
    }
    else if (event.type === 'node:delete') state.removeLocal(event.id)
    else if (event.type === 'node:open') {
      // The node may arrive a moment after the request to open it.
      if (state.nodes[event.id]) state.writeComment(event.id, event.reply === true)
      else {
        writeWhenLoaded = event.id
        replyWhenLoaded = event.reply === true
        onlyOpen = false
      }
    }
    else if (event.type === 'pair:request') state.addPairRequest(event.request)
    else if (event.type === 'pair:done') state.dropPairRequest(event.id)
    else if (event.type === 'site:request') state.addSiteRequest(event.origin)
    else if (event.type === 'device:request') state.addDeviceRequest(event.device)
    else if (event.type === 'device:done') void state.loadSiteRequests()
    else if (event.type === 'relay:waiting') void state.loadRelay()
    else if (event.type === 'meeting:ask') state.askedToStart(event.title)
    else if (event.type === 'meeting:live') {
      if (state.rec?.id === event.id) void state.loadLive()
    }
    else if (event.type === 'site:done') {
      state.dropSiteRequest(event.origin)
      void state.loadSiteRequests()
    }
    else if (event.type === 'file:change' && event.path.startsWith('shots/')) void state.loadShots()
    else if (event.type === 'file:change' && event.path.startsWith('meetings/')) void state.loadMeetings()
    else if (event.type === 'file:change' && event.path.startsWith('proof/')) {
      const id = event.path.split('/')[1]
      if (id && state.selectedId === id) void state.loadProof(id)
    }
    else if (event.type === 'file:change' && event.path.startsWith('waiting/')) void state.loadWaiting()
    else if (event.type === 'file:change' && event.path.startsWith('discuss/')) void state.loadDiscuss()
    else if (event.type === 'file:change' && event.path.startsWith('views/')) void state.loadViews()
    // What init installed, and Keep mine: the rule files that differ, on Status (n_d4yjtm).
    else if (event.type === 'file:change' && event.path === 'commands.json') void fetchProject().then((p) => (state.project = p))
    else if (event.type === 'file:change' && event.path.startsWith('releases/')) void state.loadReleases()
    // The team map's files, fetched into .grndwrk/shared/: principles, segments.
    else if (event.type === 'file:change' && event.path.startsWith('shared/')) state.sharedSoon()
    else if (event.type === 'file:change' && event.path === 'project.md') {
      void fetchProject().then((p) => (state.project = p))
      void state.loadRuntime()
      // project.md names the product this project is a platform of.
      state.sharedSoon()
      void state.loadWaiting()
    } else if (event.type === 'file:change' && event.path.startsWith('readiness/')) {
      void state.loadReadiness()
      if (state.view === 'docs') void state.loadDocs()
    } else if (event.type === 'file:change' && event.path.startsWith('screens/')) {
      void state.loadScreens()
    } else if (event.type === 'file:change' && (event.path.startsWith('features/') || event.path.startsWith('threads/f_'))) {
      void state.loadFeatures()
    } else if (event.type === 'file:change' && event.path.startsWith('personas/')) {
      void state.loadPersonas()
    } else if (event.type === 'file:change' && (event.path.startsWith('stories/') || event.path.startsWith('outputs/'))) {
      void state.loadDeliverables()
      if (event.path.startsWith('outputs/personas')) void state.loadPersonas()
    }
  },
}

/**
 * Only the tab in view keeps a live connection. Browsers allow six open
 * connections per site across all tabs, and each live connection holds one,
 * so a handful of open tabs would leave none for loading or saving.
 * A tab coming back into view reconnects and reloads everything.
 */
let source: { close(): void } | null = null
let authorsTimer: ReturnType<typeof setTimeout> | undefined
function connect() {
  if (!source) source = subscribe(handlers)
}
function disconnect() {
  source?.close()
  source = null
}
document.addEventListener('visibilitychange', () => {
  // Out of view, maybe closing: what was typed is saved now, not after the pause.
  if (document.hidden) state.flushAll()
  document.hidden ? disconnect() : connect()
})
// In the background, say now and then that this tab is still open, without a
// connection: grndwrk then leaves it to this tab after a restart instead of
// opening another one. (Browsers slow down background timers; often enough.)
// Its answer also keeps the tab's icon honest: grey once grndwrk stops answering.
function stillOpen() {
  if (!document.hidden || PAGE) return
  fetch('/api/tab', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mic: micState }) })
    .then((r) => (state.live = r.ok))
    .catch(() => (state.live = false))
}
setInterval(stillOpen, 30_000)
stillOpen()
window.addEventListener('pagehide', (e) => {
  disconnect()
  // Closed, not kept for going back: grndwrk opens a new tab next time instead of waiting for this one.
  if (!e.persisted && !PAGE) navigator.sendBeacon('/api/tab?gone=1')
})
if (!document.hidden) connect()

/**
 * Starting and stopping a meeting from the product's Comment button (n_izim2g).
 * This tab records, so the button asks it, maybe while it is in the
 * background: it keeps a held request at grndwrk, which answers it at once
 * when the button asks (a held request's answer is never slowed down in the
 * background, only timers are). One map tab at a time waits (a Web Lock), so
 * open tabs do not use up the browser's connections; the tab that records
 * waits too, for the button's Stop. It says its microphone permission, so
 * the button knows before asking whether the map can record without a prompt.
 */
let micState: 'granted' | 'prompt' | 'denied' | 'unknown' = 'unknown'
async function watchMic() {
  try {
    const p = await navigator.permissions.query({ name: 'microphone' as PermissionName })
    micState = p.state
    p.addEventListener('change', () => {
      micState = p.state
      // Said at once, so the button does not offer a start the map cannot make without asking.
      void fetch('/api/tab', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mic: micState }) }).catch(() => {})
    })
  } catch {
    // Safari before 16, or no Permissions API for the microphone: the start is tried and says what came of it.
  }
}
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
async function answerCommand(rid: string, body: Record<string, unknown>) {
  await fetch(`/api/meetings/remote/${rid}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {})
}
let waiting = false
/** Wait for the button, while `keep` holds. One loop per tab. */
async function waitForButton(keep: () => boolean) {
  if (waiting) return
  waiting = true
  try {
    while (keep()) {
      let res: Response
      try {
        res = await fetch('/api/tab/wait', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mic: micState, recording: state.recordingHereId }) })
      } catch {
        await pause(3000)
        continue
      }
      if (res.status !== 200) {
        if (res.status !== 204) await pause(3000)
        continue
      }
      const { command } = (await res.json().catch(() => ({}))) as { command?: { rid: string; kind: string; title?: string; id?: string } }
      if (!command?.rid) continue
      if (command.kind === 'start') {
        // Never longer than the button waits: a browser that holds the microphone back from a tab in the background says nothing.
        const gaveUp = { late: false }
        const r = await Promise.race([state.startFromButton(command.title ?? '', gaveUp), pause(5000).then(() => ((gaveUp.late = true), { result: 'timeout' as const }))])
        await answerCommand(command.rid, r)
      } else if (command.kind === 'stop' && command.id) {
        await answerCommand(command.rid, { result: (await state.stopFromButton(command.id)) ? 'stopped' : 'failed' })
      }
    }
  } finally {
    waiting = false
  }
}
if (!PAGE) {
  void watchMic()
  const forever = () => true
  // Holding the lock, it waits for good; while this tab's own recording loop runs, it tries again a second later.
  const hold = async () => {
    for (;;) {
      await waitForButton(forever)
      await pause(1000)
    }
  }
  if (navigator.locks?.request) void navigator.locks.request('grndwrk.meeting-wait', hold)
  else void hold()
  // A tab that records without holding the lock still waits, for the button's Stop.
  Alpine.effect(() => {
    if (state.rec?.state === 'recording' && state.recElapsed >= 0 && state.recordingHereId) void waitForButton(() => !!state.recordingHereId)
  })
}
