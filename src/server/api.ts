import type { IncomingMessage, ServerResponse } from 'node:http'
import { firstAuthors, gitUser } from './authors.js'
import { basename, dirname } from 'node:path'
import { BadInput, NotFound, ReadOnly, type NodeStore } from '../store/nodes.js'
import { readProject, KICKOFF_STEPS, writeFields, writeKickoff, writePages } from '../store/project.js'
import { MAX_IMAGE_BYTES, readImage, removeFiles, saveImage } from '../store/files.js'
import { markAnswered, readReadiness, setFocusLater } from '../store/readiness.js'
import { createStory, listStories, readDraft, readOutput, updateStory } from '../store/stories.js'
import { listScreens, placeShot, updateScreen, type ScreenEdit } from '../store/screens.js'
import { createPersona, deletePersona, listPersonas, settleAudienceName, updatePersona } from '../store/personas.js'
import { createSegment, deleteSegment, listSegments, setOnlyHere, updateSegment } from '../store/segments.js'
import { createFeature, deleteFeature, listFeatures, updateFeature } from '../store/features.js'
import { readShared, sameAsShared, segmentsWithShared } from '../store/shared.js'
import type { SharedSync } from '../shared-store/shared.js'
import { createView, deleteView, listViews, updateView, ViewProblem } from '../store/views.js'
import { listReleases } from '../store/releases.js'
import { listShots, readShot } from '../store/shots.js'
import { changeOwnEntry, EntryRefused, removeOwnEntry } from '../store/threads.js'
import { PROOFS, proofSetting, rememberedApp, setProof, type Proof } from '../store/local.js'
import { listProof, openProof } from '../store/proof.js'
import { applyMeeting, deleteMeeting, listMeetings, readTranscript, undoMeetingItem } from '../store/meetings.js'
import { addFollowUp, askLive, liveProblem, liveStatus, markSuggestion, startLive } from './live.js'
import { isMeetingId, proposeMeeting, ProposeRefused, proposeState, stopProposal } from './propose.js'
import { addAudio, addLog, currentMeeting, isTrack, meetingInfo, setTranscriberModel, startMeeting, stopMeeting, transcribe, transcriber } from './meeting.js'
import { LinkRefused } from '../store/fs.js'
import { today } from '../store/frontmatter.js'
import { docOnDisk, listDocs, readDoc } from './docs.js'
import { PERSONA_CHOICES, PERSONA_LISTS, PERSONA_SECTIONS, type NodeInput, type PersonaInSegment } from '../shared/types.js'
import { WAITING_OWNER } from '../shared/waiting.js'
import { broadcast, noteTab, subscribe, type NodeSync } from './events.js'
import { answerCommand, noteMic, waitForCommand } from './meeting-remote.js'
import { readDiscuss, readWaiting, setAnswerBy, setDiscuss, setPersonalInfo, setWaiting } from '../store/waiting.js'
import type { Pairings } from './pairing.js'
import type { Sites } from './sites.js'
import type { Tailnet } from './tailnet.js'
import { openTarget } from '../opener.js'
import { testedInMap } from './feedback.js'
import type { RelaySync } from '../relay/sync.js'
import { ownRelay } from '../relay/config.js'

interface Ctx {
  gwDir: string
  store: NodeStore
  nodes: NodeSync
  /** Phones asking to send comments, when `--lan` is on. */
  pairings?: Pairings
  /** Where the product runs behind the comment proxy, when `--app` is on. */
  runtime?: { app?: string }
  /** Local sites asking to send comments from the Comment button they load. */
  sites?: Sites
  /** With --tailscale: devices on the tailnet allowed to open the product. */
  tailnet?: Tailnet
  /** This project's mailbox at the team's relay, when it has one. */
  relay?: RelaySync
  /** The team map's sync, when the project is on a store. */
  shared?: SharedSync
}

/** Handles /api/*. Returns false when the request is not an API route. */
export async function handleApi(req: IncomingMessage, res: ServerResponse, ctx: Ctx): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (!url.pathname.startsWith('/api/')) return false
  const method = req.method ?? 'GET'
  const nodeMatch = url.pathname.match(/^\/api\/nodes\/([^/]+)$/)
  const filesMatch = url.pathname.match(/^\/api\/nodes\/([^/]+)\/files$/)

  try {
    // Images come as their own bytes, not JSON. A cross site page cannot send
    // an image content type without asking first, which we never allow.
    if (filesMatch && method === 'POST') {
      const id = decodeURIComponent(filesMatch[1])
      // A thought, a screen or a persona: pictures in notes, and in thread replies and answers.
      const known = (await ctx.store.get(id).then(() => true, () => false)) ||
        (await listScreens(ctx.gwDir)).some((s) => s.id === id) ||
        (await listPersonas(ctx.gwDir)).some((p) => p.id === id)
      if (!known) throw new NotFound(id)
      const type = (req.headers['content-type'] ?? '').split(';')[0].trim()
      const data = await readRaw(req, MAX_IMAGE_BYTES)
      try {
        return send(res, 201, await saveImage(ctx.gwDir, id, type, data))
      } catch (err) {
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
    }

    // A meeting's sound, as raw bytes like a picture: a page on another site cannot send an audio type without asking first.
    const audioMatch = url.pathname.match(/^\/api\/meetings\/([A-Za-z0-9_-]{1,64})\/audio$/)
    if (audioMatch && method === 'POST') {
      if (!/^audio\//.test(String(req.headers['content-type'] ?? ''))) throw new BadInput('Send the sound as audio/webm')
      // Which track (n_jkh6el): the microphone, or a call's tab sound; one of two fixed names, never a file name from outside.
      const track = url.searchParams.get('track') ?? 'mic'
      if (!isTrack(track)) throw new BadInput('The track is mic or call')
      const start = Number(url.searchParams.get('start'))
      try {
        await addAudio(ctx.gwDir, audioMatch[1], await readRaw(req, 20_000_000), track, Number.isFinite(start) && start > 0 ? start : undefined)
      } catch (err) {
        throw new BadInput((err as Error).message)
      }
      // A Live meeting that went on while grndwrk restarted: live help picks up again (it does nothing for any other meeting).
      void startLive(ctx.gwDir, ctx.store, audioMatch[1], { onChange: liveChanged(audioMatch[1]) }).catch(() => {})
      return send(res, 200, { ok: true })
    }

    if ((method === 'POST' || method === 'PATCH') && !isJson(req)) return send(res, 415, { error: 'Send JSON' })

    // Colleagues through the relay: who has joined, open invites, and inviting someone by name.
    if (url.pathname === '/api/relay' && method === 'GET') {
      if (!ctx.relay) return send(res, 200, { connected: false, deployed: !!(await ownRelay()) })
      return send(res, 200, { connected: true, ...(await ctx.relay.summary()) })
    }
    if (url.pathname === '/api/relay/invites' && method === 'POST') {
      if (!ctx.relay) throw new BadInput('This project has no relay yet. Run grndwrk relay add, or relay join with a team link')
      const { name } = (await readBody(req)) as { name?: unknown }
      try {
        return send(res, 201, await ctx.relay.invite(typeof name === 'string' ? name : ''))
      } catch (err) {
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
    }
    // An open invite's link again, for someone invited earlier: only when asked, never in the summary.
    const linkMatch = url.pathname.match(/^\/api\/relay\/invites\/([a-f0-9]{32})\/link$/)
    if (linkMatch && method === 'POST') {
      const found = await ctx.relay?.inviteAgain(linkMatch[1])
      if (!found) throw new NotFound(linkMatch[1])
      return send(res, 200, found)
    }
    const joinMatch = url.pathname.match(/^\/api\/relay\/joins\/([a-f0-9]{32})$/)
    if (joinMatch && method === 'POST') {
      if (!ctx.relay) throw new NotFound(joinMatch[1])
      const { allow } = (await readBody(req)) as { allow?: unknown }
      if (typeof allow !== 'boolean') throw new BadInput('Say whether to allow it: { allow }')
      await ctx.relay.answerJoin(joinMatch[1], allow)
      return send(res, 200, { connected: true, ...(await ctx.relay.summary()) })
    }
    const relayMatch = url.pathname.match(/^\/api\/relay\/(phones|invites)\/([a-f0-9]{32})$/)
    if (relayMatch && method === 'DELETE') {
      if (!ctx.relay) throw new NotFound(relayMatch[2])
      await (relayMatch[1] === 'phones' ? ctx.relay.removePhone(relayMatch[2]) : ctx.relay.removeInvite(relayMatch[2]))
      return send(res, 200, { connected: true, ...(await ctx.relay.summary()) })
    }

    const testedMatch = url.pathname.match(/^\/api\/nodes\/([^/]+)\/tested$/)
    if (testedMatch && method === 'POST') {
      const id = decodeURIComponent(testedMatch[1])
      const state = await testedInMap(ctx.store, id, await readBody(req))
      return send(res, 200, { state, node: await ctx.store.get(id) })
    }

    // A comment through the relay opened in the panel: `seen:` the first time anyone does.
    const seenMatch = url.pathname.match(/^\/api\/nodes\/([^/]+)\/seen$/)
    if (seenMatch && method === 'POST') {
      const change = await ctx.store.markSeen(decodeURIComponent(seenMatch[1]))
      if (change.upserted.length) await ctx.nodes.sync()
      return send(res, 200, { seen: change.upserted.length > 0 })
    }

    // Who typed an answer, when a group answered together (n_j9etd3).
    const byMatch = url.pathname.match(/^\/api\/threads\/((?:n|p|pe|sg|f)_[A-Za-z0-9_-]{1,60})\/(\d{9,13}-[a-z0-9]{2})\/by$/)
    if (byMatch && method === 'POST') {
      const [, owner, run] = byMatch
      const input = (await readBody(req)) as { by?: unknown }
      if (input.by !== null && (typeof input.by !== 'string' || input.by.length > 60)) throw new BadInput('by must be a name, or null')
      const kind = await threadOwner(ctx, owner)
      if (!kind) throw new NotFound(owner)
      try {
        const out = await setAnswerBy(ctx.gwDir, owner, run, input.by as string | null)
        if (kind === 'node') await ctx.nodes.sync()
        broadcast({ type: 'file:change', path: 'waiting/' })
        return send(res, 200, out)
      } catch (err) {
        if (err instanceof EntryRefused) return send(res, 409, { error: err.message })
        throw err
      }
    }

    // The person's own answer in a thread: taken back just after (undo), or changed later.
    const entryMatch = url.pathname.match(/^\/api\/threads\/((?:n|p|pe|sg|f)_[A-Za-z0-9_-]{1,60})\/(\d{9,13}-[a-z0-9]{2})(\/undo)?$/)
    if (entryMatch && ((entryMatch[3] && method === 'POST') || (!entryMatch[3] && method === 'PATCH'))) {
      const [, owner, run, undo] = entryMatch
      const input = (await readBody(req)) as { text?: unknown; keep?: unknown }
      const kind = await threadOwner(ctx, owner)
      if (!kind) throw new NotFound(owner)
      try {
        let now = run
        if (undo) await removeOwnEntry(ctx.gwDir, owner, run, typeof input.text === 'string' ? input.text : undefined)
        else {
          if (typeof input.text !== 'string' || input.text.length > 20_000) throw new BadInput('text must be the answer')
          now = await changeOwnEntry(ctx.gwDir, owner, run, input.text, input.keep === true)
        }
        if (kind === 'node') await ctx.nodes.sync()
        return send(res, 200, { kind, run: undo ? null : now, item: await threadItem(ctx, kind, owner) })
      } catch (err) {
        if (err instanceof EntryRefused) return send(res, 409, { error: err.message })
        throw err
      }
    }

    // A map tab in the background, saying it is still open.
    if (url.pathname === '/api/tab' && method === 'POST') {
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, { error: 'Only from the map' })
      noteTab(url.searchParams.get('gone') === '1')
      // Its microphone permission, so the product's button knows before it asks to start a meeting (n_izim2g).
      if (url.searchParams.get('gone') !== '1') noteMic(((await readBody(req).catch(() => ({}))) as { mic?: unknown }).mic)
      res.writeHead(204).end()
      return true
    }
    // A map tab waiting for the product's button to start or stop a meeting (n_izim2g): held until asked, or 25 s.
    // POST with JSON, so another site cannot hold one without asking first.
    if (url.pathname === '/api/tab/wait' && method === 'POST') {
      if (!mapOnly(req)) return send(res, 403, { error: 'Only from the map' })
      const b = (await readBody(req)) as { mic?: unknown; recording?: unknown }
      noteMic(b.mic)
      noteTab()
      waitForCommand(res, typeof b.recording === 'string' ? b.recording : '')
      return true
    }
    const remoteMatch = url.pathname.match(/^\/api\/meetings\/remote\/(rq_[a-f0-9]{16})$/)
    if (remoteMatch && method === 'POST') {
      if (!mapOnly(req)) return send(res, 403, { error: 'Only from the map' })
      const b = (await readBody(req)) as { result?: unknown; id?: unknown; problem?: unknown }
      if (!answerCommand(remoteMatch[1], b)) throw new NotFound(remoteMatch[1])
      return send(res, 200, { ok: true })
    }
    if (url.pathname === '/api/events' && method === 'GET') {
      subscribe(res)
      return true
    }
    // Phones asking to send comments, answered by the person at the Mac. Only on this machine.
    if (url.pathname === '/api/pair' && method === 'GET') {
      return send(res, 200, ctx.pairings?.list() ?? [])
    }
    const pairMatch = url.pathname.match(/^\/api\/pair\/(pair_[a-f0-9]{12})$/)
    if (pairMatch && method === 'POST') {
      const body = (await readBody(req)) as { allow?: unknown }
      if (!(await ctx.pairings?.answer(pairMatch[1], body.allow === true))) throw new NotFound(pairMatch[1])
      return send(res, 200, { ok: true })
    }
    // Local sites asking to send comments, answered in the map. Only from the map's own page.
    if (url.pathname === '/api/sites' && method === 'GET') {
      return send(res, 200, { asking: ctx.sites?.list() ?? [], allowed: (await ctx.sites?.allowedList()) ?? [], devices: await devicesOf(ctx.tailnet) })
    }
    if (url.pathname === '/api/sites' && method === 'POST') {
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, { error: 'Only from the map' })
      const body = (await readBody(req)) as { origin?: unknown; device?: unknown; allow?: unknown; remove?: unknown }
      // A device on the tailnet (--tailscale), by its address.
      if (typeof body.device === 'string') {
        const ip = body.device
        const done = body.remove === true ? await ctx.tailnet?.remove(ip) : await ctx.tailnet?.answer(ip, body.allow === true)
        if (!done) throw new NotFound(ip)
        return send(res, 200, { allowed: (await ctx.sites?.allowedList()) ?? [], devices: await devicesOf(ctx.tailnet) })
      }
      const origin = typeof body.origin === 'string' ? body.origin : ''
      const done = body.remove === true ? await ctx.sites?.remove(origin) : await ctx.sites?.answer(origin, body.allow === true)
      if (!done) throw new NotFound(origin)
      return send(res, 200, { allowed: (await ctx.sites?.allowedList()) ?? [] })
    }
    // Where to open a screen: the proxy with the Comment button, or the address --app was given last time.
    if (url.pathname === '/api/runtime' && method === 'GET') {
      const remembered = await rememberedApp(ctx.gwDir, (await readProject(ctx.gwDir)).data.app)
      return send(res, 200, { app: ctx.runtime?.app ?? (typeof remembered === 'string' ? remembered : null), proxied: !!ctx.runtime?.app, proof: await proofSetting(ctx.gwDir) })
    }
    // What this person wants to see of the agent's own test runs, kept on this machine (n_1mp8q0).
    if (url.pathname === '/api/local' && method === 'PATCH') {
      const b = (await readBody(req)) as { proof?: unknown }
      if (!PROOFS.includes(b.proof as Proof)) throw new BadInput(`proof is one of ${PROOFS.join(', ')}`)
      await setProof(ctx.gwDir, b.proof as Proof)
      return send(res, 200, { proof: b.proof })
    }
    const proofMatch = url.pathname.match(/^\/api\/proof\/([a-z]{1,3}_[A-Za-z0-9_-]{1,60})$/)
    if (proofMatch && method === 'GET') return send(res, 200, await listProof(ctx.gwDir, proofMatch[1]))
    if (url.pathname === '/api/shots' && method === 'GET') {
      return send(res, 200, await listShots(ctx.gwDir))
    }
    // Put a picture on a screen, from the map: { file: "ios/App-2.jpg", screen: "p_home" }, or screen "" to take it off.
    if (url.pathname === '/api/shots/place' && method === 'POST') {
      const input = (await readBody(req)) as { file?: unknown; screen?: unknown }
      if (typeof input.file !== 'string' || typeof input.screen !== 'string') throw new BadInput('Say which picture and which screen')
      if (!(await listShots(ctx.gwDir)).some((s) => s.file === input.file)) throw new NotFound(input.file)
      if (!(await placeShot(ctx.gwDir, input.file, input.screen))) throw new NotFound(input.screen)
      return send(res, 200, await listScreens(ctx.gwDir))
    }
    // The documents that steer Claude in the product, with what the last check found in each; readable and editable from the map.
    if (url.pathname === '/api/docs' && method === 'GET') {
      return send(res, 200, await listDocs(ctx.gwDir, (await readReadiness(ctx.gwDir)).foundations))
    }
    if (url.pathname === '/api/docs/file' && method === 'GET') {
      return send(res, 200, await readDoc(ctx.gwDir, (await readReadiness(ctx.gwDir)).foundations, url.searchParams.get('path') ?? ''))
    }
    // Open a document in the person's own editor: grndwrk shows them, it does not write them.
    if (url.pathname === '/api/docs/open' && method === 'POST') {
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, { error: 'Only from the map' })
      const b = (await readBody(req)) as { path?: unknown }
      const full = await docOnDisk(ctx.gwDir, (await readReadiness(ctx.gwDir)).foundations, typeof b.path === 'string' ? b.path : '')
      await openTarget(full)
      return send(res, 200, { opened: true })
    }
    if (url.pathname === '/api/stories' && method === 'GET') {
      return send(res, 200, await listStories(ctx.gwDir))
    }
    // A story written or changed in the map: from a thought, or its title, status, text or "Not now".
    if (url.pathname === '/api/stories' && method === 'POST') {
      const b = (await readBody(req)) as { title?: unknown; from?: unknown; body?: unknown }
      try {
        const story = await createStory(ctx.gwDir, {
          title: typeof b.title === 'string' ? b.title : '',
          from: Array.isArray(b.from) ? b.from.filter((x): x is string => typeof x === 'string') : [],
          ...(typeof b.body === 'string' ? { body: b.body.slice(0, 20_000) } : {}),
        })
        return send(res, 201, story)
      } catch (err) {
        if (err instanceof LinkRefused) throw err
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
    }
    const storyMatch = url.pathname.match(/^\/api\/stories\/(s_[A-Za-z0-9_-]{1,60})$/)
    if (storyMatch && method === 'PATCH') {
      const b = (await readBody(req)) as Record<string, unknown>
      const text = (v: unknown) => (typeof v === 'string' ? v : undefined)
      let story: Awaited<ReturnType<typeof updateStory>>
      try {
        story = await updateStory(ctx.gwDir, storyMatch[1], {
          title: text(b.title),
          status: text(b.status),
          body: typeof b.body === 'string' ? b.body.slice(0, 20_000) : undefined,
          later: b.later === null ? null : text(b.later),
        })
      } catch (err) {
        if (err instanceof LinkRefused) throw err
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
      if (!story) throw new NotFound(storyMatch[1])
      return send(res, 200, story)
    }
    if (url.pathname === '/api/screens' && method === 'GET') {
      return send(res, 200, await listScreens(ctx.gwDir))
    }
    const screenMatch = url.pathname.match(/^\/api\/screens\/([A-Za-z0-9_-]{1,64})$/)
    if (screenMatch && method === 'PATCH') {
      const screen = await updateScreen(ctx.gwDir, screenMatch[1], parseScreenEdit(await readBody(req)))
      if (!screen) throw new NotFound(screenMatch[1])
      return send(res, 200, screen)
    }
    if (url.pathname === '/api/personas' && method === 'GET') {
      return send(res, 200, await listPersonas(ctx.gwDir))
    }
    if (url.pathname === '/api/personas' && method === 'POST') {
      const b = (await readBody(req)) as { name?: unknown; summary?: unknown }
      try {
        const persona = await createPersona(ctx.gwDir, { name: typeof b.name === 'string' ? b.name : '', ...(typeof b.summary === 'string' ? { summary: b.summary.slice(0, 2_000) } : {}) })
        return send(res, 201, persona)
      } catch (err) {
        if (err instanceof LinkRefused) throw err
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
    }
    // A name on screens that is no persona: made one, merged into one, or taken off every screen.
    if (url.pathname === '/api/personas/settle' && method === 'POST') {
      const b = (await readBody(req)) as { name?: unknown; to?: unknown }
      const name = typeof b.name === 'string' ? b.name.trim().slice(0, 200) : ''
      const to = b.to === 'new' || b.to === 'remove' ? b.to : typeof b.to === 'string' && /^pe_[A-Za-z0-9_-]{1,60}$/.test(b.to) ? { persona: b.to } : null
      if (!name || !to) throw new BadInput('name and to (new, remove or a persona id) are needed')
      try {
        return send(res, 200, { persona: await settleAudienceName(ctx.gwDir, name, to) })
      } catch (err) {
        if (err instanceof LinkRefused) throw err
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
    }
    const personaMatch = url.pathname.match(/^\/api\/personas\/(pe_[A-Za-z0-9_-]{1,60})$/)
    if (personaMatch && method === 'PATCH') {
      const b = (await readBody(req)) as Record<string, unknown>
      const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined)
      let persona: Awaited<ReturnType<typeof updatePersona>>
      try {
        const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 200)).slice(0, 60) : undefined)
        persona = await updatePersona(ctx.gwDir, personaMatch[1], {
          name: text(b.name, 200),
          summary: text(b.summary, 2_000),
          ...Object.fromEntries(Object.keys(PERSONA_CHOICES).map((k) => [k, text(b[k], 60)])),
          ...Object.fromEntries(PERSONA_LISTS.map((k) => [k, words(b[k])])),
          ...(b.segments && typeof b.segments === 'object' && !Array.isArray(b.segments) ? { segments: segmentsInput(b.segments as Record<string, unknown>) } : {}),
          ...Object.fromEntries(PERSONA_SECTIONS.map((k) => [k, text(b[k], 20_000)])),
          ...(typeof b.confirmed === 'boolean' ? { confirmed: b.confirmed } : {}),
          body: text(b.body, 50_000),
        })
      } catch (err) {
        if (err instanceof LinkRefused) throw err
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
      if (!persona) throw new NotFound(personaMatch[1])
      return send(res, 200, persona)
    }
    if (personaMatch && method === 'DELETE') {
      if (!(await deletePersona(ctx.gwDir, personaMatch[1]))) throw new NotFound(personaMatch[1])
      res.writeHead(204).end()
      return true
    }
    // Views of the map saved for everyone, one file each in views/.
    if (url.pathname === '/api/views' && method === 'GET') return send(res, 200, await listViews(ctx.gwDir))
    // What went out when: written by the agent or /release, only read here.
    if (url.pathname === '/api/releases' && method === 'GET') return send(res, 200, await listReleases(ctx.gwDir))
    if (url.pathname === '/api/views' && method === 'POST') {
      const me = await gitUser(ctx.gwDir)
      try {
        return send(res, 201, await createView(ctx.gwDir, (await readBody(req)) as unknown as Record<string, unknown>, me ? { by: me } : {}))
      } catch (err) {
        if (err instanceof ViewProblem) throw new BadInput(err.message)
        throw err
      }
    }
    const viewMatch = url.pathname.match(/^\/api\/views\/(v_[a-z0-9]{6})$/)
    if (viewMatch && method === 'PATCH') {
      let view: Awaited<ReturnType<typeof updateView>>
      try {
        view = await updateView(ctx.gwDir, viewMatch[1], (await readBody(req)) as unknown as Record<string, unknown>)
      } catch (err) {
        if (err instanceof ViewProblem) throw new BadInput(err.message)
        throw err
      }
      if (!view) throw new NotFound(viewMatch[1])
      return send(res, 200, view)
    }
    if (viewMatch && method === 'DELETE') {
      if (!(await deleteView(ctx.gwDir, viewMatch[1]))) throw new NotFound(viewMatch[1])
      res.writeHead(204).end()
      return true
    }
    if (url.pathname === '/api/segments' && method === 'GET') {
      // The team map's segments with the project's own, marked shared (read only here).
      return send(res, 200, await segmentsWithShared(ctx.gwDir))
    }
    // The team map (n_f4z880): what this project reads of it, and how the sync is doing.
    if (url.pathname === '/api/shared' && method === 'GET') {
      const shared = await readShared(ctx.gwDir)
      const sync = ctx.shared ? { error: ctx.shared.error ?? null, strays: await ctx.shared.strays().catch(() => []) } : null
      return send(res, 200, { ...shared, sync })
    }
    // A team principle that does not fit this project: shown dimmed as "Not for this project" (`shared_except`).
    if (url.pathname === '/api/shared/except' && method === 'POST') {
      const b = (await readBody(req)) as { id?: unknown; on?: unknown }
      if (typeof b.id !== 'string' || !/^n_[A-Za-z0-9_-]{1,60}$/.test(b.id) || typeof b.on !== 'boolean') throw new BadInput('Send { id, on }')
      const { except } = await readShared(ctx.gwDir)
      const next = b.on ? [...new Set([...except, b.id])] : except.filter((x) => x !== b.id)
      await writeFields(ctx.gwDir, { shared_except: next.length ? next : '' })
      return send(res, 200, await readShared(ctx.gwDir))
    }
    const segmentAct = url.pathname.match(/^\/api\/segments\/(sg_[A-Za-z0-9_-]{1,60})\/(same-as|only-here)$/)
    if (segmentAct && method === 'POST') {
      const b = (await readBody(req)) as { segment?: unknown; on?: unknown }
      if (segmentAct[2] === 'same-as') {
        if (typeof b.segment !== 'string') throw new BadInput('Name the team map\'s segment: { segment }')
        const done = await sameAsShared(ctx.gwDir, segmentAct[1], b.segment)
        if (!done) throw new NotFound(segmentAct[1])
        return send(res, 200, done)
      }
      if (typeof b.on !== 'boolean') throw new BadInput('Send { on }')
      const segment = await setOnlyHere(ctx.gwDir, segmentAct[1], b.on)
      if (!segment) throw new NotFound(segmentAct[1])
      return send(res, 200, segment)
    }
    // Recording a meeting on this Mac (n_izim2g step 2): the map's tab sends the sound, the map and the button log what was on screen.
    if (url.pathname === '/api/meetings/current' && method === 'GET') {
      const t = await transcriber(ctx.gwDir)
      return send(res, 200, { meeting: await currentMeeting(ctx.gwDir), transcriber: { command: !!t.command, model: t.model } })
    }
    if (url.pathname === '/api/meetings/start' && method === 'POST') {
      const b = (await readBody(req)) as { title?: unknown; call?: unknown; live?: unknown }
      // Live help (n_cwrz7t) starts programs on this Mac while it records: asked for only from the map itself.
      if (b.live === true && !mapOnly(req)) return send(res, 403, { error: 'Only from the map' })
      const problem = b.live === true ? await liveProblem(ctx.gwDir) : null
      const info = await startMeeting(ctx.gwDir, typeof b.title === 'string' ? b.title : '', b.call === true, b.live === true && !problem)
      if (info.live) await startLive(ctx.gwDir, ctx.store, info.id, { onChange: liveChanged(info.id) })
      return send(res, 200, { ...info, ...(problem ? { liveProblem: problem } : {}) })
    }
    // Live help in a meeting (n_cwrz7t): what it heard and suggests, Ask the agent now, and acting on a suggestion. The map's own page only.
    const liveMatch = url.pathname.match(/^\/api\/meetings\/([^/]{1,64})\/live(?:\/(ask|mark|add))?$/)
    if (liveMatch) {
      if (!mapOnly(req, method === 'GET')) return send(res, 403, { error: 'Only from the map' })
      const [, id, what] = liveMatch
      if (!isMeetingId(id)) throw new NotFound(id)
      if (!what && method === 'GET') return send(res, 200, await liveStatus(ctx.gwDir, id))
      if (what && method === 'POST') {
        const b = (await readBody(req)) as { key?: unknown; sid?: unknown; state?: unknown }
        if (what === 'ask') {
          const key = typeof b.key === 'string' && /^[A-Za-z0-9_:-]{1,80}$/.test(b.key) ? b.key : undefined
          if (!(await askLive(ctx.gwDir, id, key))) throw new BadInput('Live help is not on in this meeting')
          return send(res, 202, await liveStatus(ctx.gwDir, id))
        }
        if (typeof b.sid !== 'string' || !/^ls_[a-f0-9]{8}$/.test(b.sid)) throw new BadInput('Send { sid }')
        if (what === 'mark') {
          if (b.state !== 'used' && b.state !== 'dismissed') throw new BadInput('The state is used or dismissed')
          if (!(await markSuggestion(ctx.gwDir, id, b.sid, b.state))) throw new NotFound(b.sid)
        } else {
          try {
            if (!(await addFollowUp(ctx.gwDir, ctx.store, id, b.sid))) throw new NotFound(b.sid)
          } catch (err) {
            if (err instanceof NotFound) throw err
            throw new BadInput((err as Error).message)
          }
          await ctx.nodes.sync()
        }
        broadcast({ type: 'meeting:live', id })
        return send(res, 200, await liveStatus(ctx.gwDir, id))
      }
    }
    if (url.pathname === '/api/meetings/transcriber' && method === 'PATCH') {
      const b = (await readBody(req)) as { model?: unknown }
      try {
        await setTranscriberModel(ctx.gwDir, typeof b.model === 'string' ? b.model : '')
      } catch (err) {
        throw new BadInput((err as Error).message)
      }
      const t = await transcriber(ctx.gwDir)
      return send(res, 200, { command: !!t.command, model: t.model })
    }
    const recMatch = url.pathname.match(/^\/api\/meetings\/([A-Za-z0-9_-]{1,64})\/(log|stop|retry)$/)
    if (recMatch && method === 'POST') {
      const [, id, what] = recMatch
      if (what === 'log') {
        const b = (await readBody(req)) as { events?: unknown }
        return send(res, 200, { logged: await addLog(ctx.gwDir, id, Array.isArray(b.events) ? b.events : []) })
      }
      if (what === 'stop') {
        try {
          return send(res, 200, await stopMeeting(ctx.gwDir, id))
        } catch (err) {
          throw new BadInput((err as Error).message)
        }
      }
      const info = await meetingInfo(ctx.gwDir, id)
      if (info?.state !== 'failed') throw new BadInput('Only a meeting whose transcribing failed is tried again')
      info.state = 'transcribing'
      void transcribe(ctx.gwDir, info)
      return send(res, 200, info)
    }
    // What was said in a meeting, waiting to be picked (n_izim2g): on this machine only, written by the agent's /meeting.
    if (url.pathname === '/api/meetings' && method === 'GET') {
      const all = await listMeetings(ctx.gwDir)
      return send(res, 200, await Promise.all(all.map(async (m) => ({ ...m, ...(await proposeSummary(ctx.gwDir, m.id)) }))))
    }
    // Make proposals (n_izim2g): the person's own agent runs /meeting on a transcribed meeting, only when pressed here.
    const proposeMatch = url.pathname.match(/^\/api\/meetings\/([^/]{1,64})\/(propose|propose\/stop|undo|delete)$/)
    if (proposeMatch && method === 'POST') {
      // It starts a program on this Mac: only from the map's own page, never another site, even one that got past the Host check.
      if (req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, { error: 'Only from the map' })
      // And only on this Mac itself, never from the Android emulator's address for it.
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return send(res, 403, { error: 'Only from the map' })
      const site = req.headers['sec-fetch-site']
      if (site !== undefined && site !== 'same-origin') return send(res, 403, { error: 'Only from the map' })
      const [, id, what] = proposeMatch
      if (!isMeetingId(id)) throw new NotFound(id)
      const changed = () => broadcast({ type: 'file:change', path: `meetings/${id}/` })
      const b = (await readBody(req)) as { again?: unknown; item?: unknown }
      if (what === 'propose/stop') return send(res, 200, { stopped: await stopProposal(ctx.gwDir, id) })
      if (what === 'delete') {
        await stopProposal(ctx.gwDir, id)
        if (!(await deleteMeeting(ctx.gwDir, id))) throw new NotFound(id)
        changed()
        return send(res, 200, { deleted: id })
      }
      if (what === 'undo') {
        if (typeof b.item !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(b.item)) throw new BadInput('Send { item }')
        const meeting = await undoMeetingItem(ctx.gwDir, id, b.item)
        await ctx.nodes.sync()
        changed()
        return send(res, 200, meeting)
      }
      try {
        const state = await proposeMeeting(ctx.gwDir, id, { again: b.again === true, onChange: changed })
        return send(res, 202, { id, proposing: state.state === 'proposing', ...(state.problem ? { proposeProblem: state.problem, proposeWhy: state.why } : {}) })
      } catch (err) {
        if (err instanceof ProposeRefused) return send(res, 409, { error: err.message })
        throw err
      }
    }
    const transcriptMatch = url.pathname.match(/^\/api\/meetings\/([A-Za-z0-9_-]{1,64})\/transcript$/)
    if (transcriptMatch && method === 'GET') return send(res, 200, await readTranscript(ctx.gwDir, transcriptMatch[1]))
    const meetingMatch = url.pathname.match(/^\/api\/meetings\/([A-Za-z0-9_-]{1,64})\/apply$/)
    if (meetingMatch && method === 'POST') {
      const b = (await readBody(req)) as { add?: unknown; drop?: unknown; reopen?: unknown }
      const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
      const add = Array.isArray(b.add)
        ? b.add.slice(0, 200).flatMap((x) => {
            if (!x || typeof x !== 'object' || typeof (x as { id?: unknown }).id !== 'string') return []
            const o = x as Record<string, unknown>
            return [{ id: o.id as string, title: str(o.title), text: str(o.text), as: str(o.as) }]
          })
        : []
      const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : [])
      const me = await gitUser(ctx.gwDir)
      const meeting = await applyMeeting(ctx.gwDir, ctx.store, meetingMatch[1], { add, drop: ids(b.drop), reopen: ids(b.reopen) }, me ?? undefined)
      await ctx.nodes.sync()
      return send(res, 200, meeting)
    }
    // Features across screens (n_hzef23): listed, added by name, renamed and given screens in the Sitemap.
    if (url.pathname === '/api/features' && method === 'GET') return send(res, 200, await listFeatures(ctx.gwDir))
    if (url.pathname === '/api/features' && method === 'POST') {
      const b = (await readBody(req)) as { name?: unknown; screens?: unknown }
      try {
        return send(res, 201, await createFeature(ctx.gwDir, { name: typeof b.name === 'string' ? b.name : '', screens: Array.isArray(b.screens) ? b.screens.filter((x): x is string => typeof x === 'string') : [] }))
      } catch (err) {
        if (err instanceof LinkRefused) throw err
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
    }
    const featureMatch = url.pathname.match(/^\/api\/features\/(f_[A-Za-z0-9_-]{1,60})$/)
    if (featureMatch && method === 'PATCH') {
      const b = (await readBody(req)) as Record<string, unknown>
      const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined)
      let feature: Awaited<ReturnType<typeof updateFeature>>
      try {
        feature = await updateFeature(ctx.gwDir, featureMatch[1], {
          name: text(b.name, 200),
          purpose: text(b.purpose, 400),
          screens: Array.isArray(b.screens) ? b.screens.filter((x): x is string => typeof x === 'string').slice(0, 100) : undefined,
          body: text(b.body, 100_000),
        })
      } catch (err) {
        if (err instanceof LinkRefused) throw err
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
      if (!feature) return send(res, 404, { error: 'No such feature' })
      return send(res, 200, feature)
    }
    if (featureMatch && method === 'DELETE') {
      if (!(await deleteFeature(ctx.gwDir, featureMatch[1]))) throw new NotFound(featureMatch[1])
      res.writeHead(204).end()
      return true
    }
    if (url.pathname === '/api/segments' && method === 'POST') {
      const b = (await readBody(req)) as { name?: unknown }
      try {
        return send(res, 201, await createSegment(ctx.gwDir, { name: typeof b.name === 'string' ? b.name : '' }))
      } catch (err) {
        if (err instanceof LinkRefused) throw err
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
    }
    const segmentMatch = url.pathname.match(/^\/api\/segments\/(sg_[A-Za-z0-9_-]{1,60})$/)
    if (segmentMatch && method === 'PATCH') {
      const b = (await readBody(req)) as Record<string, unknown>
      const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined)
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined)
      let segment: Awaited<ReturnType<typeof updateSegment>>
      try {
        segment = await updateSegment(ctx.gwDir, segmentMatch[1], {
          name: text(b.name, 200),
          type: text(b.type, 60),
          industry: text(b.industry, 200),
          size_min: num(b.size_min),
          size_max: num(b.size_max),
          admins: Array.isArray(b.admins) ? b.admins.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 200)).slice(0, 60) : undefined,
          body: text(b.body, 50_000),
        })
      } catch (err) {
        if (err instanceof LinkRefused) throw err
        throw new BadInput(err instanceof Error ? err.message : String(err))
      }
      if (!segment) throw new NotFound(segmentMatch[1])
      return send(res, 200, segment)
    }
    if (segmentMatch && method === 'DELETE') {
      if (!(await deleteSegment(ctx.gwDir, segmentMatch[1]))) throw new NotFound(segmentMatch[1])
      res.writeHead(204).end()
      return true
    }
    const draftMatch = url.pathname.match(/^\/api\/drafts\/([^/]+)$/)
    if (draftMatch && method === 'GET') {
      return send(res, 200, { text: await readDraft(ctx.gwDir, decodeURIComponent(draftMatch[1])) })
    }
    const outputMatch = url.pathname.match(/^\/api\/outputs\/([^/]+)$/)
    if (outputMatch && method === 'GET') {
      const text = await readOutput(ctx.gwDir, decodeURIComponent(outputMatch[1]))
      return send(res, 200, { text })
    }
    if (url.pathname === '/api/readiness' && method === 'GET') {
      return send(res, 200, await readReadiness(ctx.gwDir))
    }
    const focusMatch = url.pathname.match(/^\/api\/focus\/([a-z0-9_]{1,40})$/)
    if (focusMatch && method === 'PATCH') {
      const input = (await readBody(req)) as { later?: unknown }
      if (typeof input.later !== 'boolean') throw new BadInput('later must be true or false')
      await setFocusLater(ctx.gwDir, focusMatch[1], input.later)
      return send(res, 200, await readReadiness(ctx.gwDir))
    }
    const gapMatch = url.pathname.match(/^\/api\/gaps\/([A-Za-z0-9_-]{1,64})$/)
    if (gapMatch && method === 'PATCH') {
      const input = (await readBody(req)) as { answered_by?: unknown; enough?: unknown }
      if (typeof input.answered_by !== 'string') throw new BadInput('answered_by must be a node id')
      await ctx.store.get(input.answered_by)
      if (!(await markAnswered(ctx.gwDir, gapMatch[1], input.answered_by, input.enough === true))) throw new NotFound(gapMatch[1])
      return send(res, 200, await readReadiness(ctx.gwDir))
    }
    // Rule files that differ from what this grndwrk ships, and what the person chooses for each (n_d4yjtm, src/updates.ts).
    if (url.pathname === '/api/rules/difference' && method === 'GET') {
      const { ruleDifference } = await import('../updates.js')
      const { diffHunks, lineDiff } = await import('../shared/diff.js')
      const d = await ruleDifference(dirname(ctx.gwDir), url.searchParams.get('file') ?? '')
      if (!d) return send(res, 404, { error: 'Not a rule file grndwrk installs here' })
      return send(res, 200, { file: d.file, state: d.state, lines: diffHunks(lineDiff(d.mine, d.theirs)) })
    }
    if (url.pathname === '/api/rules/choose' && method === 'POST') {
      // It writes the files agents follow: only from the map's own page, on this Mac itself.
      if (req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, { error: 'Only from the map' })
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return send(res, 403, { error: 'Only from the map' })
      const site = req.headers['sec-fetch-site']
      if (site !== undefined && site !== 'same-origin') return send(res, 403, { error: 'Only from the map' })
      const b = (await readBody(req)) as { file?: unknown; choice?: unknown }
      if (typeof b.file !== 'string' || (b.choice !== 'update' && b.choice !== 'keep')) throw new BadInput('Send { file, choice: "update" | "keep" }')
      const { chooseRule } = await import('../updates.js')
      // Only a path grndwrk installs, matched exactly against its own list; anything else is unknown here.
      const done = await chooseRule(dirname(ctx.gwDir), b.file, b.choice)
      if (!done) return send(res, 404, { error: 'Not a rule file grndwrk installs here' })
      broadcast({ type: 'file:change', path: 'commands.json' })
      return send(res, 200, { file: done.file, choice: b.choice })
    }
    if (url.pathname === '/api/rules/do-not-fit' && method === 'GET') {
      const { rulesDoNotFitEntries } = await import('./rules-report.js')
      return send(res, 200, await rulesDoNotFitEntries(ctx.gwDir))
    }
    if (url.pathname === '/api/project' && method === 'GET') {
      const { data, body, pages } = await readProject(ctx.gwDir)
      // folder: the project's folder name, shown when project.md has no name.
      // updates: what is behind, for a line on Status (src/updates.ts).
      const updates = await projectUpdates(ctx.gwDir)
      return send(res, 200, { ...data, body, pages, folder: basename(dirname(ctx.gwDir)), updates })
    }
    if (url.pathname === '/api/project' && method === 'PATCH') {
      const input = (await readBody(req)) as { pages?: unknown; kickoff?: unknown; start?: unknown; purpose?: unknown; name?: unknown; initials?: unknown; color?: unknown; product?: unknown; language?: unknown }
      if (input.language !== undefined) {
        // The language agents write in, for the map and their replies (n_jrblq7); ASD-STE100 is Simplified Technical English. Empty: as the person writes.
        if (typeof input.language !== 'string') throw new BadInput('language must be text')
        await writeFields(ctx.gwDir, { language: input.language.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60) })
      } else if (input.product !== undefined) {
        // Which product of the team map this project is a platform of; empty: its own name.
        if (typeof input.product !== 'string') throw new BadInput('product must be text')
        await writeFields(ctx.gwDir, { product: input.product.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) })
      } else if (input.name !== undefined || input.initials !== undefined || input.color !== undefined) {
        // The project's badge on the rail: its name, up to three letters, and a color. Empty goes back to the default.
        const fields: Record<string, string> = {}
        const plain = (v: unknown, what: string, max: number) => {
          if (typeof v !== 'string') throw new BadInput(`${what} must be text`)
          return v.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max)
        }
        if (input.name !== undefined) fields.name = plain(input.name, 'name', 80)
        if (input.initials !== undefined) fields.initials = [...plain(input.initials, 'initials', 12).replace(/\s/g, '')].slice(0, 3).join('')
        if (input.color !== undefined) {
          const color = plain(input.color, 'color', 7).toLowerCase()
          if (color && !/^#[0-9a-f]{6}$/.test(color)) throw new BadInput('color must look like #3b82f6')
          fields.color = color
        }
        await writeFields(ctx.gwDir, fields)
      } else if (input.start !== undefined || input.purpose !== undefined) {
        const fields: Record<string, string> = {}
        if (input.start !== undefined) {
          if (input.start !== 'new' && input.start !== 'existing') throw new BadInput('start must be new or existing')
          fields.start = input.start
        }
        if (input.purpose !== undefined) {
          if (typeof input.purpose !== 'string') throw new BadInput('purpose must be text')
          fields.purpose = input.purpose.trim().replace(/\s*\n\s*/g, ' ').slice(0, 500)
        }
        await writeFields(ctx.gwDir, fields)
      } else if (input.kickoff !== undefined) {
        const k = input.kickoff
        if (!k || typeof k !== 'object' || Array.isArray(k)) throw new BadInput('kickoff must map steps to a date or null')
        const changes: Record<string, string | null> = {}
        for (const [step, date] of Object.entries(k)) {
          if (!(KICKOFF_STEPS as readonly string[]).includes(step)) throw new BadInput(`Unknown kickoff step: ${step}`)
          if (date !== null && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date))) throw new BadInput('A kickoff date must look like 2026-10-08')
          changes[step] = date
        }
        await writeKickoff(ctx.gwDir, changes)
      } else {
        if (!Array.isArray(input.pages) || !input.pages.every((p) => typeof p === 'string')) {
          throw new BadInput('pages must be a list of names')
        }
        await writePages(ctx.gwDir, input.pages)
      }
      const { data, body, pages } = await readProject(ctx.gwDir)
      // folder: the project's folder name, shown when project.md has no name.
      // updates: what is behind, for a line on Status (src/updates.ts).
      const updates = await projectUpdates(ctx.gwDir)
      return send(res, 200, { ...data, body, pages, folder: basename(dirname(ctx.gwDir)), updates })
    }
    // Questions waiting for someone's answer, and whether the map may hold their names.
    if (url.pathname === '/api/waiting' && method === 'GET') return send(res, 200, await readWaiting(ctx.gwDir))
    if (url.pathname === '/api/waiting' && method === 'POST') {
      const input = (await readBody(req)) as { on?: unknown; question?: unknown; for?: unknown; person?: unknown; clear?: unknown }
      if (typeof input.on !== 'string' || !WAITING_OWNER.test(input.on)) throw new BadInput('on must be the id of a thought, a screen, a persona or a gap')
      if (typeof input.question !== 'string' || !input.question.trim() || input.question.length > 5000) throw new BadInput('question must be the question asked')
      if (input.for !== undefined && input.for !== null && typeof input.for !== 'string') throw new BadInput('for must be a name, or empty')
      let person: { name: string; selected: boolean } | undefined
      if (input.person !== undefined) {
        const change = input.person as { name?: unknown; selected?: unknown } | null
        if (typeof change?.name !== 'string' || !change.name.trim() || typeof change.selected !== 'boolean') throw new BadInput('person must have a name and a selection')
        person = { name: change.name, selected: change.selected }
      }
      const on = input.on
      // A gap waits only while it blocks; clearing works on any gap still in the map.
      if (on.startsWith('gap_')) {
        const gap = (await readReadiness(ctx.gwDir)).gaps.find((g) => g.id === on)
        if (!gap) throw new NotFound(on)
        if (input.clear !== true && gap.severity !== 'blocking') throw new BadInput('only a blocking gap can wait for someone')
      } else {
        const known = (await ctx.store.get(on).then(() => true, () => false)) ||
          (await listScreens(ctx.gwDir)).some((s) => s.id === on) ||
          (await listPersonas(ctx.gwDir)).some((p) => p.id === on)
        if (!known) throw new NotFound(on)
      }
      const out = await setWaiting(ctx.gwDir, { on, question: input.question, for: input.for as string | null | undefined, person, clear: input.clear === true })
      // Names kept on this Mac change no file in the map: other tabs are told here.
      broadcast({ type: 'file:change', path: 'waiting/' })
      return send(res, 200, out)
    }
    // Questions marked For a discussion (n_j9etd3).
    if (url.pathname === '/api/discuss' && method === 'GET') return send(res, 200, await readDiscuss(ctx.gwDir))
    if (url.pathname === '/api/discuss' && method === 'POST') {
      const input = (await readBody(req)) as { on?: unknown; question?: unknown; clear?: unknown }
      if (typeof input.on !== 'string' || !/^(?:n|p|pe)_[A-Za-z0-9_]{1,60}$/.test(input.on)) throw new BadInput('on must be the id of a thought, a screen or a persona')
      if (typeof input.question !== 'string' || !input.question.trim() || input.question.length > 5000) throw new BadInput('question must be the question asked')
      const on = input.on
      const known = (await ctx.store.get(on).then(() => true, () => false)) ||
        (await listScreens(ctx.gwDir)).some((s) => s.id === on) ||
        (await listPersonas(ctx.gwDir)).some((p) => p.id === on)
      if (!known) throw new NotFound(on)
      const out = await setDiscuss(ctx.gwDir, { on, question: input.question, clear: input.clear === true })
      broadcast({ type: 'file:change', path: 'discuss/' })
      return send(res, 200, out)
    }
    if (url.pathname === '/api/waiting/personal-info' && method === 'POST') {
      const input = (await readBody(req)) as { value?: unknown }
      if (input.value !== 'yes' && input.value !== 'no') throw new BadInput('value must be yes or no')
      const out = await setPersonalInfo(ctx.gwDir, input.value)
      broadcast({ type: 'file:change', path: 'waiting/' })
      return send(res, 200, out)
    }
    if (url.pathname === '/api/authors' && method === 'GET') {
      return send(res, 200, { me: await gitUser(ctx.gwDir), first: await firstAuthors(ctx.gwDir) })
    }
    if (url.pathname === '/api/nodes' && method === 'GET') {
      return send(res, 200, await ctx.store.list())
    }
    if (url.pathname === '/api/nodes' && method === 'POST') {
      const me = await gitUser(ctx.gwDir)
      const change = await ctx.store.create(await readBody(req), me ? { by: me } : {})
      await ctx.nodes.sync()
      return send(res, 201, change.upserted[0])
    }
    if (nodeMatch && method === 'PATCH') {
      const change = await ctx.store.update(decodeURIComponent(nodeMatch[1]), await readBody(req))
      await ctx.nodes.sync()
      return send(res, 200, change.upserted[0])
    }
    if (nodeMatch && method === 'DELETE') {
      const id = decodeURIComponent(nodeMatch[1])
      await ctx.store.delete(id)
      await removeFiles(ctx.gwDir, id)
      await ctx.nodes.sync()
      res.writeHead(204).end()
      return true
    }
    return send(res, 404, { error: 'Not found' })
  } catch (err) {
    // Say in the terminal why a write failed, so problems can be traced.
    if (method !== 'GET') console.error(`${method} ${url.pathname} failed: ${err instanceof Error ? err.message : err}`)
    if (err instanceof BadInput) return send(res, 400, { error: err.message })
    if (err instanceof NotFound) return send(res, 404, { error: `No node ${err.message}` })
    if (err instanceof ReadOnly) return send(res, 409, { error: err.message })
    if (err instanceof LinkRefused) return send(res, 409, { error: err.message })
    console.error(err)
    return send(res, 500, { error: 'Something went wrong' })
  }
}

/**
 * Requiring a JSON content type means a page on another site cannot write
 * here with a plain form post; the browser would have to ask first, and we never answer yes.
 */
function isJson(req: IncomingMessage): boolean {
  return (req.headers['content-type'] ?? '').startsWith('application/json')
}

async function readBody(req: IncomingMessage, limit = 1_000_000): Promise<NodeInput> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new BadInput('Body too large')
    chunks.push(chunk)
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error()
    if (body.links !== undefined && !Array.isArray(body.links)) throw new BadInput('links must be a list')
    return body
  } catch (err) {
    if (err instanceof BadInput) throw err
    throw new BadInput('Invalid JSON')
  }
}

async function readRaw(req: IncomingMessage, limit: number): Promise<Buffer> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new BadInput('Images can be at most 10 MB')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

/** A path segment decoded, or null when its escapes are not valid UTF-8 (`%E0`): an unknown name, never a crash. */
const decodeSegment = (s: string): string | null => {
  try {
    return decodeURIComponent(s)
  } catch {
    return null
  }
}

/** Serve /files/<node id>/<name>, /shots/<platform>/<name> and /proof/<id>/<name>, and nothing else from disk. */
export async function handleFiles(req: IncomingMessage, res: ServerResponse, gwDir: string): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  // The agent's recordings of its own test runs (n_1mp8q0): a part of a video at a time when the browser asks for one, so it can seek.
  const proof = url.pathname.match(/^\/proof\/([^/]+)\/([^/]+)$/)
  if (proof && req.method === 'GET') {
    const id = decodeSegment(proof[1])
    const name = decodeSegment(proof[2])
    const found = id === null || name === null ? null : await openProof(gwDir, id, name)
    if (!found) {
      res.writeHead(404).end()
      return true
    }
    // Only the map's own page may show it: another site cannot even embed it to learn that it exists.
    const head = { 'Content-Type': found.type, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes', 'Cross-Origin-Resource-Policy': 'same-origin' }
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
    const size = found.size
    const send = (status: number, extra: Record<string, string | number>, start: number, end: number) => {
      res.writeHead(status, { ...head, ...extra, 'Content-Length': size ? end - start + 1 : 0 })
      if (!size) return res.end()
      const stream = found.stream(start, end)
      stream.on('error', () => res.destroy())
      stream.pipe(res)
    }
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
      const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1
      if (!Number.isSafeInteger(start) || start >= size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end()
        return true
      }
      send(206, { 'Content-Range': `bytes ${start}-${end}/${size}` }, start, end)
      return true
    }
    send(200, {}, 0, size - 1)
    return true
  }
  const shot = url.pathname.match(/^\/shots\/(web|ios|android)\/([^/]+)$/)
  if (shot && req.method === 'GET') {
    const name = decodeSegment(shot[2])
    const found = name === null ? null : await readShot(gwDir, shot[1], name)
    if (!found) res.writeHead(404).end()
    else res.writeHead(200, { 'Content-Type': found.type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' }).end(found.data)
    return true
  }
  const m = url.pathname.match(/^\/files\/([^/]+)\/([^/]+)$/)
  if (!m || req.method !== 'GET') return false
  const id = decodeSegment(m[1])
  const name = decodeSegment(m[2])
  const image = id === null || name === null ? null : await readImage(gwDir, id, name)
  if (!image) {
    res.writeHead(404).end()
    return true
  }
  res.writeHead(200, { 'Content-Type': image.type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' }).end(image.data)
  return true
}

type ThreadKind = 'node' | 'screen' | 'persona' | 'segment' | 'feature'

/** What a thread belongs to, when it exists: a thought, a screen, a persona or a segment. */
async function threadOwner(ctx: Ctx, id: string): Promise<ThreadKind | null> {
  if (id.startsWith('n_')) return (await ctx.store.get(id).then(() => true, () => false)) ? 'node' : null
  if (id.startsWith('pe_')) return (await listPersonas(ctx.gwDir)).some((p) => p.id === id) ? 'persona' : null
  if (id.startsWith('sg_')) return (await listSegments(ctx.gwDir)).some((s) => s.id === id) ? 'segment' : null
  if (id.startsWith('f_')) return (await listFeatures(ctx.gwDir)).some((f) => f.id === id) ? 'feature' : null
  return (await listScreens(ctx.gwDir)).some((s) => s.id === id) ? 'screen' : null
}

/** The thought, screen, persona or segment as the map shows it, with its thread as it is now. */
async function threadItem(ctx: Ctx, kind: ThreadKind, id: string): Promise<unknown> {
  if (kind === 'node') return ctx.store.get(id)
  const list = kind === 'persona' ? await listPersonas(ctx.gwDir) : kind === 'segment' ? await listSegments(ctx.gwDir) : kind === 'feature' ? await listFeatures(ctx.gwDir) : await listScreens(ctx.gwDir)
  return (list as { id: string }[]).find((x) => x.id === id) ?? null
}

function send(res: ServerResponse, status: number, body: unknown): true {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
  return true
}

/** Only the words and the notes can change from the map. Ids, links and code paths belong to /sitemap. */
function parseScreenEdit(input: unknown): ScreenEdit {
  const o = (input ?? {}) as Record<string, unknown>
  const out: ScreenEdit = {}
  const words = (v: unknown, name: string) => {
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw new BadInput(`${name} must be a list of text`)
    return v.map((x: string) => x.trim()).filter(Boolean).slice(0, 50)
  }
  if (o.purpose !== undefined) {
    if (typeof o.purpose !== 'string') throw new BadInput('purpose must be text')
    out.purpose = o.purpose.trim().replace(/\s*\n\s*/g, ' ')
  }
  if (o.audience !== undefined) out.audience = words(o.audience, 'audience')
  if (o.tasks !== undefined) out.tasks = words(o.tasks, 'tasks')
  if (o.body !== undefined) {
    if (typeof o.body !== 'string') throw new BadInput('body must be text')
    out.body = o.body
  }
  if (o.features !== undefined) out.features = [...new Set(words(o.features, 'features'))]
  if (o.part !== undefined) {
    if (typeof o.part !== 'string') throw new BadInput('part must be text')
    out.part = o.part.replace(/\s+/g, ' ').trim().slice(0, 60)
  }
  if (o.hidden !== undefined) {
    if (typeof o.hidden !== 'boolean') throw new BadInput('hidden must be true or false')
    out.hidden = o.hidden ? today() : ''
  }
  return out
}

/** A persona's `segments` as the map sends them: per segment id, how common and the titles. */
function segmentsInput(o: Record<string, unknown>): Record<string, PersonaInSegment> {
  const out: Record<string, PersonaInSegment> = {}
  for (const [id, v] of Object.entries(o).slice(0, 100)) {
    if (!/^sg_[A-Za-z0-9_-]{1,60}$/.test(id) || !v || typeof v !== 'object') continue
    const x = v as Record<string, unknown>
    out[id] = {
      how: typeof x.how === 'string' ? x.how.slice(0, 20) : '',
      titles: Array.isArray(x.titles) ? x.titles.filter((t): t is string => typeof t === 'string').map((t) => t.slice(0, 120)).slice(0, 30) : [],
    }
  }
  return out
}

/** Devices on the tailnet for the map: asking, allowed, and whether --tailscale runs. */
async function devicesOf(tailnet: Tailnet | undefined) {
  return { on: !!tailnet, asking: tailnet?.list() ?? [], allowed: (await tailnet?.allowedList()) ?? [] }
}

/** Tell the map's tab that live help changed for a meeting. */
const liveChanged = (id: string) => () => broadcast({ type: 'meeting:live', id })

/**
 * What starts programs on this Mac answers only the map's own page: the
 * Origin is the map's (a GET from the same page may send none), the Host is
 * this Mac itself (never the Android emulator's address for it), and the
 * browser says it is the same site.
 */
function mapOnly(req: IncomingMessage, get = false): boolean {
  const host = req.headers.host ?? ''
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return false
  const origin = req.headers.origin
  if (origin !== undefined ? origin !== `http://${host}` : !get) return false
  const site = req.headers['sec-fetch-site']
  return site === undefined || site === 'same-origin'
}

/** What Make proposals is doing for a meeting, for the Inbox: running, or why it failed. */
async function proposeSummary(gwDir: string, id: string): Promise<{ proposing?: true; proposingSince?: number; proposeProblem?: string; proposeWhy?: string }> {
  const s = await proposeState(gwDir, id)
  if (!s) return {}
  return s.state === 'proposing' ? { proposing: true, proposingSince: s.since } : { proposeProblem: s.problem ?? 'Your agent stopped before it finished.', proposeWhy: s.why ?? 'failed' }
}

/**
 * What is behind, for Status (src/updates.ts): how many rule files init would
 * update, the ones the person changed, every rule file that differs and was
 * not kept (`files`, each with Show the difference, Update and Keep mine), and
 * a newer grndwrk on npm.
 */
async function projectUpdates(gwDir: string) {
  const { outdatedRules, knownLatest, isNewer, ruleFiles } = await import('../updates.js')
  const { packageVersion } = await import('../init.js')
  const current = packageVersion()
  const rules = await outdatedRules(dirname(gwDir)).catch(() => ({ files: [] as string[], installedBy: null, changed: [] as { file: string }[] }))
  const files = await ruleFiles(dirname(gwDir)).catch(() => [])
  const latest = await knownLatest().catch(() => null)
  return {
    current,
    rules: rules.files.length,
    installed_by: rules.installedBy,
    changed: rules.changed.map((c) => c.file),
    files: files.filter((f) => !f.kept).map((f) => ({ file: f.file, state: f.state })),
    kept: files.filter((f) => f.kept).length,
    latest: latest && isNewer(latest, current) ? latest : null,
  }
}
