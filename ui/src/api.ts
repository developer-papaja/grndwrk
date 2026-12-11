import type { SavedView, ViewSettings } from '../../src/shared/views'
import type { Release } from '../../src/shared/releases'
import type { ProjectOverview } from '../../src/shared/overview'
import type { GNode, NodeInput, PairRequest, Persona, PersonaInSegment, PersonaList, PersonaSection, Readiness, Screen, Feature, Segment, ServerEvent, Shared, Story, TailnetDevice } from '../../src/shared/types'

export const OFFLINE_MESSAGE = "Can't reach grndwrk. Is `grndwrk` still running in your terminal?"

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    // fetch only throws when no server answered at all.
    throw new Error(OFFLINE_MESSAGE)
  }
  if (!res.ok) {
    const msg = await res.json().then((j) => j.error, () => null)
    throw new Error(msg ?? `${method} ${path} failed (${res.status})`)
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export const fetchNodes = () => request<GNode[]>('GET', '/api/nodes')
export const fetchProject = () => request<Record<string, unknown>>('GET', '/api/project').catch(() => ({}))
export const fetchStories = () => request<Story[]>('GET', '/api/stories')
export interface DocFinding { id: string; title: string; status: string; missing: string[]; suggestion: string; section?: string }
export interface Doc { path: string; exists: boolean; findings: DocFinding[]; draft?: string; blocked?: string }
export const fetchDocs = () => request<Doc[]>('GET', '/api/docs').catch(() => [] as Doc[])
export const fetchDoc = (path: string) => request<{ path: string; text: string; exists: boolean; draft?: string }>('GET', `/api/docs/file?path=${encodeURIComponent(path)}`)
export const openDocInEditor = (path: string) => request<{ opened: boolean }>('POST', '/api/docs/open', { path })
export const createStory = (input: { title: string; from: string[]; body?: string }) => request<Story>('POST', '/api/stories', input)
export const updateStory = (id: string, edit: { title?: string; status?: string; body?: string; later?: string | null }) => request<Story>('PATCH', `/api/stories/${encodeURIComponent(id)}`, edit)
export const fetchScreens = () => request<Screen[]>('GET', '/api/screens')
export const fetchPersonas = () => request<Persona[]>('GET', '/api/personas')
export const createPersona = (input: { name: string; summary?: string }) => request<Persona>('POST', '/api/personas', input)
export type PersonaInput = Partial<Record<'name' | 'summary' | 'tier' | 'technical' | 'frequency' | 'learning_curve' | PersonaSection | 'body', string>> &
  Partial<Record<PersonaList, string[]>> & { segments?: Record<string, PersonaInSegment>; confirmed?: boolean }
export const updatePersona = (id: string, input: PersonaInput) =>
  request<Persona>('PATCH', `/api/personas/${encodeURIComponent(id)}`, input)
export const deletePersona = (id: string) => request<void>('DELETE', `/api/personas/${encodeURIComponent(id)}`)
export const settleName = (name: string, to: string) => request<{ persona: Persona | null }>('POST', '/api/personas/settle', { name, to })
export const fetchSegments = () => request<Segment[]>('GET', '/api/segments')
export const createSegment = (name: string) => request<Segment>('POST', '/api/segments', { name })
export type SegmentInput = { name?: string; type?: string; industry?: string; size_min?: number; size_max?: number; admins?: string[]; body?: string }
export const updateSegment = (id: string, input: SegmentInput) => request<Segment>('PATCH', `/api/segments/${encodeURIComponent(id)}`, input)
/** The team map (n_f4z880): what this project reads of it. */
// Features across screens (n_hzef23).
export const fetchFeatures = () => request<Feature[]>('GET', '/api/features')
export const createFeature = (name: string, screens: string[] = []) => request<Feature>('POST', '/api/features', { name, screens })
export const updateFeature = (id: string, input: { name?: string; purpose?: string; screens?: string[]; body?: string }) => request<Feature>('PATCH', `/api/features/${encodeURIComponent(id)}`, input)
export const deleteFeature = (id: string) => request<void>('DELETE', `/api/features/${encodeURIComponent(id)}`)
export const fetchShared = () => request<Shared>('GET', '/api/shared')
/** A team principle that does not fit this project, or does again. */
export const setSharedExcept = (id: string, on: boolean) => request<Shared>('POST', '/api/shared/except', { id, on })
/** One of the project's segments is the team map's: its personas name the team's, and its file goes. */
export const segmentSameAs = (id: string, segment: string) => request<{ personas: number }>('POST', `/api/segments/${encodeURIComponent(id)}/same-as`, { segment })
/** Keep one of the project's segments apart from the team map's, or take that back. */
export const segmentOnlyHere = (id: string, on: boolean) => request<Segment>('POST', `/api/segments/${encodeURIComponent(id)}/only-here`, { on })
/** Which product of the team map this project is a platform of; empty: its own name. */
export const saveProduct = (product: string) => request<Record<string, unknown>>('PATCH', '/api/project', { product })
/** The person's own answer in a thread: taken back just after it was given, or changed later (keep the old one beside it, or overwrite it). */
export type ThreadOwner = { kind: 'node'; item: GNode } | { kind: 'screen'; item: Screen } | { kind: 'persona'; item: Persona } | { kind: 'segment'; item: Segment } | { kind: 'feature'; item: Feature }
export const undoEntry = (owner: string, run: string, text: string) =>
  request<ThreadOwner & { run: null }>('POST', `/api/threads/${encodeURIComponent(owner)}/${encodeURIComponent(run)}/undo`, { text })
export const changeEntry = (owner: string, run: string, text: string, keep: boolean) =>
  request<ThreadOwner & { run: string }>('PATCH', `/api/threads/${encodeURIComponent(owner)}/${encodeURIComponent(run)}`, { text, keep })
export const deleteSegment = (id: string) => request<void>('DELETE', `/api/segments/${encodeURIComponent(id)}`)
export const updateScreen = (id: string, input: { purpose?: string; audience?: string[]; tasks?: string[]; body?: string; hidden?: boolean; features?: string[]; part?: string }) =>
  request<Screen>('PATCH', `/api/screens/${encodeURIComponent(id)}`, input)
export const fetchOutput = (name: 'brief.md' | 'CLAUDE.starter.md' | 'survey.md' | 'personas.md') =>
  request<{ text: string | null }>('GET', `/api/outputs/${encodeURIComponent(name)}`).then((r) => r.text)
export const fetchDraft = (name: string) => request<{ text: string | null }>('GET', `/api/drafts/${encodeURIComponent(name)}`).then((r) => r.text)
export const fetchReadiness = () => request<Readiness>('GET', '/api/readiness')
export const markGapAnswered = (gapId: string, nodeId: string, enough = false) =>
  request<Readiness>('PATCH', `/api/gaps/${encodeURIComponent(gapId)}`, { answered_by: nodeId, ...(enough ? { enough } : {}) })
export const setFocusLater = (id: string, later: boolean) => request<Readiness>('PATCH', `/api/focus/${encodeURIComponent(id)}`, { later })
export const saveKickoff = (changes: Record<string, string | null>) => request<Record<string, unknown>>('PATCH', '/api/project', { kickoff: changes })
export const saveProjectFields = (fields: { start?: 'new' | 'existing'; purpose?: string; name?: string; initials?: string; color?: string; language?: string }) => request<Record<string, unknown>>('PATCH', '/api/project', fields)
export const savePages = (pages: string[]) => request<Record<string, unknown>>('PATCH', '/api/project', { pages })
export const createNode = (input: NodeInput) => request<GNode>('POST', '/api/nodes', input)
export const updateNode = (id: string, input: NodeInput) =>
  request<GNode>('PATCH', `/api/nodes/${encodeURIComponent(id)}`, input)
/** Upload an image for a node. Returns the markdown that shows it in the notes. */
export async function uploadImage(id: string, file: Blob): Promise<{ markdown: string; url: string }> {
  let res: Response
  try {
    res = await fetch(`/api/nodes/${encodeURIComponent(id)}/files`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file })
  } catch {
    throw new Error(OFFLINE_MESSAGE)
  }
  if (!res.ok) throw new Error((await res.json().then((j) => j.error, () => null)) ?? `Upload failed (${res.status})`)
  return res.json()
}
export interface Shot {
  platform: 'web' | 'ios' | 'android'
  key: string
  /** How a screen names it in shots: ios/App-2.jpg. */
  file: string
  url: string
  taken: string
  /** What the screen showed, from the app. */
  texts?: string[]
  /** A picture pasted into a reply or an answer, not one of a screen. */
  pasted?: boolean
}
export const fetchShots = () => request<Shot[]>('GET', '/api/shots').catch(() => [] as Shot[])
/** Put a picture on a screen, taking it off any other; an empty screen only takes it off. */
export const placeShot = (file: string, screen: string) => request<Screen[]>('POST', '/api/shots/place', { file, screen })
export type ProofSetting = 'video' | 'pictures' | 'both' | 'none'
export interface ProofFile { name: string; kind: 'video' | 'picture' | 'result'; step: number | null; at: number; size: number; checking?: string; seen?: string; ok?: boolean }
export const fetchRuntime = () => request<{ app: string | null; proxied: boolean; proof?: ProofSetting | null }>('GET', '/api/runtime').catch(() => ({ app: null, proxied: false, proof: null }))
// What the agent recorded of its own test runs, on this Mac only (n_1mp8q0).
export const fetchProof = (id: string) => request<ProofFile[]>('GET', `/api/proof/${encodeURIComponent(id)}`).catch(() => [] as ProofFile[])
export const saveProofSetting = (proof: ProofSetting) => request<{ proof: ProofSetting }>('PATCH', '/api/local', { proof })
// What was said in a meeting, waiting to be picked (n_izim2g); on this Mac only.
export type MeetingOutcome = 'answer' | 'note' | 'unclear' | 'thought' | 'feature'
export interface MeetingItem { id: string; kind: 'thought' | 'comment' | 'decision' | 'answer' | 'note' | 'unclear' | 'question' | 'feature'; title: string; text: string; quote: string; at: string; screen?: string; feature?: string; on?: string; question?: string; screens?: string[]; unsure?: string; state: 'open' | 'added' | 'dropped'; added?: string; outcome?: MeetingOutcome | 'decision' | 'comment' | 'question'; problem?: string; undoable?: boolean }
export interface TranscriptLine { at: number | null; text: string; kind: 'said' | 'screen'; who?: 'You' | 'The call' }
export interface Meeting { id: string; title: string; date: string; items: MeetingItem[]; state?: string; problem?: string; proposed: boolean; transcript?: boolean; call?: boolean; problems?: { id: string; why: string }[]; proposing?: boolean; proposingSince?: number; proposeProblem?: string; proposeWhy?: 'missing' | 'failed' | 'timeout' | 'stopped' }
export interface RecordingMeeting { id: string; title: string; date: string; started: number; state: string; problem?: string; call?: boolean; live?: boolean; liveProblem?: string }
/** Live help in a meeting (n_cwrz7t): a suggestion from the person's agent, tagged with the question it belongs to. */
export interface LiveSuggestion { id: string; kind: 'followup' | 'explain' | 'answer'; text: string; why?: string; picks?: string[]; key: string; on?: string; about: string; question?: string; at: number; trigger: 'talk' | 'moved' | 'asked'; state: 'new' | 'used' | 'dismissed' | 'added' }
export interface LiveStatus { on: boolean; problem?: string; busy?: { key: string; about: string; since: number }; waiting?: { key: string; about: string }; listening: boolean; subject?: { key: string; kind: string; id?: string; about: string; question?: string }; heard: { t: number; text: string; who?: string }[]; suggestions: LiveSuggestion[] }
export interface Transcriber { command: boolean; model: string | null }
// Recording a meeting on this Mac (n_izim2g step 2).
export const fetchCurrentMeeting = () => request<{ meeting: RecordingMeeting | null; transcriber: Transcriber }>('GET', '/api/meetings/current')
export const startMeetingCall = (title: string, call = false, live = false) => request<RecordingMeeting>('POST', '/api/meetings/start', { title, ...(call ? { call: true } : {}), ...(live ? { live: true } : {}) })
export const fetchLive = (id: string) => request<LiveStatus>('GET', `/api/meetings/${encodeURIComponent(id)}/live`)
export const askLiveCall = (id: string, key?: string) => request<LiveStatus>('POST', `/api/meetings/${encodeURIComponent(id)}/live/ask`, key ? { key } : {})
export const markLiveCall = (id: string, sid: string, state: 'used' | 'dismissed') => request<LiveStatus>('POST', `/api/meetings/${encodeURIComponent(id)}/live/mark`, { sid, state })
export const addLiveCall = (id: string, sid: string) => request<LiveStatus>('POST', `/api/meetings/${encodeURIComponent(id)}/live/add`, { sid })
export const stopMeetingCall = (id: string) => request<RecordingMeeting>('POST', `/api/meetings/${encodeURIComponent(id)}/stop`, {})
export const retryMeetingCall = (id: string) => request<RecordingMeeting>('POST', `/api/meetings/${encodeURIComponent(id)}/retry`, {})
export const logMeeting = (id: string, events: Record<string, unknown>[]) => request<{ logged: number }>('POST', `/api/meetings/${encodeURIComponent(id)}/log`, { events })
export const saveTranscriberModel = (model: string) => request<Transcriber>('PATCH', '/api/meetings/transcriber', { model })
/** A piece of one track's sound (the microphone, or a call's tab sound), as its recorder hands it over, with when that recorder started. */
export async function sendMeetingAudio(id: string, piece: Blob, track: 'mic' | 'call' = 'mic', start = 0): Promise<void> {
  const res = await fetch(`/api/meetings/${encodeURIComponent(id)}/audio?track=${track}${start ? `&start=${Math.round(start)}` : ''}`, { method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: piece })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'The sound was not kept')
}
/** Make proposals: the person's own agent runs /meeting on a transcribed meeting, on this Mac. */
export const proposeMeetingCall = (id: string, again = false) => request<{ id: string; proposing: boolean; proposeProblem?: string }>('POST', `/api/meetings/${encodeURIComponent(id)}/propose`, again ? { again: true } : {})
export const stopProposeCall = (id: string) => request<{ stopped: boolean }>('POST', `/api/meetings/${encodeURIComponent(id)}/propose/stop`, {})
export const undoMeetingItemCall = (id: string, item: string) => request<Meeting>('POST', `/api/meetings/${encodeURIComponent(id)}/undo`, { item })
export const deleteMeetingCall = (id: string) => request<{ deleted: string }>('POST', `/api/meetings/${encodeURIComponent(id)}/delete`, {})
export const fetchMeetings = () => request<Meeting[]>('GET', '/api/meetings').catch(() => [] as Meeting[])
export const applyMeeting = (id: string, pick: { add: { id: string; title?: string; text?: string; as?: MeetingOutcome; answer?: string }[]; drop: string[]; reopen?: string[] }) => request<Meeting>('POST', `/api/meetings/${encodeURIComponent(id)}/apply`, pick)
export const fetchTranscript = (id: string) => request<TranscriptLine[]>('GET', `/api/meetings/${encodeURIComponent(id)}/transcript`).catch(() => [] as TranscriptLine[])
export const fetchPairRequests = () => request<PairRequest[]>('GET', '/api/pair').catch(() => [] as PairRequest[])
export const answerPairRequest = (id: string, allow: boolean) => request<{ ok: true }>('POST', `/api/pair/${encodeURIComponent(id)}`, { allow })
export interface AllowedSite { origin: string; kept: boolean }
/** Devices on the tailnet (--tailscale): whether it runs, which ask, which are allowed. */
export interface TailnetDevices { on: boolean; asking: TailnetDevice[]; allowed: TailnetDevice[] }
const NO_DEVICES: TailnetDevices = { on: false, asking: [], allowed: [] }
export const fetchSites = () =>
  request<{ asking: string[]; allowed: AllowedSite[]; devices?: TailnetDevices }>('GET', '/api/sites').catch(() => ({ asking: [] as string[], allowed: [] as AllowedSite[], devices: NO_DEVICES }))
export const answerDevice = (ip: string, allow: boolean) => request<{ devices: TailnetDevices }>('POST', '/api/sites', { device: ip, allow })
export const removeDevice = (ip: string) => request<{ devices: TailnetDevices }>('POST', '/api/sites', { device: ip, remove: true })
export const answerSiteRequest = (origin: string, allow: boolean) => request<{ allowed: AllowedSite[] }>('POST', '/api/sites', { origin, allow })
export const removeSite = (origin: string) => request<{ allowed: AllowedSite[] }>('POST', '/api/sites', { origin, remove: true })
export const markTested = (id: string, works: boolean, note: string) =>
  request<{ state: 'fixed' | 'incoming'; node: GNode }>('POST', `/api/nodes/${encodeURIComponent(id)}/tested`, { works, note })
export interface RelayInfo {
  connected: boolean
  deployed?: boolean
  url?: string
  phones?: { id: string; name: string; joined: string }[]
  invites?: { id: string; name: string; expires: number }[]
  waiting?: { invite: string; name: string; digits: string }[]
  site?: string
  error?: string
}
/** Who is on this Mac (git's user.name), and each thought's first author in git, by id. */
export const fetchAuthors = () => request<{ me: string; first: Record<string, string> }>('GET', '/api/authors').catch(() => ({ me: '', first: {} }))
export const fetchRelay = () => request<RelayInfo>('GET', '/api/relay').catch(() => ({ connected: false }) as RelayInfo)
export const inviteLinkAgain = (id: string) => request<{ id: string; name: string; link: string }>('POST', `/api/relay/invites/${id}/link`, {})
export const inviteColleague = (name: string) => request<{ id: string; name: string; link: string }>('POST', '/api/relay/invites', { name })
export const answerJoin = (invite: string, allow: boolean) => request<RelayInfo>('POST', `/api/relay/joins/${invite}`, { allow })
export const removeFromRelay = (kind: 'phones' | 'invites', id: string) => request<RelayInfo>('DELETE', `/api/relay/${kind}/${id}`)
/** A comment through the relay was opened here: the server writes `seen:` on it the first time. */
export const markSeen = (id: string) => request<{ seen: boolean }>('POST', `/api/nodes/${encodeURIComponent(id)}/seen`, {})
export const deleteNode = (id: string) => request<void>('DELETE', `/api/nodes/${encodeURIComponent(id)}`)
/** What went out when (src/store/releases.ts). */
export const fetchReleases = () => request<Release[]>('GET', '/api/releases').catch(() => [] as Release[])
/** Views of the map saved for everyone (src/store/views.ts). */
export const fetchViews = () => request<SavedView[]>('GET', '/api/views').catch(() => [] as SavedView[])
export const createView = (input: ViewSettings & { name: string }) => request<SavedView>('POST', '/api/views', input)
export const updateView = (id: string, input: { name?: string; settings?: ViewSettings }) => request<SavedView>('PATCH', `/api/views/${encodeURIComponent(id)}`, input)
export const deleteView = (id: string) => request<void>('DELETE', `/api/views/${encodeURIComponent(id)}`)

/** Subscribe to server events. EventSource reconnects on its own after a drop. */
export function subscribe(handlers: {
  onEvent: (event: ServerEvent) => void
  onOpen: () => void
  onError: () => void
}): EventSource {
  const source = new EventSource('/api/events')
  source.onopen = handlers.onOpen
  source.onerror = handlers.onError
  source.onmessage = (msg) => handlers.onEvent(JSON.parse(msg.data))
  return source
}

// Questions waiting for someone's answer (src/store/waiting.ts).
export interface WaitingState { personal_info: 'yes' | 'no' | null; people: string[]; items: { key: string; on: string; question: string; since: string; for?: string; reask?: boolean }[]; by?: Record<string, string> }
export const fetchWaiting = () => request<WaitingState>('GET', '/api/waiting')
export const saveWaiting = (input: { on: string; question: string; for?: string | null; clear?: boolean }) => request<WaitingState>('POST', '/api/waiting', input)
export interface Discuss { key: string; on: string; question: string; since: string }
export const saveAnswerBy = (owner: string, run: string, by: string | null) => request<WaitingState>('POST', `/api/threads/${owner}/${run}/by`, { by })
export const fetchDiscuss = () => request<Discuss[]>('GET', '/api/discuss')
export const saveDiscuss = (input: { on: string; question: string; clear?: boolean }) => request<Discuss[]>('POST', '/api/discuss', input)
export const savePersonalInfo = (value: 'yes' | 'no') => request<WaitingState>('POST', '/api/waiting/personal-info', { value })

/**
 * grndwrk on a Mac. The page on a team's store is built with api-store.ts in
 * this module's place, where PAGE is true and these sign the person in; here
 * nobody signs in, the server is this machine.
 */
export const PAGE = false
export const session = { signedIn: true, checking: false, writable: true, project: '', name: '', problem: '', handed: null as { project: string; name: string; replaces: boolean } | null }
export const onSession = (_f: () => void) => {}
export const signIn = async (_token: string) => ''
export const acceptHanded = async () => ''
export const declineHanded = () => {}
export const signOut = () => {}
/** Pictures load by their path from grndwrk itself. */
export const watchPictures = (_root: Element) => {}
/** A team's other projects (All projects) are on the page only: grndwrk on a Mac knows this project alone. */
export interface TeamProject { name: string; url: string; current: boolean; signedIn: boolean }
export interface TeamProjectRead { name: string; overview: ProjectOverview; thoughts: GNode[] }
export class SignInThere extends Error {}
export const teamProjects = async (): Promise<TeamProject[]> => []
export const readTeamProject = async (_url: string): Promise<TeamProjectRead> => {
  throw new Error('All projects is on the page on a team\'s store')
}
export const signInToProject = async (_url: string, _token: string) => 'All projects is on the page on a team\'s store'
export const openProjectPage = (_url: string, _nodeId = '') => {}

/** A rule file's difference from what grndwrk ships (n_d4yjtm): lines kept, removed (yours) and added (grndwrk's), with gaps between. */
export type RuleDiffLine = { op: ' ' | '-' | '+'; text: string } | { op: 'gap'; count: number }
export const fetchRuleDifference = (file: string) => request<{ file: string; state: string; lines: RuleDiffLine[] }>('GET', `/api/rules/difference?file=${encodeURIComponent(file)}`)
export const chooseRuleFile = (file: string, choice: 'update' | 'keep') => request<{ file: string; choice: string }>('POST', '/api/rules/choose', { file, choice })
/** "Rules do not fit:" entries agents wrote, each with a link to report it to grndwrk. */
export interface RulesDoNotFit { owner: string; run: string; date: string; rules: (string | null)[]; line: string; issue: string }
export const fetchRulesDoNotFit = () => request<RulesDoNotFit[]>('GET', '/api/rules/do-not-fit').catch(() => [] as RulesDoNotFit[])
