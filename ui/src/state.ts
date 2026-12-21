import Alpine from '@alpinejs/csp'
import { cached } from './reactivity'
import type { DesignCheck, Feature, FocusItem, Foundation, Gap, GNode, NodeInput, NodeType, PairRequest, Persona, PersonaList, Readiness, Screen, Segment, Shared, SharedPrinciple, Status, Story, TailnetDevice } from '../../src/shared/types'
import { NODE_TYPES, PERSONA_CHOICES, PERSONA_DEVICES, PERSONA_EMPLOYERS, PERSONA_TIERS, SEGMENT_HOW, SEGMENT_TYPES, SIZE_BANDS, STATUSES } from '../../src/shared/types'
import { answerPairRequest, answerSiteRequest, fetchSites, removeSite, type AllowedSite, answerDevice, removeDevice, type TailnetDevices, createNode, deleteNode, fetchPairRequests, fetchRuntime, fetchShots, placeShot, type Shot, fetchDraft, fetchOutput, fetchReadiness, setFocusLater, fetchScreens, fetchPersonas, createPersona, updatePersona, deletePersona, settleName, fetchSegments, createSegment, updateSegment as saveSegment, deleteSegment, type PersonaInput, type SegmentInput, fetchStories, fetchDocs, fetchDoc, openDocInEditor, type Doc, createStory, updateStory as saveStory, markGapAnswered, saveKickoff, savePages, saveProjectFields, updateNode, updateScreen, uploadImage, markTested, fetchRelay, inviteColleague, inviteLinkAgain, removeFromRelay, answerJoin, type RelayInfo, fetchAuthors } from './api'
import { BOX, BOX_SHOTS, commentsForScreen, hiddenScreenIds, layoutSitemap, screenPartIds, screenParts, needsExample, openPath, screenTree, shotsForScreen, storiesForScreen } from '../../src/shared/screens'
import { buildStatus, type ProjectStatus, type StatusRow } from '../../src/shared/status'
import { mergePages, pageOf, samePage } from '../../src/shared/pages'
import { answerText, appendAnswer, appendEntry, openQuestions, questionOptions, questions, replaceNotes, sameQuestion, splitBody, type Entry, type Question } from '../../src/shared/thread'
import { parseAreas, type Area } from '../../src/shared/report'
import { changeEntry, undoEntry, type ThreadOwner } from './api'
import { splitAnswer } from '../../src/shared/thread'
import { FEEDBACK_STATES, feedbackState, isFeedback, isFixed, roundChecks, testEntryIndex, testSteps, type FeedbackState } from '../../src/shared/feedback'
import { criteriaOf, storyStatusLabel, tickCriterion, type Criterion } from '../../src/shared/story'
import { isNewComment, isRelayComment, needsSeen } from '../../src/shared/unseen'
import { markSeen as postSeen } from './api'
import { fetchProof, saveProofSetting, type ProofFile, type ProofSetting } from './api'
import { applyMeeting, fetchMeetings, type Meeting, type MeetingItem, type MeetingOutcome, type TranscriptLine } from './api'
import { addLiveCall, askLiveCall, fetchLive, markLiveCall, type LiveStatus, type LiveSuggestion } from './api'
import { deleteMeetingCall, fetchTranscript, fetchCurrentMeeting, logMeeting, proposeMeetingCall, retryMeetingCall, stopProposeCall, undoMeetingItemCall, saveTranscriberModel, sendMeetingAudio, startMeetingCall, stopMeetingCall, type RecordingMeeting, type Transcriber } from './api'

// The recorder and its microphone, kept outside the store: Alpine must not wrap them.
let recorder: MediaRecorder | null = null
let micStream: MediaStream | null = null
/** A video call's sound (n_jkh6el): the shared tab's audio, recorded by a recorder of its own as a second track. */
let callRecorder: MediaRecorder | null = null
/** The last microphone refusal came from macOS, not the browser's site setting. */
let micBySystem = false
/** grndwrk stopped the meeting this tab records without this tab (its pieces are refused): stopped here without asking grndwrk again. */
let stoppedElsewhere = false
let callStream: MediaStream | null = null
let recTimer: ReturnType<typeof setInterval> | null = null
/** Pieces of sound go to grndwrk one after another, in the order they were recorded. */
let sending: Promise<void> = Promise.resolve()
import { isPrinciple, PROGRESS, PROGRESS_WORDS, progressOfNode, progressOfStory, showsProgress, type Progress, type ProgressFilter } from '../../src/shared/progress'
import { parseCapture, sameTitle } from './capture'
import { fetchProject, fetchWaiting, saveWaiting, savePersonalInfo, fetchDiscuss, saveDiscuss, saveAnswerBy, type WaitingState, type Discuss } from './api'
import { fetchShared, saveProduct, segmentOnlyHere, segmentSameAs, setSharedExcept } from './api'
import { createFeature, deleteFeature, fetchFeatures, updateFeature } from './api'
import { entryKind } from '../../src/shared/entries'
import { chooseRuleFile, fetchRuleDifference, fetchRulesDoNotFit, type RuleDiffLine, type RulesDoNotFit } from './api'
import { PAGE, session, signIn, signOut, acceptHanded, declineHanded, fetchReleases, fetchViews, createView, updateView, deleteView, teamProjects, readTeamProject, signInToProject, openProjectPage, SignInThere, type TeamProject, type TeamProjectRead } from './api'
import { searchThoughts } from '../../src/shared/overview'
import { releaseLabel, releasesOf, type Release } from '../../src/shared/releases'
import { sameSettings, type SavedView, type ViewSettings } from '../../src/shared/views'
import { splitQuestions } from '../../src/shared/thread'
import { cleanName, questionLine, WAITING_OWNER, waitingKey, waitingNames, type Waiting, type WaitingInput } from '../../src/shared/waiting'
import { answerWords, endLine, passMark, recordedFor, setWords, withoutName, type SetWords, type TogetherMark, type TogetherSet } from './together'
import { addLabel, addsLine, around, countLine, doneLines, FEATURE_HELP, groupSections, isAboutQuestion, KIND_ICON, KIND_TAG, lookReason, needsLook, OUTCOME_HELP, outcomeOf, runClock, seconds, type Outcome, type Section } from './meeting-inbox'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { picturePath } from './pictures'
import { ALTITUDE_WORDS, displayName, topicColumns, topicKey } from './layout'
import { TYPE_COLORS } from './palette'
import { byIdOutOfView, flatten, groupForList, matchesQuery, type ListGroup } from './list'
import { buildBoard, buildOutline, CARD_GROUPS, featureOf, firstLine, MAP_LAYOUTS, screenOf, type Board, type CardGroup, type GroupBy, type MapLayout, type OutlineSection } from './board'
import { counterpart, inVariant, narrowView, projectVariants, unknownVariants } from '../../src/shared/variants'
import { inBand, isGuess, looseNames, personaNamed, readEvidence, readSections, screensForPersona, SECTIONS, sizeLabel, themeCounts, type Evidence } from '../../src/shared/personas'

export type View = 'focus' | 'map' | 'sitemap' | 'personas' | 'readiness' | 'docs' | 'deliverables' | 'projects'

/** A question from Claude waiting on the person, in the Inbox. */
export interface InboxItem {
  /** Unique across kinds: node:<id> or screen:<id>. */
  key: string
  /** A question on a thought, a guess from /survey to confirm, or a question on a screen, a persona or a feature. A blocking gap (`gap`) is never in the Inbox; it takes this shape only to be marked as waiting (`gapItem`). */
  kind: 'question' | 'guess' | 'screen' | 'persona' | 'feature' | 'gap'
  id: string
  /** The question, without its options and pictures. */
  question: string
  options: string[]
  /** The whole entry, for the pictures it shows. */
  text: string
  /** Which question of the thread it is, so several on one thought are answered one by one. -1 for a guess without a question. */
  entry: number
  index: number
  /** How many questions wait on the same thought, and which of them this is. */
  of: number
  position?: number
  /** What it is about: the thought's or the screen's title. */
  about: string
  /** Where that sits: the topic, or the screen's place in the tree. */
  where: string
  date: string
  /** When it was asked, in ms, from its entry file's name (`<ms>-xx.md`); 0 when the thread is in the card's own file. */
  asked: number
}

/** A setting in the map's toolbar, shown as a menu. */
export interface MapMenu {
  key: string
  name: string
  /** The current choice, shown on the button. */
  value: string
  title: string
  /** The icon on the button, by symbol id. It stands for the setting; the words are the current choice. */
  icon: string
  /** Only the icon on the button: the choice shows in the icon itself. */
  iconOnly?: boolean
  /** Narrows what the map shows, so the button is marked. */
  active?: boolean
  /** Sits at the right end of the toolbar. */
  right?: boolean
  options: { key: string; label: string; hint?: string; count?: number; on: boolean }[]
}

export type FilterKey = 'status' | 'new' | 'who' | 'waiting' | 'type' | 'topic' | 'level'


/** One step of the kickoff, as the track shows it. */
export interface KickoffStepView {
  key: 'purpose' | 'map' | 'check' | 'answer' | 'brief' | 'build'
  name: string
  /** The date the person signed it off, or empty. */
  done: string
  /** Where things stand, from the files. */
  status: string
  /** What to do next for this step. */
  next: string
  /** Something changed after it was signed off, or the files suggest it is not finished. */
  stale: boolean
}

export type DraftField = 'title' | 'topic' | 'page' | 'type' | 'altitude' | 'status' | 'body'
const FIELDS: DraftField[] = ['title', 'topic', 'page', 'type', 'altitude', 'status', 'body']

interface Draft {
  title: string
  topic: string
  page: string
  type: NodeType
  altitude: number
  status: Status
  body: string
}

const timers = new Map<DraftField, ReturnType<typeof setTimeout>>()
/** Fields typed in but not yet confirmed by the server. Live updates skip these. */
const pending = new Set<DraftField>()
/** Deletes started here, so their live event is not reported as a deletion on disk. */
const deleting = new Set<string>()
export const ALL = '*'
/** Replies typed on a card but not sent yet, per card. */
const replyDrafts = new Map<string, string>()
/** Nodes with edits that failed to save, retried after a reconnect. */
const unsaved = new Set<string>()
const freshTimers = new Map<string, ReturnType<typeof setTimeout>>()
let deleteTimer: ReturnType<typeof setTimeout> | undefined
let noteTimer: ReturnType<typeof setTimeout> | undefined
/** How long an answer can be taken back. */
const UNDO_MS = 8000
let undoTimer: ReturnType<typeof setTimeout> | undefined
let typistTimer: ReturnType<typeof setTimeout> | undefined
let meetAskOpened = 0

/** The Show filter kept in this browser; a choice from the older Comments menu carries over. */
function readProgressFilter(): ProgressFilter {
  const kept = readStored<string>('grndwrk.progressFilter', '')
  if (kept === '' || kept === 'all' || (PROGRESS as string[]).includes(kept)) return kept as ProgressFilter
  return ''
}

/** The pictures a paste, a drop or the file button brings. A paste of pictures is not typed into the box too. */
function picturesOf(e: Event): File[] {
  const images = (list?: FileList | null) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'))
  if (e instanceof ClipboardEvent) {
    const files = images(e.clipboardData?.files)
    if (files.length) e.preventDefault()
    return files
  }
  if (e instanceof DragEvent) return images(e.dataTransfer?.files)
  const input = e.target as HTMLInputElement
  const files = images(input.files)
  input.value = ''
  return files
}

export const state = Alpine.reactive({
  live: false,
  /**
   * grndwrk on the Mac, not the page on a team's store. The one flag for what
   * only works there: Sites, colleagues and pairing, Documents, Open in
   * editor, pictures of screens (src/shared-store, ui/src/api-store.ts).
   */
  onMac: !PAGE,
  /** On the page: who is signed in, and whether this sign-in may change the map. */
  session: { ...session },
  signInToken: '',
  signInError: '',
  signingIn: false,
  async signIn() {
    this.signingIn = true
    this.signInError = await signIn(this.signInToken)
    this.signingIn = false
    if (!this.signInError) this.signInToken = ''
  },
  signOut() {
    signOut()
    this.nodes = {}
    this.closePanel()
  },
  /** Yes or no to a sign-in a link handed over (session.handed). */
  async acceptHanded() {
    this.signingIn = true
    this.signInError = await acceptHanded()
    this.signingIn = false
    // Still signed in as before: the sign-in form is not in view to say why.
    if (this.signInError && session.signedIn) this.flash(this.signInError)
  },
  declineHanded() {
    declineHanded()
  },
  project: {} as Record<string, unknown>,
  nodes: {} as Record<string, GNode>,
  selectedId: null as string | null,
  mode: 'normal' as 'normal' | 'link',
  deleteArmed: false,
  capture: '',
  captureLinked: true,
  editing: null as DraftField | null,
  draft: { title: '', topic: '', page: '', type: 'idea', altitude: 3, status: 'open', body: '' } as Draft,
  /** The page in view, or ALL for the board with everything. */
  currentPage: readStored<string>('grndwrk.page', ALL),
  addingPage: false,
  /** The list shows only topics that are thin or have missing pieces. */
  onlyAttention: false,
  reply: '',
  sending: false,
  readiness: null as Readiness | null,
  /** Which view the rail shows: focus, the map, readiness, or deliverables. */
  view: ((v: View) => ((v === 'docs' && PAGE) || (v === 'projects' && !PAGE) ? 'map' : v))(readStored<View>('grndwrk.view', 'map')),
  /** How the map draws its cards: as a board, or as an outline. */
  mapLayout: readStored<MapLayout>('grndwrk.mapLayout', 'board') === 'outline' ? ('outline' as MapLayout) : ('board' as MapLayout),
  mapLayouts: MAP_LAYOUTS,
  /** What the board's columns are: the product's screens (General first), or topics. */
  groupBy: readStored<GroupBy>('grndwrk.groupBy', 'page'),
  /** The card being dragged on the board, and the cell it is over. */
  dragId: null as string | null,
  dropCell: '',
  /** The kickoff step open on the track, or null for the current one. */
  kickoffOpen: null as string | null,
  /** Answers being written in the Inbox, per item. */
  inboxDrafts: {} as Record<string, string>,
  /** Inbox questions opened to show their whole thought or screen. */
  inboxOpen: {} as Record<string, boolean>,
  inboxSending: '',
  stories: [] as Story[],
  /** The product's screens, written by /sitemap. */
  screens: [] as Screen[],
  /** The screen open in the Sitemap view. */
  screenId: readStored<string | null>('grndwrk.screen', null),
  screenReply: '',
  screenStatus: '',
  /** The sitemap drawn as boxes and lines, or as a list. */
  sitemapLayout: readStored<'drawn' | 'list'>('grndwrk.sitemapLayout', 'drawn'),
  /** What the Sitemap shows: the screens, or the features with the screens each touches under it (n_hzef23). */
  sitemapShow: readStored<'screens' | 'features'>('grndwrk.sitemapShow', 'screens'),
  features: [] as Feature[],
  featureId: readStored<string | null>('grndwrk.feature', null),
  newFeatureName: '',
  featureReply: '',
  featureStatus: '',
  sitemapZoom: readStored('grndwrk.sitemapZoom', 1),
  /** The size of a box in the drawn sitemap: taller when any screen in view has a picture, which sits below the text. */
  get box(): typeof BOX {
    // Zoomed in, the picture sits to the right of the text; zoomed out, below the title, so it needs the height.
    return this.sitemapCompact && this.sitemapScreens.some((sc) => this.shotsOf(sc).length) ? BOX_SHOTS : BOX
  },
  brief: null as string | null,
  starter: null as string | null,
  deliverablesTab: readStored<'survey' | 'brief' | 'stories' | 'releases' | 'starter'>('grndwrk.deliverablesTab', 'brief'),
  /** The state of the project, written by /survey. */
  survey: null as string | null,
  openStoryId: null as string | null,
  /** A story opened in the right panel from the map. */
  selectedStoryId: null as string | null,
  copied: false,
  /** The right panel shows the readiness report instead of a card. */
  reportOpen: false,
  selectedGapId: null as string | null,
  gapAnswer: '',
  /** Shown under the reply box: what happened to the last reply. */
  replyStatus: '',
  newPage: '',
  listOpen: readStored('grndwrk.listOpen', true),
  detailsMinimized: readStored('grndwrk.detailsMinimized', false),
  collapsed: readStored<Record<string, boolean>>('grndwrk.collapsed', {}),
  /** Light or dark, or whatever the system uses (the default). Kept per browser. */
  theme: readTheme(),
  editingTitle: false,
  /** Select the whole title when it opens for editing, so typing replaces it. */
  selectTitle: false,
  /** Nodes just added, or just found as duplicates. They light up for a few seconds. */
  freshIds: [] as string[],
  query: '',
  searchOpen: false,
  listIndex: 0,
  note: '',
  types: NODE_TYPES,
  /** Topic and area names as shown: "Flows", not "flows". */
  label: displayName,
  altitudeWords: ALTITUDE_WORDS,
  typeColors: TYPE_COLORS,
  statuses: STATUSES,

  get count() {
    return Object.keys(this.nodes).length
  },
  /** What All holds with the filters in view, so it adds up with the pages and the topics under it. */
  get shownCount() {
    return cached('shownCount', () => this.nodesMatching('', Object.values(this.nodes as Record<string, GNode>).filter((n) => !isPrinciple(n) && this.inScope(n))).length)
  },
  /** Pages in the person's order, plus any that nodes use. */
  get pageNames(): string[] {
    return cached('pageNames', () => {
      const saved = Array.isArray(this.project.pages) ? (this.project.pages as string[]) : []
      return mergePages(saved, Object.values(this.nodes).map((n) => n.page))
    })
  },
  get onAll(): boolean {
    return this.currentPage === ALL || !this.pageNames.some((p) => samePage(p, this.currentPage))
  },
  /** The nodes on the page in view, before the feedback filter. Everything on All. */
  get pageNodes(): GNode[] {
    return cached('pageNodes', () => {
      // Guiding principles never sit on the board: they are in the strip above it.
      const all = Object.values(this.nodes).filter((n) => !isPrinciple(n))
      // Working on one part shows its thoughts from every page.
      if (this.scoped) return all.filter((n) => this.inScope(n))
      if (this.onAll) return all
      // Once, not per node: pageNames reads every node itself.
      const names = this.pageNames
      return all.filter((n) => samePage(pageOf(n, names), this.currentPage))
    })
  },
  /** The nodes in view: what the Filter menu asks for (by default everything not finished), on the screens of the variant in view. */
  get visibleNodes(): GNode[] {
    return cached('visibleNodes', () => this.nodesMatching())
  },
  /**
   * The thoughts and comments every filter lets through, on the screens of the
   * variant in view. `skip` leaves one filter out, so its menu can count what
   * each of its choices would show together with the others.
   */
  nodesMatching(skip = '', base?: GNode[]): GNode[] {
    const f = this.progressFilter
    const hidden = this.hiddenScreens
    const shownNew = this.newOnly && skip !== 'new' ? new Set([...this.newShown, ...this.newComments.map((n) => n.id)]) : null
    // Going through one person's questions: only the thoughts that wait for them.
    const waiting = this.waitingFilter && skip !== 'waiting' ? this.waitingNodeIds : null
    const who = skip === 'who' ? '' : this.whoFilter
    const type = skip === 'type' ? '' : this.typeFilter
    const topic = skip === 'topic' ? '' : this.topicFilter
    const level = skip === 'level' ? 0 : this.levelFilter
    return (base ?? this.pageNodes).filter(
      (n) =>
        (skip === 'status' || showsProgress(f, progressOfNode(n))) &&
        !(hidden.size && hidden.has(screenOf(n, this.screens))) &&
        (!shownNew || shownNew.has(n.id)) &&
        (!waiting || waiting.has(n.id)) &&
        (!who || this.authorOf(n) === who) &&
        (!type || n.type === type) &&
        (!topic || topicKey(n.topic) === topic) &&
        (!level || n.altitude === level),
    )
  },
  /** Filters beyond status narrow to some thoughts, so stories and gaps, which none of them describe, step aside. */
  get narrowed(): boolean {
    return this.newOnly || !!this.waitingFilter || !!this.whoFilter || !!this.typeFilter || !!this.topicFilter || !!this.levelFilter
  },
  /** The Added by filter: a name, or '' for everyone. These filters are kept in the tab only, never in the files. */
  whoFilter: '',
  typeFilter: '',
  /** A topic's key (topicKey), or ''. */
  topicFilter: '',
  levelFilter: 0,
  /** Everyone who added a thought or sent a comment on this page, with how many the other filters would show. */
  get whoOptions(): { name: string; count: number }[] {
    return cached('whoOptions', () => {
      const counts = new Map<string, number>()
      for (const n of this.pageNodes) {
        const who = this.authorOf(n)
        if (who && !counts.has(who)) counts.set(who, 0)
      }
      for (const n of this.nodesMatching('who')) {
        const who = this.authorOf(n)
        if (who) counts.set(who, (counts.get(who) ?? 0) + 1)
      }
      return [...counts].map(([name, count]) => ({ name, count })).sort((x, y) => x.name.localeCompare(y.name))
    })
  },
  // Variants: the product in several versions at once, like a redesign next to the previous UI.
  /** The variants project.md lists. Empty: no switcher, everything as usual. */
  get variants(): string[] {
    return projectVariants(this.project)
  },
  /** The variant chosen per project, kept in the browser. '*' is All. */
  variantChoice: readStored<Record<string, string>>('grndwrk.variant', {}),
  get variantKey(): string {
    const chosen = this.variantChoice[String(this.project.name ?? '')]
    if (chosen === ALL) return ALL
    return this.variants.find((v) => v === chosen) ?? this.variants[0] ?? ALL
  },
  /** The variant in view, or null for all of them (or none declared). */
  get variant(): string | null {
    return this.variants.length && this.variantKey !== ALL ? this.variantKey : null
  },
  setVariant(key: string) {
    this.variantChoice = { ...this.variantChoice, [String(this.project.name ?? '')]: key }
    store('grndwrk.variant', this.variantChoice)
  },
  /**
   * The screens in view: those of the variant in view, without the ones the
   * person hid (unless hidden ones are shown), with parents and links inside them.
   */
  get viewScreens(): Screen[] {
    return cached('viewScreens', () => {
      const out = this.hiddenScreens
      return out.size ? narrowView(this.screens, new Set(this.screens.filter((s) => !out.has(s.id)).map((s) => s.id))) : this.screens
    })
  },
  /** Screens out of view: not in the variant in view, or hidden. Their thoughts, gaps and stories are out of view too. */
  get hiddenScreens(): Set<string> {
    return cached('hiddenScreens', () => {
      const variant = this.variant
      const out = new Set(variant === null ? [] : this.screens.filter((s) => !inVariant(s, variant)).map((s) => s.id))
      if (!this.showHidden) for (const id of this.hiddenIds) out.add(id)
      return out
    })
  },
  // Hidden screens: playgrounds and leftovers someone hid from the sitemap, for everyone (`hidden:` in the file).
  /** Screens hidden in their files, and the screens under them. Not part of the product: Status and the Inbox leave them out. */
  get hiddenIds(): Set<string> {
    return cached('hiddenIds', () => hiddenScreenIds(this.screens))
  },
  /** Whether hidden screens are shown anyway, marked as hidden. Kept in the browser. */
  showHidden: readStored('grndwrk.showHidden', false),
  setShowHidden(show: boolean) {
    this.showHidden = show
    store('grndwrk.showHidden', show)
  },
  /** Hide a screen (and what sits under it) from the sitemap, or show it again. */
  async setScreenHidden(id: string, hidden: boolean) {
    try {
      this.putScreen(await updateScreen(id, { hidden }))
      this.flash(hidden ? (this.showHidden ? 'Hidden' : 'Hidden. Show hidden screens brings it back.') : 'Shown again')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** "Hidden", or "Hidden with Playground" for a screen under a hidden one. Empty when shown. */
  hiddenTag(screen: Screen | null): string {
    if (!screen || !this.hiddenIds.has(screen.id)) return ''
    if (screen.hidden) return 'Hidden'
    const byId = new Map(this.screens.map((s) => [s.id, s]))
    const seen = new Set<string>()
    let at = byId.get(screen.parent)
    while (at && !at.hidden && !seen.has(at.id)) {
      seen.add(at.id)
      at = byId.get(at.parent)
    }
    return at ? `Hidden with ${at.title}` : 'Hidden'
  },
  /** "Only in Previous UI" for a screen in some variants only. */
  variantTag(screen: Screen | null): string {
    return screen && this.variants.length && screen.in.length ? `Only in ${screen.in.join(', ')}` : ''
  },
  unknownVariants(screen: Screen | null): string[] {
    return screen && this.variants.length ? unknownVariants(screen, this.variants) : []
  },
  /** The screen that stands for this one in another variant, and which variant that is. */
  counterpartOf(screen: Screen | null): { screen: Screen; variant: string } | null {
    const other = screen ? counterpart(screen, this.screens) : null
    if (!other) return null
    return { screen: other, variant: other.in.join(', ') || 'every variant' }
  },
  /** Open the counterpart, switching to a variant that has it when the one in view does not. */
  goToCounterpart(id: string) {
    const target = this.screens.find((s) => s.id === id)
    if (!target) return
    if (!inVariant(target, this.variant)) this.setVariant(target.in.find((v) => this.variants.includes(v)) ?? ALL)
    this.selectScreen(id)
  },
  // Comments from the running product: incoming, with a proposed fix, or fixed by the person.
  /** Empty shows incoming and proposed with the rest of the map; a state shows only those comments. */
  /** What the map shows, for comments, stories and thoughts alike: everything not finished (''), one status, or all. */
  progressFilter: readProgressFilter(),
  progressWords: PROGRESS_WORDS,
  feedbackStates: FEEDBACK_STATES,
  /** The toolbar menu that is open, by key. */
  openMenu: '',
  /**
   * The map's menus in the toolbar, after the part picker: Variant, when there
   * are variants. Filters and View settings have markup of their own.
   */
  get mapMenus(): MapMenu[] {
    const menus: MapMenu[] = []
    if (this.variants.length) {
      menus.push({
        key: 'menu-variant',
        name: 'Variant',
        value: this.variantKey === '*' ? 'All' : this.variantKey,
        title: 'Variant: which version of the product to show',
        icon: 'i-stack',
        options: [
          ...this.variants.map((v, i) => ({ key: v, label: v, hint: i === 0 ? 'The default' : undefined, on: this.variantKey === v })),
          { key: '*', label: 'All', hint: 'Every variant, screens one variant has tagged', on: this.variantKey === '*' },
        ],
      })
    }
    return menus
  },
  /** The variant menu again, for the Sitemap view's header, and the Part menu when the screens name parts. */
  get sitemapMenus(): MapMenu[] {
    const menus = this.mapMenus.filter((m) => m.key === 'menu-variant').map((m) => ({ ...m, key: 'sitemap-variant' }))
    const parts = this.sitemapParts
    if (parts.length > 1) {
      const all = this.viewScreens.length
      menus.push({
        key: 'sitemap-part',
        name: 'Part',
        value: this.sitemapPart || 'All parts',
        title: 'Part: which part of the product to draw. The map stays whole.',
        icon: 'i-tree',
        active: !!this.sitemapPart,
        options: [
          ...parts.map((p) => ({ key: p.name, label: p.name, count: p.count, on: this.sitemapPart === p.name })),
          { key: '*', label: 'All parts', count: all, on: !this.sitemapPart },
        ],
      })
    }
    // What the Sitemap shows, first: the screens, or the features across them (n_hzef23).
    menus.unshift({
      key: 'sitemap-show',
      name: 'Show',
      value: this.sitemapShow === 'features' ? 'Features' : 'Screens',
      title: 'Show the screens, or the features with the screens each touches',
      icon: 'i-puzzle',
      active: false,
      options: [
        { key: 'screens', label: 'Screens', count: this.sitemapScreens.length, on: this.sitemapShow === 'screens' },
        { key: 'features', label: 'Features', count: this.features.length, on: this.sitemapShow === 'features' },
      ],
    })
    return menus
  },
  chooseMenu(menu: string, option: string) {
    this.openMenu = ''
    if (menu === 'sitemap-show') return this.setSitemapShow(option === 'features' ? 'features' : 'screens')
    if (menu === 'sitemap-part') return this.setSitemapPart(option === '*' ? '' : option)
    if (menu === 'sitemap-variant') menu = 'menu-variant'
    if (menu === 'menu-variant') this.setVariant(option)
  },
  // Parts: trees of screens that do not connect (an admin dashboard and the public site), drawn as sitemaps of their own.
  /** The parts the screens in view name. One or none: no menu. */
  get sitemapParts(): { name: string; count: number }[] {
    return cached('sitemapParts', () => screenParts(this.viewScreens))
  },
  /** The part chosen per project, kept in the browser. '' is all of them. */
  partChoice: readStored<Record<string, string>>('grndwrk.sitemapPart', {}),
  get sitemapPart(): string {
    const chosen = this.partChoice[String(this.project.name ?? '')] ?? ''
    return this.sitemapParts.some((p) => p.name === chosen) ? chosen : ''
  },
  setSitemapPart(name: string) {
    this.partChoice = { ...this.partChoice, [String(this.project.name ?? '')]: name }
    store('grndwrk.sitemapPart', this.partChoice)
  },
  /** The screens the Sitemap view draws: those in view, in the part chosen. Only the Sitemap is split; the map, Inbox and Status stay whole. */
  get sitemapScreens(): Screen[] {
    return cached('sitemapScreens', () => {
      const part = this.sitemapPart
      if (!part) return this.viewScreens
      const of = screenPartIds(this.viewScreens)
      return narrowView(this.viewScreens, new Set(this.viewScreens.filter((s) => of.get(s.id) === part).map((s) => s.id)))
    })
  },
  /** How many trees the sitemap has: more than one, and a top screen can be put in a part by hand. */
  get topScreens(): number {
    return this.viewScreens.filter((s) => !s.parent).length
  },
  get sitemapRows(): { screen: Screen; depth: number }[] {
    return cached('sitemapRows', () => screenTree(this.sitemapScreens))
  },
  feedbackWords: { incoming: 'Incoming', proposed: 'Proposed', ready: 'Ready to test', fixed: 'Fixed' } as Record<FeedbackState, string>,
  /**
   * Thoughts and comments on the page or part in view, per status, counted as
   * the pages and topics count them, so the numbers add up. Stories are
   * counted apart (`storyCounts`) and named under the choice.
   */
  get progressCounts(): Record<Progress, number> {
    return cached('progressCounts', () => {
      const counts = Object.fromEntries(PROGRESS.map((p) => [p, 0])) as Record<Progress, number>
      for (const n of this.nodesMatching('status')) counts[progressOfNode(n)]++
      return counts
    })
  },
  /** Stories on the page or part in view, per status: the ones the board would show with each choice. */
  get storyCounts(): Record<Progress, number> {
    return cached('storyCounts', () => {
      const counts = Object.fromEntries(PROGRESS.map((p) => [p, 0])) as Record<Progress, number>
      if (this.narrowed) return counts
      const names = this.pageNames
      const list = this.scopeFeature
        ? this.scopeStories
        : this.scopeScreen
        ? storiesForScreen(this.scopeScreen, this.stories)
        : this.stories.filter((st) => {
            const first = this.nodes[st.from[0]]
            return this.onAll || (first && samePage(pageOf(first, names), this.currentPage))
          })
      for (const st of list) counts[progressOfStory(st)]++
      return counts
    })
  },
  get hasFeedback(): boolean {
    return this.pageNodes.some(isFeedback)
  },
  /**
   * Standing on the page the comments land on: the Incoming, Proposed and
   * Fixed buttons show only there. The page called Feedback, or one that is
   * mostly comments.
   */
  get onFeedbackPage(): boolean {
    return cached('onFeedbackPage', () => {
      if (this.scoped || this.onAll) return false
      if (samePage(this.currentPage, 'Feedback')) return true
      const nodes = this.pageNodes
      return nodes.length > 0 && nodes.filter(isFeedback).length * 2 > nodes.length
    })
  },
  setProgressFilter(f: ProgressFilter) {
    this.progressFilter = f
    store('grndwrk.progressFilter', f)
    if (this.selected && !this.visibleNodes.includes(this.selected)) this.select(null)
  },
  // New comments through the relay (src/shared/unseen.ts). Opened in this browser (kept here, never committed),
  // arrived while this tab was open, and the ones the New filter showed, so opening one keeps it in view.
  seenHere: readStored<string[]>('grndwrk.seenComments', []),
  arrivedHere: [] as string[],
  newShown: [] as string[],
  get newComments(): GNode[] {
    return cached('newComments', () => {
      const here = { opened: new Set(this.seenHere), arrived: new Set(this.arrivedHere) }
      return Object.values(this.nodes).filter((n) => isNewComment(n, here))
    })
  },
  /** Only the new comments through the relay: a filter next to the status filter, for this tab. */
  newOnly: false,
  /** The map with only the new comments, on the page that holds them all. */
  showNew() {
    if (this.view !== 'map') this.setView('map')
    this.newShown = this.newComments.map((n) => n.id)
    const onPage = new Set(this.pageNodes.map((n) => n.id))
    if (this.newShown.some((id) => !onPage.has(id))) this.showPage(ALL)
    // New comments are not done: a status that hides them would show nothing.
    if (!showsProgress(this.progressFilter, 'open')) this.setProgressFilter('')
    this.newOnly = true
  },
  /** The state a card shows as a tag: a comment's, or Ready to test for a thought built and not tested yet. */
  cardState(n: GNode): FeedbackState | null {
    return feedbackState(n) ?? (progressOfNode(n) === 'ready' ? 'ready' : null)
  },
  /** Everything built and waiting for the person to test it, on every page: comments' fixes and thoughts alike. */
  get toTestCount(): number {
    // Working on one part: that part's only, as everything else on the screen then is.
    return cached('toTestCount', () => Object.values(this.nodes as Record<string, GNode>).filter((n) => this.inScope(n) && progressOfNode(n) === 'ready').length)
  },
  /** The Map button's title on the rail: what is ready to test, and the topics the list's "N thin" chip counts. */
  get mapRailTitle(): string {
    const parts: string[] = []
    if (this.newComments.length) parts.push(`${this.newComments.length} new through the relay`)
    if (this.toTestCount) parts.push(`${this.toTestCount} ready to test`)
    if (this.attentionCount) parts.push(`${this.attentionCount} ${this.attentionCount === 1 ? 'topic is' : 'topics are'} thin or missing pieces`)
    return parts.length ? `Map (${parts.join(', ')})` : 'Map'
  },
  /** What is left in Status: must and should be done. Red on the rail when something blocks building. */
  get leftCount(): number {
    return this.projectStatus.left.length
  },
  /** The Status button's title on the rail: how much is left, and how much of it blocks building. */
  get statusRailTitle(): string {
    const base = 'Status: what is done and what is left'
    if (!this.leftCount) return base
    const blocking = this.blockingCount ? `, ${this.blockingCount} ${this.blockingCount === 1 ? 'blocks' : 'block'} building, listed at the top` : ''
    return `${base} (${this.leftCount} left${blocking})`
  },
  /** The "N to test" chip: only what is ready to test, on every page (or in the part in view), or back to everything open. */
  toggleToTest() {
    if (this.progressFilter === 'ready') return this.setProgressFilter('')
    if (this.view !== 'map') this.setView('map')
    if (!this.onAll && !this.scoped) this.showPage(ALL)
    this.setProgressFilter('ready')
  },
  /** The sidebar's "N new" chip: a shortcut to the same filter. */
  toggleNew() {
    if (this.newOnly) this.newOnly = false
    else this.showNew()
  },
  // Filters, like Notion's: each one a pill that opens its choices; + Filter adds one, from a list you can search.
  /** Which filter menu is open: a pill's key, '+' for the list to add from, or '+' and a key for that filter's choices. */
  filterOpen: '',
  filterQuery: '',
  get filterProps(): { key: FilterKey; name: string; icon: string; available: boolean }[] {
    return [
      { key: 'status', name: 'Status', icon: 'i-check', available: true },
      { key: 'new', name: 'New comments', icon: 'i-chat', available: this.newComments.length > 0 },
      { key: 'who', name: 'Added by', icon: 'i-users', available: this.whoOptions.length > 1 },
      { key: 'waiting', name: 'Waiting for an answer from', icon: 'i-inbox', available: this.waitingFilters.length > 0 },
      { key: 'type', name: 'Type', icon: 'i-tag', available: true },
      { key: 'topic', name: 'Topic', icon: 'i-outline', available: this.topicChoices.length > 0 },
      { key: 'level', name: 'Level', icon: 'i-stack', available: true },
    ]
  },
  get topicChoices(): { key: string; name: string }[] {
    return [...topicColumns(this.pageNodes).values()].filter((c) => c.key).map((c) => ({ key: c.key, name: c.name }))
  },
  filterIsOn(key: FilterKey): boolean {
    if (key === 'status') return this.progressFilter !== ''
    if (key === 'new') return this.newOnly
    if (key === 'who') return !!this.whoFilter
    if (key === 'waiting') return !!this.waitingFilter
    if (key === 'type') return !!this.typeFilter
    if (key === 'topic') return !!this.topicFilter
    return !!this.levelFilter
  },
  /** The filters in use, as pills: Status always (it hides what is done until asked), then the others in the order they are listed. */
  get filterPills(): { key: FilterKey; name: string; icon: string; label: string; on: boolean; removable: boolean }[] {
    const f = this.progressFilter
    return this.filterProps
      .filter((p) => p.key === 'status' || this.filterIsOn(p.key))
      .map((p) => {
        const value =
          p.key === 'status' ? (f === '' ? 'Open' : f === 'all' ? 'Everything' : PROGRESS_WORDS[f])
          : p.key === 'new' ? 'Only new'
          : p.key === 'who' ? this.whoFilter
          : p.key === 'waiting' ? (this.waitingFilter === 'general' ? 'anyone' : this.waitingFilter === 'discuss' ? 'a discussion' : this.waitingFilter.slice(1))
          : p.key === 'type' ? this.typeFilter
          : p.key === 'topic' ? (this.topicChoices.find((t) => t.key === this.topicFilter)?.name ?? this.topicFilter)
          : this.levelWord(this.levelFilter)
        return { key: p.key, name: p.name, icon: p.icon, label: p.key === 'new' ? 'New comments only' : `${p.name}: ${value}`, on: this.filterIsOn(p.key), removable: p.key !== 'status' || f !== '' }
      })
  },
  /** What + Filter offers: the filters not in use yet that have something to pick, matching what is typed. */
  get addableFilters(): { key: FilterKey; name: string; icon: string }[] {
    const q = this.filterOpen === '+' ? this.filterQuery.trim().toLowerCase() : ''
    return this.filterProps.filter((p) => p.key !== 'status' && p.available && !this.filterIsOn(p.key) && (!q || p.name.toLowerCase().includes(q)))
  },
  levelWord(level: number): string {
    const w = ALTITUDE_WORDS[level] ?? ''
    return w.charAt(0).toUpperCase() + w.slice(1)
  },
  /** One filter's choices, each with how many cards it would show together with the other filters. */
  filterOptionsFor(key: string): { key: string; label: string; hint?: string; count?: number; on: boolean }[] {
    if (key === 'status') {
      // Thoughts, as the pages and topics count them; stories that match too are said under the choice.
      const counts = this.progressCounts
      const st = this.storyCounts
      const f = this.progressFilter
      const sum = (c: Record<Progress, number>, keys: Progress[]) => keys.reduce((n, k) => n + c[k], 0)
      const also = (n: number) => (n ? ` Also ${n} ${n === 1 ? 'story' : 'stories'}.` : '')
      const open: Progress[] = ['open', 'in-progress', 'ready']
      const all: Progress[] = [...open, 'done', 'later']
      return [
        { key: '', label: 'Open', hint: 'Everything not done yet.' + also(sum(st, open)), count: sum(counts, open), on: f === '' },
        { key: 'in-progress', label: 'In progress', hint: 'A fix proposed, a story partly met.' + also(st['in-progress']), count: counts['in-progress'], on: f === 'in-progress' },
        { key: 'ready', label: 'Ready to test', hint: 'Built. Test it, then approve or reject it.' + also(st.ready), count: counts.ready, on: f === 'ready' },
        { key: 'done', label: 'Done', hint: 'Fixed comments, done stories, settled thoughts.' + also(st.done), count: counts.done, on: f === 'done' },
        { key: 'later', label: 'Not now', hint: 'Parked thoughts, stories set aside.' + also(st.later), count: counts.later, on: f === 'later' },
        { key: 'all', label: 'Everything', hint: 'Done and not done.' + also(sum(st, all)), count: sum(counts, all), on: f === 'all' },
      ]
    }
    if (key === 'new') return [{ key: 'new', label: 'Only new comments', hint: 'Through the relay, and nobody has looked at them yet', count: this.newComments.length, on: this.newOnly }]
    if (key === 'who') return this.whoOptions.map((o) => ({ key: o.name, label: o.name, count: o.count, on: this.whoFilter === o.name }))
    if (key === 'waiting') return this.waitingFilters.map((o) => ({ key: o.key, label: o.label, count: o.count + o.gaps, on: this.waitingFilter === o.key }))
    const base = this.nodesMatching(key)
    if (key === 'type') return NODE_TYPES.map((t) => ({ key: t, label: t.charAt(0).toUpperCase() + t.slice(1), count: base.filter((n) => n.type === t).length, on: this.typeFilter === t })).filter((o) => o.count || o.on)
    if (key === 'topic') return this.topicChoices.map((t) => ({ key: t.key, label: t.name, count: base.filter((n) => topicKey(n.topic) === t.key).length, on: this.topicFilter === t.key }))
    return [5, 4, 3, 2, 1].map((l) => ({ key: String(l), label: this.levelWord(l), count: base.filter((n) => n.altitude === l).length, on: this.levelFilter === l }))
  },
  setFilterValue(key: string, option: string) {
    if (key === 'status') this.setProgressFilter(option as ProgressFilter)
    else if (key === 'new') this.newOnly ? (this.newOnly = false) : this.showNew()
    else if (key === 'who') this.whoFilter = option
    else if (key === 'waiting') this.setWaitingFilter(option)
    else if (key === 'type') this.typeFilter = option
    else if (key === 'topic') this.topicFilter = option
    else if (key === 'level') this.levelFilter = Number(option) || 0
    this.filterOpen = ''
    this.filterQuery = ''
    if (this.selected && !this.visibleNodes.includes(this.selected)) this.select(null)
  },
  removeFilter(key: string) {
    if (key === 'status') this.setProgressFilter('')
    else if (key === 'new') this.newOnly = false
    else if (key === 'who') this.whoFilter = ''
    else if (key === 'waiting') this.setWaitingFilter('')
    else if (key === 'type') this.typeFilter = ''
    else if (key === 'topic') this.topicFilter = ''
    else if (key === 'level') this.levelFilter = 0
    this.filterOpen = ''
  },
  openAddFilter() {
    this.filterQuery = ''
    this.filterOpen = this.filterOpen === '+' ? '' : '+'
    if (this.filterOpen) void Alpine.nextTick(() => document.getElementById('filter-search')?.focus())
  },
  /** Enter in the search: the first filter that matches. */
  pickFirstFilter() {
    const first = this.addableFilters[0]
    if (!first) return
    if (first.key === 'new') return this.setFilterValue('new', 'new')
    this.filterOpen = '+' + first.key
  },
  /** The filter row under the toolbar: shown while anything is filtered, or opened with the filter icon. */
  filterRowOpen: false,
  filterRowHeight: 0,
  /** How many filters narrow the map beyond the default (everything open). */
  get filterCount(): number {
    return this.filterProps.filter((p) => this.filterIsOn(p.key)).length
  },
  get filterRowShown(): boolean {
    return this.filterRowOpen || this.filterCount > 0
  },
  /** Where the map's content starts: under the toolbar, and the filter row when it shows. */
  get mapTop(): number {
    return 48 + (this.filterRowShown ? this.filterRowHeight : 0)
  },
  /** Guiding principles: thoughts that never close but steer everything, oldest first, in the left panel under Pages. */
  get principles(): GNode[] {
    return cached('principles', () =>
      Object.values(this.nodes as Record<string, GNode>)
        .filter(isPrinciple)
        .sort((a, b) => a.created.localeCompare(b.created) || a.title.localeCompare(b.title)),
    )
  },
  /** Folded by default; kept in this browser. */
  principlesOpen: readStored('grndwrk.principlesOpen', false),
  setPrinciplesOpen(open: boolean) {
    this.principlesOpen = open
    store('grndwrk.principlesOpen', open)
  },
  /** The topics in the left panel fold like the principles; kept in this browser. */
  topicsOpen: readStored('grndwrk.topicsOpen', true),
  setTopicsOpen(open: boolean) {
    this.topicsOpen = open
    store('grndwrk.topicsOpen', open)
  },
  // The team map (n_f4z880): segments and principles this project reads from .grndwrk/shared/, read only here.
  shared: null as Shared | null,
  sharedTimer: 0,
  async loadShared() {
    try {
      this.shared = await fetchShared()
    } catch {
      // Offline: the next reconnect loads it.
    }
  },
  /** Again shortly, once a burst of fetched files has landed: the principles, and the segments with the personas. */
  sharedSoon() {
    clearTimeout(this.sharedTimer)
    this.sharedTimer = window.setTimeout(() => {
      void this.loadShared()
      void this.loadPersonas()
    }, 200)
  },
  /** Whether this project reads a team map. */
  get hasTeamMap(): boolean {
    return !!this.shared?.team
  },
  /** The team's principles for this project: for every product, then this product's. */
  get teamPrinciples(): SharedPrinciple[] {
    const list = this.shared?.principles ?? []
    return [...list.filter((p) => !p.products.length), ...list.filter((p) => p.products.length)]
  },
  /** How many principles the left panel lists: the team's and the project's own. */
  get principleCount(): number {
    return this.teamPrinciples.length + this.principles.length
  },
  /** "Shared" or "Shared · Clinic app": whom a team principle holds for. */
  sharedTag(p: SharedPrinciple): string {
    return p.products.length ? `Shared · ${p.products.join(', ')}` : 'Shared'
  },
  sharedPrincipleId: '',
  get sharedPrinciple(): SharedPrinciple | null {
    if (!this.sharedPrincipleId) return null
    return this.teamPrinciples.find((p) => p.id === this.sharedPrincipleId) ?? null
  },
  /** A team principle in the panel: read only, changed in the team map itself. */
  openSharedPrinciple(id: string) {
    this.select(null)
    this.reportOpen = false
    this.sharedPrincipleId = id
    this.detailsFrom = this.view
    this.setDetailsMinimized(false)
  },
  sharedRowClass(p: SharedPrinciple): string {
    if (this.sharedPrincipleId === p.id) return 'bg-amber-300/15 text-fog'
    return p.excepted ? 'text-fog/40 hover:bg-tint/5' : 'text-fog/70 hover:bg-tint/5'
  },
  /** What a team principle means, without its thread (answered in the team map). */
  get sharedPrincipleHtml(): string {
    const p = this.sharedPrinciple
    return p ? md(splitBody(p.body).notes) : ''
  },
  /** The team principle's thread, read only: the entries as the map shows them. */
  get sharedPrincipleThread(): Entry[] {
    const p = this.sharedPrinciple
    return p ? splitBody(p.body).entries : []
  },
  /** A team principle that does not fit this project: dimmed as Not for this project, or back. */
  async setSharedExcept(id: string, on: boolean) {
    try {
      this.shared = await setSharedExcept(id, on)
      this.flash(on ? 'Not for this project: still listed, dimmed, and your agent is told' : 'For this project again')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** One line for Status: which team map this project reads, and which product it is a platform of. */
  get sharedLine(): string {
    const s = this.shared
    if (!s?.team) return ''
    const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`
    const product = s.productSaid ? `a platform of ${s.product}` : `its own product, ${s.product}`
    return `Reads the team map ${s.team.name} as ${product}: ${n(s.segments.length, 'segment')} and ${n(s.principles.length, 'principle')} from it, read only here.`
  },
  /** The products the team map lists, for picking which one this project is a platform of. */
  get teamProducts(): string[] {
    const s = this.shared
    if (!s?.team) return []
    return s.team.products.includes(s.product) || !s.productSaid ? s.team.products : [...s.team.products, s.product]
  },
  async setProduct(product: string) {
    try {
      await saveProduct(product)
      this.flash(product ? `A platform of ${product} now` : 'Its own product again')
      this.sharedSoon()
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Above the segments: what comes from the team map, and how many of the project's own are left to match. */
  get teamSegmentsLine(): string {
    const team = this.shared?.team
    if (!team) return ''
    const left = this.unmatchedSegments.length
    return `Segments marked Shared come from the team map ${team.name} and are changed there.${left ? ` ${left} of yours ${left === 1 ? 'is' : 'are'} not matched yet: Same as one of the team's, or Keep only here.` : ''}`
  },
  /** The team map's segments, read only here. */
  get teamSegments(): Segment[] {
    return this.segments.filter((s) => s.shared)
  },
  /** The project's own segments not matched to the team map's yet: neither Same as nor Keep only here. */
  get unmatchedSegments(): Segment[] {
    if (!this.hasTeamMap) return []
    return this.segments.filter((s) => !s.shared && !s.only_here && !s.error)
  },
  /** Same as asks twice: what goes, then done. */
  sameAsArmed: '',
  async segmentSameAs(own: string, shared: string) {
    if (!shared) return
    const key = `${own}>${shared}`
    const ours = this.segments.find((s) => s.id === own)
    const theirs = this.segments.find((s) => s.id === shared)
    if (!ours || !theirs) return
    if (this.sameAsArmed !== key) {
      this.sameAsArmed = key
      const notes = splitBody(ours.body).notes.trim()
      this.flash(`Press Same as again: personas that name ${ours.name} will name ${theirs.name}, and ${ours.name} is removed here${notes ? ', its notes with it' : ''}.`)
      return
    }
    this.sameAsArmed = ''
    try {
      const { personas } = await segmentSameAs(own, shared)
      this.flash(`${ours.name} is ${theirs.name} now${personas ? `, in ${personas} ${personas === 1 ? 'persona' : 'personas'}` : ''}`)
      await this.loadPersonas()
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async keepSegmentHere(id: string, on: boolean) {
    try {
      const next = await segmentOnlyHere(id, on)
      this.segments = this.segments.map((s) => (s.id === id ? next : s))
      this.flash(on ? 'Kept only here: a kind of customer only this product has' : 'To match with the team map again')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Make a thought a guiding principle, or move one back to the map as open. */
  async setPrinciple(id: string, on: boolean) {
    try {
      this.upsert(await updateNode(id, { status: on ? 'principle' : 'open' }))
      if (this.selectedId === id) this.draft.status = on ? 'principle' : 'open'
      this.flash(on ? 'A guiding principle now, under Principles in the left panel' : 'Back on the map, open')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  toggleFilterRow() {
    if (this.filterRowShown && !this.filterCount) {
      this.filterRowOpen = false
      this.filterOpen = ''
      return
    }
    this.filterRowOpen = true
    if (!this.filterCount) this.openAddFilter()
  },
  resetFilters() {
    for (const p of this.filterProps) if (this.filterIsOn(p.key)) this.removeFilter(p.key)
  },
  // View settings, like Notion's: a panel of rows, each opening a page of its own.
  viewPanel: '' as '' | 'main' | 'layout' | 'columns' | 'cards',
  get viewRows(): { key: 'layout' | 'columns' | 'cards'; name: string; icon: string; value: string }[] {
    const layout = MAP_LAYOUTS.find((l) => l.key === this.mapLayout) ?? MAP_LAYOUTS[0]
    const g = CARD_GROUPS.find((c) => c.key === this.cardGroup) ?? CARD_GROUPS[0]
    return [
      { key: 'layout' as const, name: 'Layout', icon: layout.icon, value: layout.name.split(':')[0] },
      ...((this.screens.length || this.features.length) && !this.scoped ? [{ key: 'columns' as const, name: 'Columns', icon: this.groupBy === 'topic' ? 'i-tag' : this.groupBy === 'feature' ? 'i-puzzle' : 'i-tree', value: this.groupBy === 'topic' ? 'Topics' : this.groupBy === 'feature' ? 'Features' : 'Screens' }] : []),
      { key: 'cards' as const, name: 'Group cards by', icon: 'i-outline', value: g.label },
    ]
  },
  get viewLayouts(): { key: string; label: string; icon: string; hint: string; on: boolean }[] {
    return MAP_LAYOUTS.map((l) => {
      const hint = l.name.split(': ')[1] ?? ''
      return { key: l.key, label: l.name.split(':')[0], icon: l.icon, hint: hint.charAt(0).toUpperCase() + hint.slice(1), on: this.mapLayout === l.key }
    })
  },
  viewOptions(page: string): { key: string; label: string; hint?: string; on: boolean }[] {
    if (page === 'columns') {
      return [
        { key: 'page', label: 'Screens', hint: 'General first, then each screen in sitemap order', on: this.groupBy === 'page' },
        { key: 'topic', label: 'Topics', hint: 'A column per topic', on: this.groupBy === 'topic' },
        { key: 'feature', label: 'Features', hint: 'A column per feature across screens', on: this.groupBy === 'feature' },
      ]
    }
    return CARD_GROUPS.map((c) => ({ key: c.key, label: c.label, hint: c.hint, on: this.cardGroup === c.key }))
  },
  /** A choice on a page of View settings; the panel stays open to try the next. */
  chooseViewOption(page: string, option: string) {
    if (page === 'layout') this.setMapLayout(option as never)
    else if (page === 'columns') this.setGroupBy(option as GroupBy)
    else this.setCardGroup(option as CardGroup)
  },
  // Views saved for everyone: the layout, columns, grouping and filters under a name, one file each in views/.
  savedViews: [] as SavedView[],
  /** The view picked last in this browser, '' for none. Which view is in use is this browser's, the views are everyone's. */
  viewId: readStored<string>('grndwrk.viewId', ''),
  viewsOpen: false,
  /** What the Views menu asks below its list: a name for a new view, a new name, or whether to delete. */
  viewsStep: '' as '' | 'save' | 'rename' | 'delete',
  viewName: '',
  /** What went out when, newest first (src/shared/releases.ts): written by the agent or /release, read here. */
  releases: [] as Release[],
  async loadReleases() {
    this.releases = await fetchReleases()
  },
  /** The releases a story or thought shipped in, the first first. */
  releasesOf(id: string): Release[] {
    return id ? releasesOf(id, this.releases) : []
  },
  /** "Released in 0.4.3 · 2026-11-18", and the later ones after it, or '' when none says so. */
  releasedLine(id: string): string {
    const list = this.releasesOf(id)
    return list.length ? `Released in ${list.map(releaseLabel).join(', then ')}` : ''
  },
  /** The title of a story or thought a release names, or why it shows none. */
  shippedTitle(id: string): string {
    if (this.nodes[id]) return this.nodes[id].title
    const st = this.stories.find((s) => s.id === id)
    return st ? st.title : `${id} (not in the map)`
  },
  /** How this project ships (project.md's `ships:`), said above its releases. */
  get shipsLine(): string {
    const ships = this.project.ships
    if (ships === 'deploys') return 'This project ships by deploying: a release is a day something went live. Your agent writes it when it deploys, or run /release.'
    if (ships === 'not yet') return 'Nothing has gone out yet. Run /release once something ships.'
    if (ships === 'versions') return 'This project ships versions: a release is a version or a build. Your agent writes it when it ships one, or run /release.'
    return 'What went out when. Run /release: your agent recommends whether this project ships versions or deploys, and fills in the history.'
  },
  /** Releases under Deliverables, at this one. */
  showRelease(id: string) {
    this.setView('deliverables')
    this.setDeliverablesTab('releases')
    requestAnimationFrame(() => document.getElementById(`release-${id}`)?.scrollIntoView({ block: 'center' }))
  },
  /** One row per release, for the panel: "1.0 · 2026-11-04", and where, when it says. */
  releaseRows(id: string): { id: string; label: string; where: string }[] {
    return this.releasesOf(id).map((r) => ({ id: r.id, label: releaseLabel(r), where: r.where }))
  },
  openShipped(id: string) {
    if (this.stories.some((s) => s.id === id)) this.selectStory(id)
    else if (this.nodes[id]) this.goToNode(id)
    else this.flash(`${id} is not in the map`)
  },
  async loadViews() {
    this.savedViews = await fetchViews()
    if (this.viewId && !this.savedViews.some((v) => v.id === this.viewId)) this.setViewId('')
  },
  setViewId(id: string) {
    this.viewId = id
    store('grndwrk.viewId', id)
  },
  get currentView(): SavedView | null {
    return this.savedViews.find((v) => v.id === this.viewId) ?? null
  },
  /** What the map shows now, as a view would hold it. */
  get viewSettings(): ViewSettings {
    return {
      layout: this.mapLayout,
      groupBy: this.groupBy,
      cardGroup: this.cardGroup,
      filters: { status: this.progressFilter, type: this.typeFilter, topic: this.topicFilter, level: this.levelFilter, who: this.whoFilter, waiting: this.waitingFilter, new: this.newOnly },
      ...(this.scope ? { part: this.scope } : {}),
      ...(this.onAll ? {} : { page: this.currentPage }),
    }
  },
  /** The settings changed since the view was picked: the menu shows a dot and offers to update it. */
  get viewChanged(): boolean {
    return !!this.currentView && !sameSettings(this.currentView, this.viewSettings)
  },
  openViews() {
    this.viewsOpen = !this.viewsOpen
    this.viewsStep = ''
  },
  /** Set everything the view holds, through the same calls View settings and the Filter row make. */
  applyView(id: string) {
    const v = this.savedViews.find((x) => x.id === id)
    if (!v) return
    this.setMapLayout(v.layout)
    this.setGroupBy(v.groupBy)
    this.setCardGroup(v.cardGroup)
    // A page goes back to the whole product, so the part comes after it.
    this.showPage(v.page && this.pageNames.some((p) => samePage(p, v.page!)) ? v.page : ALL)
    if (v.part && (this.screens.some((s) => s.id === v.part) || this.features.some((f) => f.id === v.part))) {
      this.scope = v.part
      store('grndwrk.scope', v.part)
    }
    const f = v.filters
    this.setProgressFilter(f.status as ProgressFilter)
    this.typeFilter = f.type
    this.topicFilter = f.topic
    this.levelFilter = f.level
    this.whoFilter = f.who
    this.setWaitingFilter(f.waiting)
    if (f.new) this.newShown = this.newComments.map((n) => n.id)
    this.newOnly = f.new
    this.filterOpen = ''
    if (this.selected && !this.visibleNodes.includes(this.selected)) this.select(null)
    this.setViewId(v.id)
    this.viewsOpen = false
    this.viewsStep = ''
  },
  startViewStep(step: 'save' | 'rename' | 'delete') {
    this.viewsStep = step
    this.viewName = step === 'rename' ? (this.currentView?.name ?? '') : ''
    if (step !== 'delete') focusWhenVisible('view-name')
  },
  /** Save what is in view now as a new view, for everyone. */
  async saveViewAs() {
    const name = this.viewName.trim()
    if (!name) return
    try {
      const v = await createView({ name, ...this.viewSettings })
      this.putView(v)
      this.setViewId(v.id)
      this.viewsOpen = false
      this.viewsStep = ''
      this.flash(`Saved ${v.name}. Everyone on the project sees it under Views.`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** The view in use takes what is in view now. */
  async updateCurrentView() {
    const v = this.currentView
    if (!v) return
    try {
      this.putView(await updateView(v.id, { settings: this.viewSettings }))
      this.viewsOpen = false
      this.flash(`Updated ${v.name}`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async renameCurrentView() {
    const v = this.currentView
    const name = this.viewName.trim()
    if (!v || !name || name === v.name) return void (this.viewsStep = '')
    try {
      this.putView(await updateView(v.id, { name }))
      this.viewsStep = ''
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async deleteCurrentView() {
    const v = this.currentView
    if (!v) return
    try {
      await deleteView(v.id)
      this.savedViews = this.savedViews.filter((x) => x.id !== v.id)
      this.setViewId('')
      this.viewsStep = ''
      this.flash(`Deleted ${v.name}. The map keeps showing what it showed.`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  putView(v: SavedView) {
    this.savedViews = [...this.savedViews.filter((x) => x.id !== v.id), v].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  },
  // All projects: a team's projects on one store, side by side. On the page only, from the project badge's menu.
  projectMenu: false,
  teamProjects: [] as TeamProject[],
  /** Each project's card by its address: being read, read, or why it cannot be. */
  projectCards: {} as Record<string, { loading: boolean; read?: TeamProjectRead; signIn?: string; error?: string }>,
  /** Tokens being typed to sign in to another project, by its address. */
  projectTokens: {} as Record<string, string>,
  projectSearch: '',
  async toggleProjectMenu() {
    this.projectMenu = !this.projectMenu
    if (this.projectMenu) this.teamProjects = await teamProjects()
  },
  async showAllProjects() {
    this.projectMenu = false
    this.setView('projects')
    this.teamProjects = await teamProjects()
    await Promise.all(this.teamProjects.map((p) => this.loadProjectCard(p.url)))
  },
  async loadProjectCard(url: string) {
    this.projectCards = { ...this.projectCards, [url]: { ...this.projectCards[url], loading: true } }
    let card: { loading: boolean; read?: TeamProjectRead; signIn?: string; error?: string }
    try {
      card = { loading: false, read: await readTeamProject(url) }
    } catch (err) {
      card = err instanceof SignInThere ? { loading: false, signIn: err.message } : { loading: false, error: errorText(err) }
    }
    this.projectCards = { ...this.projectCards, [url]: card }
  },
  async signInProject(url: string) {
    const why = await signInToProject(url, this.projectTokens[url] ?? '')
    if (why) return this.flash(why)
    this.projectTokens = { ...this.projectTokens, [url]: '' }
    this.teamProjects = await teamProjects()
    await this.loadProjectCard(url)
  },
  /** Go to a project's page, at a thought when one is named. This project's opens here. */
  openProject(url: string, nodeId = '') {
    this.projectMenu = false
    if (this.teamProjects.find((x) => x.url === url)?.current) return nodeId ? this.goToNode(nodeId) : this.setView('map')
    openProjectPage(url, nodeId)
  },
  /** Thoughts across every project read, titles and notes, each naming its project. */
  get projectHits(): { url: string; project: string; id: string; title: string; snippet: string }[] {
    const q = this.projectSearch.trim()
    if (!q) return []
    return this.teamProjects
      .flatMap((p) => {
        const read = this.projectCards[p.url]?.read
        return read ? searchThoughts(read.thoughts, q, 30).map((h) => ({ ...h, url: p.url, project: read.name || p.name })) : []
      })
      .slice(0, 60)
  },
  noteArrived(ids: string[]) {
    const fresh = ids.filter((id) => this.nodes[id] && isRelayComment(this.nodes[id]) && !this.arrivedHere.includes(id))
    if (fresh.length) this.arrivedHere = [...this.arrivedHere, ...fresh]
  },
  /** A comment opened in the panel: seen in this browser, and `seen:` on it the first time anyone opens it. */
  markSeen(n: GNode) {
    if (!isRelayComment(n)) return
    if (!this.seenHere.includes(n.id)) {
      this.seenHere = [...this.seenHere, n.id].slice(-1000)
      store('grndwrk.seenComments', this.seenHere)
    }
    if (needsSeen(n)) void postSeen(n.id).catch(() => {})
  },
  progressOf(n: GNode): Progress {
    return progressOfNode(n)
  },
  storyProgress(s: Story): Progress {
    return progressOfStory(s)
  },
  feedbackState(n: GNode | null): FeedbackState | null {
    return n ? feedbackState(n) : null
  },
  // Pictures of the screens, and where the product runs to open them.
  shots: [] as Shot[],
  runtime: { app: null as string | null, proxied: false } as { app: string | null; proxied: boolean; proof?: ProofSetting | null },
  async loadShots() {
    this.shots = await fetchShots()
  },
  async loadRuntime() {
    this.runtime = await fetchRuntime()
  },
  /** Pictures of a screen: the web one first, then iOS ones, newest first. */
  shotsOf(screen: Screen | null): Shot[] {
    if (!screen) return []
    return shotsForScreen(screen, this.shots, this.screens).sort((a, b) => (a.platform === b.platform ? b.taken.localeCompare(a.taken) : a.platform === 'web' ? -1 : 1))
  },
  /** Where the screen opens in the running product, or empty when it cannot be opened from here. */
  openUrl(screen: Screen | null): string {
    const path = screen ? openPath(screen) : ''
    return path && this.runtime.app ? this.runtime.app.replace(/\/+$/, '') + path : ''
  },
  /**
   * Test in the product (n_exhy0w): the running product through grndwrk's --app
   * proxy, on the page the round's first step names (or the thought's screen, or
   * the page a comment was made on), where the Comment button takes the person
   * through the steps one at a time. Empty when it cannot be opened from here.
   */
  testInProductUrl(entry: number): string {
    const n = this.selected
    if (!n || !this.runtime.proxied || !this.runtime.app || this.testableEntry !== entry) return ''
    const sitePath = (p: string) => /^\/(?![/\\])[^\s?#%]*$/.test(p) && !p.includes('..')
    const read = this.testSteps(this.thread[entry]?.text ?? '')
    let path = read.places.find((p) => p?.kind === 'web' && !!p.path && sitePath(p.path))?.path ?? ''
    if (!path && typeof n.extra?.url === 'string') {
      try {
        path = new URL(n.extra.url).pathname
      } catch {}
    }
    if (!path) {
      const sc = this.screens.find((x) => x.id === n.extra?.screen)
      path = sc ? openPath(sc) : ''
    }
    // Nothing says where: the product's start page, and the steps from there.
    if (!path || !sitePath(path)) path = '/'
    return `${this.runtime.app.replace(/\/+$/, '')}${path}#grndwrk-test=${encodeURIComponent(n.id)}`
  },
  // Recording a meeting on this Mac (n_izim2g step 2): this tab records the sound; what is on screen is logged.
  rec: null as RecordingMeeting | null,
  recTranscriber: null as Transcriber | null,
  recOpen: false,
  recTitle: '',
  recModel: '',
  recElapsed: 0,
  recProblem: '',
  /** The browser refused the microphone on the last start. */
  recDenied: false,
  /** When this tab started recording (0 while it does not), so a question in front counts only recorded time. */
  recSince: 0,
  /** The recording stopped by itself (the microphone went away): said in Together's top bar. */
  recLost: false,
  /** The rail's Start a meeting panel: go through the Inbox's set of questions once it records. */
  recGoThrough: false,
  /** Also record a call (n_jkh6el): the call's browser tab is shared, and its sound recorded next to the microphone. Remembered in this browser. */
  recCall: readStored<boolean>('grndwrk.recordCall', false),
  /** What happened when the call's tab was asked for: shared without its sound, or a problem sharing it. */
  recCallNote: '' as '' | 'no-audio' | 'failed',
  /** The call's sound stopped during the meeting (the tab was closed or its sharing stopped); the microphone goes on. */
  recCallLost: false,
  /**
   * Live help for the meeting about to start (n_cwrz7t): off by default, never
   * remembered, since it runs Whisper and the person's own Claude Code on this
   * Mac while it records. Said in plain words where it is ticked.
   */
  recLive: false,
  /** Why Live could not start (no Whisper, no Claude Code): the meeting records anyway. */
  liveNote: '',
  /** What live help heard and suggests, for the meeting this tab records. */
  liveHelp: null as LiveStatus | null,
  /** The side panel open, or folded to a small button. */
  liveOpen: true,
  /** Read out to a screen reader when a suggestion comes. */
  liveAnnounce: '',
  setRecCall(on: boolean) {
    this.recCall = on
    this.recCallNote = ''
    store('grndwrk.recordCall', on)
  },
  /** Only Chromium browsers (Chrome, Arc, Edge, Brave) can share a tab's sound; Safari and Firefox cannot. */
  get canRecordCall(): boolean {
    const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands ?? []
    return brands.some((b) => b.brand === 'Chromium') && typeof navigator.mediaDevices?.getDisplayMedia === 'function'
  },
  /** Recording a call now: the box is ticked and this browser can. */
  get recWithCall(): boolean {
    return this.recCall && this.canRecordCall
  },
  /** The line to say to the others before it records. */
  get recSayLine(): string {
    // Live help sends what is said, as text, to the person's own agent: never say nothing goes online then.
    if (this.recLive) {
      return this.recWithCall
        ? 'Tell the others: "This call is recorded and transcribed on my Mac. While we talk, the text goes to my AI agent, Claude, to suggest questions."'
        : 'Tell the others: "This is recorded and transcribed on my Mac. While we talk, the text goes to my AI agent, Claude, to suggest questions."'
    }
    return this.recWithCall
      ? 'Tell the others: "This call is recorded and transcribed on my Mac. It is sent nowhere else."'
      : 'Tell the others: "This is recorded and transcribed on my Mac, nothing goes online."'
  },
  /** Recording only the microphone this time, after a call's tab was shared without its sound. */
  async startWithoutCall() {
    this.recCallNote = ''
    const fromAsk = !!this.meetAsk
    if (fromAsk) return this.meetStart(false)
    return this.startFromRail(false)
  },
  /** Try again: the call's tab asked for once more, from where it was started. */
  async retryCall() {
    this.recCallNote = ''
    if (this.meetAsk) return this.meetStart()
    return this.startFromRail()
  },
  /**
   * Ask for the call's tab and its sound. Must come first on a click: the
   * browser allows sharing only right after the person pressed something.
   * The picture is stopped at once; only the sound is kept. Null when the
   * person cancelled, or the tab came without its sound (said in recCallNote).
   */
  async shareCallTab(): Promise<MediaStream | 'cancelled' | null> {
    let shared: MediaStream
    try {
      // Tabs first, never this tab itself, no whole-system sound, and the person may switch tabs while it shares.
      shared = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser' },
        audio: { suppressLocalAudioPlayback: false },
        selfBrowserSurface: 'exclude',
        preferCurrentTab: false,
        systemAudio: 'exclude',
        surfaceSwitching: 'include',
      } as DisplayMediaStreamOptions)
    } catch (err) {
      // The person pressed Cancel: back to where they were, nothing started.
      if ((err as DOMException)?.name === 'NotAllowedError' || (err as DOMException)?.name === 'AbortError') return 'cancelled'
      this.recCallNote = 'failed'
      this.recProblem = `The call's tab could not be shared: ${errorText(err)}`
      return null
    }
    for (const t of shared.getVideoTracks()) t.stop()
    const sound = shared.getAudioTracks()
    if (!sound.length) {
      for (const t of shared.getTracks()) t.stop()
      this.recCallNote = 'no-audio'
      return null
    }
    return new MediaStream(sound)
  },
  async loadRecording() {
    try {
      const r = await fetchCurrentMeeting()
      this.recTranscriber = r.transcriber
      // A meeting another tab records: shown, but only the tab that records can stop it.
      if (!recorder) this.rec = r.meeting
      void this.loadLive()
    } catch {
      // Offline: asked again on reconnect.
    }
  },
  /** Open the meeting panel (never close it), from elsewhere than the rail's microphone. */
  showRecording() {
    this.recOpen = true
    void this.loadRecording()
  },
  openRecording() {
    this.recOpen = !this.recOpen
    // Opened from the Inbox, it goes through the Inbox's questions; elsewhere, only when asked.
    if (this.recOpen) this.recGoThrough = this.view === 'focus' && !this.together && this.togetherSource.length > 0
    if (this.recOpen) void this.loadRecording()
  },
  /** The rail's Start recording: records, then goes through the Inbox's questions when the box is ticked. */
  async startFromRail(call?: boolean) {
    const go = this.recGoThrough && this.togetherSource.length > 0
    if (!(await this.startRecording(undefined, call))) return
    if (go) {
      if (this.view !== 'focus') this.setView('focus')
      this.startTogether()
    }
  },
  get recClock(): string {
    const s = Math.floor(this.recElapsed / 1000)
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  },
  /** Recording here, in this tab (not only somewhere). */
  get recHere(): boolean {
    return !!this.rec && this.rec.state === 'recording' && this.recElapsed >= 0 && recorder !== null
  },
  async saveRecModel() {
    try {
      this.recTranscriber = await saveTranscriberModel(this.recModel)
      this.recModel = ''
      this.recProblem = ''
    } catch (err) {
      this.recProblem = errorText(err)
    }
  },
  /**
   * Start recording in this tab, about `title`. Says whether it records now.
   * With a call (`call`, by default the box Also record a call), the call's tab
   * is shared first and its sound recorded as a track of its own (n_jkh6el).
   */
  async startRecording(title?: string, call?: boolean, live?: boolean, gaveUp?: { late: boolean }): Promise<boolean> {
    const withLive = live ?? this.recLive
    this.recProblem = ''
    this.recDenied = false
    this.recCallNote = ''
    const withCall = (call ?? this.recCall) && this.canRecordCall
    if (withCall) {
      const shared = await this.shareCallTab()
      if (shared === 'cancelled' || !shared) return false
      callStream = shared
    }
    const dropCall = () => {
      for (const t of callStream?.getTracks() ?? []) t.stop()
      callStream = null
    }
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      dropCall()
      this.recDenied = true
      // macOS itself can keep the browser from the microphone, whatever the page was allowed.
      micBySystem = /system/i.test(String((err as Error)?.message ?? ''))
      this.recProblem = micBySystem
        ? 'macOS does not let this browser use the microphone. Allow it in System Settings, Privacy & Security, Microphone, then start again.'
        : 'The microphone was not allowed. Allow it for this page in the browser, then start again.'
      return false
    }
    // The button stopped waiting (the browser asked about the microphone in a tab nobody looked at): a yes given later starts nothing.
    if (gaveUp?.late) {
      for (const t of micStream.getTracks()) t.stop()
      micStream = null
      dropCall()
      return false
    }
    try {
      const m = await startMeetingCall(title ?? this.recTitle, withCall, withLive)
      this.rec = m
      this.liveNote = m.liveProblem ?? ''
      this.recLive = false
      this.liveHelp = null
      this.liveOpen = true
      const type = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
      /** A recorder for one track: its pieces go to grndwrk in order, after the other track's, with when it started. */
      const record = (stream: MediaStream, track: 'mic' | 'call'): MediaRecorder => {
        const r = new MediaRecorder(stream, { mimeType: type })
        let began = 0
        r.addEventListener('start', () => (began = Date.now()), { once: true })
        r.ondataavailable = (e) => {
          if (!e.data.size || !this.rec) return
          const id = this.rec.id
          const start = began
          sending = sending.then(() => sendMeetingAudio(id, e.data, track, start)).catch((err) => {
            // grndwrk stopped the meeting without this tab (Stop from the button while this tab did not answer): the microphone stops here too.
            if (/Not recording/i.test(errorText(err))) {
              stoppedElsewhere = true
              this.recordingLost()
              return
            }
            this.recProblem = errorText(err)
          })
        }
        return r
      }
      recorder = record(micStream, 'mic')
      // The microphone went away (unplugged, taken by another app): what was said so far is kept and transcribed.
      for (const t of micStream.getAudioTracks()) t.addEventListener('ended', () => this.recordingLost(), { once: true })
      recorder.addEventListener('error', () => this.recordingLost(), { once: true })
      // Live help hears the talk in shorter pieces, so what it suggests keeps up.
      recorder.start(m.live ? 3000 : 5000)
      this.recCallLost = false
      // A meeting already running that records no call (started in another tab): it takes no call pieces, so the tab's sound is let go.
      if (callStream && !m.call) dropCall()
      if (callStream) {
        callRecorder = record(callStream, 'call')
        // The call's tab was closed or its sharing stopped: said in the meeting bar, and the microphone goes on.
        for (const t of callStream.getAudioTracks()) t.addEventListener('ended', () => this.callLost(), { once: true })
        callRecorder.addEventListener('error', () => this.callLost(), { once: true })
        callRecorder.start(m.live ? 3000 : 5000)
      }
      const t0 = Date.now()
      this.recElapsed = 0
      this.recSince = t0
      this.recLost = false
      recTimer = setInterval(() => (this.recElapsed = Date.now() - t0), 1000)
      this.recOpen = false
      this.recTitle = ''
      // What is on screen now is logged by the watcher in main.ts, which sees the meeting start.
      this.flash(callStream ? 'Recording you and the call. It is transcribed on this Mac when you stop.' : 'Recording. It is transcribed on this Mac when you stop.')
      if (m.liveProblem) this.flash(m.liveProblem)
      if (m.live) void this.loadLive()
      return true
    } catch (err) {
      for (const t of micStream?.getTracks() ?? []) t.stop()
      micStream = null
      dropCall()
      callRecorder = null
      this.recProblem = errorText(err)
      return false
    }
  },
  /**
   * The product's Comment button asked this tab to start a meeting (n_izim2g),
   * maybe while it is in the background: the same start as the map's own,
   * the microphone only, without live help. Says what came of it, for the button.
   */
  async startFromButton(title: string, gaveUp?: { late: boolean }): Promise<{ result: 'started' | 'recording' | 'mic-denied' | 'mic-ask' | 'failed'; id?: string; problem?: string }> {
    if (recorder && this.rec) return { result: 'recording', id: this.rec.id }
    const ok = await this.startRecording(title || 'A meeting', false, false, gaveUp)
    if (ok && this.rec) return { result: 'started', id: this.rec.id }
    if (this.recDenied) return micBySystem ? { result: 'mic-denied', problem: this.recProblem } : { result: 'mic-denied' }
    return { result: 'failed', problem: this.recProblem }
  },
  /** The button's Stop, for the meeting this tab records: stopped as the map's own Stop does. */
  async stopFromButton(id: string): Promise<boolean> {
    if (!recorder || this.rec?.id !== id) return false
    await this.stopRecording()
    return true
  },
  /** The button asked for Start meeting in the map: the panel opens with its title, one click from recording. */
  askedToStart(title: string) {
    if (recorder) return
    this.recTitle = title
    this.recOpen = true
    void this.loadRecording()
  },
  /** The id of the meeting this tab records, for its wait (empty when it records none). */
  get recordingHereId(): string {
    return recorder && this.rec ? this.rec.id : ''
  },
  /** The call's sound stopped by itself: its recorder hands over what it has, the microphone records on. */
  callLost() {
    if (!this.rec || this.recCallLost || !callRecorder) return
    this.recCallLost = true
    if (callRecorder.state !== 'inactive') callRecorder.stop()
  },
  /** The recording stopped by itself: stopped here too, and said where the group looks. */
  recordingLost() {
    if (!recorder || !this.rec) return
    this.recLost = true
    void this.stopRecording()
  },
  async stopRecording() {
    const m = this.rec
    if (!m) return
    const stopped = (r: MediaRecorder | null) => {
      if (!r || r.state === 'inactive') return Promise.resolve()
      const done = new Promise<void>((ok) => r.addEventListener('stop', () => ok(), { once: true }))
      r.stop()
      return done
    }
    await Promise.all([stopped(recorder), stopped(callRecorder)])
    await sending
    for (const t of [...(micStream?.getTracks() ?? []), ...(callStream?.getTracks() ?? [])]) t.stop()
    recorder = null
    micStream = null
    callRecorder = null
    callStream = null
    this.recSince = 0
    if (recTimer) clearInterval(recTimer)
    recTimer = null
    const elsewhere = stoppedElsewhere
    stoppedElsewhere = false
    try {
      if (elsewhere) this.flash('The meeting was stopped, so the microphone is off. Transcribing on this Mac; the Inbox says when it is done.')
      else {
        await stopMeetingCall(m.id)
        this.flash('Stopped. Transcribing on this Mac; the Inbox says when it is done.')
      }
    } catch (err) {
      this.flash(errorText(err))
    }
    this.rec = null
    this.recOpen = false
    this.liveHelp = null
    await this.loadMeetings()
  },
  /** Live help is on in the meeting this tab records: the side panel shows, only here. */
  get liveShown(): boolean {
    return this.recHere && !!this.rec?.live
  },
  /** Docked beside the questions while going through them together; elsewhere a card over the corner. */
  get liveDocked(): boolean {
    return this.view === 'focus' && !!this.together
  },
  async loadLive() {
    const m = this.rec
    if (!m?.live || !recorder) {
      this.liveHelp = null
      return
    }
    try {
      const before = new Set((this.liveHelp?.suggestions ?? []).map((x) => x.id))
      const got = await fetchLive(m.id)
      if (this.rec?.id !== m.id) return
      const fresh = got.suggestions.filter((x) => !before.has(x.id) && x.state === 'new')
      if (this.liveHelp && fresh.length) this.liveAnnounce = `${fresh.length === 1 ? 'A suggestion' : `${fresh.length} suggestions`} from your agent, about “${fresh[0].about}”.`
      this.liveHelp = got
    } catch {
      // Offline: asked again on reconnect.
    }
  },
  /** The key of the question in front, as live help names it: the question's waiting key. */
  get liveCurrentKey(): string {
    const tq = this.view === 'focus' ? this.togetherItem : null
    if (tq) return waitingKey(tq.id, this.rawQuestion(tq))
    return this.liveHelp?.subject?.key ?? ''
  },
  /**
   * The suggestions by the question they belong to, the question in front
   * first, then the others newest first. One that came after the group moved
   * on stays under its own question's name, never under the one in front.
   */
  get liveGroups(): { key: string; about: string; question: string; current: boolean; items: LiveSuggestion[] }[] {
    const cur = this.liveCurrentKey
    const groups = new Map<string, { key: string; about: string; question: string; current: boolean; items: LiveSuggestion[] }>()
    for (const x of [...(this.liveHelp?.suggestions ?? [])].reverse()) {
      if (x.state === 'dismissed') continue
      const g = groups.get(x.key) ?? { key: x.key, about: x.about, question: x.question ?? '', current: x.key === cur, items: [] }
      g.items.push(x)
      groups.set(x.key, g)
    }
    const all = [...groups.values()]
    return [...all.filter((g) => g.current), ...all.filter((g) => !g.current)]
  },
  /** What the agent does now, in words, naming the question it reads about. */
  get liveBusyLine(): string {
    const b = this.liveHelp?.busy
    if (!b) return ''
    return b.key === this.liveCurrentKey ? 'Your agent reads what was said on this question…' : `Your agent reads what was said on an earlier question, “${b.about}”…`
  },
  liveKindLabel(x: LiveSuggestion): string {
    return x.kind === 'followup' ? 'Follow-up question' : x.kind === 'explain' ? 'Explanation' : 'Suggested answer'
  },
  liveGroupTitle(g: { current: boolean; about: string }): string {
    return g.current ? 'This question' : `Earlier: about “${g.about}”`
  },
  /** When it came, on the meeting's clock. */
  liveClock(x: LiveSuggestion): string {
    const s = Math.floor(x.at / 1000)
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  },
  get liveNewCount(): number {
    return (this.liveHelp?.suggestions ?? []).filter((x) => x.state === 'new').length
  },
  async liveAsk() {
    const m = this.rec
    if (!m?.live || !recorder) return
    try {
      const key = this.view === 'focus' && this.togetherItem ? this.liveCurrentKey : undefined
      this.liveHelp = await askLiveCall(m.id, key)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async liveDismiss(x: LiveSuggestion) {
    if (!this.rec) return
    try {
      this.liveHelp = await markLiveCall(this.rec.id, x.id, 'dismissed')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** A suggested answer can be used only while its question is open in front of the group: going there first when it is another one gone through now. */
  liveCanUse(x: LiveSuggestion): boolean {
    const t = this.together
    if (x.kind !== 'answer' || !t || this.view !== 'focus') return false
    const item = t.items.find((i) => waitingKey(i.id, this.rawQuestion(i)) === x.key)
    return !!item && this.inbox.some((i) => i.key === item.key)
  },
  liveUseLabel(x: LiveSuggestion): string {
    return x.key === this.liveCurrentKey ? 'Put in the answer box' : 'Go to it and put in the answer box'
  },
  /** Put a suggested answer into the answer box: the options it picks ticked, its words in the box. Never sent by itself. */
  liveUse(x: LiveSuggestion) {
    const t = this.together
    if (!t || !this.liveCanUse(x)) return
    const n = t.items.findIndex((i) => waitingKey(i.id, this.rawQuestion(i)) === x.key)
    if (n !== t.at) this.togetherGo(n)
    const options = this.togetherLive?.options ?? []
    this.togetherPicked = (x.picks ?? []).filter((p) => options.includes(p))
    this.togetherDraft = this.togetherDraft.trim() ? `${this.togetherDraft.trim()}
${x.text}` : x.text
    if (this.rec) void markLiveCall(this.rec.id, x.id, 'used').then((r) => (this.liveHelp = r), () => {})
    focusWhenVisible('together-answer')
  },
  /** Add a follow-up question to the thread of what the question was on, as a question from the agent. */
  async liveAdd(x: LiveSuggestion) {
    if (!this.rec) return
    try {
      this.liveHelp = await addLiveCall(this.rec.id, x.id)
      this.flash(`Added to the thread of “${x.about}”.`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** What is on screen now, for the meeting's log: the view and what is open in it. */
  onScreenNow(): Record<string, unknown> {
    const at = Date.now()
    // Going through questions together: the question in front of everyone, so what was said lands on it.
    const tq = this.view === 'focus' ? this.togetherItem : null
    if (tq) return { at, kind: 'question', id: tq.id, title: tq.about, text: questionLine(this.rawQuestion(tq)), where: waitingKey(tq.id, this.rawQuestion(tq)) }
    const n = this.selected
    if (this.view === 'map' && n) return { at, kind: 'thought', id: n.id, title: n.title }
    if (this.view === 'sitemap' && this.sitemapPanel === 'feature' && this.feature) return { at, kind: 'feature', id: this.feature.id, title: this.feature.name }
    if (this.view === 'sitemap' && this.screen) return { at, kind: 'screen', id: this.screen.id, title: this.screen.title }
    return { at, kind: 'view', title: ({ focus: 'Inbox', map: 'Map', sitemap: 'Sitemap', personas: 'Personas', readiness: 'Status', docs: 'Documents', deliverables: 'Deliverables', projects: 'All projects' } as Record<string, string>)[this.view] ?? this.view }
  },
  logOnScreen() {
    if (this.rec?.state === 'recording' && recorder) void logMeeting(this.rec.id, [this.onScreenNow()]).catch(() => {})
  },
  /** Mark: this matters, about what is on screen now. */
  markMeeting() {
    if (!this.rec || !recorder) return
    const now = this.onScreenNow()
    void logMeeting(this.rec.id, [{ ...now, kind: 'mark', text: String(now.title ?? '') }]).then(
      () => this.flash('Marked'),
      () => {},
    )
  },
  async retryMeeting(id: string) {
    try {
      await retryMeetingCall(id)
      await this.loadMeetings()
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /**
   * Meetings before they have proposals (n_izim2g, the Inbox's compact
   * cards): arriving, transcribing, transcribed (Make proposals), the agent
   * running, or why it stopped; and one whose run found nothing.
   */
  get recordedMeetings(): Meeting[] {
    if (this.meetingFilter || this.waitingFilter) return []
    return this.meetings.filter((m) => m.proposing || (!m.proposed && !!m.state && m.state !== 'recording') || (m.proposed && !m.items.length))
  },
  /** Where a meeting without proposals stands, for its card. */
  meetingCardState(m: Meeting): string {
    if (m.proposing) return 'running'
    if (m.state === 'receiving' || m.state === 'transcribing') return m.state
    if (m.state === 'failed') return 'transcribe-failed'
    if (m.proposed && !m.items.length) return 'nothing'
    if (m.proposeWhy === 'stopped') return 'stopped'
    if (m.proposeWhy === 'missing') return 'missing'
    if (m.proposeProblem) return 'run-failed'
    return 'transcribed'
  },
  /** The meeting the agent reads now, if any: one at a time in a project. */
  get proposingMeeting(): Meeting | null {
    return this.meetings.find((m) => m.proposing) ?? null
  },
  proposeExplained: readStored<boolean>('grndwrk.proposeExplained', false),
  /** Ticks each second while the agent runs, for the card's clock. */
  meetingNow: Date.now(),
  meetingTicker: 0,
  meetingRunClock(m: Meeting): string {
    return runClock(this.meetingNow - (m.proposingSince ?? this.meetingNow))
  },
  /** Make proposals: runs the person's own agent on the meeting, only on this press (again: More, Run your agent on it again). */
  async proposeMeeting(id: string, again = false) {
    this.meetingMenu = ''
    if (!this.proposeExplained) {
      this.proposeExplained = true
      store('grndwrk.proposeExplained', true)
    }
    try {
      await proposeMeetingCall(id, again)
      this.announce('Your agent is reading the transcript')
    } catch (err) {
      this.flash(errorText(err))
    }
    await this.loadMeetings()
  },
  async stopProposing(id: string) {
    try {
      await stopProposeCall(id)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Delete a meeting and its transcript, after asking once. What was added to the map stays. */
  async deleteMeeting(id: string) {
    this.meetingMenu = ''
    if (!window.confirm('Delete this meeting and its transcript? What was added to the map stays.')) return
    try {
      await deleteMeetingCall(id)
      if (this.meetingFilter === id) this.meetingFilter = ''
      await this.loadMeetings()
      this.flash('Meeting deleted.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  meetingPrompt(m: Meeting): string {
    return `/meeting .grndwrk/meetings/${m.id}`
  },
  copyMeetingCommand(m: Meeting) {
    this.meetingMenu = ''
    this.copyText(this.meetingPrompt(m))
  },
  /** The card's More menu: once there is nothing running or arriving. */
  meetingHasMore(m: Meeting): boolean {
    return ['transcribed', 'stopped', 'missing', 'run-failed', 'nothing'].includes(this.meetingCardState(m))
  },
  get undoKey(): string {
    return /Mac|iPhone|iPad/.test(navigator.platform) ? '\u2318Z' : 'Ctrl+Z'
  },
  // What was said in a meeting (n_izim2g): the agent's /meeting proposes, the person adds or leaves out each item in the Inbox.
  meetings: [] as Meeting[],
  async loadMeetings() {
    const before = new Map(this.meetings.map((m) => [m.id, m]))
    this.meetings = await fetchMeetings()
    // The agent's run ended with proposals: say how many, and show the group.
    for (const m of this.meetings) {
      const was = before.get(m.id)
      if (was?.proposing && !m.proposing && m.proposed && m.items.length) {
        const look = m.items.filter((i) => i.state === 'open' && needsLook(i)).length
        this.announce(`${m.items.length} ${m.items.length === 1 ? 'proposal' : 'proposals'} from ${m.title}${look ? ` · ${look} ${look === 1 ? 'needs' : 'need'} a look` : ''}`)
        void Alpine.nextTick(() => document.querySelector(`[data-meeting-group="${CSS.escape(m.id)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
      } else if (was?.proposing && !m.proposing && m.proposeProblem) this.announce(m.proposeProblem)
    }
    // The run's clock, only while one runs.
    if (this.proposingMeeting && !this.meetingTicker) this.meetingTicker = window.setInterval(() => (this.meetingNow = Date.now()), 1000)
    else if (!this.proposingMeeting && this.meetingTicker) {
      clearInterval(this.meetingTicker)
      this.meetingTicker = 0
    }
  },
  /** A message for the page's live region, read out by a screen reader. */
  announce(text: string) {
    this.flash(text)
  },
  /** Meetings with something still to add or leave out. */
  get openMeetings(): Meeting[] {
    return this.meetings.filter((m) => m.items.some((i) => i.state === 'open'))
  },
  openItems(m: Meeting): MeetingItem[] {
    return m.items.filter((i) => i.state === 'open')
  },
  get meetingOpenCount(): number {
    return this.openMeetings.reduce((n, m) => n + this.openItems(m).length, 0)
  },
  /** The rail's Inbox count: questions, and what waits to be added from a meeting. */
  get inboxBadge(): number {
    return this.inbox.length + this.meetingOpenCount
  },

  /**
   * A meeting in the Inbox (n_izim2g, replaces the review view): a group per
   * meeting, sections inside it, each proposal added or left out on its own,
   * the unsure ones first as cards. Changed words and outcomes are kept in
   * this browser per meeting until the item is settled.
   */
  meetingFilter: '',
  meetingTitles: readStored<Record<string, string>>('grndwrk.meetingTitles', {}),
  meetingTexts: readStored<Record<string, string>>('grndwrk.meetingTexts', {}),
  meetingOutcomes: readStored<Record<string, MeetingOutcome>>('grndwrk.meetingOutcomes', {}),
  meetingAnswers: readStored<Record<string, string>>('grndwrk.meetingAnswers', {}),
  meetingFolded: readStored<Record<string, boolean>>('grndwrk.meetingFolded', {}),
  meetingDismissed: readStored<Record<string, boolean>>('grndwrk.meetingDismissed', {}),
  meetingShowLeft: {} as Record<string, boolean>,
  /** Settled in this visit: a done line where the row was, with Open and, for eight seconds, Undo. */
  meetingSettled: {} as Record<string, { added: boolean; to: string; outcome: string; undo: boolean; title: string }>,
  meetingFocus: '',
  meetingOpen: '',
  meetingEdit: '',
  meetingMenu: '',
  meetingKeys: '',
  meetingBusy: false,
  meetingTranscriptFor: '',
  meetingTranscriptAt: null as number | null,
  meetingTranscripts: {} as Record<string, TranscriptLine[]>,
  /** The last add or leave out, while it can be taken back. */
  meetingUndo: null as null | { meeting: string; items: string[]; note: string },
  meetingUndoTimer: 0,
  meetingKey(m: Meeting, i: MeetingItem): string {
    return `${m.id}:${i.id}`
  },
  meetingTitle(m: Meeting, i: MeetingItem): string {
    return this.meetingTitles[this.meetingKey(m, i)] ?? i.title
  },
  meetingText(m: Meeting, i: MeetingItem): string {
    return this.meetingTexts[this.meetingKey(m, i)] ?? i.text
  },
  /** A pill per meeting with open proposals: shows only that meeting. */
  get meetingPills(): { id: string; title: string; count: number }[] {
    return this.openMeetings.map((m) => ({ id: m.id, title: m.title, count: this.openItems(m).length }))
  },
  showMeeting(id: string) {
    this.meetingMenu = ''
    this.meetingFilter = id
    if (id) this.waitingFilter = ''
  },
  /** The groups in view: meetings with proposals still open, or all settled and not dismissed yet. Hidden by a waiting filter. */
  get meetingGroups(): Meeting[] {
    if (this.waitingFilter) return []
    return this.meetings.filter((m) => m.proposed && m.items.length && (!this.meetingFilter || m.id === this.meetingFilter) && (m.items.some((i) => i.state === 'open') || !this.meetingDismissed[m.id]))
  },
  /** Every item settled: the group is one line until dismissed. */
  meetingAllSettled(m: Meeting): boolean {
    return !m.items.some((i) => i.state === 'open')
  },
  dismissMeeting(id: string) {
    this.meetingDismissed = { ...this.meetingDismissed, [id]: true }
    store('grndwrk.meetingDismissed', this.meetingDismissed)
    if (this.meetingFilter === id) this.meetingFilter = ''
  },
  toggleMeetingFold(id: string) {
    this.meetingFolded = { ...this.meetingFolded, [id]: !this.meetingFolded[id] }
    store('grndwrk.meetingFolded', this.meetingFolded)
  },
  meetingMenuToggle(id: string) {
    this.meetingMenu = this.meetingMenu === id ? '' : id
  },
  meetingKeysToggle(id: string) {
    this.meetingKeys = this.meetingKeys === id ? '' : id
  },
  toggleShowLeft(id: string) {
    this.meetingMenu = ''
    this.meetingShowLeft = { ...this.meetingShowLeft, [id]: !this.meetingShowLeft[id] }
  },
  leftOutCount(m: Meeting): number {
    return m.items.filter((i) => i.state === 'dropped' && !this.meetingSettled[this.meetingKey(m, i)]).length
  },
  meetingCount(m: Meeting): { look: string; rest: string } {
    return countLine(this.openItems(m))
  },
  /** The sections of a group: open items, those settled in this visit (as done lines), and left out ones when asked. */
  meetingSections(m: Meeting): Section[] {
    const shown = m.items.filter((i) => i.state === 'open' || this.meetingSettled[this.meetingKey(m, i)] || (i.state === 'dropped' && this.meetingShowLeft[m.id]))
    return groupSections(shown, (id) => this.screens.find((s) => s.id === id)?.title)
  },
  /** How an item shows: open, settled now (a done line), or left out before (dimmed, Bring back). */
  meetingRowState(m: Meeting, i: MeetingItem): 'open' | 'done' | 'left' {
    if (this.meetingSettled[this.meetingKey(m, i)]) return 'done'
    return i.state === 'open' ? 'open' : 'left'
  },
  meetingDoneOf(m: Meeting, i: MeetingItem): { added: boolean; to: string; outcome: string; undo: boolean; title: string } {
    return this.meetingSettled[this.meetingKey(m, i)] ?? { added: false, to: '', outcome: '', undo: false, title: i.title }
  },
  /** The items Add all adds: the section's open ones (Needs a look has none). */
  sectionAddable(m: Meeting, sec: Section): MeetingItem[] {
    return sec.cards ? [] : sec.items.filter((i) => i.state === 'open' && !this.meetingSettled[this.meetingKey(m, i)])
  },
  meetingOutcome(m: Meeting, i: MeetingItem): Outcome {
    const o = outcomeOf(i, this.meetingOutcomes[this.meetingKey(m, i)], (id) => this.screens.find((x) => x.id === id)?.title)
    // Answered meanwhile: what was said can still be kept, as a note.
    if ((o === 'answer' || o === 'unclear') && isAboutQuestion(i) && !this.questionStillOpen(i)) return 'note'
    return o
  },
  setMeetingOutcome(m: Meeting, i: MeetingItem, o: MeetingOutcome) {
    if (!isAboutQuestion(i) && i.kind !== 'feature') return
    if (isAboutQuestion(i) && o !== 'note' && !this.questionStillOpen(i)) return
    this.meetingOutcomes = { ...this.meetingOutcomes, [this.meetingKey(m, i)]: o }
    store('grndwrk.meetingOutcomes', this.meetingOutcomes)
  },
  /** The outcome choices on a card: three for an item about a question, two for a feature, none otherwise. */
  meetingChoices(i: MeetingItem): { key: MeetingOutcome; word: string; help: string }[] {
    if (i.kind === 'feature') return FEATURE_HELP
    return isAboutQuestion(i) && i.question ? OUTCOME_HELP : []
  },
  /** Arrow keys in the outcome control move the choice, as a radio group does. */
  stepMeetingChoice(m: Meeting, i: MeetingItem, delta: number) {
    const choices = this.meetingChoices(i).filter((c) => !this.meetingChoiceDisabled(i, c.key))
    const at = choices.findIndex((c) => c.key === this.meetingOutcome(m, i))
    const next = choices[(at + delta + choices.length) % choices.length]
    if (!next) return
    this.setMeetingOutcome(m, i, next.key)
    void Alpine.nextTick(() => document.querySelector<HTMLElement>(`[data-mitem="${CSS.escape(this.meetingKey(m, i))}"] [role=radio][aria-checked=true]`)?.focus())
  },
  meetingChoiceHelp(m: Meeting, i: MeetingItem): string {
    const o = this.meetingOutcome(m, i)
    return this.meetingChoices(i).find((c) => c.key === o)?.help ?? ''
  },
  meetingChoiceDisabled(i: MeetingItem, key: string): boolean {
    return isAboutQuestion(i) && key !== 'note' && !this.questionStillOpen(i)
  },
  meetingAdds(m: Meeting, i: MeetingItem): string {
    return addsLine(i, this.meetingOutcome(m, i), (id) => this.ownerTitle(id) || undefined)
  },
  meetingAddLabel(m: Meeting, i: MeetingItem): string {
    return addLabel(this.meetingOutcome(m, i), !!(this.meetingAnswers[this.meetingKey(m, i)] ?? '').trim())
  },
  meetingKindIcon(i: MeetingItem): string {
    return KIND_ICON[i.kind]
  },
  meetingKindTag(i: MeetingItem): string {
    return KIND_TAG[i.kind]
  },
  meetingLook(i: MeetingItem): { text: string; failed: boolean } | null {
    return lookReason(i)
  },
  /** What a card is about: its question's thought, screen or feature, or the screen it is on. */
  meetingAbout(i: MeetingItem): { id: string; title: string; kind: string } | null {
    const id = i.on ?? (i.kind === 'comment' ? i.screen : undefined)
    if (!id) return null
    return { id, title: this.ownerTitle(id), kind: id.startsWith('p_') ? 'the screen ' : id.startsWith('f_') ? 'the feature ' : '' }
  },
  isAboutQuestion(i: MeetingItem): boolean {
    return isAboutQuestion(i)
  },
  questionStillOpen(i: MeetingItem): boolean {
    if (!i.on || !i.question) return false
    return this.inbox.some((x) => x.id === i.on && sameQuestion(this.rawQuestion(x), i.question!))
  },
  ownerTitle(id: string | undefined): string {
    if (!id) return ''
    return this.nodes[id]?.title ?? this.screens.find((s) => s.id === id)?.title ?? this.features.find((f) => f.id === id)?.name ?? id
  },
  setMeetingTitle(m: Meeting, i: MeetingItem, value: string) {
    this.meetingTitles = { ...this.meetingTitles, [this.meetingKey(m, i)]: value }
    store('grndwrk.meetingTitles', this.meetingTitles)
  },
  setMeetingText(m: Meeting, i: MeetingItem, value: string) {
    this.meetingTexts = { ...this.meetingTexts, [this.meetingKey(m, i)]: value }
    store('grndwrk.meetingTexts', this.meetingTexts)
  },
  setMeetingAnswer(m: Meeting, i: MeetingItem, value: string) {
    this.meetingAnswers = { ...this.meetingAnswers, [this.meetingKey(m, i)]: value }
    store('grndwrk.meetingAnswers', this.meetingAnswers)
  },
  meetingAnswer(m: Meeting, i: MeetingItem): string {
    return this.meetingAnswers[this.meetingKey(m, i)] ?? ''
  },
  /** Forget what the browser kept for a settled item. */
  forgetMeetingWords(key: string) {
    for (const name of ['meetingTitles', 'meetingTexts', 'meetingOutcomes', 'meetingAnswers'] as const) {
      if (!(key in this[name])) continue
      const next = { ...this[name] } as Record<string, unknown>
      delete next[key]
      Object.assign(this, { [name]: next })
      store(`grndwrk.${name}`, next)
    }
  },
  /** Open an item as a card in place (one at a time), or close it. */
  toggleMeetingItem(m: Meeting, i: MeetingItem) {
    const key = this.meetingKey(m, i)
    this.meetingOpen = this.meetingOpen === key ? '' : key
    this.meetingEdit = ''
    this.meetingFocus = key
    if (this.meetingOpen) void this.loadMeetingTranscript(m)
    this.focusMeetingRow(key)
  },
  isMeetingOpen(m: Meeting, i: MeetingItem): boolean {
    return this.meetingOpen === this.meetingKey(m, i) || (this.meetingRowState(m, i) === 'open' && needsLook(i))
  },
  /** Change the words: the card's title and text become fields. */
  editMeetingItem(m: Meeting, i: MeetingItem) {
    const key = this.meetingKey(m, i)
    if (!this.isMeetingOpen(m, i)) this.meetingOpen = key
    this.meetingEdit = key
    focusWhenVisible(`mtitle-${key}`)
  },
  stopEditMeeting() {
    this.meetingEdit = ''
  },
  isMeetingEditing(m: Meeting, i: MeetingItem): boolean {
    return this.meetingEdit === this.meetingKey(m, i)
  },
  /** The rows in view, in order: what J and K step through. */
  meetingRowKeys(): string[] {
    // Each item has a row and maybe a card; only the one shown counts.
    return [...document.querySelectorAll<HTMLElement>('[data-mrow]')].filter((el) => el.getClientRects().length).map((el) => el.dataset.mrow ?? '')
  },
  /** The roving focus: the focused row, else the first one, takes Tab. */
  meetingTabIndex(m: Meeting, i: MeetingItem): number {
    const key = this.meetingKey(m, i)
    if (this.meetingFocus) return this.meetingFocus === key ? 0 : -1
    const first = this.meetingGroups.find((g) => !this.meetingFolded[g.id] && this.openItems(g).length)
    const firstItem = first ? this.meetingSections(first)[0]?.items[0] : undefined
    return first && firstItem && this.meetingKey(first, firstItem) === key ? 0 : -1
  },
  focusMeetingRow(key: string) {
    this.meetingFocus = key
    void Alpine.nextTick(() => {
      const el = [...document.querySelectorAll<HTMLElement>(`[data-mrow="${CSS.escape(key)}"]`)].find((x) => x.getClientRects().length)
      el?.focus()
      el?.scrollIntoView({ block: 'nearest' })
    })
  },
  stepMeeting(delta: number) {
    const keys = this.meetingRowKeys()
    if (!keys.length) return
    const at = keys.indexOf(this.meetingFocus)
    const next = keys[at < 0 ? 0 : Math.max(0, Math.min(keys.length - 1, at + delta))]
    if (next) this.focusMeetingRow(next)
  },
  /** When the Inbox opens with proposals and nothing has focus: the first item, so Enter and J work at once. */
  focusFirstMeetingItem() {
    const active = document.activeElement
    // A field keeps its focus, and so does a place in the Inbox the person moved to.
    if (active instanceof HTMLElement && (active.matches('input, textarea, select, [contenteditable]') || active.closest('#focus, #together'))) return
    const first = this.meetingRowKeys()[0]
    if (first) this.focusMeetingRow(first)
  },
  meetingItemByKey(key: string): { m: Meeting; i: MeetingItem } | null {
    const at = key.indexOf(':')
    const m = this.meetings.find((x) => x.id === key.slice(0, at))
    const i = m?.items.find((x) => x.id === key.slice(at + 1))
    return m && i ? { m, i } : null
  },
  /** The next row to focus after this one is settled. */
  nextRowAfter(key: string): string {
    const keys = this.meetingRowKeys()
    const at = keys.indexOf(key)
    return keys.slice(at + 1).find((k) => this.meetingItemByKey(k)?.i.state === 'open') ?? keys.slice(0, Math.max(0, at)).reverse().find((k) => this.meetingItemByKey(k)?.i.state === 'open') ?? ''
  },
  /** Add one item now, as its card says, with the words the person changed. */
  async addMeetingItem(m: Meeting, i: MeetingItem) {
    await this.settleMeetingItems(m, [i], true)
  },
  async leaveOutMeetingItem(m: Meeting, i: MeetingItem) {
    await this.settleMeetingItems(m, [i], false)
  },
  /** Add all in a section, in order, then one message with Undo. */
  async addMeetingSection(m: Meeting, sec: Section) {
    await this.settleMeetingItems(m, this.sectionAddable(m, sec), true)
  },
  async settleMeetingItems(m: Meeting, items: MeetingItem[], add: boolean) {
    if (!items.length || this.meetingBusy) return
    const keys = items.map((i) => this.meetingKey(m, i))
    const titles = new Map(items.map((i) => [i.id, this.meetingTitle(m, i)]))
    const next = this.nextRowAfter(keys[keys.length - 1])
    this.meetingBusy = true
    try {
      const saved = await applyMeeting(m.id, {
        add: add
          ? items.map((i) => {
              const o = this.meetingOutcome(m, i)
              const key = this.meetingKey(m, i)
              const answer = (this.meetingAnswers[key] ?? '').trim()
              return { id: i.id, title: this.meetingTitle(m, i), text: this.meetingText(m, i), ...(isAboutQuestion(i) || i.kind === 'feature' ? { as: o as MeetingOutcome } : {}), ...(i.kind === 'question' && answer ? { answer } : {}) }
            })
          : [],
        drop: add ? [] : items.map((i) => i.id),
      })
      this.meetings = this.meetings.map((x) => (x.id === saved.id ? saved : x))
      const now = new Map(saved.items.map((x) => [x.id, x]))
      const done = items.filter((i) => now.get(i.id)?.state === (add ? 'added' : 'dropped'))
      for (const i of done) {
        const key = this.meetingKey(m, i)
        const x = now.get(i.id)!
        this.meetingSettled = { ...this.meetingSettled, [key]: { added: add, to: x.added ?? '', outcome: x.outcome ?? '', undo: add ? !!x.undoable : true, title: titles.get(i.id) ?? i.title } }
        this.forgetMeetingWords(key)
      }
      if (this.meetingOpen && keys.includes(this.meetingOpen)) this.meetingOpen = ''
      this.meetingEdit = ''
      const failed = saved.problems ?? []
      if (done.length) {
        const title = titles.get(done[0].id) ?? done[0].title
        const note = done.length > 1 ? `${done.length} ${add ? 'added' : 'left out'}.` : `${add ? 'Added' : 'Left out'}: ${title}${/[.!?]$/.test(title) ? '' : '.'}`
        this.offerMeetingUndo(m.id, done.filter((i) => !add || now.get(i.id)?.undoable).map((i) => i.id), failed.length ? `${note} ${failed.length} could not be added; they wait under Needs a look.` : note)
      } else if (failed.length) this.announce(`Could not be added: ${failed[0].why}`)
      if (add && done.some((i) => now.get(i.id)?.outcome === 'feature')) void this.loadFeatures()
      void this.loadWaiting()
      if (next) this.focusMeetingRow(next)
    } catch (err) {
      this.flash(errorText(err))
    } finally {
      this.meetingBusy = false
    }
  },
  offerMeetingUndo(meeting: string, items: string[], note: string) {
    // One Undo at a time: the newest action is the one Cmd+Z takes back.
    this.undoAnswer = null
    this.meetingUndo = items.length ? { meeting, items, note } : null
    this.announce(note)
    clearTimeout(this.meetingUndoTimer)
    this.meetingUndoTimer = window.setTimeout(() => {
      this.meetingUndo = null
      const next = { ...this.meetingSettled }
      for (const k of Object.keys(next)) if (k.startsWith(`${meeting}:`)) next[k] = { ...next[k], undo: false }
      this.meetingSettled = next
    }, UNDO_MS)
  },
  /** Undo the last add or leave out: the files it wrote are taken back while unchanged, and the items are open again. */
  async undoMeetingLast() {
    const u = this.meetingUndo
    if (!u) return
    this.meetingUndo = null
    await this.undoMeetingItems(u.meeting, u.items)
  },
  async undoMeetingItem(m: Meeting, i: MeetingItem) {
    await this.undoMeetingItems(m.id, [i.id])
  },
  async undoMeetingItems(meeting: string, ids: string[]) {
    let saved: Meeting | null = null
    try {
      for (const id of ids) {
        saved = await undoMeetingItemCall(meeting, id)
        const next = { ...this.meetingSettled }
        delete next[`${meeting}:${id}`]
        this.meetingSettled = next
      }
      this.announce(ids.length > 1 ? `${ids.length} taken back.` : 'Taken back.')
    } catch (err) {
      this.flash(errorText(err))
    }
    if (saved) {
      const s = saved
      this.meetings = this.meetings.map((x) => (x.id === s.id ? s : x))
      void this.loadFeatures()
      void this.loadWaiting()
      if (ids[0]) this.focusMeetingRow(`${meeting}:${ids[0]}`)
    }
  },
  /** A left out item comes back, open again. */
  async bringBackMeetingItem(m: Meeting, i: MeetingItem) {
    try {
      const saved = await applyMeeting(m.id, { add: [], drop: [], reopen: [i.id] })
      this.meetings = this.meetings.map((x) => (x.id === saved.id ? saved : x))
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Open what an item became: the thought, the question's thread, the feature or the screen. */
  openMeetingTarget(to: string) {
    if (!to) return
    if (this.nodes[to]) this.goToNode(to)
    else if (to.startsWith('p_')) this.openScreen(to)
    else if (to.startsWith('f_')) this.openFeatureQuestion(to)
    else this.flash(`${to} is not in the map`)
  },
  meetingTranscriptLoading: '',
  async loadMeetingTranscript(m: Meeting) {
    if (this.meetingTranscripts[m.id] || m.transcript === false || this.meetingTranscriptLoading === m.id) return
    this.meetingTranscriptLoading = m.id
    const lines = await fetchTranscript(m.id).finally(() => (this.meetingTranscriptLoading = ''))
    this.meetingTranscripts = { ...this.meetingTranscripts, [m.id]: lines }
  },
  /** The transcript around what was said, the line itself marked. */
  meetingContext(m: Meeting, i: MeetingItem): { line: TranscriptLine; here: boolean }[] {
    return around(this.meetingTranscripts[m.id] ?? [], seconds(i.at), 1)
  },
  /** The transcript panel, at an item's line, or closed. */
  async showMeetingTranscript(m: Meeting | null, i?: MeetingItem | null) {
    this.meetingMenu = ''
    if (!m || (this.meetingTranscriptFor === m.id && !i)) {
      this.meetingTranscriptFor = ''
      return
    }
    await this.loadMeetingTranscript(m)
    this.meetingTranscriptFor = m.id
    this.meetingTranscriptAt = i ? seconds(i.at) : null
    const at = this.meetingTranscriptAt
    void Alpine.nextTick(() => {
      const lines = [...document.querySelectorAll<HTMLElement>('#meeting-transcript [data-at]')]
      const target = at === null ? null : (lines.find((l) => Number(l.dataset.at) >= at) ?? lines[lines.length - 1])
      target?.scrollIntoView({ block: 'center' })
    })
  },
  closeMeetingTranscript() {
    this.meetingTranscriptFor = ''
  },
  get transcriptMeeting(): Meeting | null {
    return this.meetings.find((m) => m.id === this.meetingTranscriptFor) ?? null
  },
  get transcriptLines(): TranscriptLine[] {
    return this.meetingTranscripts[this.meetingTranscriptFor] ?? []
  },
  /** The transcript line an open item came from: marked in the panel. */
  transcriptHere(at: number | null): boolean {
    const mark = this.meetingTranscriptAt
    if (mark === null || at === null) return false
    const near = around(this.transcriptLines, mark, 0)[0]
    return !!near && near.line.at === at
  },
  transcriptClock(at: number | null): string {
    if (at === null) return ''
    return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`
  },
  /** When every item is settled: what came of it, and the prompt for what the agent takes up. */
  meetingDone(m: Meeting): { line: string; next: string } {
    return doneLines(m.items)
  },
  meetingNextPrompt(m: Meeting): string {
    const added = m.items.filter((i) => i.state === 'added')
    const ids = (o: string) => [...new Set(added.filter((i) => i.outcome === o).map((i) => i.added).filter(Boolean))].join(', ')
    if (!ids('answer') && !ids('unclear') && !ids('note') && !ids('feature')) return ''
    return [
      `Take up what was added to the grndwrk map from the meeting "${m.title}" (${m.date}).`,
      ids('answer') && `Answers to act on: ${ids('answer')}.`,
      ids('unclear') && `Questions nobody understood, to ask again in plainer words: ${ids('unclear')}.`,
      ids('note') && `Notes added: ${ids('note')}.`,
      ids('feature') && `Features from the meeting, marked as guesses: ${ids('feature')}.`,
      "Read each thread, then build, ask or settle as the map's rules say.",
    ].filter(Boolean).join(' ')
  },
  /** A question in the Inbox that a meeting has something about, waiting in its group. */
  meetingAnswerFor(item: InboxItem): { meeting: Meeting; proposal: MeetingItem } | null {
    for (const m of this.openMeetings)
      for (const p of this.openItems(m))
        if (isAboutQuestion(p) && p.on === item.id && p.question && sameQuestion(this.rawQuestion(item), p.question)) return { meeting: m, proposal: p }
    return null
  },
  /** Show: scroll to the item in its meeting group and open it. */
  openMeetingAnswer(item: InboxItem) {
    const hit = this.meetingAnswerFor(item)
    if (!hit) return
    this.meetingFolded = { ...this.meetingFolded, [hit.meeting.id]: false }
    const key = this.meetingKey(hit.meeting, hit.proposal)
    this.meetingOpen = key
    void this.loadMeetingTranscript(hit.meeting)
    this.focusMeetingRow(key)
  },
  // What the agent recorded of its own test runs (n_1mp8q0): on this Mac only, in .grndwrk/proof/<id>/.
  proofFiles: {} as Record<string, ProofFile[]>,
  async loadProof(id: string) {
    const files = await fetchProof(id)
    this.proofFiles = { ...this.proofFiles, [id]: files }
  },
  /**
   * The recordings that belong to the round of entry `entry`: made after the
   * round before was handed over and before the next one (the agent records
   * while it goes through the steps, before and after it writes them).
   */
  proofFor(entry: number): (ProofFile & { url: string; label: string })[] {
    const n = this.selected
    const files = n ? (this.proofFiles[n.id] ?? []) : []
    if (!n || !files.length) return []
    const t = this.thread
    const ms = (i: number) => Number(/^(\d{9,13})-/.exec(t[i]?.run ?? '')?.[1] ?? 0)
    const rounds = t.map((e, i) => ((e.who === 'claude' || e.who === 'claude-asks') && this.testSteps(e.text).steps.length ? i : -1)).filter((i) => i >= 0)
    const at = rounds.indexOf(entry)
    if (at < 0) return []
    const from = at > 0 ? ms(rounds[at - 1]) : 0
    const to = at < rounds.length - 1 ? ms(rounds[at + 1]) : Number.POSITIVE_INFINITY
    return files
      .filter((f) => !ms(entry) || (f.at > from && f.at < to))
      .sort((a, b) => (a.step ?? 99) - (b.step ?? 99) || a.at - b.at)
      .map((f) => ({ ...f, url: `/proof/${encodeURIComponent(n.id)}/${encodeURIComponent(f.name)}`, label: f.step ? `Step ${f.step}` : 'The whole run' }))
  },
  /** The clips and pictures of one step, shown under it. */
  proofForStep(entry: number, step: number): (ProofFile & { url: string; label: string })[] {
    return this.proofFor(entry).filter((f) => f.step === step)
  },
  /** What belongs to no step of the round: a recording of the whole run. */
  proofLoose(entry: number, steps: number): (ProofFile & { url: string; label: string })[] {
    return this.proofFor(entry).filter((f) => f.kind !== 'result' && (!f.step || f.step > steps))
  },
  /**
   * One step's proof (n_gt8gka): its clip, its poster (the picture of the moment the
   * result was seen) and its result, as the agent wrote them beside each other.
   */
  proofStep(entry: number, step: number): { clip: string; poster: string; checking: string; seen: string; ok: boolean | null } {
    const files = this.proofFor(entry).filter((f) => f.step === step)
    const clip = files.find((f) => f.kind === 'video')
    const poster = files.find((f) => f.kind === 'picture')
    const result = files.find((f) => f.kind === 'result')
    return { clip: clip?.url ?? '', poster: poster?.url ?? '', checking: result?.checking ?? '', seen: result?.seen ?? '', ok: result ? result.ok !== false : null }
  },
  // The viewer for the agent's clips: one round at a time, the steps as chapters, the steps beside the video.
  proofView: null as { entry: number; step: number } | null,
  proofAuto: true,
  proofRate: 1,
  proofTime: 0,
  proofDur: 0,
  proofPlaying: false,
  /** The steps of the round in view, with their words, proof and the person's mark. */
  get proofRound(): { n: number; text: string; clip: string; poster: string; checking: string; seen: string; ok: boolean | null; mark: 'ok' | 'bad' | undefined }[] {
    const v = this.proofView
    if (!v) return []
    const steps = this.testSteps(this.thread[v.entry]?.text ?? '').steps
    return steps.map((text, i) => ({ n: i + 1, text: text.replace(/`/g, ''), ...this.proofStep(v.entry, i + 1), mark: this.stepMark(v.entry, i) }))
  },
  get proofCurrent(): { n: number; text: string; clip: string; poster: string; checking: string; seen: string; ok: boolean | null; mark: 'ok' | 'bad' | undefined } | null {
    const v = this.proofView
    if (!v) return null
    return this.proofRound.find((s: { n: number }) => s.n === v.step) ?? null
  },
  openProof(entry: number, step: number) {
    this.proofView = { entry, step }
    this.proofTime = 0
    this.proofDur = 0
    void Alpine.nextTick(() => {
      const v = document.getElementById('proof-video') as HTMLVideoElement | null
      if (v) {
        v.playbackRate = this.proofRate
        void v.play().catch(() => {})
      }
      document.getElementById('proof-viewer')?.focus()
    })
  },
  closeProof() {
    const v = this.proofView
    this.proofView = null
    this.proofPlaying = false
    // Back where the person was: the step's picture in the panel.
    if (v) void Alpine.nextTick(() => document.querySelector<HTMLElement>(`[data-proof-step="${v.entry}:${v.step}"]`)?.focus())
  },
  /** Go to a step's clip; one without a clip shows its words and result only. */
  proofGo(step: number) {
    const v = this.proofView
    if (!v || step < 1 || step > this.proofRound.length) return
    this.openProof(v.entry, step)
  },
  proofNext(delta: number) {
    if (this.proofView) this.proofGo(this.proofView.step + delta)
  },
  proofVideo(): HTMLVideoElement | null {
    return document.getElementById('proof-video') as HTMLVideoElement | null
  },
  proofToggle() {
    const v = this.proofVideo()
    if (!v) return
    if (v.paused) void v.play().catch(() => {})
    else v.pause()
  },
  proofSeek(seconds: number) {
    const v = this.proofVideo()
    if (v) v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + seconds))
  },
  proofSetRate() {
    this.proofRate = this.proofRate === 1 ? 2 : this.proofRate === 2 ? 0.5 : 1
    const v = this.proofVideo()
    if (v) v.playbackRate = this.proofRate
  },
  proofFullscreen() {
    void document.getElementById('proof-stage')?.requestFullscreen?.().catch(() => {})
  },
  proofTick(v: HTMLVideoElement) {
    this.proofTime = v.currentTime
    this.proofDur = Number.isFinite(v.duration) ? v.duration : 0
    this.proofPlaying = !v.paused
  },
  /** At the end of a clip, it holds on the result a second, then the next step plays (unless turned off). */
  proofEnded() {
    this.proofPlaying = false
    const v = this.proofView
    if (!this.proofAuto || !v || v.step >= this.proofRound.length) return
    const at = v.step
    setTimeout(() => {
      if (this.proofView?.step === at) this.proofNext(1)
    }, 1000)
  },
  /** How far into the round's clips: each step a segment, the current one filled as far as it played. */
  proofFill(n: number): number {
    const v = this.proofView
    if (!v) return 0
    if (n < v.step) return 100
    if (n > v.step) return 0
    return this.proofDur ? Math.min(100, (this.proofTime / this.proofDur) * 100) : 0
  },
  proofClock(): string {
    const f = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
    return `${f(this.proofTime)} / ${f(this.proofDur)}`
  },
  proofMark(mark: 'ok' | 'bad') {
    const v = this.proofView
    if (v) this.markStep(v.entry, v.step - 1, mark)
  },
  /** The viewer's keys: Space plays, arrows scrub and change step, numbers jump, W and N mark, F fills the screen, Esc closes. */
  proofKey(e: KeyboardEvent) {
    const k = e.key
    if (k === 'Escape') this.closeProof()
    else if (k === ' ' || k === 'k') this.proofToggle()
    else if (k === 'ArrowLeft') this.proofSeek(-2)
    else if (k === 'ArrowRight') this.proofSeek(2)
    else if (k === 'ArrowUp' || k === 'j') this.proofNext(-1)
    else if (k === 'ArrowDown' || k === 'l') this.proofNext(1)
    else if (/^[1-9]$/.test(k)) this.proofGo(Number(k))
    else if (k === 'w') this.proofMark('ok')
    else if (k === 'n') this.proofMark('bad')
    else if (k === 'f') this.proofFullscreen()
    else return
    e.preventDefault()
  },
  proofSettings: [
    ['video', 'A video of the run'],
    ['pictures', 'Pictures of each step'],
    ['both', 'Both'],
    ['none', 'Nothing'],
  ] as [ProofSetting, string][],
  async setProofSetting(proof: ProofSetting) {
    try {
      await saveProofSetting(proof)
      this.runtime = { ...this.runtime, proof }
      this.flash(proof === 'none' ? 'Your agent records nothing of its test runs' : 'Your agent records its test runs on this Mac. Git leaves them out.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  needsExample,
  /** Pictures from the app that no screen claims yet: /sitemap places them, or the person drags them onto a screen. */
  get unplacedShots(): Shot[] {
    return this.shots.filter((s) => s.platform !== 'web' && !this.screens.some((sc) => shotsForScreen(sc, [s], this.screens).length))
  },
  shotTray: false,
  /** The picture being dragged onto a screen, and the screen it is over. */
  draggingShot: null as Shot | null,
  dropOn: '',
  dragShot(shot: Shot, event: DragEvent) {
    this.draggingShot = shot
    event.dataTransfer?.setData('text/plain', shot.file)
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
  },
  endDragShot() {
    this.draggingShot = null
    this.dropOn = ''
  },
  overScreen(id: string, event: DragEvent) {
    if (!this.draggingShot) return
    event.preventDefault()
    this.dropOn = id
  },
  async dropShot(id: string) {
    const shot = this.draggingShot
    this.endDragShot()
    if (shot) await this.putShot(shot, id)
  },
  /** Write the picture into the screen's shots:, or take it off with an empty id. */
  async putShot(shot: Shot, id: string) {
    const screen = this.screens.find((s) => s.id === id)
    try {
      this.screens = await placeShot(shot.file, id)
      this.flash(screen ? `${shot.key} is on ${screen.title} now` : `${shot.key} is not placed now`)
      if (!this.unplacedShots.length) this.shotTray = false
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Pictures a thread entry shows, as ![name](/shots/ios/App-2.jpg): the ones that exist. */
  entryShots(text: string): Shot[] {
    const files = [...text.matchAll(/!\[[^\]]*\]\(\/?(?:\.grndwrk\/)?shots\/((?:web|ios|android)\/[^)\s]+)\)/g)].map((m) => {
      try {
        return decodeURIComponent(m[1])
      } catch {
        return m[1]
      }
    })
    return files.map((f) => this.shots.find((s) => s.file === f)).filter((s): s is Shot => !!s)
  },
  /**
   * Every picture an entry shows: pictures pasted into a reply or an answer
   * (`../files/<id>/<name>`), and pictures of screens (`shots/...`). Shaped
   * like a screen's picture, so they open large the same way.
   */
  entryPictures(text: string): Shot[] {
    const pasted = [...text.matchAll(/!\[[^\]]*\]\((?:\.\.\/)+files\/([A-Za-z0-9_-]{1,64})\/([A-Za-z0-9][A-Za-z0-9_-]{0,95}\.(?:png|jpg|gif|webp))\)/g)].map(
      (m): Shot => ({ platform: 'web', key: 'Picture', file: `files/${m[1]}/${m[2]}`, url: `/files/${m[1]}/${m[2]}`, taken: '', pasted: true }),
    )
    return [...pasted, ...this.entryShots(text)]
  },
  /**
   * Pictures that show what an Inbox question is about, when the question
   * itself shows none: a thought's own pictures (a comment's picture from the
   * running product), else the picture of its screen; a screen's pictures; the
   * screens a feature touches. At most three, so the card stays short.
   */
  inboxPictures(item: InboxItem): { shot: Shot; caption: string }[] {
    if (this.entryPictures(item.text || '').length) return []
    const ofScreen = (s: Screen | undefined, n = 3) => (s ? this.shotsOf(s).slice(0, n).map((shot) => ({ shot, caption: s.title })) : [])
    let out: { shot: Shot; caption: string }[] = []
    if (item.kind === 'screen') out = ofScreen(this.screens.find((s) => s.id === item.id), 2)
    else if (item.kind === 'feature') {
      const f = this.features.find((x) => x.id === item.id)
      out = (f?.screens ?? []).flatMap((id) => ofScreen(this.screens.find((s) => s.id === id), 1))
    } else if (item.kind === 'question' || item.kind === 'guess') {
      const n = this.nodes[item.id]
      if (!n) return []
      const own = this.entryPictures(splitBody(n.body).notes).map((shot) => ({ shot, caption: n.extra?.source === 'app' ? 'As commented' : 'In the thought' }))
      out = own.length ? own : ofScreen(this.screens.find((s) => s.id === screenOf(n, this.screens)), 1)
    }
    return out.slice(0, 3)
  },
  /** The Inbox question's pictures alone, to step through when one is opened large. */
  inboxShotSet(item: InboxItem): Shot[] {
    return this.inboxPictures(item).map((p) => p.shot)
  },
  /** Upload pictures for a thought, screen or persona; returns the Markdown that shows them, one per line. */
  async uploadPictures(owner: string, files: File[]): Promise<string> {
    const lines: string[] = []
    for (const file of files.filter((f) => f.type.startsWith('image/'))) {
      try {
        lines.push((await uploadImage(owner, file)).markdown)
      } catch (err) {
        this.flash(errorText(err))
      }
    }
    return lines.join('\n')
  },
  /** Text with pictures added at its end, each on its own line. */
  withPictures(text: string, markdown: string): string {
    if (!markdown) return text
    return text.trim() ? `${text.replace(/\s+$/, '')}\n${markdown}` : markdown
  },
  /** The entry's words, without the pictures it shows. */
  /**
   * A question as the map shows it: the question itself (its last paragraph that
   * asks something) apart from what leads up to it, both read as Markdown, so a
   * long entry from an agent still shows at a glance what it asks.
   */
  questionParts(text: string): { ask: string; context: string } {
    const paras = this.entryWords(text).split(/\n[ \t]*\n/)
    let at = paras.length - 1
    for (let i = paras.length - 1; i >= 0; i--) {
      if (paras[i].includes('?')) {
        at = i
        break
      }
    }
    return { ask: paras.slice(at).join('\n\n').trim(), context: paras.slice(0, at).join('\n\n').trim() }
  },
  questionAskHtml(text: string): string {
    return linkIds(md(this.questionParts(text).ask))
  },
  questionContextHtml(text: string): string {
    const c = this.questionParts(text).context
    return c ? linkIds(md(c)) : ''
  },
  /** Whether what leads up to a question is long enough to fold, in the Inbox. */
  questionContextLong(text: string): boolean {
    const c = this.questionParts(text).context
    return c.length > 320 || c.split('\n').length > 4
  },
  /** Questions whose lead-up is unfolded in the Inbox, by item key. */
  contextOpen: {} as Record<string, boolean>,
  toggleContext(key: string) {
    this.contextOpen = { ...this.contextOpen, [key]: !this.contextOpen[key] }
  },
  entryWords(text: string): string {
    return text.replace(/\n?!\[[^\]]*\]\([^)]*\)\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  },
  /** Whether the screen names this picture itself, so it can be taken off. */
  placedOn(shot: Shot, screen: Screen | null): boolean {
    return !!screen && screen.shots.includes(shot.file)
  },
  // A picture opened large, on top of the app, among the other pictures of its screen.
  viewing: null as Shot | null,
  viewingSet: [] as Shot[],
  viewShot(shot: Shot, set: Shot[]) {
    this.viewing = shot
    this.viewingSet = set
  },
  closeShot() {
    this.viewing = null
    this.viewingSet = []
  },
  stepShot(by: number) {
    const set = this.viewingSet
    if (!this.viewing || set.length < 2) return
    const at = set.findIndex((s) => s.url === this.viewing!.url)
    this.viewing = set[(at + by + set.length) % set.length]
  },
  shotLabel(shot: Shot): string {
    if (shot.pasted) return 'Picture'
    const when = new Date(shot.taken).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    return shot.platform === 'web' ? `Web, ${when}` : `iOS, ${shot.key}, ${when}`
  },
  // Phones on the network asking to send comments. The person here allows them, and the phone gets the code.
  pairRequests: [] as PairRequest[],
  async loadPairRequests() {
    this.pairRequests = await fetchPairRequests()
  },
  addPairRequest(request: PairRequest) {
    this.pairRequests = [...this.pairRequests.filter((p) => p.id !== request.id), request]
  },
  dropPairRequest(id: string) {
    this.pairRequests = this.pairRequests.filter((p) => p.id !== id)
  },
  async answerPair(id: string, allow: boolean) {
    const request = this.pairRequests.find((p) => p.id === id)
    this.dropPairRequest(id)
    try {
      await answerPairRequest(id, allow)
    } catch {
      return this.flash('That request ran out. Ask again from the phone.')
    }
    this.flash(allow ? `${request?.device ?? 'The phone'} can send comments now` : 'Not allowed')
  },
  // Local sites whose Comment button sent a comment, waiting to be allowed. The comment waits in that browser and goes once allowed.
  siteRequests: [] as string[],
  /** Sites that may send comments, shown in the Comments menu, where one can be removed. */
  allowedSites: [] as AllowedSite[],
  // With --tailscale: devices on the tailnet that opened the product and wait to be allowed, and those allowed.
  tailnet: { on: false, asking: [], allowed: [] } as TailnetDevices,
  // Colleagues away from the Wi-Fi, through the team's relay: who joined, open invites, and a new invite with its QR code.
  relay: { connected: false } as RelayInfo,
  // Who added each thought: `by:` when made in the map, the colleague for a comment through the relay, else whoever committed it first.
  firstAuthors: {} as Record<string, string>,
  async loadAuthors() {
    this.firstAuthors = (await fetchAuthors()).first
  },
  /** Who added this thought, when known. A comment from the running product is the tester's, never the committer's. */
  authorOf(n: GNode): string {
    const by = typeof n.extra?.by === 'string' ? n.extra.by : typeof n.extra?.from === 'string' ? n.extra.from : ''
    if (by || n.extra?.source === 'app') return by
    return this.firstAuthors[n.id] ?? ''
  },
  /** Two letters for a name: first and last name's first letters, or the first letter of one name. */
  initials(name: string): string {
    const words = name.trim().split(/\s+/).filter(Boolean)
    if (!words.length) return ''
    return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0][0]).toUpperCase()
  },
  /** The initials to show on a card: always for a comment from a named colleague, for other thoughts once more than one person added some. */
  cardInitials(n: GNode): string {
    const who = this.authorOf(n)
    if (!who) return ''
    return n.extra?.source === 'app' || this.showAuthors ? this.initials(who) : ''
  },
  /** For a card's tooltip: who added it, or who commented. */
  authorLine(n: GNode): string {
    const who = this.authorOf(n)
    return who ? (n.extra?.source === 'app' ? `commented by ${who}` : `added by ${who}`) : ''
  },
  /** Initials show on the cards only once more than one person added thoughts: alone, they say nothing. */
  get showAuthors(): boolean {
    return cached('showAuthors', () => new Set(Object.values(this.nodes as Record<string, GNode>).map((n) => this.authorOf(n)).filter(Boolean)).size > 1)
  },
  invited: null as { name: string; link: string; qr: string } | null,
  async loadRelay() {
    this.relay = await fetchRelay()
  },
  async invite(name: string) {
    try {
      const { name: who, link } = await inviteColleague(name)
      this.colleagueOpen = ''
      this.invited = { name: who, link, qr: await qrPath(link) }
      await this.loadRelay()
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** The colleague whose details are open in Colleagues: an invite's or a joined device's id. */
  colleagueOpen: '',
  /** An open invite's link and QR code, fetched when its details open. */
  colleagueInvite: null as { id: string; link: string; qr: string } | null,
  async openColleague(kind: 'phones' | 'invites', id: string) {
    if (this.colleagueOpen === id) return void (this.colleagueOpen = '')
    this.colleagueOpen = id
    this.colleagueInvite = null
    this.invited = null
    if (kind !== 'invites') return
    try {
      const { link } = await inviteLinkAgain(id)
      if (this.colleagueOpen === id) this.colleagueInvite = { id, link, qr: await qrPath(link) }
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** How many comments a colleague sent through the relay, by the name they were invited with. */
  commentsFrom(name: string): number {
    return Object.values(this.nodes).filter((n) => n.extra?.via === 'relay' && n.extra?.from === name).length
  },
  /** A colleague's phone joined with their invite: allowed only when it shows the same four digits. */
  async answerJoin(invite: string, allow: boolean) {
    try {
      this.relay = await answerJoin(invite, allow)
      this.flash(allow ? 'Allowed. Their comments come through the relay now.' : 'Not allowed. Send a new invite if it was them.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async removeColleague(kind: 'phones' | 'invites', id: string) {
    try {
      this.relay = await removeFromRelay(kind, id)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async loadSiteRequests() {
    const { asking, allowed, devices } = await fetchSites()
    this.siteRequests = asking
    this.allowedSites = allowed
    if (devices) this.tailnet = devices
  },
  addDeviceRequest(device: TailnetDevice) {
    if (!this.tailnet.asking.some((d) => d.ip === device.ip)) this.tailnet = { ...this.tailnet, on: true, asking: [...this.tailnet.asking, device] }
  },
  deviceName(d: TailnetDevice) {
    return d.name ? `${d.name} (${d.ip})` : d.ip
  },
  async answerDevice(d: TailnetDevice, allow: boolean) {
    this.tailnet = { ...this.tailnet, asking: this.tailnet.asking.filter((x) => x.ip !== d.ip) }
    try {
      this.tailnet = (await answerDevice(d.ip, allow)).devices
    } catch {
      return this.flash('That request ran out. Open the page on the device again.')
    }
    this.flash(allow ? `${d.name ?? d.ip} can open the product now. Its page opens by itself.` : 'Not allowed')
  },
  async removeAllowedDevice(d: TailnetDevice) {
    try {
      this.tailnet = (await removeDevice(d.ip)).devices
      this.flash(`${d.name ?? d.ip} removed. It asks again the next time it opens the product.`)
    } catch {
      void this.loadSiteRequests()
    }
  },
  async removeAllowedSite(origin: string) {
    try {
      this.allowedSites = (await removeSite(origin)).allowed
      this.flash(`${this.siteName(origin)} removed. Its next comment asks again.`)
    } catch {
      void this.loadSiteRequests()
    }
  },
  addSiteRequest(origin: string) {
    if (!this.siteRequests.includes(origin)) this.siteRequests = [...this.siteRequests, origin]
  },
  dropSiteRequest(origin: string) {
    this.siteRequests = this.siteRequests.filter((o) => o !== origin)
  },
  siteName(origin: string) {
    try {
      return new URL(origin).host
    } catch {
      return origin
    }
  },
  async answerSite(origin: string, allow: boolean) {
    this.dropSiteRequest(origin)
    try {
      this.allowedSites = (await answerSiteRequest(origin, allow)).allowed
    } catch {
      return this.flash('That request is gone. Send the comment again.')
    }
    this.flash(allow ? `${this.siteName(origin)} can send comments now. Its waiting comment arrives shortly.` : 'Not allowed')
  },
  /** Mark the open comment fixed, or take that back. Only ever done by the person. */
  async markFixed(fixed: boolean) {
    const node = this.selected
    if (!node) return
    try {
      this.upsert(await updateNode(node.id, { fixed: fixed ? today() : '' }))
    } catch (err) {
      return this.flash(errorText(err))
    }
    if (fixed && !showsProgress(this.progressFilter, 'done')) {
      this.select(null)
      this.flash('Marked fixed. Show: Done in the toolbar lists what is finished.')
    } else if (!fixed && this.progressFilter === 'done') {
      this.select(null)
      this.flash('Back with the open ones')
    }
  },
  /** A proposed fix was built: it is ready to test, in the app or here. */
  async markBuilt() {
    const node = this.selected
    if (!node) return
    try {
      this.upsert(await updateNode(node.id, { built: today() }))
      this.flash('Ready to test. It shows on the phone it came from, with Approve and Reject.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  // Testing a built fix in the map: Claude's "To test:" steps as a checklist.
  /** What changed and the steps to test it, from a Claude entry. */
  testSteps(text: string): ReturnType<typeof testSteps> {
    return testSteps(this.entryWords(text))
  },
  /** How far the agent checked each step of thread entry i: its own marks, and a later entry's `Checked:` ones. */
  roundChecks(i: number): ReturnType<typeof roundChecks> {
    return roundChecks(this.thread.map((e) => ({ who: e.who, text: this.entryWords(e.text) })), i)
  },
  /** The entry whose steps can be tested now, on something ready to test: Claude's latest entry with steps, even with a note after it. */
  get testableEntry(): number {
    if (!this.selected || progressOfNode(this.selected) !== 'ready') return -1
    return testEntryIndex(this.thread.map((e) => ({ who: e.who, text: this.entryWords(e.text) })))
  },
  /** Each step marked works or not, per comment and entry, kept in this browser until the comment is settled. */
  testChecks: readStored<Record<string, Record<number, 'ok' | 'bad'>>>('grndwrk.testChecks', {}),
  stepMark(entry: number, step: number): 'ok' | 'bad' | undefined {
    return this.testChecks[`${this.selectedId}:${entry}`]?.[step]
  },
  markStep(entry: number, step: number, mark: 'ok' | 'bad') {
    const key = `${this.selectedId}:${entry}`
    const marks = { ...(this.testChecks[key] ?? {}) }
    if (marks[step] === mark) delete marks[step]
    else marks[step] = mark
    this.testChecks = { ...this.testChecks, [key]: marks }
    store('grndwrk.testChecks', this.testChecks)
  },
  /**
   * What the person wrote while testing, per thought and entry: a comment on
   * each step marked No, and one on the whole. Kept in this browser until it is
   * sent, so opening another thought or reloading loses nothing.
   */
  testNotes: readStored<Record<string, { open?: boolean; general?: string; steps?: Record<number, string> }>>('grndwrk.testNotes', {}),
  testNote(entry: number): { open?: boolean; general?: string; steps?: Record<number, string> } {
    return this.testNotes[`${this.selectedId}:${entry}`] ?? {}
  },
  setTestNote(entry: number, patch: { open?: boolean; general?: string; step?: [number, string] }) {
    const key = `${this.selectedId}:${entry}`
    const was = this.testNotes[key] ?? {}
    const next = { ...was, ...('open' in patch ? { open: patch.open } : {}), ...('general' in patch ? { general: patch.general } : {}) }
    if (patch.step) next.steps = { ...(was.steps ?? {}), [patch.step[0]]: patch.step[1] }
    this.testNotes = { ...this.testNotes, [key]: next }
    store('grndwrk.testNotes', this.testNotes)
  },
  /**
   * How an earlier round of testing went, for a To test list that is not the
   * current one: read from the "Tested ..." entry after it. It works marks
   * every step; otherwise each "Step N" in the note failed, and "Steps that
   * work:" names the ones that passed. A step it says nothing about stays a number.
   */
  pastTest(entry: number, count: number): { marks: ('ok' | 'bad' | undefined)[]; result: '' | 'works' | 'fails' } {
    const marks: ('ok' | 'bad' | undefined)[] = Array(count).fill(undefined)
    const after = this.thread.slice(entry + 1)
    const nextRound = after.findIndex((e) => (e.who === 'claude' || e.who === 'claude-asks') && testSteps(e.text).steps.length > 0)
    const tested = (nextRound < 0 ? after : after.slice(0, nextRound)).find((e) => e.who === 'you' && /^Tested /.test(e.text.trim()))
    if (!tested) return { marks, result: '' }
    if (/^Tested [^:\n]*: (it works|approved)\b/.test(tested.text.trim())) return { marks: marks.map(() => 'ok'), result: 'works' }
    for (const m of tested.text.matchAll(/^(?:>\s*)?Step (\d+)\b/gm)) {
      const n = Number(m[1]) - 1
      if (n >= 0 && n < count) marks[n] = 'bad'
    }
    const ok = /^(?:>\s*)?Steps that work: ([^\n]*)/m.exec(tested.text)
    for (const d of ok?.[1].match(/\d+/g) ?? []) {
      const n = Number(d) - 1
      if (n >= 0 && n < count && !marks[n]) marks[n] = 'ok'
    }
    return { marks, result: 'fails' }
  },
  /** A step's mark as shown: being marked now on the current list, or how it went on an earlier one. */
  stepShown(entry: number, step: number, count: number): 'ok' | 'bad' | undefined {
    return this.testableEntry === entry ? this.stepMark(entry, step) : this.pastTest(entry, count).marks[step]
  },
  /** Doesn't work is open: a step is marked No, or the person opened it for the whole. */
  testFailing(entry: number, count: number): boolean {
    return !!this.testNote(entry).open || Array.from({ length: count }, (_, n) => n).some((n) => this.stepMark(entry, n) === 'bad')
  },
  /** What goes back to the agent: each step marked No with its comment, then the comment on the whole. A step marked Works again drops out. */
  composedTestNote(entry: number, steps: string[]): string {
    const note = this.testNote(entry)
    const lines = steps.flatMap((s, n) => {
      if (this.stepMark(entry, n) !== 'bad') return []
      const words = (note.steps?.[n] ?? '').trim()
      return [`Step ${n + 1} does not work: ${s}`, ...(words ? [words, ''] : [''])]
    })
    const general = (note.general ?? '').trim()
    // The steps that passed too, so the agent knows, and the list shows it later (pastTest).
    const worked = steps.map((_, n) => n).filter((n) => this.stepMark(entry, n) === 'ok').map((n) => n + 1)
    const passed = worked.length ? [`Steps that work: ${worked.join(', ')}.`] : []
    return [...lines, ...(general ? [general, ''] : []), ...passed].join('\n').trim()
  },
  /** The person tested the fix here: fixed, or back to the agent with what is still wrong. */
  async testedHere(works: boolean, note = '') {
    const node = this.selected
    if (!node) return
    try {
      const { node: changed } = await markTested(node.id, works, note)
      const key = `${node.id}:`
      this.testChecks = Object.fromEntries(Object.entries(this.testChecks).filter(([k]) => !k.startsWith(key)))
      store('grndwrk.testChecks', this.testChecks)
      this.testNotes = Object.fromEntries(Object.entries(this.testNotes).filter(([k]) => !k.startsWith(key)))
      store('grndwrk.testNotes', this.testNotes)
      this.upsert(changed)
    } catch (err) {
      return this.flash(errorText(err))
    }
    if (works && !showsProgress(this.progressFilter, 'done')) {
      this.select(null)
      this.flash(isFeedback(node) ? 'Works: marked fixed. Status: Done in the filters lists what is finished.' : 'Works: marked done. Status: Done in the filters lists what is finished.')
    } else if (!works) this.flash(isFeedback(node) ? 'Back to your agent, with what is still wrong. The next /feedback picks it up.' : 'Back to your agent, with what is still wrong.')
  },
  // Working on one part: the whole map stays one map, a screen is a filter on it.
  /** The screen being worked on, or null for the whole product. */
  scope: readStored<string | null>('grndwrk.scope', null),
  get scopeScreen(): Screen | null {
    return this.scope ? (this.screens.find((s) => s.id === this.scope) ?? null) : null
  },
  /** The feature being worked on (n_hzef23): across every screen it touches, as a screen is worked on. */
  get scopeFeature(): Feature | null {
    return this.scope?.startsWith('f_') ? (this.features.find((f) => f.id === this.scope && !f.error) ?? null) : null
  },
  /** The part in view, a screen or a feature, as the page shows it: its title and what it is for. */
  get scopePart(): { kind: 'screen' | 'feature'; id: string; title: string; purpose: string; audience: string[]; tasks: string[] } | null {
    const s = this.scopeScreen
    if (s) return { kind: 'screen', id: s.id, title: s.title, purpose: s.purpose, audience: s.audience, tasks: s.tasks }
    const f = this.scopeFeature
    return f ? { kind: 'feature', id: f.id, title: f.name, purpose: f.purpose, audience: [], tasks: [] } : null
  },
  /** Working on one part, a screen or a feature. */
  get scoped(): boolean {
    return !!this.scopePart
  },
  /**
   * Ids of the thoughts about the part in view. A screen: marked with screen:, or
   * comments made on it. A feature: only those naming it, wherever they are
   * (its screens hold much else, which a feature is not about).
   */
  get scopeIds(): Set<string> {
    return cached('scopeIds', () => {
      const f = this.scopeFeature
      if (f) {
        return new Set(this.thoughtsOfFeature(f).map((n) => n.id))
      }
      const s = this.scopeScreen
      if (!s) return new Set<string>()
      const nodes = Object.values(this.nodes)
      return new Set([...nodes.filter((n) => n.extra?.screen === s.id), ...commentsForScreen(s, nodes)].map((n) => n.id))
    })
  },
  /** Working on a feature: the stories made from its own thoughts, not every story of the screens it touches. */
  get scopeStories(): Story[] {
    const ids = this.scopeIds
    return this.stories.filter((st) => st.from.some((id) => ids.has(id)))
  },
  inScope(n: GNode): boolean {
    return !this.scoped || this.scopeIds.has(n.id)
  },
  gapInScope(g: Gap): boolean {
    const f = this.scopeFeature
    // A feature: only gaps next to its own thoughts, not every gap on the screens it touches.
    if (f) return g.near.some((id) => this.scopeIds.has(id))
    return !this.scopeScreen || g.screen === this.scopeScreen.id
  },
  /** The thoughts and comments about a screen, whatever the filters say: what working on it gathers. */
  aboutScreen(id: string): GNode[] {
    return this.aboutScreens.get(id) ?? []
  },
  /**
   * Every screen's thoughts (its `screen:`, then the comments made on it), worked out
   * in one pass until a thought or a screen changes. Counting them per screen went
   * through every thought for every screen, many times a render: in a big map that
   * froze typing for half a second after each save.
   */
  get aboutScreens(): Map<string, GNode[]> {
    return cached('aboutScreens', () => {
      const nodes = Object.values(this.nodes)
      const comments = nodes.filter((n) => n.extra?.source === 'app')
      const out = new Map<string, GNode[]>()
      const own = new Map<string, GNode[]>()
      for (const n of nodes) {
        const at = n.extra?.screen
        if (typeof at === 'string') own.set(at, [...(own.get(at) ?? []), n])
      }
      for (const s of this.screens) out.set(s.id, [...new Set([...(own.get(s.id) ?? []), ...commentsForScreen(s, comments)])])
      return out
    })
  },
  /** How many of them the board will show when working on it: those the status filter lets through, as the board counts them. */
  thoughtsOn(id: string): number {
    return this.thoughtsOnCounts.get(id) ?? 0
  },
  get thoughtsOnCounts(): Map<string, number> {
    return cached('thoughtsOnCounts', () => {
      const f = this.progressFilter
      return new Map([...this.aboutScreens].map(([id, list]) => [id, list.filter((n) => showsProgress(f, progressOfNode(n))).length]))
    })
  },
  /** Working on one part, the thoughts about it the filters keep out of view (done ones, by default). */
  get scopeFilteredOut(): number {
    return this.scoped ? this.pageNodes.length - this.visibleNodes.length : 0
  },
  /** Show everything about the part in view: every status, no other filter. */
  showAllInScope() {
    this.resetFilters()
    this.setProgressFilter('all')
  },
  setScope(id: string | null) {
    this.scope = id
    store('grndwrk.scope', id)
    this.select(null)
    const s = this.scopePart
    this.flash(s ? `Working on ${s.title}. New thoughts belong to it.` : 'The whole product')
  },
  // The part picker: search the screens, or walk the tree.
  scopeOpen: false,
  scopeQuery: '',
  scopeIndex: 0,
  /** Whole product first, then every screen with where it sits; filtered while searching. */
  get scopeOptions(): { id: string | null; title: string; path: string; depth: number; count: number; feature?: boolean }[] {
    const byId = new Map(this.viewScreens.map((s) => [s.id, s]))
    const path = (s: Screen) => {
      const names: string[] = []
      let p = s.parent ? byId.get(s.parent) : undefined
      while (p && names.length < 6) {
        names.unshift(p.title)
        p = p.parent ? byId.get(p.parent) : undefined
      }
      return names.join(' › ')
    }
    // Features across screens follow the screens (n_hzef23): worked on the same way, across every screen they touch.
    const features = this.featureList.filter((f) => !f.error).map((f) => ({ id: f.id as string | null, title: f.name, path: this.featureScreenNames(f), depth: 0, count: this.thoughtsOfFeature(f).length, feature: true }))
    const all = [...this.screenRows.map(({ screen, depth }) => ({ id: screen.id as string | null, title: screen.title, path: path(screen), depth, count: this.thoughtsOn(screen.id), feature: false })), ...features]
    const q = this.scopeQuery.trim().toLowerCase()
    if (!q) return [{ id: null, title: 'Whole product', path: '', depth: 0, count: 0 }, ...all]
    return all
      .filter((o) => o.title.toLowerCase().includes(q) || o.path.toLowerCase().includes(q))
      .sort((a, b) => Number(!a.title.toLowerCase().startsWith(q)) - Number(!b.title.toLowerCase().startsWith(q)))
  },
  openScopePicker() {
    this.scopeOpen = true
    this.scopeQuery = ''
    this.scopeIndex = Math.max(0, this.scopeOptions.findIndex((o) => o.id === this.scope))
    focusWhenVisible('scope-search')
  },
  moveScope(delta: number) {
    const n = this.scopeOptions.length
    if (n) this.scopeIndex = (this.scopeIndex + delta + n) % n
    Alpine.nextTick(() => document.querySelector('#scope-options [data-active="true"]')?.scrollIntoView({ block: 'nearest' }))
  },
  chooseScope(id?: string | null) {
    const pick = id !== undefined ? id : this.scopeOptions[this.scopeIndex]?.id
    this.scopeOpen = false
    if (pick === undefined) return
    if (pick !== this.scope) this.setScope(pick)
  },
  /** What a new thought takes from the part in view: its screen, or the feature (and its screen when it touches only one). */
  partFields(): { screen?: string; feature?: string } {
    const f = this.scopeFeature
    if (f) return { feature: f.name, ...(f.screens.length === 1 ? { screen: f.screens[0] } : {}) }
    return this.scopeScreen ? { screen: this.scopeScreen.id } : {}
  },
  /** Open the map on one screen, from the sitemap. */
  workOn(id: string) {
    this.setScope(id)
    this.setView('map')
  },
  /** The open card's free notes, without its thread. */
  get notesText(): string {
    return splitBody(this.draft.body).notes
  },
  /** Images linked from the notes, as URLs the browser can load. */
  get images(): string[] {
    const out: string[] = []
    for (const m of this.notesText.matchAll(/!\[[^\]]*\]\(\.\.\/files\/([A-Za-z0-9_-]+)\/([^)\s]+)\)/g)) out.push(`/files/${m[1]}/${m[2]}`)
    return out
  },
  get thread(): Entry[] {
    return splitBody(this.draft.body).entries
  },
  /**
   * Where the open thought's thread starts to matter now: the latest To test round
   * or the first open question, whichever comes first, else the last two entries.
   * What comes before folds into "Show N earlier entries" (only when that is two or more).
   */
  get threadFoldAt(): number {
    const t = this.thread
    const starts: number[] = []
    for (let i = t.length - 1; i >= 0; i--) {
      if ((t[i].who === 'claude' || t[i].who === 'claude-asks') && this.testSteps(t[i].text).steps.length) {
        starts.push(i)
        break
      }
    }
    const open = t.findIndex((e) => e.open)
    if (open >= 0) starts.push(open)
    const at = starts.length ? Math.min(...starts) : Math.max(0, t.length - 2)
    return at >= 2 && this.threadUnfolded !== this.selectedId ? at : 0
  },
  /** The thought whose earlier entries were unfolded; another thought folds again. */
  threadUnfolded: '',
  /** One short sentence on where a thought stands, for a person (`summary:`), or nothing. */
  summaryOf(n: GNode | null): string {
    const v = n?.extra?.summary
    return typeof v === 'string' ? v : ''
  },
  /** The summary changed in the panel; empty takes it away. */
  async setSummary(text: string) {
    const id = this.selectedId
    if (!id || text.trim() === this.summaryOf(this.selected)) return
    try {
      this.upsert(await updateNode(id, { summary: text }))
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** The questions in one entry of a thread, each with its options and whether it is answered. */
  entryQuestions(body: string, entry: number): Question[] {
    return questions(body).filter((q) => q.entry === entry)
  },
  /** Why a comment reads like orders to an agent (`suspicious:`, written when it came in), or nothing. */
  suspiciousOf(n: GNode | null): string[] {
    const s = n?.extra?.suspicious
    return Array.isArray(s) ? s.filter((x): x is string => typeof x === 'string').slice(0, 10) : []
  },
  /** How many questions wait in a body. Several mean each is answered on its own. */
  openCount(body: string): number {
    return openQuestions(body)
  },
  /** A **You** entry that answers one question quotes it first: the quote, and the answer. */
  youParts(text: string): { quote: string; rest: string } {
    const lines = text.split('\n')
    let n = 0
    while (n < lines.length && /^\s*>/.test(lines[n])) n++
    return { quote: lines.slice(0, n).map((l) => l.replace(/^\s*>\s?/, '')).join(' ').trim(), rest: lines.slice(n).join('\n').trim() }
  },
  /** Answer one of Claude's questions on the open screen: the options picked and the words, quoting it. */
  async answerScreenQuestion(q: Question, text: string) {
    const s = this.screen
    const before = s?.body ?? ''
    await this.sendScreenReply({ q, text })
    if (s) this.answeredWaiting('screen', s.id, before, q)
  },
  /** Answer one of Claude's questions on the open card: the options picked and the words, quoting it. */
  async answerQuestion(q: Question, text: string) {
    const id = this.selectedId
    const before = this.draft.body
    await this.sendReply({ q, text })
    if (id) this.answeredWaiting('question', id, before, q)
  },
  /** The open question at this place in the thread, or null when it is answered or gone. */
  replyQuestion(body: string, to: { entry: number; index: number } | null): Question | null {
    if (!to) return null
    return questions(body).find((q) => q.entry === to.entry && q.index === to.index && q.open) ?? null
  },
  /** Cards where Claude is waiting for an answer, in list order. */
  get questionIds(): string[] {
    return cached('questionIds', () => {
      return groupForList(Object.values(this.nodes).filter((n) => !isFixed(n)), '')
        .flatMap((g) => g.nodes)
        .filter((n) => openQuestions(n.body) > 0)
        .map((n) => n.id)
    })
  },
  /** What is behind, from /api/project's updates: the rules init copied into the project, and grndwrk itself (src/updates.ts). */
  get updateLines(): { id: string; text: string; command: string }[] {
    const u = (this.project.updates ?? {}) as { current?: unknown; rules?: unknown; installed_by?: unknown; latest?: unknown; changed?: unknown }
    const current = typeof u.current === 'string' ? u.current : ''
    const lines: { id: string; text: string; command: string }[] = []
    // A grndwrk that lists each rule file says it file by file below (ruleFileRows), with Update and Keep mine.
    if (Array.isArray((u as { files?: unknown }).files)) {
      if (typeof u.latest === 'string' && u.latest) lines.push({ id: 'npm', text: `grndwrk ${u.latest} is out (this is ${current}). Update it, then run grndwrk init in each project.`, command: 'npm install -g grndwrk' })
      return lines
    }
    if (typeof u.rules === 'number' && u.rules > 0) {
      const by = typeof u.installed_by === 'string' && u.installed_by !== current ? `, installed by grndwrk ${u.installed_by}` : ''
      lines.push({ id: 'rules', text: `Your agent works by rules older than this grndwrk (${current}${by}): ${u.rules} file${u.rules > 1 ? 's' : ''}. Run grndwrk init in this project to update them; files you changed are kept.`, command: 'grndwrk init' })
    }
    // Files the person changed are kept; when grndwrk has a newer one, say so (n_8xlz1f).
    const changed = Array.isArray(u.changed) ? u.changed.filter((x): x is string => typeof x === 'string') : []
    if (changed.length) lines.push({ id: 'changed', text: `You changed ${changed.length === 1 ? 'a file' : `${changed.length} files`} of grndwrk's, and this grndwrk has a newer one: ${changed.join(', ')}. Yours ${changed.length === 1 ? 'is' : 'are'} kept. Ask your agent what is new; it compares the two.`, command: 'npx grndwrk check' })
    if (typeof u.latest === 'string' && u.latest) lines.push({ id: 'npm', text: `grndwrk ${u.latest} is out (this is ${current}). Update it, then run grndwrk init in each project.`, command: 'npm install -g grndwrk' })
    return lines
  },
  /**
   * The rule and command files your agent follows that differ from what this
   * grndwrk ships (n_d4yjtm), each with Show the difference, Update and Keep
   * mine. One the person kept is not listed until grndwrk's changes.
   */
  get ruleFileRows(): { file: string; state: string; label: string }[] {
    const u = (this.project.updates ?? {}) as { files?: unknown }
    if (!Array.isArray(u.files)) return []
    const words: Record<string, string> = { new: 'New in this grndwrk, not in your project yet', behind: 'As grndwrk wrote it; grndwrk has a newer one', changed: 'Changed since grndwrk wrote it' }
    return u.files
      .filter((f): f is { file: string; state: string } => !!f && typeof f.file === 'string' && typeof f.state === 'string')
      .map((f) => ({ file: f.file, state: f.state, label: words[f.state] ?? f.state }))
  },
  get ruleFilesIntro(): string {
    const n = this.ruleFileRows.length
    const current = String((this.project.updates as { current?: unknown } | undefined)?.current ?? '')
    return `${n === 1 ? 'One file' : `${n} files`} your agent follows ${n === 1 ? 'differs' : 'differ'} from what this grndwrk${current ? ` (${current})` : ''} ships. Look at each and choose: Update writes grndwrk's (a file you changed is backed up first in .grndwrk/backup/rules/), Keep mine leaves yours until grndwrk's changes.`
  },
  /** The difference open under one rule file, read only: yours removed, grndwrk's added. */
  ruleDiff: null as null | { file: string; lines: RuleDiffLine[]; error?: string },
  ruleBusy: '',
  async toggleRuleDifference(file: string) {
    if (this.ruleDiff && this.ruleDiff.file === file) {
      this.ruleDiff = null
      return
    }
    this.ruleDiff = { file, lines: [] }
    try {
      const d = await fetchRuleDifference(file)
      if (this.ruleDiff && this.ruleDiff.file === file) this.ruleDiff = { file, lines: d.lines }
    } catch (err) {
      if (this.ruleDiff && this.ruleDiff.file === file) this.ruleDiff = { file, lines: [], error: errorText(err) }
    }
  },
  ruleDiffShown(file: string): boolean {
    return !!this.ruleDiff && this.ruleDiff.file === file
  },
  /** One line of the difference as the view draws it: its sign, words and color. */
  ruleDiffLine(l: RuleDiffLine): { sign: string; text: string; tone: string } {
    if (l.op === 'gap') return { sign: '', text: `${l.count} line${l.count === 1 ? '' : 's'} the same`, tone: 'text-fog/40 italic' }
    if (l.op === '+') return { sign: '+', text: l.text, tone: 'bg-emerald-400/10 text-emerald-200' }
    if (l.op === '-') return { sign: '-', text: l.text, tone: 'bg-rose-400/10 text-rose-200' }
    return { sign: '', text: l.text, tone: 'text-fog/60' }
  },
  async chooseRule(file: string, choice: 'update' | 'keep') {
    this.ruleBusy = file
    try {
      await chooseRuleFile(file, choice)
      if (this.ruleDiff && this.ruleDiff.file === file) this.ruleDiff = null
      this.project = await fetchProject()
      this.flash(choice === 'update' ? `Updated ${file} to grndwrk's.` : `Kept yours: ${file}. Not asked again until grndwrk's changes.`)
    } catch (err) {
      this.flash(errorText(err))
    } finally {
      this.ruleBusy = ''
    }
  },
  /** An entry that asks the person something, by the table of entries: a hand-over written as a question is shown as work to test (n_d4yjtm). */
  asksQuestion(e: { who: string; text: string }): boolean {
    return e.who === 'claude-asks' && entryKind('claude-asks', this.entryWords(e.text)) === 'asks'
  },
  /** "Rules do not fit:" entries agents wrote in the map, newest first, to report to grndwrk. */
  rulesDoNotFit: [] as RulesDoNotFit[],
  async loadRulesDoNotFit() {
    this.rulesDoNotFit = await fetchRulesDoNotFit()
  },
  rulesTimer: 0 as ReturnType<typeof setTimeout> | 0,
  /** Read again shortly after a thread changed, once for a burst of changes. */
  rulesDoNotFitSoon() {
    if (this.rulesTimer) clearTimeout(this.rulesTimer)
    this.rulesTimer = setTimeout(() => void this.loadRulesDoNotFit(), 800)
  },
  /** What a "Rules do not fit" entry is on, in words: the thought's, screen's or persona's title. */
  rulesDoNotFitWhere(r: RulesDoNotFit): string {
    const n = this.nodes[r.owner]
    if (n) return n.title
    const s = this.screens.find((x) => x.id === r.owner)
    if (s) return s.title
    const p = this.personas.find((x) => x.id === r.owner)
    return p ? p.name : r.owner
  },
  rulesDoNotFitNames(r: RulesDoNotFit): string {
    const name = (x: string | null) => (x ? `“${x}”` : 'a rule named in other words')
    return `${name(r.rules[0])} and ${name(r.rules[1])}`
  },
  openRulesDoNotFit(r: RulesDoNotFit) {
    if (this.nodes[r.owner]) this.goToNode(r.owner)
    else if (this.screens.some((x) => x.id === r.owner)) this.openScreen(r.owner)
    else if (this.personas.some((x) => x.id === r.owner)) this.openPersona(r.owner)
  },
  /** The project's name for the rail: project.md's name, or the folder's. */
  get projectLabel(): string {
    const name = typeof this.project.name === 'string' ? this.project.name.trim() : ''
    return name || (typeof this.project.folder === 'string' ? this.project.folder : '')
  },
  /** The badge's letters: as set in project.md (`initials:`), else the first of each word, or the first two of one word. */
  get projectInitials(): string {
    const set = typeof this.project.initials === 'string' ? this.project.initials.trim() : ''
    if (set) return set.toUpperCase()
    const words = this.projectLabel.split(/[\s_.-]+/).filter(Boolean)
    const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '').slice(0, 2)
    return letters.toUpperCase()
  },
  /** The badge's color: as set in project.md (`color:`), else a calm one of its own per project, so two maps side by side look different at a glance. */
  get projectColor(): string {
    const set = typeof this.project.color === 'string' ? this.project.color.trim() : ''
    if (/^#[0-9a-f]{6}$/i.test(set)) return set
    return this.autoColor(this.projectLabel)
  },
  /** The color a name gets when none is set. */
  autoColor(name: string): string {
    let h = 0
    for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
    return `hsl(${h % 360} 45% 42%)`
  },
  /** Colors to pick for the badge: calm, readable with white letters in light and dark. */
  badgeColors: ['#64748b', '#2563eb', '#0891b2', '#0d9488', '#16a34a', '#ca8a04', '#ea580c', '#e11d48', '#db2777', '#7c3aed'],
  /** Save the badge: name, initials and color in project.md. Empty initials or color go back to the default. */
  async saveBadge(badge: { name: string; initials: string; color: string }) {
    try {
      this.project = await saveProjectFields(badge)
      this.flash('Saved in project.md')
      return true
    } catch (err) {
      this.flash(errorText(err))
      return false
    }
  },
  /** The language agents write in, for the whole project (`language:` in project.md, n_jrblq7). Empty: the language the person writes in. */
  language(): string {
    return typeof this.project.language === 'string' ? this.project.language : ''
  },
  languageLabel(language: string): string {
    if (!language) return 'The language you write in'
    return /^(asd-)?ste(100)?$|simplified technical english/i.test(language) ? 'Simplified Technical English (ASD-STE100)' : language
  },
  /** Choices in the menu; another one is typed. */
  languages: ['', 'English', 'ASD-STE100', 'Swedish'],
  async setLanguage(language: string) {
    try {
      this.project = await saveProjectFields({ language: language.trim() })
      this.flash(`Agents write in ${language.trim() ? this.languageLabel(language.trim()) : 'the language you write in'}. Saved in project.md for everyone.`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** A thread entry split into its question and the options Claude gave. */
  options: questionOptions,
  answerText,
  hasQuestion(id: string): boolean {
    const n = this.nodes[id]
    return !!n && openQuestions(n.body) > 0
  },
  /** What a page shows with the filters in view, as its topics below count them. */
  pageCount(page: string): number {
    const names = this.pageNames
    return this.nodesMatching('', Object.values(this.nodes).filter((n) => !isPrinciple(n) && this.inScope(n) && samePage(pageOf(n, names), page))).length
  },
  get selected(): GNode | null {
    return this.selectedId ? (this.nodes[this.selectedId] ?? null) : null
  },
  /** Existing topic names, for suggestions in the panel. */
  get topicNames(): string[] {
    return [...topicColumns(this.visibleNodes).values()].filter((c) => c.key).map((c) => c.name)
  },
  get listGroups(): ListGroup[] {
    return cached('listGroups', () => {
      const inView = this.visibleNodes
      const groups = groupForList([...inView, ...byIdOutOfView(Object.values(this.nodes).filter((n) => !isPrinciple(n) && !(this.hiddenScreens.size && this.hiddenScreens.has(screenOf(n, this.screens)))), inView, this.query)], this.query)
      if (!this.onlyAttention) return groups
      return groups.filter((g) => this.needsAttention(g))
    })
  },
  /**
   * Thoughts the search matches that the filters, the page or the part in view
   * keep out of the list: offered as "Search everything", which takes them away.
   * Thoughts of another variant stay out: that is a choice of what the product is, not a filter.
   */
  get searchOutOfView(): number {
    return cached('searchOutOfView', () => {
      if (!this.query.trim()) return 0
      const shown = new Set(this.listRows.map((n) => n.id))
      const hidden = this.hiddenScreens
      return Object.values(this.nodes).filter((n) => !isPrinciple(n) && !shown.has(n.id) && !(hidden.size && hidden.has(screenOf(n, this.screens))) && matchesQuery(n, this.query)).length
    })
  },
  /** Search the whole map: every filter off, every status, all pages, the whole product. The words stay. */
  searchEverything() {
    const n = this.searchOutOfView
    this.resetFilters()
    this.setProgressFilter('all')
    this.onlyAttention = false
    this.showPage(ALL)
    this.flash(`Searching everything: no filters, every status, all pages. ${n} more found.`)
  },
  /** A topic is thin with two thoughts or fewer; it needs attention when thin or when gaps sit in it. */
  needsAttention(g: ListGroup): boolean {
    return g.key !== '' && (g.total <= 2 || this.missingIn(g.key) > 0)
  },
  get attentionCount(): number {
    return groupForList(this.visibleNodes, '').filter((g) => this.needsAttention(g)).length
  },
  get listRows(): GNode[] {
    return flatten(this.listGroups.filter((g) => !this.isCollapsed(g.key)))
  },
  /** Width of whatever is docked on the right: the focus card, the details, or nothing. */
  get rightInset(): number {
    return this.detailsVisible ? 360 : 0
  },
  /** The view the open card, story, gap or report was opened in (set in main.ts when what is open changes). */
  detailsFrom: 'map' as View,
  /**
   * The details panel shows on the map and in the view it was opened in. Moving
   * to another view in the rail hides it without closing it: back on the map,
   * or in that view, it is open as it was.
   */
  get selectionInView(): boolean {
    return this.view === 'map' || this.view === this.detailsFrom
  },
  get detailsVisible(): boolean {
    if (!this.selectionInView) return false
    return (!!this.selected || !!this.selectedGap || !!this.selectedStory || this.reportOpen || !!this.sharedPrinciple) && !this.detailsMinimized
  },
  get selectedStory(): Story | null {
    return this.stories.find((st) => st.id === this.selectedStoryId) ?? null
  },
  /** Stories whose first source thought is on the page in view. */
  get visibleStories(): Story[] {
    return cached('visibleStories', () => {
      const f = this.progressFilter
      // Stories wait for no one: going through someone's questions leaves them out.
      if (this.narrowed) return []
      const wanted = (list: Story[]) => list.filter((st) => showsProgress(f, progressOfStory(st)))
      if (this.scopeFeature) return wanted(this.scopeStories)
      if (this.scopeScreen) return wanted(storiesForScreen(this.scopeScreen, this.stories))
      // A story only screens outside the variant in view cover belongs to the other variant.
      const hidden = this.hiddenScreens
      let shown = this.stories
      if (hidden.size) {
        // Which screens cover each story, worked out once per screen rather than per story and screen.
        const covering = new Map<string, string[]>()
        for (const sc of this.screens) for (const st of storiesForScreen(sc, this.stories)) covering.set(st.id, [...(covering.get(st.id) ?? []), sc.id])
        shown = this.stories.filter((st) => {
          const by = covering.get(st.id) ?? []
          return !by.length || by.some((id) => !hidden.has(id))
        })
      }
      if (this.onAll) return wanted(shown)
      const names = this.pageNames
      return wanted(shown).filter((st) => {
        const first = this.nodes[st.from[0]]
        return first && samePage(pageOf(first, names), this.currentPage)
      })
    })
  },
  selectStory(id: string) {
    this.select(null)
    this.selectedStoryId = id
    this.storyEditing = false
    this.setDetailsMinimized(false)
  },
  // Stories, written and changed in the map as well as by Claude.
  /** Whether the open story's text is being edited. */
  storyEditing: false,
  storyText: '',
  storyLabel(st: Story): string {
    return storyStatusLabel(st)
  },
  criteria(st: Story | null): Criterion[] {
    return st ? criteriaOf(st.body) : []
  },
  putStory(st: Story) {
    this.stories = this.stories.some((x) => x.id === st.id) ? this.stories.map((x) => (x.id === st.id ? st : x)) : [...this.stories, st]
  },
  async changeStory(edit: { title?: string; status?: string; body?: string; later?: string | null }) {
    const st = this.selectedStory
    if (!st) return
    try {
      this.putStory(await saveStory(st.id, edit))
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Tick a criterion; the status follows: all met is done, some is partly, none is not started. */
  async tickStory(c: Criterion, met: boolean) {
    const st = this.selectedStory
    if (!st) return
    const body = tickCriterion(st.body, c.line, met)
    const all = criteriaOf(body)
    const n = all.filter((x) => x.met).length
    const status = n === all.length ? 'done' : n ? 'partial' : 'not-started'
    await this.changeStory({ body, status })
  },
  editStoryText() {
    this.storyText = this.selectedStory?.body ?? ''
    this.storyEditing = true
    focusWhenVisible('story-text')
  },
  async saveStoryText() {
    this.storyEditing = false
    if (this.selectedStory && this.storyText !== this.selectedStory.body) await this.changeStory({ body: this.storyText })
  },
  /** Partly met: copy an instruction for Claude to build exactly what is not met yet. */
  storyBuildRest() {
    const st = this.selectedStory
    if (!st) return
    const open = criteriaOf(st.body).filter((c) => !c.met)
    this.showPrompt(
      `Build the rest of "${st.title}"`,
      [
        `Build the rest of story ${st.id} (${st.title}), in .grndwrk/stories/${st.id}.md. These acceptance criteria are not met yet:`,
        ...open.map((c) => `- ${c.text}`),
        '',
        'When one is met in the code, tick it in the story (- [x]); when all are, set status: done. Fill applies_to with the routes or files.',
      ].join('\n'),
    )
  },
  /** Partly met is enough: done now, and each criterion not met becomes a parked thought, so it is not lost. */
  async storyEnough() {
    const st = this.selectedStory
    if (!st) return
    const open = criteriaOf(st.body).filter((c) => !c.met)
    for (const c of open) {
      try {
        this.upsert(await createNode({ title: c.text, type: 'feature', status: 'parked', links: st.from.filter((id) => this.nodes[id]).slice(0, 1), body: `Not done when story ${st.id} (${st.title}) was called enough on ${today()}.\n` }))
      } catch (err) {
        return this.flash(errorText(err))
      }
    }
    await this.changeStory({ status: 'done', later: null })
    this.flash(open.length ? `Done. ${open.length === 1 ? 'What was not met is' : 'What was not met are'} parked thoughts now.` : 'Done.')
  },
  /** Set aside: still partly done, but chosen not to do now, so it leaves what is left. */
  async storyNotNow(back = false) {
    await this.changeStory({ later: back ? null : today() })
    this.flash(back ? 'Back with what is left' : 'Set aside. Show: Not now lists it.')
  },
  /** A story from a thought: its title to start from, the thought as where it came from. */
  async storyFrom(node: GNode | null) {
    if (!node) return
    try {
      const st = await createStory({ title: node.title, from: [node.id] })
      this.putStory(st)
      this.selectStory(st.id)
      this.editStoryText()
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  get selectedGap(): Gap | null {
    return this.readiness?.gaps.find((g) => g.id === this.selectedGapId) ?? null
  },
  /** Gaps on the page in view. Everything on All. */
  get visibleGaps(): Gap[] {
    return cached('visibleGaps', () => {
      const hidden = this.hiddenScreens
      let gaps = (this.readiness?.gaps ?? []).filter((g) => !(g.screen && hidden.has(g.screen)))
      // Gaps are what is open by nature: shown with everything not finished, or with all.
      if (this.progressFilter !== '' && this.progressFilter !== 'all') return []
      // Waiting for an answer from someone: the blocking gaps that wait for them stay, as the thoughts do. Other filters say nothing of gaps.
      const others = this.newOnly || !!this.whoFilter || !!this.typeFilter || !!this.topicFilter || !!this.levelFilter
      if (others) return []
      if (this.waitingFilter) gaps = gaps.filter((g) => this.waitingGapIds.has(g.id))
      if (this.scoped) return gaps.filter((g) => this.gapInScope(g))
      if (this.onAll) return gaps
      const first = this.pageNames[0]
      return gaps.filter((g) => samePage(g.page || first, this.currentPage))
    })
  },
  /** Open gaps per topic, for the counts in the list. */
  missingIn(topicKey: string): number {
    return this.visibleGaps.filter((g) => !g.answered_by && (g.topic ?? '').trim().toLowerCase() === topicKey).length
  },
  /** The report as HTML. It is a local file written by /readiness, shown as is. */
  get reportHtml(): string {
    const body = this.readiness?.report?.body ?? ''
    return md(body)
  },
  get briefHtml(): string {
    return linkIds(md(stripFrontmatter(this.brief ?? '')))
  },
  get briefWritten(): string {
    return /^---[\s\S]*?\bwritten:\s*(\S+)[\s\S]*?---/.exec(this.brief ?? '')?.[1] ?? ''
  },
  get starterHtml(): string {
    return md(stripFrontmatter(this.starter ?? ''))
  },
  /** The story's text; its acceptance criteria are shown as checkboxes above it, so not again here. */
  storyHtml(story: Story): string {
    const lines = story.body.split('\n')
    const out: string[] = []
    let skipping = false
    for (const l of lines) {
      if (/^#{1,6}\s/.test(l)) skipping = /^#{1,6}\s+acceptance\b/i.test(l) && criteriaOf(story.body).length > 0
      if (!skipping) out.push(l)
    }
    return md(out.join('\n'))
  },
  async loadDeliverables() {
    try {
      const [stories, brief, starter, survey] = await Promise.all([fetchStories(), fetchOutput('brief.md'), fetchOutput('CLAUDE.starter.md'), fetchOutput('survey.md')])
      this.stories = stories
      this.brief = brief
      this.starter = starter
      this.survey = survey
    } catch {
      // Offline: the next reconnect loads them.
    }
  },
  // The site map: every screen, what it is for, who it is for, and what they do there.
  async loadScreens() {
    try {
      this.screens = await fetchScreens()
    } catch {
      // Offline: the next reconnect loads them.
    }
  },
  get screenRows(): { screen: Screen; depth: number }[] {
    return cached('screenRows', () => {
      return screenTree(this.viewScreens)
    })
  },
  /** The open screen, or the first one. */
  get screen(): Screen | null {
    return this.sitemapScreens.find((s) => s.id === this.screenId) ?? this.sitemapRows[0]?.screen ?? null
  },
  screenById(id: string): Screen | undefined {
    return this.screens.find((s) => s.id === id)
  },
  /** Each screen's stories, worked out once until the screens or stories change. */
  get storiesByScreen(): Map<string, Story[]> {
    return cached('storiesByScreen', () => new Map(this.screens.map((s) => [s.id, storiesForScreen(s, this.stories)])))
  },
  storiesOf(screen: Screen): Story[] {
    return this.storiesByScreen.get(screen.id) ?? storiesForScreen(screen, this.stories)
  },
  commentsOf(screen: Screen): GNode[] {
    return commentsForScreen(screen, Object.values(this.nodes))
  },
  questionsOn(screen: { body: string }): number {
    return openQuestions(screen.body)
  },
  /** Screens that link here, and the parent, so the way in is visible too. */
  cameFrom(screen: Screen): Screen[] {
    return this.viewScreens.filter((s) => s.id !== screen.id && (s.leads_to.includes(screen.id) || s.id === screen.parent))
  },
  get screenThread(): Entry[] {
    return this.screen ? splitBody(this.screen.body).entries : []
  },
  get screenNotesHtml(): string {
    const notes = this.screen ? splitBody(this.screen.body).notes.trim() : ''
    return notes ? linkIds(md(notes)) : ''
  },
  /** Open questions on every screen in view, whatever part the Sitemap draws: the rail's count. */
  get screenQuestions(): number {
    return this.viewScreens.reduce((n, s) => n + openQuestions(s.body), 0) + this.features.reduce((n, f) => n + (f.error ? 0 : openQuestions(f.body)), 0)
  },
  /** Open questions on the features, for the Features view's summary. */
  get featureQuestions(): number {
    return this.features.reduce((n, f) => n + (f.error ? 0 : openQuestions(f.body)), 0)
  },
  get sitemapSummary(): { screens: number; noStory: number; questions: number; guesses: number; unreadable: number } {
    return cached('sitemapSummary', () => ({
      screens: this.sitemapScreens.length,
      noStory: this.sitemapScreens.filter((s) => !s.error && s.status !== 'planned' && !this.storiesOf(s).length).length,
      questions: this.sitemapScreens.reduce((n, s) => n + openQuestions(s.body), 0),
      guesses: this.sitemapScreens.filter((s) => s.source === 'inferred').length,
      unreadable: this.screens.filter((s) => s.error).length,
    }))
  },
  /** The open questions on the screens in view, new ones first, for the list under the Sitemap's title. */
  get sitemapQuestionItems(): InboxItem[] {
    const shown = new Set(this.sitemapScreens.map((s) => s.id))
    const items = this.sitemapShow === 'features' ? this.inbox.filter((i) => i.kind === 'feature') : this.inbox.filter((i) => i.kind === 'screen' && shown.has(i.id))
    return [...items.filter((i) => this.isNewQuestion(i)).sort((a, b) => b.asked - a.asked), ...items.filter((i) => !this.isNewQuestion(i))]
  },
  /** The list is open when asked for, and by itself while something new is in it. */
  sitemapQuestionsOpen: null as boolean | null,
  get sitemapQuestionsShown(): boolean {
    return this.sitemapQuestionsOpen ?? this.sitemapQuestionItems.some((i) => this.isNewQuestion(i))
  },
  toggleSitemapQuestions() {
    this.sitemapQuestionsOpen = !this.sitemapQuestionsShown
  },
  /** The sitemap as boxes, tree lines, and the links out of the open screen. */
  get sitemapDrawing() {
    return cached('sitemapDrawing', () => {
      const box = this.box
      const layout = layoutSitemap(this.sitemapScreens, box)
      const pad = 24
      const at = new Map(layout.boxes.map((b) => [b.id, { x: b.x + pad, y: b.y + pad }]))
      const { width: w, height: h } = box
      const tree = layout.edges.map((e) => {
        const a = at.get(e.from)!
        const b = at.get(e.to)!
        const mid = a.y + h + box.gapY / 2
        return `M${a.x + w / 2},${a.y + h} V${mid} H${b.x + w / 2} V${b.y}`
      })
      const open: Screen | null = this.screen
      const links = (open?.leads_to ?? []).filter((id: string) => at.has(id)).map((id: string) => {
        const a = at.get(open!.id)!
        const b = at.get(id)!
        // Above or below: out of the bottom or top, into the facing edge.
        if (Math.abs(b.x - a.x) < w) {
          const down = b.y > a.y
          const sx = a.x + w / 2
          const ex = b.x + w / 2
          const sy = a.y + (down ? h : 0)
          const ey = b.y + (down ? 0 : h)
          const bend = Math.max(30, Math.abs(ey - sy) / 2) * (down ? 1 : -1)
          // Off to the side a little, so it does not hide under the tree line.
          return { id, d: `M${sx + 24},${sy} C${sx + 24},${sy + bend} ${ex + 24},${ey - bend} ${ex + 24},${ey}` }
        }
        // Out of the side facing the target, into the side facing back.
        const right = b.x >= a.x
        const sx = a.x + (right ? w : 0)
        const ex = b.x + (right ? 0 : w)
        const sy = a.y + h / 2
        const ey = b.y + h / 2
        const bend = Math.max(40, Math.abs(ex - sx) / 2)
        return { id, d: `M${sx},${sy} C${sx + (right ? bend : -bend)},${sy} ${ex + (right ? -bend : bend)},${ey} ${ex},${ey}` }
      })
      // Lines as SVG markup: Alpine's template loops cannot live inside an svg element.
      const svg = [
        '<defs><marker id="sitemap-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#0d99ff" /></marker></defs>',
        ...tree.map((d) => `<path d="${d}" fill="none" class="sitemap-tree" stroke-width="1.5" vector-effect="non-scaling-stroke" />`),
        ...links.map((l) => `<path d="${l.d}" fill="none" stroke="#0d99ff" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-dasharray="5 4" marker-end="url(#sitemap-arrow)" />`),
      ].join('')
      return {
        boxes: layout.boxes.map((b) => ({ ...b, x: b.x + pad, y: b.y + pad, screen: this.sitemapScreens.find((s: Screen) => s.id === b.id) ?? null })),
        svg,
        width: layout.width + pad * 2,
        height: layout.height + pad * 2,
      }
    })
  },
  setSitemapLayout(layout: 'drawn' | 'list') {
    this.sitemapLayout = layout
    store('grndwrk.sitemapLayout', layout)
  },
  /**
   * Zoom in steps of 10 %, from 30 to 150; a typed value is kept as typed
   * (20 to 200), and Fit rounds down to a whole step, so it never lands on 101 %.
   */
  zoomSitemap(to: 'in' | 'out' | 'fit' | number) {
    const tenths = Math.round(this.sitemapZoom * 1000) / 100
    let z: number
    if (to === 'in') z = Math.min(1.5, (Math.floor(tenths + 0.001) + 1) / 10)
    else if (to === 'out') z = Math.max(0.3, (Math.ceil(tenths - 0.001) - 1) / 10)
    else if (to === 'fit') {
      // The pane in view: in Features the screens' pane is hidden, and measured nothing.
      const features = this.sitemapShow === 'features'
      const pane = document.getElementById(features ? 'features-drawn' : 'sitemap-drawn')
      const d = features ? this.featureDrawing : this.sitemapDrawing
      const fit = pane ? Math.min(1, (pane.clientWidth - 16) / d.width, (pane.clientHeight - 16) / d.height) : 1
      z = Math.max(0.3, Math.floor(fit * 10) / 10)
    } else {
      if (!Number.isFinite(to)) return
      z = Math.min(2, Math.max(0.2, Math.round(to) / 100))
    }
    this.sitemapZoom = z
    store('grndwrk.sitemapZoom', z)
  },
  /**
   * Pinch on a trackpad, or Ctrl or Cmd with the scroll wheel: zoom smoothly
   * around the pointer, so what is under it stays under it.
   */
  pinchSitemap(e: WheelEvent, pane: HTMLElement) {
    const before = this.sitemapZoom
    const z = Math.min(1.5, Math.max(0.3, Math.round(before * Math.exp(-e.deltaY * 0.01) * 100) / 100))
    if (z === before) return
    const r = pane.getBoundingClientRect()
    const mx = e.clientX - r.left
    const my = e.clientY - r.top
    // The point under the pointer, in the drawing's own units (boxes and gaps scale with zoom).
    const px = (pane.scrollLeft + mx) / before
    const py = (pane.scrollTop + my) / before
    this.sitemapZoom = z
    store('grndwrk.sitemapZoom', z)
    queueMicrotask(() => requestAnimationFrame(() => {
      pane.scrollLeft = px * z - mx
      pane.scrollTop = py * z - my
    }))
  },
  /** Zoomed out, the text keeps its size and the boxes show less: the title and the picture only. */
  get sitemapCompact(): boolean {
    return this.sitemapZoom < 0.8
  },
  /** How many title lines fit in a zoomed-out box (14 px a line, 8 px padding), one to two. */
  get sitemapTitleLines(): number {
    return Math.max(1, Math.min(2, Math.floor((BOX.height * this.sitemapZoom - 8) / 14)))
  },
  selectScreen(id: string) {
    // A screen in another part than the one drawn: draw its part.
    const part = this.sitemapPart
    if (part && !this.sitemapScreens.some((s) => s.id === id)) {
      const of = screenPartIds(this.viewScreens).get(id)
      if (of !== undefined) this.setSitemapPart(of)
    }
    this.screenId = id
    this.screenReply = ''
    this.screenStatus = ''
    this.screenPersonaOpen = false
    this.screenPersona = ''
    store('grndwrk.screen', id)
    // In the Features view the screen opens in the panel there: only the Show menu changes the view.
    this.featureSide = 'screen'
  },
  /** Save what the person changed: purpose, who it is for, or what they do there. */
  async saveScreen(field: 'purpose' | 'audience' | 'tasks', value: string) {
    const s = this.screen
    if (!s) return
    const input =
      field === 'purpose' ? { purpose: value.trim() }
      : field === 'audience' ? { audience: value.split(',').map((x) => x.trim()).filter(Boolean) }
      : { tasks: value.split('\n').map((x) => x.replace(/^[-*]\s*/, '').trim()).filter(Boolean) }
    const before = field === 'purpose' ? s.purpose : field === 'audience' ? s.audience.join(', ') : s.tasks.join('\n')
    const after = field === 'purpose' ? input.purpose : field === 'audience' ? input.audience!.join(', ') : input.tasks!.join('\n')
    if (before === after) return
    try {
      this.putScreen(await updateScreen(s.id, input))
      this.flash('Saved')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Put a top screen, and the screens under it, in a part, or in none. */
  async saveScreenPart(value: string) {
    const s = this.screen
    const part = value.replace(/\s+/g, ' ').trim()
    if (!s || part === s.part) return
    try {
      this.putScreen(await updateScreen(s.id, { part }))
      this.flash(part ? `${s.title} is in ${part}` : `${s.title} is in no part`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async sendScreenReply(answer?: { q: Question; text: string }) {
    const s = this.screen
    const text = (answer ? answer.text : this.screenReply).trim()
    if (!s || !text || this.sending) return
    this.sending = true
    this.screenStatus = 'Saving...'
    try {
      const target = answer && this.replyQuestion(s.body, { entry: answer.q.entry, index: answer.q.index })
      if (answer && !target) return
      const saved = await updateScreen(s.id, { body: target ? appendAnswer(s.body, target, text, today()) : appendEntry(s.body, 'you', text, today()) })
      this.putScreen(saved)
      if (target) this.offerUndo(s.id, s.body, saved.body, target, 'thread')
      if (!answer) this.screenReply = ''
      this.screenStatus = ''
    } catch (err) {
      this.screenStatus = `Not saved: ${errorText(err)}`
    } finally {
      this.sending = false
    }
  },
  // Features across screens (n_hzef23): named things a person does, each touching one or more screens.
  async loadFeatures() {
    try {
      this.features = await fetchFeatures()
    } catch {
      // Offline: the next reconnect loads them.
    }
  },
  setSitemapShow(show: 'screens' | 'features') {
    this.sitemapShow = show
    store('grndwrk.sitemapShow', show)
    if (show === 'features') {
      // The feature's panel, not a screen clicked under one before; the first feature when none is open yet.
      this.featureSide = 'feature'
      if (!this.features.some((f) => f.id === this.featureId) && this.featureList.length) this.selectFeature(this.featureList[0].id)
    }
  },
  /** The features, by name, readable ones first. */
  get featureList(): Feature[] {
    return cached('featureList', () => [...this.features].sort((a, b) => Number(!!a.error) - Number(!!b.error) || a.name.localeCompare(b.name)))
  },
  /** The open feature, in the Features view only: there it takes the panel the open screen has otherwise. */
  get feature(): Feature | null {
    if (this.sitemapShow !== 'features') return null
    return this.features.find((f) => f.id === this.featureId) ?? null
  },
  /** The screens a feature touches that exist, in its order, in the variant in view and not hidden. */
  featureScreens(f: Feature): Screen[] {
    const hidden = this.hiddenScreens
    return f.screens.map((id) => this.screens.find((sc) => sc.id === id)).filter((sc): sc is Screen => !!sc && !hidden.has(sc.id))
  },
  /** Screens the feature names that are no longer in the sitemap: deleted, or renamed by id. */
  featureGone(f: Feature): number {
    return f.screens.filter((id) => !this.screens.some((sc) => sc.id === id)).length
  },
  /** Take those off the feature. */
  dropGoneScreens() {
    const f = this.feature
    if (f) void this.setFeatureScreens(f.screens.filter((id) => this.screens.some((sc) => sc.id === id)))
  },
  /** The features across screens that touch a screen, for its panel. */
  featuresTouching(id: string): Feature[] {
    return this.featureList.filter((f) => !f.error && f.screens.includes(id))
  },
  /** Where a feature stands, for its box, its row and its panel: thoughts, open questions, stories done of all, and what /readiness said. */
  featureStanding(f: Feature): { thoughts: number; open: number; questions: number; stories: number; storiesDone: number; verdict: string; checked: string } {
    // Not cached by id: a cached closure would keep the feature as it was before a rename.
    const thoughts = this.thoughtsOfFeature(f)
    const stories = this.featureStories(f)
    return {
      thoughts: thoughts.length,
      open: thoughts.filter((n) => progressOfNode(n) !== 'done').length,
      questions: openQuestions(f.body) + thoughts.reduce((k, n) => k + openQuestions(n.body), 0),
      stories: stories.length,
      storiesDone: stories.filter((st) => progressOfStory(st) === 'done').length,
      verdict: f.verdict ?? '',
      checked: f.checked ?? '',
    }
  },
  /** One line on where a feature stands, for the list. */
  featureStandingLine(f: Feature): string {
    const s = this.featureStanding(f)
    const parts = [
      s.thoughts ? `${s.thoughts} ${s.thoughts === 1 ? 'thought' : 'thoughts'}${s.open < s.thoughts ? `, ${s.open} open` : ''}` : 'No thoughts yet',
      s.stories ? `${s.storiesDone} of ${s.stories} ${s.stories === 1 ? 'story' : 'stories'} done` : '',
      s.questions ? `${s.questions} ${s.questions === 1 ? 'question' : 'questions'}` : '',
    ]
    return parts.filter(Boolean).join(' · ')
  },
  /** What /readiness said of a feature, in words: Ready to build, Ready to prototype, Not ready, or Not checked yet. */
  featureVerdictLabel(f: Feature): string {
    const v = (f.verdict ?? '').toLowerCase()
    return v === 'ready to build' ? 'Ready to build' : v === 'ready to prototype' ? 'Ready to prototype' : v === 'not ready' ? 'Not ready' : 'Not checked yet'
  },
  featureVerdictClass(f: Feature): string {
    const v = (f.verdict ?? '').toLowerCase()
    return v === 'ready to build' ? 'text-emerald-300' : v === 'ready to prototype' ? 'text-amber-300' : v === 'not ready' ? 'text-rose-300' : 'text-fog/45'
  },
  /** The prompt for /readiness on one feature: what is left before it can be built. */
  featureReadinessPrompt(f: Feature): string {
    return `/readiness ${f.name}`
  },
  copyFeatureReadiness() {
    const f = this.feature
    if (f) void this.copyText(this.featureReadinessPrompt(f))
  },
  /** Work on the open feature in the map: its thoughts across every screen it touches; new ones get it. */
  workOnFeature(id?: string) {
    const f = this.features.find((x) => x.id === (id ?? this.feature?.id))
    if (!f) return
    this.setScope(f.id)
    this.setView('map')
  },
  /** The thoughts that name the feature in `feature:` (case aside), on any screen. Comments and principles too, as the screen's sections count them. */
  thoughtsOfFeature(f: Feature): GNode[] {
    const name = f.name.trim().toLowerCase()
    return Object.values(this.nodes).filter((n) => typeof n.extra?.feature === 'string' && n.extra.feature.trim().toLowerCase() === name && !isPrinciple(n))
  },
  /** The stories of the screens it touches, each once. */
  featureStories(f: Feature): Story[] {
    const seen = new Set<string>()
    return this.featureScreens(f).flatMap((sc) => this.storiesOf(sc)).filter((st) => !seen.has(st.id) && !!seen.add(st.id))
  },
  /** Features as the sitemap draws screens: each feature a box on top, the screens it touches under it. */
  get featureDrawing() {
    return cached('featureDrawing', () => {
      const box = this.box
      const pseudo: Screen[] = []
      for (const f of this.featureList) {
        pseudo.push({ id: f.id, parent: '', title: f.name } as Screen)
        // The layout orders siblings by title: numbered here, so the screens stay in the order a person meets them.
        this.featureScreens(f).forEach((sc, i) => {
          pseudo.push({ id: `${f.id}>${sc.id}`, parent: f.id, title: String(i).padStart(4, '0') } as Screen)
        })
      }
      const layout = layoutSitemap(pseudo, box)
      const pad = 24
      const at = new Map(layout.boxes.map((b) => [b.id, { x: b.x + pad, y: b.y + pad }]))
      const { width: w, height: h } = box
      const svg = layout.edges
        .map((e) => {
          const a = at.get(e.from)!
          const b = at.get(e.to)!
          const mid = a.y + h + box.gapY / 2
          return `<path d="M${a.x + w / 2},${a.y + h} V${mid} H${b.x + w / 2} V${b.y}" fill="none" class="sitemap-tree" stroke-width="1.5" vector-effect="non-scaling-stroke" />`
        })
        .join('')
      return {
        boxes: layout.boxes.map((b: { id: string; x: number; y: number; depth: number }) => {
          const [fid, sid] = b.id.split('>')
          return { ...b, x: b.x + pad, y: b.y + pad, feature: sid ? null : (this.features.find((f: Feature) => f.id === fid) ?? null), screen: sid ? (this.screens.find((sc: Screen) => sc.id === sid) ?? null) : null, of: fid }
        }),
        svg,
        width: layout.width + pad * 2,
        height: layout.height + pad * 2,
      }
    })
  },
  selectFeature(id: string) {
    this.featureSide = 'feature'
    this.confirmDeleteFeature = false
    this.editingFeatureNotes = false
    this.featureId = id
    this.featureReply = ''
    this.featureStatus = ''
    store('grndwrk.feature', id)
  },
  /** A screen opened from the Features view: in the panel there, the view stays as it is. */
  openFeatureScreen(id: string) {
    this.selectScreen(id)
  },
  /** In the Features view, what the panel shows: the open feature, or a screen clicked under one. */
  featureSide: 'feature' as 'feature' | 'screen',
  get sitemapPanel(): 'screen' | 'feature' | '' {
    if (this.sitemapShow === 'screens') return this.screen ? 'screen' : ''
    if (this.featureSide === 'screen' && this.screen) return 'screen'
    return this.feature ? 'feature' : ''
  },
  featureBoxClass(id: string): string {
    return this.sitemapPanel === 'feature' && this.featureId === id ? 'border-accent ring-2 ring-accent/40' : 'border-line hover:border-tint/30'
  },
  featureScreenBoxClass(id: string): string {
    return this.sitemapPanel === 'screen' && this.screenId === id ? 'border-accent ring-2 ring-accent/40' : 'border-line hover:border-tint/30'
  },
  async addCrossFeature() {
    const name = this.newFeatureName.trim()
    if (!name) return
    try {
      const f = await createFeature(name)
      this.putFeature(f)
      this.newFeatureName = ''
      this.selectFeature(f.id)
    } catch (err) {
      this.flash(`Not added: ${errorText(err)}`)
    }
  },
  /**
   * A feature's new name, carried everywhere the old one is written: every
   * thought that names it, on any screen or none, and every screen that lists it.
   */
  async carryFeatureName(from: string, to: string) {
    const same = (a: string) => a.trim().toLowerCase() === from.trim().toLowerCase()
    for (const sc of this.screens) {
      if (!sc.features.some(same)) continue
      const features = sc.features.map((x) => (same(x) ? to : x))
      this.putScreen(await updateScreen(sc.id, { features: features.filter((x, i) => features.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i) }))
    }
    for (const n of Object.values(this.nodes)) if (same(featureOf(n))) this.upsert(await updateNode(n.id, { feature: to }))
  },
  /** Rename, or a new purpose. A new name is carried to the thoughts and screens that name the old one. */
  async saveCrossFeature(field: 'name' | 'purpose', value: string) {
    const f = this.feature
    if (!f || value.trim() === f[field]) return
    this.featureStatus = 'Saving...'
    try {
      const old = f.name
      const saved = await updateFeature(f.id, { [field]: value })
      this.putFeature(saved)
      if (field === 'name' && saved.name !== old) await this.carryFeatureName(old, saved.name)
      this.featureStatus = ''
    } catch (err) {
      this.featureStatus = `Not saved: ${errorText(err)}`
    }
  },
  async setFeatureScreens(screens: string[]) {
    const f = this.feature
    if (!f) return
    try {
      this.putFeature(await updateFeature(f.id, { screens }))
      this.featureStatus = ''
    } catch (err) {
      this.featureStatus = `Not saved: ${errorText(err)}`
    }
  },
  addFeatureScreen(id: string) {
    const f = this.feature
    if (f && id && !f.screens.includes(id)) void this.setFeatureScreens([...f.screens, id])
  },
  /** The Add a screen menu: added, then the menu back on its prompt. */
  addFeatureScreenFrom(e: Event) {
    const select = e.target as HTMLSelectElement
    this.addFeatureScreen(select.value)
    select.value = ''
  },
  featureScreenNames(f: Feature): string {
    return this.featureScreens(f).map((sc) => sc.title).join(' · ') || 'No screens yet'
  },
  /** Move a screen earlier in the feature: the order a person meets them. */
  moveFeatureScreen(id: string) {
    const f = this.feature
    const i = f ? f.screens.indexOf(id) : -1
    if (!f || i <= 0) return
    const screens = [...f.screens]
    ;[screens[i - 1], screens[i]] = [screens[i], screens[i - 1]]
    void this.setFeatureScreens(screens)
  },
  removeFeatureScreen(id: string) {
    const f = this.feature
    if (f) void this.setFeatureScreens(f.screens.filter((x) => x !== id))
  },
  /** Screens that can be added to the open feature: those it does not touch yet, as the sitemap orders them. */
  get featureScreenChoices(): Screen[] {
    const f = this.feature
    return f ? this.sitemapRows.map((r) => r.screen).filter((sc) => !sc.error && !f.screens.includes(sc.id)) : []
  },
  get featureThread(): Entry[] {
    return this.feature ? splitBody(this.feature.body).entries : []
  },
  get featureNotesHtml(): string {
    const notes = this.feature ? splitBody(this.feature.body).notes.trim() : ''
    return notes ? linkIds(md(notes)) : ''
  },
  async sendFeatureReply(answer?: { q: Question; text: string }) {
    const f = this.feature
    const text = (answer ? answer.text : this.featureReply).trim()
    if (!f || !text || this.sending) return
    this.sending = true
    this.featureStatus = 'Saving...'
    try {
      const target = answer && this.replyQuestion(f.body, { entry: answer.q.entry, index: answer.q.index })
      if (answer && !target) return
      const saved = await updateFeature(f.id, { body: target ? appendAnswer(f.body, target, text, today()) : appendEntry(f.body, 'you', text, today()) })
      this.putFeature(saved)
      if (target) this.offerUndo(f.id, f.body, saved.body, target, 'thread')
      if (!answer) this.featureReply = ''
      this.featureStatus = ''
    } catch (err) {
      this.featureStatus = `Not saved: ${errorText(err)}`
    } finally {
      this.sending = false
    }
  },
  async answerFeatureQuestion(q: Question, text: string) {
    await this.sendFeatureReply({ q, text })
  },
  /** Delete the open feature, after asking once. Its thoughts keep their feature words; the screens are untouched. */
  confirmDeleteFeature: false,
  async removeFeature() {
    const f = this.feature
    if (!f) return
    if (!this.confirmDeleteFeature) {
      this.confirmDeleteFeature = true
      return
    }
    this.confirmDeleteFeature = false
    try {
      await deleteFeature(f.id)
      this.features = this.features.filter((x) => x.id !== f.id)
      if (this.scope === f.id) this.setScope(null)
      const next = this.featureList[0]
      if (next) this.selectFeature(next.id)
      else this.featureId = null
      this.flash(`Deleted ${f.name}. Its thoughts keep the words in their Feature field.`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** The open feature's notes, edited in place. */
  editingFeatureNotes: false,
  get featureNotesText(): string {
    return this.feature ? splitBody(this.feature.body).notes.trim() : ''
  },
  /** A click in the notes: an id or a link goes there, anywhere else starts editing. */
  clickFeatureNotes(e: MouseEvent) {
    const t = e.target as HTMLElement | null
    if (t?.closest('a, [data-node]')) return this.openIdLink(e)
    this.editingFeatureNotes = true
    focusWhenVisible('feature-notes-text')
  },
  async saveFeatureNotes(text: string) {
    const f = this.feature
    this.editingFeatureNotes = false
    if (!f || text.trim() === splitBody(f.body).notes.trim()) return
    this.featureStatus = 'Saving...'
    try {
      this.putFeature(await updateFeature(f.id, { body: replaceNotes(f.body, text.trim()) }))
      this.featureStatus = ''
    } catch (err) {
      this.featureStatus = `Not saved: ${errorText(err)}`
    }
  },
  putFeature(f: Feature) {
    const i = this.features.findIndex((x) => x.id === f.id)
    if (i >= 0) this.features[i] = f
    else this.features.push(f)
  },
  putScreen(screen: Screen) {
    const i = this.screens.findIndex((s) => s.id === screen.id)
    if (i >= 0) this.screens[i] = screen
    else this.screens.push(screen)
  },
  // Personas: the people the product is for, one file each. Screens name them in `for:`.
  personas: [] as Persona[],
  personaId: readStored<string | null>('grndwrk.persona', null),
  personaReply: '',
  personaStatus: '',
  newPersona: '',
  /** The persona whose Delete was pressed once; a second press deletes it. */
  deletingPersona: '',
  /** The overview /personas writes: what the matrices cannot say. Null until it has run. */
  personaOverview: null as string | null,
  /** What the Personas view shows: the overview (matrices), the segments, or a persona. */
  personaPane: readStored<'overview' | 'segments' | 'persona'>('grndwrk.personaPane', 'overview'),
  segments: [] as Segment[],
  async loadPersonas() {
    try {
      const [personas, segments, overview] = await Promise.all([fetchPersonas(), fetchSegments(), fetchOutput('personas.md')])
      this.personas = personas
      this.segments = segments
      this.personaOverview = overview
    } catch {
      // Offline: the next reconnect loads them.
    }
  },
  /** Primary first, then secondary, occasional and the rest; by name within a tier. */
  get personaList(): Persona[] {
    // A future tier ("primary (future)") comes after the tier as it is today.
    const rank = (p: Persona) => {
      const i = PERSONA_TIERS.findIndex((t) => p.tier.toLowerCase().startsWith(t))
      return (i === -1 ? PERSONA_TIERS.length : i) + (/future/i.test(p.tier) ? 0.5 : 0)
    }
    return [...this.personas].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  },
  get personaOverviewHtml(): string {
    return this.personaOverview ? linkIds(md(stripFrontmatter(this.personaOverview))) : ''
  },
  /** The tiers to pick from, with the persona's own when it is another, like "primary (future)". */
  tierOptions(p: Persona): { value: string; label: string }[] {
    const tiers: string[] = ['', ...PERSONA_TIERS]
    if (!tiers.includes(p.tier)) tiers.push(p.tier)
    return tiers.map((t) => ({ value: t, label: t ? t[0].toUpperCase() + t.slice(1) : 'No tier' }))
  },
  isGuess(p: Persona | null): boolean {
    return !!p && isGuess(p)
  },
  showPersonaPane(pane: 'overview' | 'segments' | 'persona') {
    this.personaPane = pane
    this.deletingPersona = ''
    this.deletingSegment = ''
    store('grndwrk.personaPane', pane)
  },
  // The overview: personas against segments, themes or the product's areas, filtered by size and customer type.
  overviewTab: readStored<'segments' | 'themes' | 'areas'>('grndwrk.overviewTab', 'segments'),
  sizeBand: readStored<string>('grndwrk.sizeBand', ''),
  segmentType: readStored<string>('grndwrk.segmentType', ''),
  setOverview(field: 'overviewTab' | 'sizeBand' | 'segmentType', value: string) {
    ;(this as Record<string, unknown>)[field] = value
    store(`grndwrk.${field}`, value)
  },
  sizeBands: SIZE_BANDS.map(([label]) => label),
  segmentTypes: SEGMENT_TYPES,
  segmentHow: SEGMENT_HOW,
  employers: PERSONA_EMPLOYERS,
  devices: PERSONA_DEVICES,
  choices: PERSONA_CHOICES,
  sizeLabel,
  /** How common a persona is in a segment, in words. */
  howLabel(how: string): string {
    return ({ most: 'Most common', common: 'Common', present: 'Present', none: 'Not here' } as Record<string, string>)[how] ?? how
  },
  /** A field's value as a label: "Service provider", "On incident". */
  valueLabel(value: string): string {
    return value ? (value[0].toUpperCase() + value.slice(1)).replace(/^Fm\b/, 'FM') : ''
  },
  /** Every readable segment, smallest customers first; one of unknown size last. */
  get sortedSegments(): Segment[] {
    const size = (s: Segment) => s.size_min || s.size_max || Infinity
    return this.segments.filter((s) => !s.error).sort((a, b) => size(a) - size(b) || a.name.localeCompare(b.name))
  },
  /** The segments in view, by the size and type filters. */
  get viewSegments(): Segment[] {
    return this.sortedSegments.filter((s) => (!this.sizeBand || inBand(s, this.sizeBand)) && (!this.segmentType || s.type === this.segmentType))
  },
  /** The personas in view: with the size or type filter on, those present in a segment in view. */
  get viewPersonas(): Persona[] {
    const ids = new Set(this.viewSegments.map((s) => s.id))
    const filtered = !!(this.sizeBand || this.segmentType)
    return this.personaList.filter((p) => !p.error && (!filtered || Object.entries(p.segments).some(([id, v]) => ids.has(id) && v.how !== 'none')))
  },
  /** Every theme any persona has, the most asked about first. */
  get allThemes(): string[] {
    const counts = new Map<string, number>()
    const only = new Set(this.viewSegments.map((s) => s.id))
    for (const p of this.viewPersonas) for (const [t, n] of themeCounts(p, this.segments, this.sizeBand || this.segmentType ? only : null)) counts.set(t, (counts.get(t) ?? 0) + n + 0.001)
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t)
  },
  /** How often a persona asked about a theme, in the segments in view. */
  themeCount(p: Persona, theme: string): number | null {
    const only = this.sizeBand || this.segmentType ? new Set(this.viewSegments.map((s) => s.id)) : null
    const n = themeCounts(p, this.segments, only).get(theme)
    return n === undefined ? null : n
  },
  /** Every area of the product any persona lives in or visits. */
  get allAreas(): string[] {
    const seen: string[] = []
    for (const p of this.viewPersonas) for (const a of [...p.lives_in, ...p.visits]) if (!seen.some((x) => x.toLowerCase() === a.toLowerCase())) seen.push(a)
    return seen
  },
  areaMark(p: Persona, area: string): string {
    const has = (xs: string[]) => xs.some((x) => x.toLowerCase() === area.toLowerCase())
    return has(p.lives_in) ? '●' : has(p.visits) ? '○' : ''
  },
  /** A persona's evidence, each line with its segment's name. */
  evidenceOf(p: Persona): (Evidence & { segmentName: string })[] {
    return readEvidence(p.evidence, this.segments).map((e) => ({ ...e, segmentName: this.segments.find((s) => s.id === e.segment)?.name ?? '' }))
  },
  /** Names on screens that are no persona yet: to make personas, merge into one, or take off, all at once. */
  get looseNames(): { name: string; screens: Screen[] }[] {
    return looseNames(this.screens.filter((s) => !s.error), this.personas)
  },
  async settle(name: string, to: string) {
    if (!to) return
    try {
      const { persona } = await settleName(name, to)
      await Promise.all([this.loadScreens(), this.loadPersonas()])
      this.flash(to === 'remove' ? `Took ${name} off its screens` : to === 'new' ? `${name} is a persona now` : `Merged into ${persona?.name ?? 'the persona'}`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  // Segments: kinds of customers, edited in place in the Personas view.
  newSegment: '',
  deletingSegment: '',
  async addSegment() {
    const name = this.newSegment.trim()
    if (!name) return
    try {
      this.segments.push(await createSegment(name))
      this.newSegment = ''
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async editSegment(id: string, input: SegmentInput) {
    const before = this.segments.find((s) => s.id === id)
    if (!before) return
    const changed = Object.entries(input).some(([k, v]) => JSON.stringify(v) !== JSON.stringify((before as unknown as Record<string, unknown>)[k]))
    if (!changed) return
    try {
      const next = await saveSegment(id, input)
      this.segments = this.segments.map((s) => (s.id === id ? next : s))
      this.flash('Saved')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async removeSegment(id: string) {
    if (this.deletingSegment !== id) {
      this.deletingSegment = id
      return
    }
    try {
      await deleteSegment(id)
      this.segments = this.segments.filter((s) => s.id !== id)
      this.deletingSegment = ''
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Words separated by commas, as a list. */
  words(text: string): string[] {
    return text.split(',').map((x) => x.trim()).filter(Boolean)
  },
  /** A number typed with spaces or a plus, like "10 000+"; 0 when empty. */
  sizeNumber(text: string): number {
    const n = Number(text.replace(/[\s+_]/g, ''))
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
  },
  get persona(): Persona | null {
    return this.personas.find((p) => p.id === this.personaId) ?? this.personaList[0] ?? null
  },
  selectPersona(id: string) {
    this.personaPane = 'persona'
    store('grndwrk.personaPane', 'persona')
    this.personaEditing = ''
    this.personaId = id
    this.personaReply = ''
    this.personaStatus = ''
    this.deletingPersona = ''
    store('grndwrk.persona', id)
  },
  openPersona(id: string) {
    this.selectPersona(id)
    this.setView('personas')
  },
  /** The persona a name in a screen's `for:` stands for, if any. */
  personaFor(name: string): Persona | null {
    return personaNamed(name, this.personas)
  },
  /** The screens in view meant for a persona. */
  screensFor(p: Persona): Screen[] {
    return screensForPersona(p, this.viewScreens)
  },
  /** Personas a screen does not name yet, to add to its `for:` with one click. */
  personasToAdd(screen: Screen | null): Persona[] {
    return screen ? this.personaList.filter((p) => !p.error && !screen.audience.some((a) => personaNamed(a, [p]))) : []
  },
  personaSections: SECTIONS,
  /** The section being edited as Markdown; the others read as formatted text. */
  personaEditing: '',
  editSection(key: string) {
    if (!this.persona?.error) this.personaEditing = key
  },
  /** A section's Markdown as safe HTML: bold labels, lists, links. */
  sectionHtml(text: string): string {
    return linkIds(md(text))
  },
  /** Grow a text field to fit what it holds, so a long section reads whole. */
  fitField(el: HTMLTextAreaElement) {
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  },
  get personaThread(): Entry[] {
    return this.persona ? splitBody(this.persona.body).entries : []
  },
  /** Notes beyond the three sections, read only here. */
  get personaNotesHtml(): string {
    const rest = this.persona ? readSections(splitBody(this.persona.body).notes).rest : ''
    return rest ? linkIds(md(rest)) : ''
  },
  putPersona(p: Persona) {
    const i = this.personas.findIndex((x) => x.id === p.id)
    if (i >= 0) this.personas[i] = p
    else this.personas.push(p)
  },
  /** Save a field the person changed. It becomes theirs: /personas never rewrites it. */
  async savePersona(field: Exclude<keyof PersonaInput, PersonaList | 'segments' | 'confirmed' | 'body'>, value: string) {
    const p = this.persona
    if (!p || value.trim() === String(p[field] ?? '').trim()) return
    if (field === 'name' && !value.trim()) return this.flash('A persona needs a name')
    await this.patchPersona({ [field]: value })
    if (field === 'name') void this.loadScreens()
  },
  async patchPersona(input: PersonaInput) {
    const p = this.persona
    if (!p) return
    try {
      this.putPersona(await updatePersona(p.id, input))
      this.flash('Saved')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Add or take off one value of a list field: employed by, device. */
  togglePersona(field: PersonaList, value: string) {
    const p = this.persona
    if (!p) return
    const has = p[field].some((x) => x.toLowerCase() === value.toLowerCase())
    void this.patchPersona({ [field]: has ? p[field].filter((x) => x.toLowerCase() !== value.toLowerCase()) : [...p[field], value] })
  },
  /** Save a list field typed as words separated by commas: lives in, visits, themes. */
  savePersonaList(field: PersonaList, text: string) {
    const p = this.persona
    if (!p) return
    const next = this.words(text)
    if (next.join('\n') !== p[field].join('\n')) void this.patchPersona({ [field]: next })
  },
  /** How common the persona is in a segment, and who wears the hat there. */
  savePersonaSegment(segment: string, how: string | null, titles: string | null) {
    const p = this.persona
    if (!p) return
    const was = p.segments[segment] ?? { how: '', titles: [] }
    const next = { how: how ?? was.how, titles: titles === null ? was.titles : this.words(titles) }
    if (next.how === was.how && next.titles.join('\n') === was.titles.join('\n')) return
    void this.patchPersona({ segments: { ...p.segments, [segment]: next } })
  },
  /** The person says the guess is right, or takes that back. */
  async confirmPersona(confirmed: boolean) {
    const p = this.persona
    if (!p) return
    try {
      this.putPersona(await updatePersona(p.id, { confirmed }))
      this.flash(confirmed ? 'Confirmed' : 'Back to a guess')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async addPersona() {
    const name = this.newPersona.trim()
    if (!name) return
    try {
      const p = await createPersona({ name })
      this.putPersona(p)
      this.newPersona = ''
      this.selectPersona(p.id)
      focusWhenVisible('persona-summary')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async removePersona(id: string) {
    if (this.deletingPersona !== id) {
      this.deletingPersona = id
      return
    }
    try {
      const name = this.personas.find((p) => p.id === id)?.name
      await deletePersona(id)
      // Screens link only to personas: the name comes off them too.
      if (name) await settleName(name, 'remove')
      this.personas = this.personas.filter((p) => p.id !== id)
      this.deletingPersona = ''
      void this.loadScreens()
      this.flash('Deleted, and taken off its screens.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Put a persona in the open screen's `for:`, or take it off. */
  async addPersonaToScreen(p: Persona) {
    const s = this.screen
    if (!s) return
    await this.saveScreen('audience', [...s.audience, p.name].join(', '))
  },
  /** A new persona named from the open screen's "Who it is for", put on that screen. */
  screenPersonaOpen: false,
  screenPersona: '',
  async addPersonaFromScreen() {
    const name = this.screenPersona.trim()
    if (!name || this.sending) return
    this.sending = true
    try {
      // A name that is a persona already is linked, not made twice.
      let p = this.personaFor(name)
      const made = !p
      if (!p) {
        p = await createPersona({ name })
        this.putPersona(p)
      }
      this.screenPersona = ''
      this.screenPersonaOpen = false
      if (!this.screen?.audience.some((a) => personaNamed(a, [p]))) await this.addPersonaToScreen(p)
      this.flash(made ? `${p.name} is a persona now, for this screen` : `For ${p.name} too`)
    } catch (err) {
      this.flash(errorText(err))
    } finally {
      this.sending = false
    }
  },
  async removeFromScreen(name: string) {
    const s = this.screen
    if (!s) return
    await this.saveScreen('audience', s.audience.filter((a) => a !== name).join(', '))
  },
  async answerPersonaQuestion(q: Question, text: string) {
    const p = this.persona
    const before = p?.body ?? ''
    await this.sendPersonaReply({ q, text })
    if (p) this.answeredWaiting('persona', p.id, before, q)
  },
  async sendPersonaReply(answer?: { q: Question; text: string }) {
    const p = this.persona
    const text = (answer ? answer.text : this.personaReply).trim()
    if (!p || !text || this.sending) return
    this.sending = true
    this.personaStatus = 'Saving...'
    try {
      const target = answer && this.replyQuestion(p.body, { entry: answer.q.entry, index: answer.q.index })
      if (answer && !target) return
      const saved = await updatePersona(p.id, { body: target ? appendAnswer(p.body, target, text, today()) : appendEntry(p.body, 'you', text, today()) })
      this.putPersona(saved)
      if (target) this.offerUndo(p.id, p.body, saved.body, target, 'thread')
      if (!answer) this.personaReply = ''
      this.personaStatus = ''
    } catch (err) {
      this.personaStatus = `Not saved: ${errorText(err)}`
    } finally {
      this.sending = false
    }
  },
  // Status: everything a good project has, done or not.
  get projectStatus(): ProjectStatus {
    // Read by several parts of Status per render: worked out once until what it reads changes.
    return cached('projectStatus', () => buildStatus({
      foundations: this.readiness?.foundations ?? [],
      screens: this.screens.filter((s) => !this.hiddenIds.has(s.id)),
      stories: this.stories,
      purpose: String(this.project.purpose ?? '').trim(),
      blocking: this.blockingCount,
      questions: this.questionIds.length,
      otherGaps: this.openGaps.length - this.blockingCount,
    }))
  },
  /** The status row whose details are open. */
  statusRow: null as string | null,
  /** The kind of work left whose items are shown (decide, build, setup). */
  statusKind: null as string | null,
  /** Whether the full list, done or not, is shown under What's left. */
  statusAll: false,
  /** What each kind of work left asks of the person, in words. */
  statusKinds: {
    decide: { name: 'Decide', what: 'Questions your agent asked and gaps /readiness found. You answer them, in a line or by picking an option. No code.', action: 'Answer them' },
    build: { name: 'Build or confirm', what: 'Screens whose stories are not marked done. Many are probably built already and just not checked against the code; the rest need building. Let your agent check them first, then build what is missing.', action: 'Copy prompt' },
    setup: { name: 'Set up the project', what: 'What a well-run project has: a README, code standards, design tokens, tools for your agent. Your agent can add each one: copy its prompt into your agent in the product.', action: '' },
  } as Record<string, { name: string; what: string; action: string }>,
  /** The kind's main action: answer in the Inbox, or copy the check-the-stories instruction. */
  statusKindAction(kind: { key: string; rows: StatusRow[] }) {
    if (kind.key === 'decide') return this.inbox.length ? this.enterFocus() : this.showGaps()
    if (kind.key === 'build') {
      const lines = kind.rows.map((r) => `- ${r.title} (${r.open?.id ?? ''})${r.openStories?.length ? `: ${r.openStories.join(', ')}` : ''}`)
      return this.showPrompt(
        'Check these screens against the code',
        [
          'Check these screens and their stories in .grndwrk/stories/ against the code.',
          'For each story, go through its acceptance criteria: tick each one the code meets (- [x]) and leave the rest open (- [ ]); turn a plain - criterion into a checkbox. Set status: done when all are met, partial when some are, and fill applies_to with the routes or files.',
          'Do not build anything yet. End with a short list of what is left to build, screen by screen, so I can pick what to do first.',
          '',
          ...lines,
        ].join('\n'),
      )
    }
  },
  /** The row's own action: answer in Focus, open the screen, or write the purpose. */
  openStatusRow(row: StatusRow) {
    if (row.open?.kind === 'focus') return this.inbox.length ? this.enterFocus() : this.showGaps()
    if (row.open?.kind === 'screen' && row.open.id) {
      this.selectScreen(row.open.id)
      return this.setView('sitemap')
    }
    if (row.open?.kind === 'purpose') {
      this.statusRow = row.key
      focusWhenVisible('status-purpose')
    }
  },
  async copyDraft(name: string) {
    try {
      const text = await fetchDraft(name)
      if (text) await this.copyText(text)
      else this.flash(`No draft ${name} in .grndwrk/outputs/drafts/`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Open a story under Deliverables. */
  openStory(id: string) {
    this.setDeliverablesTab('stories')
    this.openStoryId = id
    this.setView('deliverables')
  },
  get surveyHtml(): string {
    return linkIds(md(stripFrontmatter(this.survey ?? '')))
  },
  /** How many findings the survey lists under "What I found". */
  get surveyFindings(): number {
    const m = /^#{1,3}\s+What I found\s*\n([\s\S]*?)(?=^#{1,3}\s|(?![\s\S]))/im.exec(this.survey ?? '')
    return m ? m[1].split('\n').filter((l) => /^\s*(?:[-*]|\d+\.)\s+/.test(l)).length : 0
  },
  get deliverableTabs(): [string, string][] {
    const tabs: [string, string][] = [['brief', 'Brief'], ['stories', 'Stories'], ...(this.releases.length ? [['releases', 'Releases'] as [string, string]] : []), ['starter', 'CLAUDE.md to start with']]
    return this.survey ? [['survey', 'State of the project'], ...tabs] : tabs
  },
  /** A node id clicked inside a rendered document opens that thought. */
  openIdLink(e: MouseEvent) {
    const id = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-node]')?.dataset.node
    if (!id) return
    e.preventDefault()
    if (this.nodes[id]) this.goToNode(id)
    else this.flash(`${id} is not in the map`)
  },
  setDeliverablesTab(tab: 'survey' | 'brief' | 'stories' | 'releases' | 'starter') {
    this.deliverablesTab = tab
    store('grndwrk.deliverablesTab', tab)
  },
  async copyStarter() {
    if (!this.starter) return
    try {
      await navigator.clipboard.writeText(this.starter)
      this.copied = true
      setTimeout(() => (this.copied = false), 2000)
    } catch {
      this.flash('The browser did not allow copying. Open .grndwrk/outputs/CLAUDE.starter.md instead.')
    }
  },
  /** The gap a thought answers, if it was written as an answer. The gap may be closed by now. */
  answeredGap(node: GNode | null): { id: string; title: string; open: boolean } | null {
    const id = node?.extra?.answers
    if (typeof id !== 'string') return null
    const gap = this.readiness?.gaps.find((g) => g.id === id)
    if (gap) return { id, title: gap.title, open: true }
    const fromNotes = /^Answer to the gap "([^"]+)"/m.exec(node?.body ?? '')?.[1]
    return { id, title: fromNotes ?? id, open: false }
  },
  /** Where a thought came from, in words, when /survey wrote it. */
  sourceLabel(node: GNode | null): string {
    const source = node?.extra?.source
    if (source === 'code') return 'Seen in code'
    if (source === 'docs') return 'From the docs'
    if (source === 'commit') return 'From a commit'
    if (source === 'inferred') return 'A guess. Check the thread.'
    if (source === 'app') {
      const from = typeof node?.extra?.from === 'string' ? node.extra.from : ''
      return from ? `Commented in the running product by ${from}, through the relay` : 'Commented in the running product'
    }
    return ''
  },
  seenIn(node: GNode | null): string[] {
    const v = node?.extra?.seen_in
    return Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? [v] : []
  },
  /** Guesses from /survey that nobody has confirmed yet. */
  get guessCount(): number {
    return Object.values(this.nodes).filter((n) => n.extra?.source === 'inferred' && n.status !== 'settled').length
  },
  /**
   * A prompt for the agent, copied at once (people often read the task in the agent
   * anyway); the message says so with Show, which opens it in full to read or change
   * and copy again.
   */
  prompt: null as { title: string; text: string } | null,
  copiedPrompt: null as { title: string; text: string; note: string } | null,
  async showPrompt(title: string, text: string) {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      const note = `Copied: ${title.length > 50 ? title.slice(0, 47) + '...' : title}`
      this.copiedPrompt = { title, text, note }
      this.flash(note)
    } catch {
      // No clipboard (a page not in focus, or refused): show it to copy by hand.
      this.openPrompt(title, text)
    }
  },
  /** The prompt in full, to read or change before copying it. */
  openPrompt(title: string, text: string) {
    this.prompt = { title, text }
    focusWhenVisible('prompt-text')
  },
  /** Show in the Copied message: the prompt just copied, in full. */
  showCopied() {
    if (this.copiedPrompt) this.openPrompt(this.copiedPrompt.title, this.copiedPrompt.text)
    this.note = ''
  },
  /** How many focus items have a prompt to copy. */
  focusPromptCount(): number {
    return this.focusItems.filter((f) => f.prompt).length
  },
  /** Copy all in the Focus box: every item's prompt, in order, as one. */
  copyAllFocus() {
    const items = this.focusItems.filter((f) => f.prompt)
    if (!items.length) return
    const text = items.map((f, i) => `${i + 1}. ${f.title}\n\n${f.prompt}`).join('\n\n---\n\n')
    return this.showPrompt(`${items.length} focus items`, `Work through these, in this order. Tell me before you move on to the next one.\n\n${text}`)
  },
  async copyPrompt() {
    if (!this.prompt) return
    await this.copyText(this.prompt.text)
    this.prompt = null
  },
  async copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      this.flash(text.length > 60 ? 'Copied' : `Copied ${text}`)
    } catch {
      this.flash(text)
    }
  },
  /** What the status words mean, shown when hovering them. */
  meaning: {
    missing: 'Missing: nothing in the map covers this yet.',
    thin: 'Thin: something is there, but not enough for a build to rely on. The text beside it says what is lacking.',
    enough: 'Enough: the map covers this well enough to build on, for this kind of project.',
    found: 'Found: in place in the project.',
    partly: 'Partly: started, but not used consistently or not complete. The note says what is lacking.',
    blocking: 'Blocking: stops a real build until it is decided.',
    important: 'Important: building without it will cost rework later.',
    nice: 'Nice: worth having, but nothing breaks without it.',
  } as Record<string, string>,
  /** Hover text for a topic's count in the list. */
  topicCountHint(total: number, missing: number): string {
    const parts = [`${total} ${total === 1 ? 'thought' : 'thoughts'} in this topic.`]
    if (total <= 2) parts.push('Thin: topics with two thoughts or fewer are marked thin. Add more, or merge it into another topic.')
    if (missing) parts.push(`${missing} missing: gaps from /readiness that sit in this topic.`)
    return parts.join(' ')
  },
  /**
   * The design scorecard, one group per platform when a repo holds more than
   * one app ("All" holds the checks across them), or a single group.
   * "5 of 9 in place": found counts as one, partly as half.
   */
  get designGroups(): { platform: string; checks: DesignCheck[]; score: string; percent: number }[] {
    const all = this.readiness?.design ?? []
    const names = [...new Set(all.map((c) => c.platform ?? ''))]
    return names.map((platform) => {
      const checks = all.filter((c) => (c.platform ?? '') === platform)
      const found = checks.filter((c) => c.status === 'found').length
      const partly = checks.filter((c) => c.status === 'partly').length
      const points = found + partly / 2
      return {
        platform: platform.toLowerCase() === 'all' ? 'Across platforms' : platform,
        checks,
        score: checks.length === 1 ? checks[0].status : `${found} of ${checks.length} in place` + (partly ? `, ${partly} partly` : ''),
        percent: checks.length ? Math.round((points / checks.length) * 100) : 0,
      }
    })
  },
  get areas(): Area[] {
    return parseAreas(this.readiness?.report?.body ?? '')
  },
  get openGaps(): Gap[] {
    return cached('openGaps', () => {
      const order = { blocking: 0, important: 1, nice: 2 }
      return (this.readiness?.gaps ?? []).filter((g) => !g.answered_by).sort((a, b) => order[a.severity] - order[b.severity])
    })
  },
  get waitingGaps(): Gap[] {
    return (this.readiness?.gaps ?? []).filter((g) => g.answered_by && !g.enough)
  },
  /** Gaps the person accepted as they are. Closed for good. */
  get acceptedGaps(): Gap[] {
    return (this.readiness?.gaps ?? []).filter((g) => g.enough)
  },

  // The kickoff: steps signed off by the person, different for a new idea and
  // for a project that has code. Files only inform.
  /** new or existing, from project.md. Empty when nobody said yet. */
  get start(): 'new' | 'existing' | '' {
    const v = this.project.start
    return v === 'new' || v === 'existing' ? v : ''
  },
  /** True for a project that has code: said so, or /survey found code before anyone said. */
  get existingProject(): boolean {
    if (this.start) return this.start === 'existing'
    return Object.values(this.nodes).some((n) => typeof n.extra?.source === 'string' && n.extra.source !== 'app')
  },
  async setStart(start: 'new' | 'existing') {
    try {
      this.project = await saveProjectFields({ start })
      this.kickoffOpen = null
      this.flash(start === 'existing' ? 'An existing project. Start with /survey and /sitemap.' : 'A new project. Start with the purpose.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async savePurpose(text: string) {
    const purpose = text.trim()
    if (purpose === String(this.project.purpose ?? '').trim()) return
    try {
      this.project = await saveProjectFields({ purpose })
      this.flash('Purpose saved')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** The last time any thought changed, as a date. */
  get mapChanged(): string {
    return Object.values(this.nodes).reduce((m, n) => (n.modified && n.modified > m ? n.modified : m), '').slice(0, 10)
  },
  get kickoffSteps(): KickoffStepView[] {
    const signed = (this.project.kickoff ?? {}) as Record<string, string>
    const nodes = Object.values(this.nodes)
    const report = this.readiness?.report
    const fromCode = nodes.filter((n) => ['code', 'docs', 'commit'].includes(String(n.extra?.source))).length
    const settled = nodes.filter((n) => n.status === 'settled').length
    const waiting = this.inbox.length + this.openGaps.length
    const brief = this.briefWritten
    const reportStale = !!report && !!this.mapChanged && this.mapChanged > report.checked
    const briefStale = !!brief && !!report && report.checked > brief
    const purpose = String(this.project.purpose ?? '').trim()
    const stories = `${this.stories.length} ${this.stories.length === 1 ? 'story' : 'stories'}`
    const answer: KickoffStepView = {
      key: 'answer',
      name: 'Answer',
      done: signed.answer ?? '',
      status: waiting ? `${waiting} waiting on you` + (this.blockingCount ? `, ${this.blockingCount} blocking` : '') : 'Nothing waiting on you.',
      next: waiting ? `${this.inbox.length ? 'Answer the questions in the Inbox. ' : ''}${this.openGaps.length ? 'Gaps are dashed cards on the map; "Enough for now" is a fine answer.' : ''}`.trim() : this.waitingGaps.length ? 'Run /readiness to check your answers.' : 'Move on, or run /challenge for a few sharp questions.',
      stale: waiting > 0,
    }

    if (this.existingProject) {
      const screens = this.screens.length
      return [
        {
          key: 'map',
          name: 'Survey',
          done: signed.map ?? '',
          status: fromCode || screens
            ? `${fromCode} ${fromCode === 1 ? 'thought' : 'thoughts'} found in the project, ${screens} ${screens === 1 ? 'screen' : 'screens'} in the sitemap`
            : 'Nothing read from the project yet.',
          next: !fromCode
            ? 'Run /survey in your agent. It reads the code, docs and history into the map.'
            : !screens
              ? 'Run /sitemap in your agent. It writes every screen: what it is for, who it is for, what they do there.'
              : this.survey
                ? `/survey found ${this.surveyFindings || 'some'} things worth knowing. Read them under Deliverables, State of the project.`
                : 'Check the sitemap and the map, and correct what your agent guessed.',
          stale: !fromCode || !screens,
        },
        {
          key: 'check',
          name: 'Foundations',
          done: signed.check ?? '',
          status: report ? `Checked ${report.checked}` + (reportStale ? '. The map changed since.' : '') : 'Not checked yet.',
          next: 'Run /readiness in your agent. It checks what the project has and lacks: purpose, CLAUDE.md, docs, design philosophy, design tokens.',
          stale: !report || reportStale,
        },
        answer,
        {
          key: 'brief',
          name: 'Plan',
          done: signed.brief ?? '',
          status: brief ? `Brief written ${brief}, ${stories}` + (briefStale ? '. Checked again since.' : '') : `${stories}, no brief yet.`,
          next: 'Run /brief in your agent: what is built, what comes next, and stories for it.',
          stale: !brief || briefStale,
        },
        {
          key: 'build',
          name: 'Build',
          done: signed.build ?? '',
          status: signed.build ? `Kickoff done on ${signed.build}.` : 'Hand the plan to the product.',
          next: 'Copy the "Working with stories" rules into the CLAUDE.md the project already has, then build against the stories.',
          stale: false,
        },
      ]
    }

    return [
      {
        key: 'purpose',
        name: 'Purpose',
        done: signed.purpose ?? '',
        status: purpose || 'No purpose written yet.',
        next: 'Say it in one line: what it is, and who it is for.',
        stale: !purpose,
      },
      {
        key: 'map',
        name: 'Map',
        done: signed.map ?? '',
        status: nodes.length ? `${nodes.length} ${nodes.length === 1 ? 'thought' : 'thoughts'}, ${settled} settled` : 'Nothing in the map yet.',
        next: 'Add what is on your mind. Move on when the main flows and screens are in.',
        stale: !nodes.length,
      },
      {
        key: 'check',
        name: 'Check',
        done: signed.check ?? '',
        status: report ? `${this.verdictLabel}, checked ${report.checked}` + (reportStale ? '. The map changed since.' : '') : 'Not checked yet.',
        next: 'Run /readiness in your agent. It says what is missing and suggests answers.',
        stale: !report || reportStale,
      },
      answer,
      {
        key: 'brief',
        name: 'Brief',
        done: signed.brief ?? '',
        status: brief ? `Written ${brief}, ${stories}` + (briefStale ? '. Checked again since.' : '') : 'Not written yet.',
        next: 'Run /brief in your agent: the brief, the stories, the screens, and a CLAUDE.md to start with.',
        stale: !brief || briefStale,
      },
      {
        key: 'build',
        name: 'Build',
        done: signed.build ?? '',
        status: signed.build ? `Kickoff done on ${signed.build}.` : 'Hand the brief to the product.',
        next: 'Copy CLAUDE.starter.md into the product as its CLAUDE.md, then build against the stories.',
        stale: false,
      },
    ]
  },
  /** The first step not signed off, or null when the kickoff is done. */
  get kickoffCurrent(): KickoffStepView | null {
    return this.kickoffSteps.find((s) => !s.done) ?? null
  },
  /** The step shown below the track: the one clicked, or the current one. */
  get kickoffShown(): KickoffStepView | null {
    return this.kickoffSteps.find((s) => s.key === this.kickoffOpen) ?? this.kickoffCurrent
  },
  get kickoffLabel(): string {
    const steps = this.kickoffSteps
    const at = steps.findIndex((s) => !s.done)
    if (at < 0) return 'Kickoff done'
    return `Step ${at + 1} of ${steps.length} · ${steps[at].name}`
  },
  async signOff(key: string) {
    try {
      this.project = await saveKickoff({ [key]: today() })
      this.kickoffOpen = null
      const next = this.kickoffCurrent
      this.flash(next ? `Done. Next: ${next.name}.` : 'Kickoff done. Time to build.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async reopenStep(key: string) {
    try {
      this.project = await saveKickoff({ [key]: null })
      this.kickoffOpen = null
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** The text to paste into the product's CLAUDE.md: all of it, or only the story rules for an existing project. */
  get handoffText(): string {
    const starter = stripFrontmatter(this.starter ?? '')
    if (!this.existingProject) return starter
    const m = /^#{1,3}\s+Working with stories[\s\S]*?(?=^#{1,2}\s|(?![\s\S]))/im.exec(starter)
    return (m?.[0] ?? starter).trim() + '\n'
  },

  // The Inbox: Claude's questions, each answered in place, with a way to see it on the map.
  /**
   * Every open question from Claude: on thoughts, guesses from /survey to
   * confirm, and on screens. Gaps are not here; they are dashed cards on the
   * map. Working on one part shows that part's only.
   */
  get inbox(): InboxItem[] {
    return cached('inbox', () => {
      const nodes = groupForList(Object.values(this.nodes).filter((n) => this.inScope(n) && !isFixed(n) && !this.hiddenIds.has(screenOf(n, this.screens))), '').flatMap((g) => g.nodes)
      const guess = (n: GNode) => n.extra?.source === 'inferred' && n.status === 'open' && !splitBody(n.body).entries.some((e) => e.who === 'you')
      // Every open question is its own item: Claude may ask several things about one thought.
      const asked = (body: string) => questions(body).filter((q) => q.open)
      const entries = (body: string) => splitBody(body).entries
      const items = (kind: InboxItem['kind'], id: string, about: string, where: string, body: string): InboxItem[] => {
        const open = asked(body)
        // A guess without a question is still one thing to confirm.
        if (!open.length) return kind === 'guess' ? [{ key: `node:${id}`, kind, id, question: '', options: [], text: '', about, where, date: '', entry: -1, index: 0, of: 1, asked: 0 }] : []
        return open.map((q, n) => ({
          key: `${kind === 'screen' || kind === 'persona' || kind === 'feature' ? kind : 'node'}:${id}:${q.entry}:${q.index}`,
          kind, id, about, where,
          question: this.entryWords(q.question), options: q.options, text: entries(body)[q.entry]?.text ?? '', date: q.date,
          entry: q.entry, index: q.index, of: open.length, position: n + 1,
          asked: Number(/^(\d{9,13})-/.exec(entries(body)[q.entry]?.run ?? '')?.[1] ?? 0),
        }))
      }
      const sf = this.scopeFeature
      // Working on a feature, its own questions and those on its thoughts; the screens it touches ask about much else.
      const screens = screenTree(this.screens).filter(({ screen }) => !screen.error && !this.hiddenIds.has(screen.id) && (!this.scope || (!sf && screen.id === this.scope)))
      return [
        ...nodes.filter((n) => !guess(n)).flatMap((n) => items('question', n.id, n.title, n.topic, n.body)),
        ...screens.flatMap(({ screen }) => items('screen', screen.id, screen.title, this.screenPath(screen), screen.body)),
        ...(this.scope ? [] : this.personas.filter((p) => !p.error).flatMap((p) => items('persona', p.id, p.name, 'Personas', p.body))),
        // Features across screens (n_hzef23): /sitemap asks about the ones it guessed. Working on one screen, those that touch it; on one feature, its own.
        ...this.features.filter((f) => !f.error && (!this.scope || (sf ? f.id === sf.id : f.screens.includes(this.scope)))).flatMap((f) => items('feature', f.id, f.name, 'Features', f.body)),
        ...nodes.filter(guess).flatMap((n) => items('guess', n.id, n.title, n.topic, n.body)),
      ]
    })
  },
  /**
   * Everything about what a question is on, to read in the Inbox without
   * leaving it: where it sits, its notes, the conversation before the
   * question, and for a screen its purpose, who it is for and what they do.
   */
  inboxDetail(item: InboxItem): { facts: string[]; notesHtml: string; earlier: Entry[]; links: { id: string; title: string }[]; purpose: string; audience: string[]; tasks: string[] } {
    const empty = { facts: [], notesHtml: '', earlier: [], links: [], purpose: '', audience: [], tasks: [] }
    if (item.kind === 'persona') {
      const p = this.personas.find((x) => x.id === item.id)
      if (!p) return empty
      const { notes, entries } = splitBody(p.body)
      return { ...empty, facts: [p.source === 'inferred' ? 'a guess' : p.source, ...this.screensFor(p).slice(0, 4).map((s) => `on ${s.title}`)].filter(Boolean) as string[], notesHtml: notes.trim() ? md(notes) : '', earlier: entries.filter((e) => !e.open), purpose: p.summary }
    }
    if (item.kind === 'feature') {
      const f = this.features.find((x) => x.id === item.id)
      if (!f) return empty
      const { notes, entries } = splitBody(f.body)
      const on = f.screens.map((id) => this.screens.find((x) => x.id === id)?.title).filter(Boolean) as string[]
      return { ...empty, facts: [f.source === 'inferred' ? 'a guess' : f.source, ...on.slice(0, 4).map((t) => `on ${t}`)].filter(Boolean) as string[], notesHtml: notes.trim() ? md(notes) : '', earlier: entries.filter((e) => !e.open), purpose: f.purpose }
    }
    if (item.kind === 'screen') {
      const s = this.screens.find((x) => x.id === item.id)
      if (!s) return empty
      const { notes, entries } = splitBody(s.body)
      return { ...empty, facts: [s.status, this.screenPath(s) && `under ${this.screenPath(s)}`].filter(Boolean) as string[], notesHtml: notes.trim() ? md(notes) : '', earlier: entries.filter((e) => !e.open), purpose: s.purpose, audience: s.audience, tasks: s.tasks }
    }
    const n = this.nodes[item.id]
    if (!n) return empty
    const { notes, entries } = splitBody(n.body)
    const screen = this.screens.find((s) => s.id === n.extra?.screen)
    return {
      ...empty,
      facts: [n.type, n.status, n.page && `page ${n.page}`, n.topic && `topic ${n.topic}`, screen && `screen ${screen.title}`].filter(Boolean) as string[],
      notesHtml: notes.trim() ? md(notes) : '',
      earlier: entries.filter((e) => !e.open),
      links: n.links.filter((id) => this.nodes[id]).map((id) => ({ id, title: this.nodes[id].title })),
    }
  },
  /** The free notes on a thought, without its thread or pictures, for context. */
  notesOf(id: string): string {
    const n = this.nodes[id]
    return n ? splitBody(n.body).notes.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim() : ''
  },
  /** Where a screen sits in the tree: Home › Booking. */
  screenPath(screen: Screen): string {
    const byId = new Map(this.screens.map((s) => [s.id, s]))
    const path: string[] = []
    const seen = new Set<string>()
    for (let p = byId.get(screen.parent); p && !seen.has(p.id); p = byId.get(p.parent)) {
      seen.add(p.id)
      path.unshift(p.title)
    }
    return path.join(' › ')
  },
  /** What to do once Claude has nothing to ask. */
  get inboxNextStep(): string {
    if (this.openGaps.length) return `${this.openGaps.length} ${this.openGaps.length === 1 ? 'gap waits' : 'gaps wait'} on the map, as dashed cards.`
    if (!this.readiness?.report) return 'Run /readiness in your agent to see what is missing.'
    if (this.waitingGaps.length) return `Run /readiness in your agent to check your ${this.waitingGaps.length === 1 ? 'answer' : 'answers'}.`
    if (!this.brief) return 'Run /brief in your agent to write the brief and the first stories.'
    return 'Run /challenge for a few sharp questions, or keep adding thoughts in the map.'
  },
  enterFocus() {
    this.select(null)
    this.setView('focus')
  },
  /** Leave the Inbox for the place the question is about: the card on the map, or the screen. */
  viewInMap(item: InboxItem) {
    if (item.kind === 'screen') {
      this.selectScreen(item.id)
      return this.setView('sitemap')
    }
    if (item.kind === 'persona') return this.openPersona(item.id)
    if (item.kind === 'feature') return this.openFeatureQuestion(item.id)
    this.goToNode(item.id)
  },
  /** A feature's question: the Sitemap's Features view with that feature open, where its thread is answered. */
  openFeatureQuestion(id: string) {
    this.setSitemapShow('features')
    this.selectFeature(id)
    this.setView('sitemap')
  },
  /** A question in the Sitemap's list: its screen, or its feature. */
  openSitemapQuestion(item: InboxItem) {
    if (item.kind === 'feature') return this.openFeatureQuestion(item.id)
    this.selectScreen(item.id)
  },
  /** The text of what a question is on, by kind. */
  inboxBody(item: InboxItem): string {
    if (item.kind === 'screen') return this.screens.find((s) => s.id === item.id)?.body ?? ''
    if (item.kind === 'persona') return this.personas.find((x) => x.id === item.id)?.body ?? ''
    if (item.kind === 'feature') return this.features.find((x) => x.id === item.id)?.body ?? ''
    return this.nodes[item.id]?.body ?? ''
  },
  /** Show the first open gap on the map, the blocking ones first. */
  showGaps() {
    const gap = [...this.openGaps].sort((a, b) => Number(b.severity === 'blocking') - Number(a.severity === 'blocking'))[0]
    if (gap) this.showGapInMap(gap.id)
    else this.setView('map')
  },
  /** Answer a question in the Inbox. It leaves the Inbox once answered. */
  async answerInbox(item: InboxItem, given?: string) {
    await this.writeInboxReply(item, 'answer', given)
  },
  async saveInboxNote(item: InboxItem) {
    if (!this.waitingOf(item)) return
    await this.writeInboxReply(item, 'note')
  },
  inboxNoteHeading(item: InboxItem): string {
    return `Note on “${this.rawQuestion(item).split('\n')[0].trim()}”`
  },
  inboxNotes(item: InboxItem): string[] {
    const heading = this.inboxNoteHeading(item) + '\n\n'
    return splitBody(this.inboxBody(item)).entries
      .filter((e) => e.who === 'you' && !e.superseded && e.text.startsWith(heading))
      .map((e) => e.text.slice(heading.length).replace(/^> ?/gm, ''))
  },
  inboxNoteHtml(note: string): string {
    return md(note)
  },
  async writeInboxReply(item: InboxItem, kind: 'answer' | 'note', given?: string) {
    const text = (given ?? this.inboxDrafts[item.key] ?? '').trim()
    if (!text || this.inboxSending) return
    this.inboxSending = item.key
    try {
      let before = ''
      const reply = (body: string) => {
        before = body
        if (kind === 'note') {
          // Keep the entry a remark and preserve any Markdown inside the note.
          const quoted = text.split('\n').map((line) => `> ${line}`).join('\n')
          return appendEntry(body, 'you', `${this.inboxNoteHeading(item)}\n\n${quoted}`, today())
        }
        const q = questions(body).find((x) => x.entry === item.entry && x.index === item.index && x.open)
        return q ? appendAnswer(body, q, text, today()) : appendEntry(body, 'you', text, today())
      }
      if (item.kind === 'screen') {
        const screen = this.screens.find((s) => s.id === item.id)
        if (!screen) return
        this.putScreen(await updateScreen(screen.id, { body: reply(screen.body) }))
      } else if (item.kind === 'persona') {
        const p = this.personas.find((x) => x.id === item.id)
        if (!p) return
        this.putPersona(await updatePersona(p.id, { body: reply(p.body) }))
      } else if (item.kind === 'feature') {
        const f = this.features.find((x) => x.id === item.id)
        if (!f) return
        this.putFeature(await updateFeature(f.id, { body: reply(f.body) }))
      } else {
        const n = this.nodes[item.id]
        if (!n) return
        this.upsert(await updateNode(n.id, { body: reply(n.body) }))
      }
      if (kind === 'note') {
        if (this.inboxDrafts[item.key]?.trim() === text) delete this.inboxDrafts[item.key]
        this.flash('Note saved. The question stays open.')
        return
      }
      delete this.inboxDrafts[item.key]
      // Answered: it waits for no one any more.
      if (this.waitingOf(item)) void saveWaiting({ on: item.id, question: this.rawQuestion(item), clear: true }).then((w) => (this.waiting = w), () => {})
      // Answered: talked about, or not, it needs no talk any more.
      if (this.discussOf(item)) void saveDiscuss({ on: item.id, question: this.rawQuestion(item), clear: true }).then((d) => (this.discuss = d), () => {})
      const message = `Answered. Your agent reads it on the next ${item.kind === 'screen' || item.kind === 'feature' ? '/sitemap' : item.kind === 'persona' ? '/personas' : 'command'} run.`
      // For a few seconds it can be taken back, into this box again.
      const after = this.inboxBody(item)
      const asked = questions(before).find((x) => x.entry === item.entry && x.index === item.index)
      if (asked) this.offerUndo(item.id, before, after, asked, 'inbox', item.key, message)
      else this.flash(message)
    } catch (err) {
      this.flash(errorText(err))
    } finally {
      this.inboxSending = ''
    }
  },
  // Waiting for someone: questions the person cannot answer themselves, gone through later with whoever can.
  waiting: { personal_info: null, people: [], items: [] } as WaitingState,
  /** '' every question, 'general' those waiting for an answer from no one named, '@<name>' one person's. Shared by the Inbox and the map. */
  waitingFilter: '',
  /** The Inbox item whose Waiting for menu is open, and a new name being typed in it. */
  waitingMenu: '',
  waitingName: '',
  waitingSaving: false,
  /** A name picked before the project said whether the map may hold names: asked first. */
  waitingAsk: null as { item: InboxItem; name: string } | null,
  async loadWaiting() {
    try {
      this.waiting = await fetchWaiting()
    } catch {
      // An older server: no one to wait for.
    }
  },
  /** The question as Claude wrote it, which names it in its waiting file. */
  rawQuestion(item: InboxItem): string {
    // A gap has one mark at most. Its question is the title it had when marked,
    // so the mark holds when /readiness rewords the title (it keeps the id).
    if (item.kind === 'gap') return this.waiting.items.find((w) => w.on === item.id)?.question ?? item.question
    return splitQuestions(item.text)[item.index]?.question ?? item.question
  },
  /** A blocking gap as the Inbox's questions look, so Waiting for… works on it as on a question. */
  gapItem(gap: Pick<Gap, 'id' | 'title'>): InboxItem {
    return { key: `gap:${gap.id}`, kind: 'gap', id: gap.id, question: gap.title, options: [], text: '', entry: 0, index: 0, of: 1, about: gap.title, where: '', date: '', asked: 0 }
  },
  /** "Waiting for Person 1" on a blocking gap that waits, or ''. */
  gapWaitingLabel(gap: Gap): string {
    return gap.severity === 'blocking' && !gap.answered_by ? this.waitingLabel(this.gapItem(gap)) : ''
  },
  /** An open question in a panel's thread, as the Inbox holds it, so it can be marked as waiting there too. */
  threadItem(kind: 'question' | 'screen' | 'persona', id: string, body: string, q: Question): InboxItem {
    return {
      key: `thread:${kind}:${id}:${q.entry}:${q.index}`,
      kind, id, about: '', where: '',
      question: this.entryWords(q.question), options: q.options, text: splitBody(body).entries[q.entry]?.text ?? '', date: q.date,
      entry: q.entry, index: q.index, of: 1, asked: 0,
    }
  },
  /** A gap answered or accepted: it waits for no one any more. */
  answeredGapWaiting(gap: Gap) {
    const item = this.gapItem(gap)
    if (!this.waitingOf(item)) return
    void saveWaiting({ on: gap.id, question: this.rawQuestion(item), clear: true }).then((x) => (this.waiting = x), () => {})
  },
  /** Answered from a panel: the question waits for no one any more. */
  answeredWaiting(kind: 'question' | 'screen' | 'persona', id: string, before: string, q: Question) {
    const item = this.threadItem(kind, id, before, q)
    if (this.discussOf(item)) void saveDiscuss({ on: id, question: this.rawQuestion(item), clear: true }).then((d) => (this.discuss = d), () => {})
    const w = this.waitingOf(item)
    if (!w) return
    const body = (kind === 'screen' ? this.screens.find((s) => s.id === id) : kind === 'persona' ? this.personas.find((x) => x.id === id) : this.nodes[id])?.body ?? ''
    // Still open: the answer did not go.
    if (questions(body).some((x) => x.open && waitingKey(id, x.question) === w.key)) return
    void saveWaiting({ on: id, question: this.rawQuestion(item), clear: true }).then((x) => (this.waiting = x), () => {})
  },
  // For a discussion (n_j9etd3): questions that need a talk, not one person's answer.
  discuss: [] as Discuss[],
  async loadDiscuss() {
    try {
      this.discuss = await fetchDiscuss()
    } catch {
      // An older server: nothing marked.
    }
  },
  discussOf(item: InboxItem): Discuss | undefined {
    if (item.entry < 0) return undefined
    const key = waitingKey(item.id, this.rawQuestion(item))
    return this.discuss.find((d) => d.key === key)
  },
  async toggleDiscuss(item: InboxItem) {
    try {
      const on = !this.discussOf(item)
      this.discuss = await saveDiscuss({ on: item.id, question: this.rawQuestion(item), clear: !on })
      if (on) this.flash('For a discussion. The microphone at the top of the Inbox starts a meeting on them.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** D on a focused question in the Inbox. */
  toggleDiscussKey(key: string) {
    const item = this.inbox.find((i) => i.key === key)
    if (item && item.entry >= 0) void this.toggleDiscuss(item)
  },
  /**
   * Going through questions together (n_j9etd3): a group at one screen, one
   * question at a time, large. The questions are fixed when it starts, so
   * nothing moves under the group as answers go in.
   */
  together: null as { items: InboxItem[]; at: number; done: Record<string, TogetherMark>; since: number } | null,
  togetherPicked: [] as string[],
  togetherDraft: '',
  /** Who is at the keyboard: kept on this Mac only, per project. */
  togetherBy: '',
  typistName: '',
  typistAdding: false,
  /** A name just taken away from At the keyboard, while it can be put back. */
  typistUndo: null as null | { name: string; at: number; wasBy: boolean; note: string },
  /** What Together goes through: the questions marked For a discussion, else what the Inbox shows. */
  get togetherSource(): InboxItem[] {
    // A question nobody understood waits for the agent to ask it again: nothing to talk over yet.
    const ready = (i: InboxItem) => !this.waitingOf(i)?.reask
    const marked = this.inbox.filter((i) => this.discussOf(i) && ready(i))
    return (this.waitingFilter || !marked.length ? this.inboxShown : marked).filter(ready)
  },
  /** Which set that is, for its words: marked for a discussion, one person's, waiting for anyone, or all. */
  get togetherSet(): TogetherSet {
    const f = this.waitingFilter
    const count = this.togetherSource.length
    const reask = this.inbox.filter((i) => this.waitingOf(i)?.reask).length
    const marked = this.inbox.some((i) => this.discussOf(i) && !this.waitingOf(i)?.reask)
    if (f.startsWith('@')) return { kind: 'person', person: f.slice(1), count, reask }
    if (f === 'general') return { kind: 'general', count, reask }
    if (f === 'discuss' || (!f && marked)) return { kind: 'discuss', count, reask }
    return { kind: 'all', count, reask }
  },
  /** The header's chip, microphone and Go through say exactly what will be gone through. */
  get togetherWords(): SetWords {
    return setWords(this.togetherSet)
  },
  /** A filter's own set (a pill, or a person in Waiting for…), for its microphone. */
  filterWords(key: string): SetWords {
    const count = this.waitingFilters.find((f) => f.key === key)?.count ?? 0
    if (key.startsWith('@')) return setWords({ kind: 'person', person: key.slice(1), count })
    return setWords({ kind: key === 'general' ? 'general' : 'discuss', count })
  },
  personWords(p: string): SetWords {
    return this.filterWords(`@${p}`)
  },
  /** The chip's x: a filter is cleared at once; the marks For a discussion are taken off after asking once. */
  discussClearAsk: false,
  clearTogetherSet() {
    if (this.waitingFilter) return this.setWaitingFilter('')
    this.discussClearAsk = true
  },
  async clearDiscussMarks() {
    this.discussClearAsk = false
    const marked = this.inbox.filter((i) => this.discussOf(i))
    try {
      for (const i of marked) this.discuss = await saveDiscuss({ on: i.id, question: this.rawQuestion(i), clear: true })
      this.flash(marked.length === 1 ? 'The mark For a discussion is off.' : `The marks For a discussion are off ${marked.length} questions.`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /**
   * Start a meeting on a set of questions: a small popover asks what it is about,
   * then it records and goes through them. Where it opened (`from`) says what
   * follows: the Inbox goes through the set; Together goes on where it is.
   */
  meetAsk: null as null | { left: number; top: number; from: 'inbox' | 'together'; anchor: string },
  meetTitle: '',
  /** The Inbox's microphone, a pill's or a person's: straight in while this tab records, else the popover. */
  meetOn(key?: string) {
    this.waitingMenu = ''
    if (this.view !== 'focus') this.setView('focus')
    if (key !== undefined && this.waitingFilter !== key) this.setWaitingFilter(key)
    if (!this.togetherSource.length) return
    if (this.recHere) return this.startTogether()
    this.openMeetAsk('inbox-mic', 'inbox')
  },
  /** Together's Record this (R): the same popover, under its microphone. */
  recordTogether() {
    if (this.rec) return
    this.openMeetAsk('together-mic', 'together')
  },
  openMeetAsk(anchor: string, from: 'inbox' | 'together') {
    this.recProblem = ''
    this.recDenied = false
    this.meetTitle = from === 'together' && this.together ? this.togetherWordsFor(this.together.items.length) : this.togetherWords.title
    void this.loadRecording()
    Alpine.nextTick(() => {
      const r = document.getElementById(anchor)?.getBoundingClientRect()
      const w = 288
      const left = r ? Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) : 8
      meetAskOpened = Date.now()
      this.meetAsk = { left, top: r ? r.bottom + 6 : 64, from, anchor }
      focusWhenVisible('meet-title', 20, true)
    })
  },
  /** What a meeting started inside Together is about, by default. */
  togetherWordsFor(n: number): string {
    const kind = this.togetherSet.kind
    return kind === 'all' || !this.togetherSet.count ? `${n === 1 ? '1 question' : `${n} questions`} gone through together` : this.togetherWords.title
  },
  /** A click outside closes it, but not the very click that opened it. */
  meetAskOutside() {
    if (this.meetAsk && Date.now() - meetAskOpened > 300) this.closeMeetAsk()
  },
  closeMeetAsk() {
    const anchor = this.meetAsk?.anchor
    this.meetAsk = null
    if (anchor) Alpine.nextTick(() => document.getElementById(anchor)?.focus())
  },
  async meetStart(call?: boolean) {
    const ask = this.meetAsk
    if (!ask) return
    if (!(await this.startRecording(this.meetTitle.trim() || this.togetherWords.title, call))) return
    this.meetAsk = null
    if (ask.from === 'inbox') this.startTogether()
    else if (this.together) {
      this.together.since = Date.now()
      focusWhenVisible(this.togetherItem ? 'together-q' : 'together-end')
    }
  },
  /** The microphone was refused: go through them all the same. */
  meetWithout() {
    const ask = this.meetAsk
    this.meetAsk = null
    this.recDenied = false
    this.recProblem = ''
    if (ask?.from === 'inbox') this.startTogether()
  },
  /** What a question is about, for the group at one screen: the thought (or screen, feature) in full, its summary and its notes. */
  togetherAbout(item: InboxItem): { kind: string; title: string; summary: string; html: string; long: boolean } | null {
    const notes = (body: string) => splitBody(body).notes.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim()
    const out = (kind: string, title: string, summary: string, text: string) => ({ kind, title, summary, html: text ? linkIds(md(text)) : '', long: text.split('\n').length > 8 || text.length > 700 })
    if (item.kind === 'screen') {
      const sc = this.screens.find((x) => x.id === item.id)
      return sc ? out('The screen', sc.title, sc.purpose ?? '', notes(sc.body)) : null
    }
    if (item.kind === 'feature') {
      const f = this.features.find((x) => x.id === item.id)
      return f ? out('The feature', f.name, f.purpose ?? '', notes(f.body)) : null
    }
    if (item.kind === 'persona') {
      const pe = this.personas.find((x) => x.id === item.id)
      return pe ? out('The persona', pe.name, pe.summary ?? '', notes(pe.body)) : null
    }
    const n = this.nodes[item.id]
    return n ? out('The thought', n.title, this.summaryOf(n), notes(n.body)) : null
  },
  togetherAboutHtml(item: InboxItem): string {
    return this.togetherAbout(item)?.html ?? ''
  },
  startTogether() {
    const items = [...this.togetherSource]
    if (!items.length) return
    this.meetAsk = null
    this.together = { items, at: 0, done: {}, since: Date.now() }
    this.togetherPicked = []
    this.togetherDraft = ''
    this.recLost = false
    this.togetherBy = readStored<Record<string, string>>('grndwrk.typist', {})[this.projectLabel] ?? ''
    window.scrollTo({ top: 0 })
    this.logOnScreen()
    focusWhenVisible('together-q')
  },
  /**
   * Stopping while this tab records is asked first, so the recording never runs on
   * unnoticed: 'leave' when leaving the view, 'stop' from the top bar's Stop.
   */
  togetherStopAsk: '' as '' | 'leave' | 'stop',
  exitTogether() {
    if (this.recHere && !this.togetherStopAsk) {
      this.togetherStopAsk = 'leave'
      return
    }
    this.togetherStopAsk = ''
    this.together = null
    this.logOnScreen()
    focusWhenVisible('inbox-mic')
  },
  /** The top bar's Stop and transcribe: asked once. */
  askStopTogether() {
    if (this.recHere) this.togetherStopAsk = 'stop'
  },
  /** Yes, stop: transcribed on this Mac; leaving goes back to the Inbox, stopping from the top bar stays. */
  async confirmStopTogether() {
    const leave = this.togetherStopAsk === 'leave'
    this.togetherStopAsk = ''
    if (leave) return this.stopAndLeaveTogether()
    await this.stopRecording()
    focusWhenVisible('together-mic')
  },
  keepRecordingTogether() {
    const leave = this.togetherStopAsk === 'leave'
    this.togetherStopAsk = ''
    if (leave) this.keepRecordingLeaveTogether()
    else focusWhenVisible('together-stop-rec')
  },
  /** The talk is over: stop recording (it is transcribed on this Mac), then back to the Inbox. */
  async stopAndLeaveTogether() {
    this.togetherStopAsk = ''
    this.together = null
    await this.stopRecording()
  },
  keepRecordingLeaveTogether() {
    this.togetherStopAsk = ''
    this.together = null
    this.logOnScreen()
    focusWhenVisible('inbox-mic')
  },
  /** The question in front of the group (as it was when they started). */
  get togetherItem(): InboxItem | null {
    const t = this.together
    return t && t.at < t.items.length ? t.items[t.at] : null
  },
  /** The same question as it is now: gone once it is answered, here or anywhere. */
  get togetherLive(): InboxItem | null {
    const i = this.togetherItem
    return i ? (this.inbox.find((x) => x.key === i.key) ?? null) : null
  },
  get togetherState(): string {
    const i = this.togetherItem
    if (!i || !this.together) return ''
    return this.togetherLive ? (this.together.done[i.key] ?? '') : 'answered'
  },
  /** The group's answer to the question in front, as the thread holds it: for Answered, with the pencil to change it. */
  get togetherAnswerEntry(): Entry | null {
    const i = this.togetherItem
    if (!i || this.togetherLive) return null
    const q = this.rawQuestion(i)
    const all = splitBody(this.inboxBody(i)).entries
    return [...all].reverse().find((e) => e.who === 'you' && !!e.run && !e.superseded && sameQuestion(this.youParts(e.text).quote, q)) ?? null
  },
  get togetherAnswerText(): string {
    const e = this.togetherAnswerEntry
    return e ? answerWords(this.youParts(e.text).rest || e.text) : ''
  },
  changeTogetherAnswer() {
    const i = this.togetherItem
    const e = this.togetherAnswerEntry
    if (!i || !e) return
    this.startChange(i.id, e)
    // The line that says it was answered together stays on the answer, out of the box.
    if (this.entryEdit) {
      this.entryEdit.words = answerWords(this.entryEdit.words)
      this.entryEdit.suffix = '\n\n(Answered together, in a discussion.)'
    }
  },
  /** Step to another question: the next one comes in front, and a screen reader reads it. */
  togetherStep(delta: number) {
    const t = this.together
    if (!t) return
    this.togetherGoTo(Math.max(0, Math.min(t.items.length, t.at + delta)))
  },
  togetherGo(n: number) {
    if (!this.together) return
    this.togetherGoTo(Math.max(0, Math.min(this.together.items.length - 1, n)))
  },
  togetherGoTo(at: number) {
    const t = this.together
    if (!t) return
    t.at = at
    t.since = Date.now()
    this.togetherPicked = []
    this.togetherDraft = ''
    this.entryEdit = null
    this.logOnScreen()
    focusWhenVisible(at < t.items.length ? 'together-q' : 'together-end')
  },
  /**
   * Next, without an answer: talked about when it was in front of this tab's
   * recording for ten seconds, else skipped. The log says which, for /meeting.
   */
  togetherNext() {
    const t = this.together
    const item = this.togetherItem
    if (!t) return
    if (item && this.togetherLive) {
      const prev = t.done[item.key]
      const mark = passMark(prev, this.recHere ? recordedFor(t.since, this.recSince, Date.now()) : 0)
      if (mark !== prev) {
        t.done[item.key] = mark
        if (this.recHere) this.logOutcome(item, mark === 'talked' ? 'talked' : 'skipped')
      }
    }
    this.togetherStep(1)
  },
  /** Not talked about after all: skipped, and the log takes it back. */
  togetherNotTalked() {
    const t = this.together
    const item = this.togetherItem
    if (!t || !item) return
    t.done[item.key] = 'skipped'
    this.logOutcome(item, 'not talked')
  },
  /** Talked about, skipped or not talked about after all, logged on the question in front while this tab records. */
  logOutcome(item: InboxItem, outcome: 'talked' | 'skipped' | 'not talked') {
    if (!this.rec || !recorder) return
    const q = this.rawQuestion(item)
    void logMeeting(this.rec.id, [{ at: Date.now(), kind: 'outcome', id: item.id, title: item.about, text: outcome, where: waitingKey(item.id, q) }]).catch(() => {})
  },
  togetherPick(n: number) {
    const o = this.togetherLive?.options[n]
    if (!o) return
    this.togetherPicked = this.togetherPicked.includes(o) ? this.togetherPicked.filter((x) => x !== o) : [...this.togetherPicked, o]
  },
  /** Answer the question in front of the group, saying who typed it, and go on to the next. */
  async togetherAnswer() {
    const item = this.togetherLive
    const t = this.together
    if (!item || !t) return
    const words = this.answerText(item.options, this.togetherPicked, this.togetherDraft)
    if (!words.trim()) return
    // The map holds names only when the project says so; otherwise it says only that it was answered together.
    const typist = this.togetherBy
    await this.answerInbox(item, `${words}\n\n(Answered together, in a discussion.)`)
    // Still open in the saved thread: the answer did not go (the message says why).
    if (questions(this.inboxBody(item)).some((q) => q.open && q.entry === item.entry && q.index === item.index)) return
    // Who typed it: on the answer's own file when the map may hold names, else on this Mac only.
    if (typist) {
      const run = [...splitBody(this.inboxBody(item)).entries].reverse().find((x) => x.who === 'you' && x.run)?.run
      if (run) void saveAnswerBy(item.id, run, typist).then((w) => (this.waiting = w), (err) => this.flash(errorText(err)))
    }
    t.done[item.key] = 'answered'
    this.togetherStep(1)
  },
  /** Something picked or written: Answer and next can go. */
  get togetherCanAnswer(): boolean {
    return (this.togetherPicked.length > 0 || !!this.togetherDraft.trim()) && !this.inboxSending
  },
  /** An answer to pick, with any id in it shown as what it names: "(n_lij9fr)" reads as the thought's title. */
  optionWords(o: string): string {
    return o.replace(/\b((?:n|p|f)_[a-z0-9]{4,8})\b/g, (id) => {
      const t = titleOf(id)
      return t ? `“${t}”` : id
    })
  },
  /** "You", or who typed it when a group answered together: from the entry, or the names kept on this Mac. */
  youLabel(e: { run?: string; by?: string }): string {
    if (e.by) return `You · ${e.by}`
    if (!e.run) return 'You'
    const key = Object.keys(this.waiting.by ?? {}).find((k) => k.endsWith(`/${e.run}`))
    return key ? `You · ${this.waiting.by![key]}` : 'You'
  },
  /** A segment: answered, talked about (amber), the one in front, skipped, or not reached yet. */
  togetherSegClass(ti: InboxItem, n: number): string {
    const t = this.together
    if (!t) return ''
    if (n === t.at) return 'bg-accent'
    const d = t.done[ti.key]
    if (d === 'answered' || !this.inbox.some((x) => x.key === ti.key)) return 'bg-emerald-400/70'
    if (d === 'talked') return 'bg-amber-300/70'
    return d === 'skipped' ? 'bg-tint/25' : 'bg-tint/10'
  },
  togetherSegLabel(ti: InboxItem, n: number): string {
    const t = this.together
    if (!t) return ''
    const d = !this.inbox.some((x) => x.key === ti.key) ? 'answered' : t.done[ti.key]
    const state = d === 'answered' ? ', answered' : d === 'talked' ? ', talked about' : d === 'skipped' ? ', skipped' : ''
    return `Question ${n + 1}${state}: ${ti.about}`
  },
  startAddTypist() {
    this.typistAdding = true
  },
  /** The names to pick from: those questions wait for, and those added here. */
  get typists(): string[] {
    const here = readStored<Record<string, string[]>>('grndwrk.typists', {})[this.projectLabel] ?? []
    const all = [...this.waiting.people]
    for (const n of here) if (!all.some((x) => x.toLowerCase() === n.toLowerCase())) all.push(n)
    void this.typistsVersion
    return all
  },
  typistsVersion: 0,
  /** A name from the project's people (project.md), not added here: taken away where it is managed. */
  typistFromProject(name: string): boolean {
    return this.waiting.people.some((x) => x.toLowerCase() === name.toLowerCase())
  },
  setTypist(name: string) {
    this.togetherBy = this.togetherBy === name ? '' : name
    store('grndwrk.typist', { ...readStored<Record<string, string>>('grndwrk.typist', {}), [this.projectLabel]: this.togetherBy })
  },
  typistAt(n: number) {
    const name = this.typists[n]
    if (name) this.setTypist(name)
  },
  addTypist() {
    const name = cleanName(this.typistName)
    this.typistAdding = false
    this.typistName = ''
    if (!name) return
    const all = readStored<Record<string, string[]>>('grndwrk.typists', {})
    const list = all[this.projectLabel] ?? []
    if (!list.some((x) => x.toLowerCase() === name.toLowerCase())) store('grndwrk.typists', { ...all, [this.projectLabel]: [...list, name] })
    this.typistsVersion++
    if (this.togetherBy !== name) this.setTypist(name)
  },
  /** Take a name added here away from At the keyboard; for eight seconds it can be put back. Answers keep their name. */
  removeTypist(name: string) {
    if (this.typistFromProject(name)) return
    const all = readStored<Record<string, string[]>>('grndwrk.typists', {})
    const list = all[this.projectLabel] ?? []
    const at = list.findIndex((x) => x.toLowerCase() === name.toLowerCase())
    if (at < 0) return
    store('grndwrk.typists', { ...all, [this.projectLabel]: withoutName(list, name) })
    this.typistsVersion++
    const wasBy = this.togetherBy.toLowerCase() === name.toLowerCase()
    if (wasBy) this.setTypist(this.togetherBy)
    const note = `Removed ${name}.`
    this.typistUndo = { name: list[at], at, wasBy, note }
    this.flash(note)
    clearTimeout(noteTimer)
    clearTimeout(typistTimer)
    noteTimer = setTimeout(() => (this.note = ''), UNDO_MS)
    typistTimer = setTimeout(() => (this.typistUndo = null), UNDO_MS)
    focusWhenVisible('typist-add')
  },
  undoRemoveTypist() {
    const u = this.typistUndo
    if (!u) return
    this.typistUndo = null
    clearTimeout(typistTimer)
    const all = readStored<Record<string, string[]>>('grndwrk.typists', {})
    const list = withoutName(all[this.projectLabel] ?? [], u.name)
    list.splice(Math.min(u.at, list.length), 0, u.name)
    store('grndwrk.typists', { ...all, [this.projectLabel]: list })
    this.typistsVersion++
    if (u.wasBy && !this.togetherBy) this.setTypist(u.name)
    this.flash(`${u.name} is back.`)
  },
  /** The end: answered, talked about, skipped, and how many are still open. */
  get togetherCounts(): { answered: number; talked: number; skipped: number; open: number } {
    const t = this.together
    if (!t) return { answered: 0, talked: 0, skipped: 0, open: 0 }
    const live = (i: InboxItem) => this.inbox.some((x) => x.key === i.key)
    const states = t.items.map((i) => (live(i) ? (t.done[i.key] ?? 'skipped') : 'answered'))
    const answered = states.filter((x) => x === 'answered').length
    const talked = states.filter((x) => x === 'talked').length
    return { answered, talked, skipped: states.length - answered - talked, open: t.items.filter(live).length }
  },
  get togetherEndLine(): string {
    return endLine(this.togetherCounts)
  },
  /** Go through the ones still open again, keeping what was talked about. */
  togetherAgain() {
    const t = this.together
    if (!t) return
    const items = t.items.filter((i) => this.inbox.some((x) => x.key === i.key))
    if (!items.length) return
    this.together = { items, at: 0, done: { ...t.done }, since: Date.now() }
    this.togetherPicked = []
    this.togetherDraft = ''
    this.logOnScreen()
    focusWhenVisible('together-q')
  },
  /** The open questions marked For a discussion. */
  get discussCount(): number {
    return this.inbox.filter((i) => this.discussOf(i)).length
  },
  waitingOf(item: InboxItem): WaitingState['items'][number] | undefined {
    if (item.entry < 0) return undefined
    const key = waitingKey(item.id, this.rawQuestion(item))
    return this.waiting.items.find((w) => w.key === key)
  },
  waitingLabel(item: InboxItem): string {
    const w = this.waitingOf(item)
    if (!w) return ''
    if (w.reask) return 'Waiting for your agent to ask it again'
    const names = waitingNames(w.for)
    return names.length ? `Waiting for ${names.join(', ')}` : 'Waiting for an answer'
  },
  /** Beside the Waiting for… icon: the name, since a name is content; nothing when it waits for anyone. */
  waitingShort(item: InboxItem): string {
    const w = this.waitingOf(item)
    if (w?.reask) return 'Ask again'
    const names = waitingNames(w?.for)
    return names.length > 1 ? `${names.length} people` : names[0] ?? ''
  },
  /** How many of the Inbox's questions wait for this person, for the microphone in Waiting for…. */
  personCount(p: string): number {
    return this.waitingFilters.find((f) => f.key === `@${p}`)?.count ?? 0
  },
  /** The Inbox scrolled: a hairline under its sticky header. */
  inboxScrolled: false,
  matchesWaiting(w: Waiting | undefined, filter?: string): boolean {
    const f = filter ?? this.waitingFilter
    if (!f || f === 'discuss') return true
    if (!w) return false
    if (f === 'general') return !w.for && !w.reask
    const name = f.slice(1).toLowerCase()
    return waitingNames(w.for).some((p) => p.toLowerCase() === name)
  },
  /** The Inbox as shown: the filter's questions only; without one, new questions first (the newest first), then the rest, waiting ones last. */
  get inboxShown(): InboxItem[] {
    const items = this.inbox.filter((i) => (this.waitingFilter === 'discuss' ? !!this.discussOf(i) : this.matchesWaiting(this.waitingOf(i))))
    if (this.waitingFilter) return items
    const fresh = items.filter((i) => this.isNewQuestion(i)).sort((a, b) => b.asked - a.asked)
    const rest = items.filter((i) => !this.isNewQuestion(i))
    return [...fresh, ...rest.filter((i) => !this.waitingOf(i)), ...rest.filter((i) => this.waitingOf(i))]
  },
  /**
   * When this browser last left the Inbox, per project: questions asked after
   * it are New, so a question your agent asked in a long reply is found at the
   * top, not among forty. Nothing is New the very first time.
   */
  inboxSeen: readStored<Record<string, number>>('grndwrk.inboxSeen', {}),
  isNewQuestion(item: InboxItem): boolean {
    const since = this.inboxSeen[this.projectLabel]
    return since !== undefined && item.asked > since
  },
  get newQuestionCount(): number {
    return this.inbox.filter((i) => this.isNewQuestion(i)).length
  },
  /** Leaving the Inbox: what was in it has been seen. */
  markInboxSeen() {
    this.inboxSeen = { ...this.inboxSeen, [this.projectLabel]: Date.now() }
    store('grndwrk.inboxSeen', this.inboxSeen)
  },
  /**
   * The filters worth offering: each person someone waits for, and the general
   * one, with how many questions (`count`) and, apart, how many blocking gaps
   * wait too (`gaps`): gaps are answered on the map, never gone through
   * together, so Go through and the microphone count questions only. `shown`
   * is the pill's count ("2 questions · 1 gap" when gaps wait too).
   */
  get waitingFilters(): { key: string; label: string; count: number; gaps: number; shown: string }[] {
    const asked = this.inbox.map((i) => this.waitingOf(i)).filter((w) => !!w)
    // A mark on a gap that closed or no longer blocks is left out.
    const gaps = this.waitingGapOwners.map((g) => this.waitingOf(this.gapItem(g))).filter((w) => !!w)
    const shown = (count: number, gaps: number) => {
      const g = `${gaps} ${gaps === 1 ? 'gap' : 'gaps'}`
      return !gaps ? String(count) : !count ? g : `${count} ${count === 1 ? 'question' : 'questions'} · ${g}`
    }
    const entry = (key: string, label: string, match: (w: Waiting) => boolean) => {
      const count = asked.filter(match).length
      const g = gaps.filter(match).length
      return { key, label, count, gaps: g, shown: shown(count, g) }
    }
    const out = this.waiting.people.map((p) => entry(`@${p}`, `Questions for ${p}`, (w) => this.matchesWaiting(w, `@${p}`))).filter((f) => f.count || f.gaps)
    const general = entry('general', 'Waiting for an answer', (w) => !w.for && !w.reask)
    const all = general.count || general.gaps ? [...out, general] : out
    const talk = this.discussCount
    return talk ? [{ key: 'discuss', label: 'For a discussion', count: talk, gaps: 0, shown: String(talk) }, ...all] : all
  },
  /** Whether a gap can be marked as waiting: open, blocking, and an id the waiting files take (`gap_` and a short slug). */
  gapCanWait(g: Gap | null): boolean {
    return !!g && g.severity === 'blocking' && !g.answered_by && WAITING_OWNER.test(g.id) && g.id.startsWith('gap_')
  },
  /** Thoughts with an open question the filter asks for, for the map. */
  get waitingNodeIds(): Set<string> {
    return cached('waitingNodeIds', () => {
      const keys = new Set(this.waitingFilter === 'discuss' ? this.discuss.map((d) => d.key) : this.waiting.items.filter((w) => this.matchesWaiting(w)).map((w) => w.key))
      return new Set(Object.values(this.nodes).filter((n) => questions(n.body).some((q) => q.open && keys.has(waitingKey(n.id, q.question)))).map((n) => n.id))
    })
  },
  /** Open blocking gaps: the only gaps that can wait for someone. */
  get waitingGapOwners(): Gap[] {
    return this.openGaps.filter((g) => g.severity === 'blocking')
  },
  /** The blocking gaps the filter asks for, for the Inbox. */
  get waitingGapsShown(): Gap[] {
    const ids = this.waitingGapIds
    return this.waitingGapOwners.filter((g) => ids.has(g.id))
  },
  /** Blocking gaps the filter asks for, for the map. */
  get waitingGapIds(): Set<string> {
    // For a discussion marks questions only: no gap is in that set.
    return cached('waitingGapIds', () => new Set(this.waitingFilter === 'discuss' ? [] : this.waitingGapOwners.filter((g) => !!this.waitingOf(this.gapItem(g)) && this.matchesWaiting(this.waitingOf(this.gapItem(g)))).map((g) => g.id)))
  },
  setWaitingFilter(f: string) {
    this.waitingFilter = f
    this.meetingFilter = ''
    if (f && this.selected && !this.waitingNodeIds.has(this.selected.id)) this.select(null)
    if (f && this.selectedGapId && !this.waitingGapIds.has(this.selectedGapId)) this.select(null)
  },
  /** Mark the question as waiting for anyone, or clear the whole waiting mark. */
  async setWaitingFor(item: InboxItem, clear = false) {
    this.waitingMenu = ''
    this.waitingName = ''
    await this.updateWaiting(item, { clear })
  },
  async selectWaitingPerson(item: InboxItem, name: string, selected = true) {
    if (this.waitingSaving) return
    if (selected && !this.waiting.personal_info) {
      this.waitingMenu = ''
      this.waitingAsk = { item, name }
      return
    }
    if (await this.updateWaiting(item, { person: { name, selected } })) {
      if (this.waitingName.trim() === name) this.waitingName = ''
      if (selected && this.waiting.personal_info !== 'yes') this.flash('Names stay on this Mac.')
    }
  },
  async updateWaiting(item: InboxItem, update: Pick<WaitingInput, 'clear' | 'person'>): Promise<boolean> {
    if (this.waitingSaving) return false
    this.waitingSaving = true
    try {
      this.waiting = await saveWaiting({ on: item.id, question: this.rawQuestion(item), ...update })
      return true
    } catch (err) {
      this.flash(errorText(err))
      return false
    } finally {
      this.waitingSaving = false
    }
  },
  /** Whether the map may hold people's names: answered once for the project, then the waiting name is saved. */
  async answerPersonalInfo(value: 'yes' | 'no') {
    const ask = this.waitingAsk
    this.waitingAsk = null
    try {
      this.waiting = await savePersonalInfo(value)
      this.project = await fetchProject()
      if (ask) await this.selectWaitingPerson(ask.item, ask.name)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Start an answer to the open gap from one of its suggestions. It can be edited before sending. */
  pickOption(text: string) {
    this.gapAnswer = text
    focusWhenVisible('gap-answer')
  },
  /** A guess from /survey is right: settle it, and answer its question if one is open. */
  async confirmGuess(id: string) {
    const n = this.nodes[id]
    if (!n) return
    // Each open question is answered on its own: a reply without a quote would be a remark.
    const body = questions(n.body)
      .filter((q) => q.open)
      .reduce((b, q) => appendAnswer(b, q, 'Yes, that is right.', today()), n.body)
    try {
      this.upsert(await updateNode(n.id, { status: 'settled', body }))
      this.flash('Confirmed and settled.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /**
   * "Enough for now": the person accepts the gap as it is. It becomes a
   * settled decision, so /readiness never raises it again, and it closes now
   * instead of waiting for a check.
   */
  async acceptGap() {
    const gap = this.selectedGap
    if (!gap) return
    const why = this.gapAnswer.trim()
    try {
      const node = await createNode({
        type: 'decision',
        status: 'settled',
        title: `Enough for now: ${gap.title}`,
        topic: gap.topic ?? '',
        page: gap.page ?? '',
        altitude: gap.altitude ?? 3,
        links: gap.near.filter((id) => this.nodes[id]),
        body: `${why ? why + '\n\n' : ''}Accepted as it is for now, from the gap "${gap.title}": ${gap.why}\n`,
        answers: gap.id,
      })
      this.upsert(node)
      this.readiness = await markGapAnswered(gap.id, node.id, true)
      this.answeredGapWaiting(gap)
      this.gapAnswer = ''
      this.flash('Accepted for now. /readiness will not raise it again.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  get blockingCount(): number {
    return this.openGaps.filter((g) => g.severity === 'blocking').length
  },
  /** What has been decided: decisions and settled thoughts, by topic. Shown outside the map. */
  get settledGroups(): { topic: string; nodes: GNode[] }[] {
    const settled = Object.values(this.nodes).filter((n) => n.status === 'settled' || (n.type === 'decision' && n.status !== 'parked'))
    const groups = new Map<string, GNode[]>()
    for (const n of settled) {
      const t = n.topic || 'no topic'
      groups.set(t, [...(groups.get(t) ?? []), n])
    }
    return [...groups.entries()]
      .sort(([a], [b]) => (a === 'no topic' ? 1 : b === 'no topic' ? -1 : a.localeCompare(b)))
      .map(([topic, nodes]) => ({ topic, nodes: nodes.sort((a, b) => b.altitude - a.altitude || a.title.localeCompare(b.title)) }))
  },
  setView(view: View) {
    // Leaving the Inbox: its questions have been seen, and only later ones are New next time. The first visit starts the clock.
    if ((this.view === 'focus' && view !== 'focus') || (view === 'focus' && this.inboxSeen[this.projectLabel] === undefined)) this.markInboxSeen()
    // Leaving focus for another page closes the card focus had open. The map keeps it, to see it in place.
    if (this.view === 'focus' && view !== 'focus' && view !== 'map') this.closePanel()
    // Documents are the product's own files, on the Mac: the page on a store has none.
    this.view = (view === 'docs' && !this.onMac) || (view === 'projects' && this.onMac) ? 'map' : view
    store('grndwrk.view', this.view)
    if (view === 'map') revealSelection()
    if (view === 'docs') void this.loadDocs()
  },
  // Documents: what steers your agent in the product, with what the last check found in each, readable and editable here.
  docs: [] as Doc[],
  docPath: readStored<string>('grndwrk.docPath', ''),
  doc: null as { path: string; text: string; exists: boolean; draft?: string } | null,
  async loadDocs() {
    this.docs = await fetchDocs()
    const keep = this.docs.find((d) => d.path === this.docPath) ?? this.docs[0]
    if (keep && (!this.doc || this.doc.path !== keep.path)) await this.openDoc(keep.path)
  },
  get openDocInfo(): Doc | null {
    return this.docs.find((d) => d.path === this.docPath) ?? null
  },
  /** The worst a check said about a document: missing, partly, or nothing to add. */
  docStatus(d: Doc): 'missing' | 'partly' | 'ok' | '' {
    if (d.blocked || !d.exists) return 'missing'
    const live = d.findings.filter((f) => f.status !== 'done')
    if (live.some((f) => f.status === 'missing')) return 'missing'
    if (live.length) return 'partly'
    return d.findings.length ? 'ok' : ''
  },
  /** What the checks found that is not in any document: things to write that have no file yet. */
  get docsUnplaced(): Foundation[] {
    const placed = new Set(this.docs.flatMap((d) => d.findings.map((f) => f.id)))
    return (this.readiness?.foundations ?? []).filter((f: Foundation) => f.status !== 'done' && !placed.has(f.id))
  },
  async openDoc(path: string) {
    this.docPath = path
    store('grndwrk.docPath', path)
    try {
      this.doc = await fetchDoc(path)
    } catch (err) {
      this.doc = null
      this.flash(errorText(err))
    }
  },
  async openDocEditor() {
    if (!this.doc?.exists) return
    try {
      await openDocInEditor(this.doc.path)
      this.flash(`Opened ${this.doc.path} in your editor`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** The open document's headings, to comment on one. */
  get docHeadings(): string[] {
    const t = this.doc ? (this.doc.exists ? this.doc.text : (this.doc.draft ?? '')) : ''
    return t.split('\n').filter((l) => /^#{1,4}\s+\S/.test(l)).map((l) => l.replace(/^#+\s+/, '').trim()).slice(0, 80)
  },
  /** Comments on documents: thoughts about one document, or one of its sections, for Claude to act on. */
  docSection: '',
  docComment: '',
  get docComments(): GNode[] {
    const path = this.docPath
    return Object.values(this.nodes).filter((n) => n.extra?.doc === path && n.status !== 'settled')
  },
  async commentOnDoc() {
    const text = this.docComment.trim()
    const d = this.openDocInfo
    if (!text || !d) return
    const first = text.split('\n')[0]
    try {
      const node = await createNode({
        title: first.length > 140 ? first.slice(0, 137) + '...' : first,
        type: 'idea',
        topic: 'documents',
        body: `About ${d.path}${this.docSection ? `, the section "${this.docSection}"` : ''}.${text !== first ? `\n\n${text}` : ''}\n`,
        doc: d.path,
        ...(this.docSection ? { doc_section: this.docSection } : {}),
      } as never)
      this.upsert(node)
      this.docComment = ''
      this.docSection = ''
      this.flash('Comment added. Copy prompt includes it.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async resolveDocComment(id: string) {
    try {
      this.upsert(await updateNode(id, { status: 'settled' }))
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** What to give your agent in the product for this document: what the check suggests, your comments, or to write it from the draft. */
  docPrompt(): string {
    const d = this.openDocInfo
    // A link or a folder named as a document is never one to write: writing it would follow the link.
    if (!d || d.blocked) return ''
    const comments = this.docComments.map((n) => `- ${n.extra?.doc_section ? `In the "${n.extra.doc_section}" section: ` : ''}${n.title}${n.body.split('\n').slice(2).join(' ').trim() ? `. ${n.body.split('\n').slice(2).join(' ').trim()}` : ''}`)
    const withComments = (lines: string[]) => (comments.length ? [...lines, '', 'My comments on it:', ...comments, '', 'When a comment is done, settle its thought in .grndwrk/nodes/ (status: settled).'] : lines)
    const live = d.findings.filter((f) => f.status !== 'done')
    if (!d.exists) {
      return withComments([
        `Create ${d.path} in this project${d.draft ? `, starting from the draft in .grndwrk/outputs/drafts/${d.draft}` : ''}.`,
        ...live.flatMap((f) => [f.suggestion, ...f.missing.map((m) => `- ${m}`)]).filter(Boolean),
        d.draft ? 'Answer the questions the draft leaves open with me first; do not guess them.' : '',
        'Link it from CLAUDE.md or AGENTS.md if your agent should read it.',
      ].filter(Boolean)).join('\n')
    }
    return withComments([
      `Update ${d.path}:`,
      ...live.map((f) => `- ${f.section ? `In the "${f.section.replace(/-/g, ' ')}" section: ` : ''}${f.missing.join('; ')}${f.suggestion ? `. ${f.suggestion}` : ''}`),
      'Change only what these points ask for, and keep the rest as it is.',
    ]).join('\n')
  },
  /** The rendered document, with the sections a check found something about marked. */
  docHtml(): string {
    const d = this.doc
    if (!d) return ''
    return md(d.exists ? d.text : (d.draft ?? ''))
  },
  /** Mark the headings a finding is about, after the document is drawn. Only text is set, never markup. */
  markDocSections(el: HTMLElement) {
    const info = this.openDocInfo
    const live = (info?.findings ?? []).filter((f) => f.section && f.status !== 'done')
    const slug = (t: string) => t.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-')
    for (const n of el.querySelectorAll('.doc-flag-note')) n.remove()
    el.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => {
      h.classList.remove('doc-flag')
      const hits = live.filter((f) => f.section === slug(h.textContent ?? ''))
      if (!hits.length) return
      h.classList.add('doc-flag')
      const note = document.createElement('div')
      note.className = 'doc-flag-note'
      note.textContent = hits.map((f) => `${f.title}: ${f.missing.join('; ') || f.status}`).join(' · ')
      h.after(note)
    })
  },
  /**
   * A comment pointed out on the phone, to be written here: open it with the
   * title selected, so typing replaces the placeholder.
   */
  writeComment(id: string, reply = false) {
    if (!this.nodes[id]) return
    this.goToNode(id)
    window.focus()
    // Rejected on the phone: what is still wrong goes in the thread, below the reject.
    if (reply) return focusWhenVisible('reply')
    this.selectTitle = true
    this.editingTitle = true
  },
  /** Open a thought in the map, from any view. */
  goToNode(id: string) {
    const node = this.nodes[id]
    if (!node) return
    if (!(this.scoped && this.inScope(node)) && !this.onAll && !samePage(pageOf(node, this.pageNames), this.currentPage)) this.showPage(pageOf(node, this.pageNames))
    if (this.view !== 'map') this.setView('map')
    // A fixed comment, or a thought the feedback filter hides: show what it belongs with.
    if (!this.visibleNodes.includes(node)) {
      const p = progressOfNode(node)
      this.setProgressFilter(p === 'done' || p === 'later' ? p : '')
    }
    this.select(id)
  },
  get verdictLabel(): string {
    const r = this.readiness
    if (!r?.report) return ''
    const blocking = r.gaps.filter((g) => g.severity === 'blocking' && !g.answered_by).length
    const verdict = r.report.verdict ?? 'checked'
    return verdict.charAt(0).toUpperCase() + verdict.slice(1) + (blocking ? ` · ${blocking} blocking` : '')
  },
  /**
   * The space between the side panels, for bars that float over the map.
   * An object, not a string: a string binding would replace the whole style
   * attribute and undo x-show.
   */
  get mapArea(): { left: string; right: string } {
    const wide = window.innerWidth >= 900
    const left = 64 + (this.view === 'map' && this.listOpen && wide ? 320 : 0)
    return { left: `${left}px`, right: `${this.rightInset}px` }
  },
  // The board and the outline: two ways to draw the same cards.
  get board(): Board {
    return cached('board', () => {
      // Inside one screen, its thoughts group by topic: the part's areas and features.
      // Inside one feature, a column per screen it touches, in its order, General first.
      const f = this.scopeFeature
      if (f) return buildBoard(this.visibleNodes, this.visibleGaps, this.visibleStories, { groupBy: 'page', cardGroup: this.cardGroup, screens: this.featureScreens(f), features: this.features, ordered: true })
      const groupBy = this.scopeScreen ? 'topic' : this.groupBy
      return buildBoard(this.visibleNodes, this.visibleGaps, this.visibleStories, { groupBy, cardGroup: this.cardGroup, screens: this.viewScreens, scope: this.scopeScreen, features: this.features })
    })
  },
  get outline(): OutlineSection[] {
    return cached('outline', () => {
      return buildOutline(this.board)
    })
  },
  /** How cards are grouped inside each column. Kept in the browser. */
  cardGroup: readStored<CardGroup>('grndwrk.cardGroup', 'level'),
  setCardGroup(group: CardGroup) {
    this.cardGroup = group
    store('grndwrk.cardGroup', group)
  },
  /** The feature a new section is being named for, as "<screen id>", and the one being renamed, as "<screen id>:<feature>". */
  addingFeature: '',
  /** The section a dragged card is over, with dropCell for its column. */
  dropSection: '',
  /** Whether any column of the board has a card in view. */
  boardHasCards(): boolean {
    return this.board.columns.some((c) => c.items.length)
  },
  dragStart(id: string, e: DragEvent) {
    this.dragId = id
    e.dataTransfer?.setData('text/plain', id)
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  },
  /** A dragged card over a section of a column. */
  dragOver(column: string, section: string) {
    if (!this.dragId) return
    this.dropCell = column
    this.dropSection = section
  },
  dragEnd() {
    this.dragId = null
    this.dropCell = ''
  },
  // Called by the page's expressions, which Alpine's CSP build reads without eval: no arrow
  // functions, statements, ?. or ?? there, so what needs them is a method here.
  // ++ page helpers ++
  /**
   * Plain text for x-markup, with each thought id in it (n_284d3k) a link
   * that opens that thought (openIdLink). The text is escaped first, so
   * nothing in it is ever read as markup, whoever wrote it.
   */
  idLinks(text: string): string {
    const t = document.createElement('template')
    t.content.append(String(text ?? ''))
    // `code` as code, as the rest of the thread shows it: on the escaped text, so only the backticks become markup.
    return linkIds(t.innerHTML.replace(/`([^`\n]+)`/g, '<code class="rounded bg-tint/8 px-1 font-mono">$1</code>'))
  },
  /** Focus the element with this id once it is drawn. */
  focusIdSoon(id: string) {
    void Alpine.nextTick(() => document.getElementById(id)?.focus())
  },
  /** The note on one step of a test, or ''. */
  stepNote(i: number, n: number): string {
    return this.testNote(i).steps?.[n] ?? ''
  },
  /** Whether the open card is a comment from the running product. */
  selectedIsComment(): boolean {
    return this.selected?.extra?.source === 'app'
  },
  /** What a partly done story still lacks, in words. */
  storyLeftText(): string {
    const all = this.selectedStory ? this.criteria(this.selectedStory) : []
    if (!all.length) return 'Partially done, without criteria saying what is left. Add them with Edit, or decide it is enough.'
    return `${all.filter((c) => !c.met).length} of ${all.length} criteria not met yet. Build the rest, call it enough as it is, or set it aside for now.`
  },
  /** The thoughts near the open gap that are on the map. */
  gapNear(): string[] {
    return this.selectedGap?.near.filter((id) => this.nodes[id]) ?? []
  },
  gapSuggestions() {
    return this.selectedGap?.suggestions ?? []
  },
  /** The title field, focused once drawn: all of it selected when just made, else the cursor at the end. */
  focusTitleSoon(el: HTMLTextAreaElement) {
    void Alpine.nextTick(() => {
      el.focus()
      if (this.selectTitle) el.select()
      else el.setSelectionRange(el.value.length, el.value.length)
      this.selectTitle = false
    })
  },
  /** The stories that came from the open card. */
  storiesFromSelected() {
    const id = this.selected?.id
    return id ? this.stories.filter((x) => x.from.includes(id)) : []
  },
  /** Pictures pasted or dropped into the open card's notes. A paste of text stays text. */
  attachFrom(e: ClipboardEvent | DragEvent, el: HTMLTextAreaElement) {
    const files = [...((e instanceof ClipboardEvent ? e.clipboardData?.files : e.dataTransfer?.files) ?? [])]
    if (!files.some((x) => x.type.startsWith('image/'))) return
    e.preventDefault()
    return this.attachImages(files, el)
  },
  /** The name in a sign-in link handed over, when it gives one. */
  handedName(): string {
    return this.session.handed?.name ?? ''
  },
  statusRowOpen(row: { open?: { kind?: string } }): string {
    if (row.open?.kind === 'focus') return this.inbox.length ? 'Answer in the Inbox' : 'Show on the map'
    return 'Open the screen'
  },
  designItems() {
    return this.readiness?.design ?? []
  },
  /** A thought's title, or its id (and what to add) when it is not in the map. */
  titleOr(id: string, missing = ''): string {
    return this.nodes[id]?.title ?? id + missing
  },
  /** Comments on a document that are not done yet. */
  openDocComments(path: string): number {
    return Object.values(this.nodes).filter((n) => n.extra?.doc === path && n.status !== 'settled').length
  },
  /** A number with its noun: 1 comment, 2 comments. */
  counted(n: number, one: string, many: string): string {
    return `${n} ${n === 1 ? one : many}`
  },
  docFindingsLeft() {
    return this.openDocInfo?.findings.filter((f) => f.status !== 'done') ?? []
  },
  /** A section's anchor as words. */
  sectionName(section: string | undefined): string {
    return (section || '').replace(/-/g, ' ')
  },
  /** Mark the sections a check is about once the document is drawn (doc and info only make it run again). */
  markDocSectionsSoon(el: HTMLElement, _doc?: unknown, _info?: unknown) {
    void Alpine.nextTick(() => this.markDocSections(el))
  },
  reportChecked(): string {
    return String(this.readiness?.report?.checked || '')
  },
  readinessFocus() {
    return this.readiness?.focus ?? []
  },
  blockingGaps() {
    return this.openGaps.filter((x) => x.severity === 'blocking')
  },
  statusPercent(): number {
    const s = this.projectStatus
    return s.total ? Math.round((s.done / s.total) * 100) : 0
  },
  /** How many of what is left must be done (missing) or should be done (partly). */
  statusLeft(status: 'missing' | 'partly'): number {
    return this.projectStatus.left.filter((r) => r.status === status).length
  },
  statusRowAction(row: { open?: { kind?: string } }): string {
    const kind = row.open?.kind
    if (kind === 'focus') return this.inbox.length ? 'Answer them' : 'Show on the map'
    return kind === 'screen' ? 'Open the screen' : 'Write it'
  },
  titlesOf(list: { title: string }[]): string {
    return list.map((x) => x.title).join(', ')
  },
  /** Settle a name from the select it was picked in, which goes back to empty. */
  settleFrom(name: string, select: HTMLSelectElement) {
    const to = select.value
    select.value = ''
    return this.settle(name, to)
  },
  readablePersonas() {
    return this.personaList.filter((p) => !p.error)
  },
  /** Words that are there, joined by a middle dot. */
  joinDot(parts: unknown[]): string {
    return parts.filter(Boolean).join(' · ')
  },
  /** Every segment as a card: the sorted ones, then the ones that cannot be read. */
  segmentCards() {
    return [...this.sortedSegments, ...this.segments.filter((s) => s.error)]
  },
  /** The kinds of segment to pick from, with the one a file has even when it is not among them. */
  segmentTypesWith(type: string | undefined): string[] {
    const all = [...this.segmentTypes] as string[]
    return !type || all.includes(type) ? all : [...all, type]
  },
  /** Personas that are in a segment at all. */
  personasIn(segment: string) {
    return this.personaList.filter((p) => p.segments[segment] && p.segments[segment].how !== 'none')
  },
  /** Employers to pick from, with the open persona's own. */
  employerChoices(): string[] {
    return [...new Set([...this.employers, ...(this.persona?.employer ?? [])])]
  },
  personaHow(segment: string): string {
    return this.persona?.segments[segment]?.how || ''
  },
  personaTitlesIn(segment: string): string {
    return (this.persona?.segments[segment]?.titles ?? []).join(', ')
  },
  /** Fit a text box to its text once it is drawn. */
  fitFieldSoon(el: HTMLTextAreaElement) {
    void Alpine.nextTick(() => this.fitField(el))
  },
  /** Open a screen in the sitemap. */
  openScreen(id: string) {
    this.selectScreen(id)
    this.setView('sitemap')
  },
  /** The open screen's audience that are personas. */
  screenPersonas(): string[] {
    return this.screen?.audience.filter((a) => this.personaFor(a)) ?? []
  },
  /** Names in the open screen's audience that are no persona yet. */
  looseAudience(): string[] {
    return this.screen?.audience.filter((a) => !this.personaFor(a)) ?? []
  },
  /** Rows for a text box: as many as it holds, at least so many. */
  rowsFor(lines: number, least: number): number {
    return Math.max(least, lines)
  },
  /** A screen's title, or its id when it is gone. */
  screenTitleOr(id: string): string {
    return this.screenById(id)?.title ?? `${id} (missing)`
  },
  /** A new feature from its form, which is emptied. */
  addFeatureFrom(screenId: string, form: HTMLFormElement) {
    const field = form.elements.namedItem('f') as HTMLInputElement | null
    void this.addFeature(screenId, field?.value ?? '')
    form.reset()
  },
  /** Waiting for… opens on a question, or closes. */
  toggleWaitingMenu(key: string) {
    this.waitingMenu = this.waitingMenu === key ? '' : key
    this.waitingName = ''
  },
  /**
   * Pictures pasted, dropped or picked with the file button: saved with their
   * owner (a thought, screen or persona), their Markdown added at the end of
   * into[field]. A paste without pictures is left to the box as text.
   */
  async picturesInto(into: Record<string, unknown>, field: string, owner: string, e: Event) {
    const files = picturesOf(e)
    if (!files.length) return
    const md = await this.uploadPictures(owner, files)
    into[field] = this.withPictures(String(into[field] ?? ''), md)
  },
  /** Pictures for a test note: the whole test, or one step's. */
  async testNotePictures(i: number, step: number | null, e: Event) {
    const files = picturesOf(e)
    if (!files.length || !this.selectedId) return
    const md = await this.uploadPictures(this.selectedId, files)
    const note = this.testNote(i)
    if (step === null) this.setTestNote(i, { general: this.withPictures(note.general ?? '', md) })
    else this.setTestNote(i, { step: [step, this.withPictures(note.steps?.[step] ?? '', md)] })
  },
  /** Enter without Shift (and not while composing): true, and the newline is not typed. */
  onEnter(e: KeyboardEvent): boolean {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return false
    e.preventDefault()
    return true
  },
  /** Whether this entry is being changed now. */
  editingEntry(run: string): boolean {
    return this.entryEdit?.run === run
  },
  toggleEditPick(option: string) {
    const edit = this.entryEdit
    if (edit) edit.picked = edit.picked.includes(option) ? edit.picked.filter((x) => x !== option) : [...edit.picked, option]
  },
  isWaitingFor(item: InboxItem, name: string): boolean {
    return this.matchesWaiting(this.waitingOf(item), `@${name}`)
  },
  /** Whether a thread has a question still open. */
  threadHasOpen(thread: { open?: boolean }[]): boolean {
    return thread.some((e) => e.open)
  },
  /** The sitemap's zoom as a percentage, for its field. */
  zoomPercent(): number {
    return Math.round(this.sitemapZoom * 100)
  },
  /** Zoom to what the field says, then show the zoom it became. */
  zoomFromField(field: HTMLInputElement) {
    this.zoomSitemap(Number.parseFloat(field.value))
    this.resetZoomField(field, true)
  },
  resetZoomField(field: HTMLInputElement, leave = false) {
    field.value = String(this.zoomPercent())
    if (leave) field.blur()
  },
  /** A picture's tooltip: the texts it shows, or its name. */
  shotTitle(shot: { key: string; texts?: string[] }): string {
    return shot.texts?.length ? `It shows: ${shot.texts.slice(0, 8).join(' · ')}` : shot.key
  },
  /** A screen's box in the drawn sitemap: compact or not, dropped on, open, led to, planned, hidden. */
  sitemapBoxClass(b: { id: string; screen: { status?: string } }): (string | false)[] {
    const open = this.screen
    const edge = this.dropOn === b.id ? 'border-accent ring-2 ring-accent' : open?.id === b.id ? 'border-accent ring-1 ring-accent' : open?.leads_to.includes(b.id) ? 'border-accent/50' : 'border-line hover:border-tint/25'
    return [this.sitemapCompact ? 'flex-col gap-1 px-1.5 py-1' : 'gap-2 px-3 py-2', edge, b.screen.status === 'planned' && 'border-dashed', this.hiddenIds.has(b.id) && 'opacity-50']
  },
  sitemapRowClass(id: string): (string | false)[] {
    const edge = this.dropOn === id ? 'bg-accent/20 ring-1 ring-accent' : this.screen?.id === id ? 'bg-tint/10' : 'hover:bg-tint/5'
    return [edge, this.hiddenIds.has(id) && 'opacity-50']
  },
  /** The width of a box's picture beside its text: narrower for a phone's. */
  sitemapShotStyle(screen: Screen): string {
    if (this.sitemapCompact) return ''
    const phone = (this.shotsOf(screen)[0]?.platform ?? 'web') !== 'web'
    return `width: ${Math.round((phone ? 38 : 64) * Math.min(1, this.sitemapZoom))}px`
  },
  /** Whether the open screen has a web route to open. */
  screenHasRoute(): boolean {
    return Boolean(this.screen?.code.some((c) => c.startsWith('/')))
  },
  /** A row of the list: the open card, the one picked with the keys while searching, a new one, or the rest. */
  listRowClass(id: string): string {
    if (this.selectedId === id) return 'bg-accent/25 text-fog'
    if (this.listRows[this.listIndex]?.id === id && this.query) return 'bg-tint/10 text-fog'
    if (this.freshIds.includes(id)) return 'bg-tint/10 text-fog'
    return 'text-fog/70 hover:bg-tint/5'
  },
  /** The views on the rail: [key, title, icon]; Documents only on the Mac. */
  railViews(): [string, string, string][] {
    const all: [string, string, string][] = [
      ['focus', "Inbox: your agent's questions", 'i-inbox'],
      ['map', 'Map', 'i-map'],
      ['sitemap', 'Sitemap: every screen and what it is for', 'i-screens'],
      ['personas', 'Personas: who the product is for', 'i-users'],
      ['readiness', 'Status: what is done and what is left', 'i-check'],
      ['docs', 'Documents: what steers your agent in the product, and what a check found in each', 'i-book'],
      ['deliverables', 'Deliverables', 'i-doc'],
    ]
    return all.filter((v) => this.onMac || v[0] !== 'docs')
  },
  relayPhones() {
    return this.relay.phones ?? []
  },
  relayInvites() {
    return this.relay.invites ?? []
  },
  /** A date as this browser writes dates. */
  dateOf(when: string | number): string {
    return new Date(when).toLocaleDateString()
  },
  /** Invite whoever the form names, then empty the field. */
  async inviteFrom(form: { name: string }) {
    if (!form.name.trim()) return
    await this.invite(form.name)
    form.name = ''
  },
  openScopeInSitemap() {
    this.scopeOpen = false
    if (this.scopeFeature) {
      this.setSitemapShow('features')
      this.selectFeature(this.scopeFeature.id)
    } else if (this.scope) this.selectScreen(this.scope)
    this.setView('sitemap')
  },
  viewPanelTitle(): string {
    if (this.viewPanel === 'main') return 'View settings'
    return this.viewRows.find((r) => r.key === this.viewPanel)?.name ?? ''
  },
  /** The panel's title: the report, a gap, a story or the open card. */
  panelTitle(): string {
    if (this.reportOpen) return 'Readiness report'
    if (this.selectedGap) return `Missing: ${this.selectedGap.title}`
    if (this.selectedStory) return `Story: ${this.selectedStory.title}`
    if (this.principleOpen) return `Principle: ${this.selected?.title ?? ''}`
    if (this.sharedPrinciple) return `Principle: ${this.sharedPrinciple.title}`
    return this.selected?.title ?? ''
  },
  /** A guiding principle is what the panel shows: said in its header, in amber like its dot under Principles. */
  get principleOpen(): boolean {
    return !this.reportOpen && !this.selectedGap && !this.selectedStory && !!this.selected && isPrinciple(this.selected)
  },
  /** A principle's row under Principles: amber when open, where a thought's row is blue. */
  principleRowClass(id: string): string {
    return this.selectedId === id ? 'bg-amber-300/15 text-fog' : 'text-fog/70 hover:bg-tint/5'
  },
  relayWaiting() {
    return this.relay.waiting ?? []
  },
  renamingFeature: '',
  /** Add a feature to a screen: an empty section to drop cards in. */
  async addFeature(screenId: string, name: string) {
    this.addingFeature = ''
    const s = this.screens.find((x) => x.id === screenId)
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!s || !clean) return
    if (s.features.some((f) => f.toLowerCase() === clean.toLowerCase())) return this.flash(`${s.title} already has ${clean}`)
    try {
      this.putScreen(await updateScreen(s.id, { features: [...s.features, clean] }))
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Rename a feature on its screen and every thought that names it. An empty name removes it; its thoughts keep no feature. */
  async renameFeature(screenId: string, from: string, to: string) {
    this.renamingFeature = ''
    const s = this.screens.find((x) => x.id === screenId)
    const name = to.replace(/\s+/g, ' ').trim()
    if (!s || name === from) return
    const same = (a: string) => a.toLowerCase() === from.toLowerCase()
    // The feature across screens of that name is renamed with it, everywhere (n_hzef23); removing it here leaves the feature.
    const file = name ? this.features.find((f) => !f.error && same(f.name)) : undefined
    if (file) {
      try {
        this.putFeature(await updateFeature(file.id, { name }))
        await this.carryFeatureName(from, name)
        this.flash(`Renamed to ${name}, on every screen it touches`)
      } catch (err) {
        this.flash(errorText(err))
      }
      return
    }
    try {
      const listed = s.features.some(same) || !name ? s.features : [...s.features, from]
      const features = name ? listed.map((f) => (same(f) ? name : f)) : listed.filter((f) => !same(f))
      this.putScreen(await updateScreen(s.id, { features: features.filter((f, i) => features.findIndex((g) => g.toLowerCase() === f.toLowerCase()) === i) }))
      const mine = Object.values(this.nodes).filter((n) => screenOf(n, this.screens) === s.id && same(featureOf(n)))
      for (const n of mine) this.upsert(await updateNode(n.id, { feature: name }))
      this.flash(name ? `Renamed to ${name}` : `Removed ${from}; its thoughts have no feature now`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** Set the open thought's feature. A new one is added to its screen's features. */
  async saveFeature(value: string) {
    const n = this.selected
    if (!n) return
    const name = value.replace(/\s+/g, ' ').trim()
    if (name === featureOf(n)) return
    try {
      this.upsert(await updateNode(n.id, { feature: name }))
      const s = this.screens.find((x) => x.id === screenOf(n, this.screens))
      // A feature across screens is not added to the screen's own list: it has a file of its own.
      const across = this.features.some((f) => !f.error && f.name.toLowerCase() === name.toLowerCase())
      if (s && name && !across && !s.features.some((f) => f.toLowerCase() === name.toLowerCase())) this.putScreen(await updateScreen(s.id, { features: [...s.features, name] }))
      this.flash('Saved')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  featureOf,
  /** The screen a thought is about, for the panel. */
  screenOf(n: GNode | null): string {
    return n ? screenOf(n, this.screens) : ''
  },
  /** A screen's features with how many thoughts each has, listed ones first, then any a thought names. */
  featuresOf(screen: Screen): { name: string; count: number }[] {
    const mine = Object.values(this.nodes).filter((n) => screenOf(n, this.screens) === screen.id)
    const names = [...screen.features]
    for (const n of mine) if (featureOf(n) && !names.some((f) => f.toLowerCase() === featureOf(n).toLowerCase())) names.push(featureOf(n))
    return names.map((name) => ({ name, count: mine.filter((n) => featureOf(n).toLowerCase() === name.toLowerCase()).length }))
  },
  /** Open a screen's part of the map with its thoughts grouped by feature. */
  workOnFeatures(id: string) {
    this.setCardGroup('feature')
    this.workOn(id)
  },
  /** For the open thought's Feature field: its screen's own features, then the features across screens (n_hzef23). */
  get selectedFeatures(): string[] {
    const n = this.selected
    const s = n ? this.screens.find((x) => x.id === screenOf(n, this.screens)) : null
    const out = [...(s?.features ?? [])]
    for (const f of this.featureList) if (!f.error && !out.some((x) => x.toLowerCase() === f.name.toLowerCase())) out.push(f.name)
    return out
  },
  setGroupBy(groupBy: GroupBy) {
    this.groupBy = groupBy
    store('grndwrk.groupBy', groupBy)
    revealSelection()
  },
  firstLine,
  setMapLayout(layout: MapLayout) {
    this.mapLayout = layout
    store('grndwrk.mapLayout', layout)
    revealSelection()
  },
  /** `V`: the next way to draw the map. */
  cycleLayout() {
    const keys = MAP_LAYOUTS.map((l) => l.key)
    const next = keys[(keys.indexOf(this.mapLayout) + 1) % keys.length]
    this.setMapLayout(next)
    this.flash(MAP_LAYOUTS.find((l) => l.key === next)!.name)
  },
  /** A card clicked in any layout: a thought, a ghost gap (gap:<id>) or a story (story:<id>). */
  clickCard(id: string) {
    if (id.startsWith('gap:')) return this.selectGap(id.slice(4))
    if (id.startsWith('story:')) return this.selectStory(id.slice(6))
    if (this.mode === 'link' && this.selectedId && id !== this.selectedId) void this.toggleLink(id)
    else this.select(id)
  },
  clickBackground() {
    if (this.mode !== 'link') this.select(null)
  },
  /** Linked to the open card, so it lights up on the board. */
  isLinked(id: string): boolean {
    return !!this.selected?.links.includes(id)
  },
  /** Kept for the templates: nothing is dimmed now that the Inbox is a page of its own. */
  dimmed(_id: string): boolean {
    return false
  },
  /**
   * Dropping a card in another column moves it to that screen (or General),
   * or that topic. Dropped on another card, it also takes that card's level.
   */
  async moveCard(id: string, column: string, altitude?: number, section?: string) {
    const node = this.nodes[id]
    this.dragId = null
    this.dropCell = ''
    if (!node || node.error) return
    const board = this.board
    const col = board.columns.find((c) => c.key === column)
    const changes: NodeInput = {}
    let where = ''
    // Dropped in a section: it takes that feature, topic or type, like a card moved between groups in Notion.
    const sec = section !== undefined ? col?.sections.find((x) => x.key === section) : undefined
    if (sec && board.cardGroup === 'feature' && sec.key !== featureOf(node).toLowerCase()) {
      changes.feature = sec.key ? sec.name : ''
      where = sec.key ? `to ${sec.name}` : 'to no feature'
    } else if (sec && board.cardGroup === 'topic' && topicKey(node.topic) !== topicKey(sec.name) && board.groupBy !== 'topic') {
      changes.topic = sec.key ? sec.name : ''
      where = `to ${changes.topic || 'no topic'}`
    } else if (sec && board.cardGroup === 'type' && sec.key && node.type !== sec.key) {
      changes.type = sec.key as NodeType
      where = `to ${sec.key}`
    }
    if (board.groupBy === 'feature') {
      // Columns by feature (n_hzef23): the column is the feature the card takes.
      if (column !== featureOf(node).toLowerCase()) {
        changes.feature = column && col ? col.name : ''
        where = [where, changes.feature ? `to ${changes.feature}` : 'to no feature'].filter(Boolean).join(', ')
      }
    } else if (board.groupBy === 'page' && !this.scopeScreen) {
      const now = typeof node.extra?.screen === 'string' ? node.extra.screen : ''
      if (now !== column) {
        changes.screen = column
        // A feature belongs to its screen: on another screen, the card keeps one only when dropped in one of its sections.
        // Working on a feature across screens, it keeps that one: the feature touches the new screen too.
        if (changes.feature === undefined && featureOf(node) && !this.scopeFeature) changes.feature = ''
        where = [where, `to ${col?.name ?? 'General'}`].filter(Boolean).join(', ')
      }
    } else if (topicKey(node.topic) !== column) {
      changes.topic = column && col ? col.name : ''
      where = `to ${changes.topic || 'no topic'}`
    }
    if (altitude !== undefined && node.altitude !== altitude) {
      changes.altitude = altitude
      where = [where, `to ${ALTITUDE_WORDS[altitude]}`].filter(Boolean).join(', ')
    }
    if (!Object.keys(changes).length) return
    try {
      this.upsert(await updateNode(id, changes))
      this.markFresh(id)
      this.flash(`Moved ${where}`)
    } catch (err) {
      this.flash(errorText(err))
    }
  },

  get linkedNodes(): GNode[] {
    const sel = this.selected
    if (!sel) return []
    return sel.links.map((id) => this.nodes[id]).filter(Boolean)
  },

  // Data from the server. Responses and events both land here, in any order.
  replaceAll(nodes: GNode[]) {
    this.nodes = Object.fromEntries(nodes.map((n) => [n.id, n]))
    if (this.selectedId && !this.nodes[this.selectedId]) this.select(null)
    else if (this.selected) this.syncDraft()
  },
  upsert(node: GNode) {
    // The same thought again (a save's answer, then the server saying the file changed): nothing to redraw.
    // Swapping it in anyway made every view built on the thoughts work itself out again, a pause in a big map.
    const before = this.nodes[node.id]
    if (before && JSON.stringify(before) === JSON.stringify(node)) return
    this.nodes[node.id] = node
    if (node.id === this.selectedId) this.syncDraft()
  },
  removeLocal(id: string) {
    if (!this.nodes[id]) return
    delete this.nodes[id]
    if (id === this.selectedId) {
      this.select(null)
      if (!deleting.has(id)) this.flash('That node was deleted on disk')
    }
  },

  /** What to focus on next, the most important first, without what was set aside. */
  get focusItems(): FocusItem[] {
    return (this.readiness?.focus ?? []).filter((f) => !f.later)
  },
  /** Focus items set aside with Not now. */
  get focusSetAside(): FocusItem[] {
    return (this.readiness?.focus ?? []).filter((f) => f.later)
  },
  /** Not now, or bring one back. */
  async focusLater(id: string, later: boolean) {
    try {
      this.readiness = await setFocusLater(id, later)
      this.flash(later ? 'Set aside. Bring it back under the Focus box.' : 'Back in the Focus box.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  async loadReadiness() {
    try {
      this.readiness = await fetchReadiness()
    } catch {
      // Offline: the next reconnect loads it.
    }
  },
  /** Close whatever the right panel shows. */
  closePanel() {
    this.select(null)
    this.reportOpen = false
    this.sharedPrincipleId = ''
  },
  openReport() {
    this.select(null)
    this.reportOpen = true
    this.setDetailsMinimized(false)
  },
  /** Go to a gap in the map: its page, the map view, and its ghost card in view. */
  showGapInMap(id: string) {
    const gap = this.readiness?.gaps.find((g) => g.id === id)
    if (!gap) return
    if (gap.page && !this.onAll && !samePage(gap.page, this.currentPage)) {
      this.currentPage = gap.page
      store('grndwrk.page', gap.page)
    }
    this.view = 'map'
    store('grndwrk.view', 'map')
    this.selectGap(id)
  },
  selectGap(id: string) {
    this.select(null)
    this.selectedGapId = id
    this.gapAnswer = ''
    this.setDetailsMinimized(false)
    revealSelection()
  },
  /**
   * Write about a gap. Either way the text becomes a thought where the gap
   * sits. Only "this answers it" marks the gap for /readiness to check; a
   * remark leaves it open.
   */
  async answerGap(closes = true) {
    const gap = this.selectedGap
    const title = this.gapAnswer.trim()
    if (!gap || !title) return
    try {
      const links = gap.near.filter((id) => this.nodes[id])
      // The thought keeps its context: which gap it answers and why that gap mattered.
      const body = `Answer to the gap "${gap.title}": ${gap.why}\n`
      const node = await createNode({ title, topic: gap.topic ?? '', page: gap.page ?? '', altitude: gap.altitude ?? 3, links, body, answers: gap.id, ...(gap.screen ? { screen: gap.screen } : {}) })
      this.upsert(node)
      this.markFresh(node.id)
      if (closes) {
        this.readiness = await markGapAnswered(gap.id, node.id)
        this.answeredGapWaiting(gap)
      }
      this.gapAnswer = ''
      this.flash(closes ? 'Marked as answered. /readiness decides if it closes.' : 'Added as a thought. The gap stays open.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },

  select(id: string | null) {
    if (id) {
      this.reportOpen = false
      void this.loadProof(id)
    }
    this.sharedPrincipleId = ''
    if (this.selectedGapId) {
      this.selectedGapId = null
    }
    if (this.selectedStoryId) {
      this.selectedStoryId = null
    }
    // Each card keeps its own half typed reply, so an answer never lands on the wrong card.
    if (this.selectedId !== id) {
      if (this.selectedId) replyDrafts.set(this.selectedId, this.reply)
      this.reply = (id && replyDrafts.get(id)) || ''
      this.replyStatus = ''
    }
    if (this.selectedId && unsaved.has(this.selectedId) && this.selectedId !== id) {
      this.flash('Some edits on the last card were not saved. grndwrk is offline.')
    }
    this.flushAll()
    this.selectedId = id
    this.deleteArmed = false
    this.captureLinked = true
    this.editingTitle = false
    if (!id) this.mode = 'normal'
    pending.clear()
    this.editing = null
    this.syncDraft()
    if (id) revealSelection()
  },

  /** Copy the node into the panel, except fields the person is busy with. */
  syncDraft() {
    const node = this.selected
    if (!node) return
    for (const f of FIELDS) {
      if (f === this.editing || pending.has(f)) continue
      ;(this.draft as Record<DraftField, unknown>)[f] = f === 'page' ? pageOf(node, this.pageNames) : node[f]
    }
  },

  // Capture bar
  /** What the Add bar adds: a thought, or a story. */
  captureKind: readStored<'thought' | 'story'>('grndwrk.captureKind', 'thought'),
  setCaptureKind(kind: 'thought' | 'story') {
    this.captureKind = kind
    store('grndwrk.captureKind', kind)
  },
  async submitCapture() {
    const parsed = parseCapture(this.capture)
    if (!parsed) return
    const raw = this.capture
    const linkTo = this.selected && !this.selected.error && this.captureLinked ? this.selected : null
    this.capture = ''

    // A story comes from a thought: the open one, or a new thought with the same words.
    if (this.captureKind === 'story') {
      try {
        let from = linkTo
        if (!from) {
          const page = this.onAll ? '' : this.currentPage
          from = await createNode({ title: parsed.title, type: 'feature', page, ...this.partFields() })
          this.upsert(from)
        }
        const st = await createStory({ title: parsed.title, from: [from.id] })
        this.putStory(st)
        this.selectStory(st.id)
        this.editStoryText()
        this.flash(linkTo ? `Story from "${linkTo.title}"` : 'Story added, with a thought it comes from')
      } catch (err) {
        if (!this.capture) this.capture = raw
        this.flash(errorText(err))
      }
      return
    }

    // The same thought twice is almost always a second Enter. Point at the first one instead.
    const same = Object.values(this.nodes).find((n) => sameTitle(n.title, parsed.title))
    if (same) {
      this.markFresh(same.id)
      this.flash(`Already in the map: "${same.title}"`)
      return
    }

    try {
      // A thought linked to the open node joins its topic too.
      // New thoughts land on the page in view, or next to the node they link to.
      const page = linkTo ? linkTo.page : this.onAll ? '' : this.currentPage
      const part = this.partFields()
      const screen = part.screen ?? (typeof linkTo?.extra?.screen === 'string' ? linkTo.extra.screen : undefined)
      // And its feature, when it is about the same screen (or the feature worked on).
      const feature = part.feature ?? (linkTo && screen && linkTo.extra?.screen === screen ? featureOf(linkTo) : '')
      const node = await createNode({ ...parsed, links: linkTo ? [linkTo.id] : [], topic: linkTo?.topic ?? '', page, ...(screen ? { screen } : {}), ...(feature ? { feature } : {}) })
      this.upsert(node)
      this.markFresh(node.id)
      this.flash(`Added to ${node.topic || 'no topic'}`)
    } catch (err) {
      // Give the text back so nothing typed is lost.
      if (!this.capture) this.capture = raw
      this.flash(errorText(err))
    }
  },
  /** A thought typed at the foot of a topic column: it joins that topic, on the page and part in view. The field stays, for the next one. */
  async addInColumn(column: string, field: HTMLInputElement) {
    const parsed = parseCapture(field.value)
    if (!parsed) return
    const raw = field.value
    const col = this.board.columns.find((c) => c.key === column)
    field.value = ''
    const same = Object.values(this.nodes).find((n) => sameTitle(n.title, parsed.title))
    if (same) {
      this.markFresh(same.id)
      this.flash(`Already in the map: "${same.title}"`)
      return
    }
    try {
      const page = this.onAll ? '' : this.currentPage
      const node = await createNode({ ...parsed, links: [], topic: column && col ? col.name : '', page, ...this.partFields() })
      this.upsert(node)
      this.markFresh(node.id)
      this.flash(`Added to ${node.topic || 'no topic'}`)
    } catch (err) {
      if (!field.value) field.value = raw
      this.flash(errorText(err))
    }
  },

  // Panel editing
  focusField(f: DraftField) {
    this.editing = f
  },
  blurField(f: DraftField) {
    if (this.editing === f) this.editing = null
    this.flush(f)
  },
  /** Save a field after a short pause in typing, or right away for select fields. */
  edit(f: DraftField, immediate = false) {
    pending.add(f)
    clearTimeout(timers.get(f))
    if (immediate) this.flush(f)
    // After a pause of a little over a second, not 0.4: in a big map taking in a save takes a moment,
    // and a pause in typing that short fell mid-sentence. Leaving the field, or the tab, saves at once.
    else timers.set(f, setTimeout(() => this.flush(f), 1200))
  },
  async flush(f: DraftField) {
    clearTimeout(timers.get(f))
    timers.delete(f)
    const id = this.selectedId
    if (!id || !pending.has(f)) return
    const value = this.draft[f]
    if (f === 'title' && !String(value).trim()) {
      // A node always needs a title. Keep the old one until something is typed.
      pending.delete(f)
      if (this.editing !== f) this.syncDraft()
      return
    }
    try {
      const node = await updateNode(id, { [f]: value })
      // Only clear the flag if nothing newer was typed while this was in flight.
      if (this.draft[f] === value && !timers.has(f)) pending.delete(f)
      this.upsert(node)
    } catch (err) {
      // Keep what was typed. It is saved again when the connection is back.
      unsaved.add(id)
      this.flash(`Not saved yet: ${errorText(err)}`)
    }
  },
  flushAll() {
    for (const f of [...pending]) void this.flush(f)
  },
  /** After a reconnect: save whatever could not be saved while offline. */
  retryUnsaved() {
    if (this.selectedId && unsaved.has(this.selectedId)) {
      unsaved.clear()
      this.flushAll()
    }
  },

  /** `[` and `]`: move the open node one altitude step. */
  nudgeAltitude(delta: number) {
    const sel = this.selected
    if (!sel || sel.error) return
    const next = Math.min(5, Math.max(1, this.draft.altitude + delta))
    if (next === this.draft.altitude) return
    this.draft.altitude = next
    this.edit('altitude', true)
  },

  markFresh(id: string) {
    if (!this.freshIds.includes(id)) this.freshIds.push(id)
    clearTimeout(freshTimers.get(id))
    freshTimers.set(
      id,
      setTimeout(() => {
        this.freshIds = this.freshIds.filter((f) => f !== id)
      }, 4000),
    )
  },

  setNotes(notes: string) {
    this.draft.body = replaceNotes(this.draft.body, notes)
    this.edit('body')
  },
  /** Paste or drop images into the notes: upload each and put its markdown at the cursor. */
  async attachImages(files: File[], field: HTMLTextAreaElement) {
    const id = this.selectedId
    const images = files.filter((f) => f.type.startsWith('image/'))
    if (!id || !images.length) return false
    let at = field.selectionStart ?? this.notesText.length
    for (const file of images) {
      try {
        const { markdown } = await uploadImage(id, file)
        const notes = this.notesText
        const before = notes.slice(0, at)
        const piece = `${before && !before.endsWith('\n') ? '\n' : ''}${markdown}\n`
        this.setNotes(before + piece + notes.slice(at))
        at += piece.length
      } catch (err) {
        this.flash(errorText(err))
      }
    }
    return true
  },
  /** Add a reply to the thread. The text stays in the box until it is saved. */
  async sendReply(answer?: { q: Question; text: string }) {
    const text = (answer ? answer.text : this.reply).trim()
    const id = this.selectedId
    if (!text || !id || this.sending) return
    // An answer quotes its question; the reply box writes a remark, which answers nothing.
    const target = answer && this.replyQuestion(this.draft.body, { entry: answer.q.entry, index: answer.q.index })
    if (answer && !target) return
    const body = target ? appendAnswer(this.draft.body, target, text, today()) : appendEntry(this.draft.body, 'you', text, today())
    this.sending = true
    this.replyStatus = 'Saving...'
    try {
      clearTimeout(timers.get('body'))
      timers.delete('body')
      const node = await updateNode(id, { body })
      pending.delete('body')
      if (!answer) replyDrafts.delete(id)
      if (this.selectedId === id) {
        this.draft.body = body
        if (!answer) this.reply = ''
      }
      this.replyStatus = ''
      this.upsert(node)
      if (target) this.offerUndo(id, body, node.body, target, 'thread')
    } catch (err) {
      this.replyStatus = `Not saved: ${errorText(err)}`
      console.error('Reply not saved', err)
    } finally {
      this.sending = false
    }
  },
  /** Open the next card with a question, moving to its page if needed. */
  nextQuestion() {
    const ids = this.questionIds
    if (!ids.length) return
    const at = this.selectedId ? ids.indexOf(this.selectedId) : -1
    const id = ids[(at + 1) % ids.length]
    const node = this.nodes[id]
    if (!(this.scoped && this.inScope(node)) && !this.onAll && !samePage(pageOf(node, this.pageNames), this.currentPage)) this.showPage(pageOf(node, this.pageNames))
    this.select(id)
  },

  showPage(page: string) {
    // Choosing a page goes back to the whole product.
    if (this.scope) {
      this.scope = null
      store('grndwrk.scope', null)
    }
    this.currentPage = page
    store('grndwrk.page', page)
  },
  async addPage() {
    const name = this.newPage.trim()
    this.addingPage = false
    this.newPage = ''
    if (!name) return
    if (!this.pageNames.some((p) => samePage(p, name))) {
      try {
        this.project = await savePages([...this.pageNames, name])
      } catch (err) {
        return this.flash(errorText(err))
      }
    }
    this.showPage(this.pageNames.find((p) => samePage(p, name)) ?? name)
  },

  setDetailsMinimized(min: boolean) {
    this.detailsMinimized = min
    store('grndwrk.detailsMinimized', min)
  },

  isCollapsed(key: string): boolean {
    // While searching, every match shows.
    return !this.query && !!this.collapsed[key]
  },
  toggleGroup(key: string) {
    this.collapsed = { ...this.collapsed, [key]: !this.collapsed[key] }
    store('grndwrk.collapsed', this.collapsed)
  },

  // List and search
  /** `/`: show the list if it is collapsed and put the cursor in search. */
  openList() {
    this.setListOpen(true)
    // The search sits with the topics: folded away, they open with it.
    if (!this.topicsOpen) this.setTopicsOpen(true)
    this.searchOpen = true
    this.listIndex = 0
    focusWhenVisible('search')
  },
  setTheme(theme: Theme) {
    this.theme = theme
    store('grndwrk.theme', theme)
    applyTheme(theme)
  },
  setListOpen(open: boolean) {
    this.listOpen = open
    if (!open) this.query = ''
    store('grndwrk.listOpen', open)
  },
  /** Esc in search clears it and gives the keys back to the map. */
  leaveSearch() {
    this.query = ''
    this.listIndex = 0
    this.searchOpen = false
  },
  moveList(delta: number) {
    const count = this.listRows.length
    if (count) this.listIndex = (this.listIndex + delta + count) % count
  },
  chooseRow(id?: string) {
    const row = id ? this.nodes[id] : this.listRows[this.listIndex]
    if (row) this.select(row.id)
  },

  // Links
  toggleLinkMode() {
    if (!this.selected || this.selected.error) return
    this.mode = this.mode === 'link' ? 'normal' : 'link'
  },
  async toggleLink(otherId: string) {
    const sel = this.selected
    if (!sel || sel.error || otherId === sel.id) return
    const links = sel.links.includes(otherId) ? sel.links.filter((l) => l !== otherId) : [...sel.links, otherId]
    try {
      this.upsert(await updateNode(sel.id, { links }))
    } catch (err) {
      this.flash(errorText(err))
    }
  },

  // Deleting takes two presses, so a stray key never loses a thought.
  requestDelete() {
    if (!this.selectedId || this.selected?.error) return
    if (this.deleteArmed) return void this.confirmDelete()
    this.deleteArmed = true
    clearTimeout(deleteTimer)
    deleteTimer = setTimeout(() => (this.deleteArmed = false), 3000)
  },
  async confirmDelete() {
    const id = this.selectedId
    if (!id) return
    clearTimeout(deleteTimer)
    pending.clear()
    deleting.add(id)
    try {
      await deleteNode(id)
      this.removeLocal(id)
    } catch (err) {
      this.flash(errorText(err))
    } finally {
      deleting.delete(id)
    }
  },

  // Answered too quickly: Undo for a few seconds (the button in the message, or Cmd+Z / Ctrl+Z
  // outside a field), which reopens the question with the answer back in its box; later,
  // Change on your own entry in a thread, keeping the old one crossed out or overwriting it.
  /** The answer just given, while it can be taken back. */
  undoAnswer: null as null | { owner: string; run: string; text: string; key: string; inboxKey: string; options: string[]; note: string },
  /** Answers put back in their boxes after an undo, by `<owner>:<entry>:<index>` (`inbox:` first in the Inbox). */
  answerBack: {} as Record<string, { picked: string[]; words: string }>,
  /** Your entry being changed in a thread. */
  entryEdit: null as null | { owner: string; run: string; words: string; options: string[]; picked: string[]; saving: boolean; suffix?: string },
  /** After an answer is saved: offer to take it back, naming the entry file the server wrote. */
  offerUndo(owner: string, before: string, after: string, q: { entry: number; index: number; options: string[] }, where: 'thread' | 'inbox', inboxKey = '', message = 'Answered.') {
    const had = new Set(splitBody(before).entries.map((e) => e.run))
    const e = splitBody(after).entries.filter((x) => x.who === 'you' && x.run && !had.has(x.run)).at(-1)
    if (!e?.run) return this.flash(message)
    const note = `${message} Undo with ${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘Z' : 'Ctrl+Z'}.`
    const key = `${where === 'inbox' ? 'inbox:' : ''}${owner}:${q.entry}:${q.index}`
    this.undoAnswer = { owner, run: e.run, text: e.text, key, inboxKey, options: q.options, note }
    this.meetingUndo = null
    this.flash(note)
    clearTimeout(noteTimer)
    clearTimeout(undoTimer)
    noteTimer = setTimeout(() => (this.note = ''), UNDO_MS)
    undoTimer = setTimeout(() => (this.undoAnswer = null), UNDO_MS)
  },
  /** Take back the answer just given: the question opens again, with the answer in its box. */
  async undoLast() {
    if (this.meetingUndo) return this.undoMeetingLast()
    const u = this.undoAnswer
    if (!u) return
    this.undoAnswer = null
    clearTimeout(undoTimer)
    try {
      this.putOwner(await undoEntry(u.owner, u.run, u.text))
      const back = splitAnswer(u.options, this.youParts(u.text).rest || u.text)
      this.answerBack[u.key] = back
      if (u.inboxKey) this.inboxDrafts[u.inboxKey] = back.words
      this.flash('Taken back. Your answer is in the box again.')
    } catch (err) {
      this.flash(errorText(err))
    }
  },
  /** An answer put back after an undo, for the box with this key; taken once. */
  takeBack(key: string): { picked: string[]; words: string } | null {
    const back = this.answerBack[key]
    if (!back) return null
    delete this.answerBack[key]
    return back
  },
  /** A thought, screen, persona or segment as the server sent it back after a change to its thread. */
  putOwner(o: ThreadOwner) {
    if (o.kind === 'node') {
      this.upsert(o.item)
      // The open card keeps notes typed but not saved yet; its thread is the server's.
      if (this.selectedId === o.item.id) this.draft.body = replaceNotes(o.item.body, splitBody(this.draft.body).notes)
    } else if (o.kind === 'screen') this.putScreen(o.item)
    else if (o.kind === 'persona') this.putPersona(o.item)
    else if (o.kind === 'feature') this.putFeature(o.item)
    else this.segments = this.segments.map((s) => (s.id === o.item.id ? o.item : s))
  },
  /** Change your own entry: its words, without the question it quotes. */
  startChange(owner: string, e: Entry) {
    if (!e.run || e.who !== 'you') return
    const { quote, rest } = this.youParts(e.text)
    // An answer to a question with options: the options again, with what was picked ticked.
    const body = (this.nodes[owner] ?? this.screens.find((s) => s.id === owner) ?? this.personas.find((p) => p.id === owner) ?? this.segments.find((s) => s.id === owner) ?? this.features.find((f) => f.id === owner))?.body ?? ''
    const q = quote ? questions(body).find((x) => sameQuestion(x.question, quote)) : undefined
    const options = q?.options ?? []
    const back = splitAnswer(options, quote ? rest : e.text)
    this.entryEdit = { owner, run: e.run, words: back.words, options, picked: back.picked, saving: false }
    focusWhenVisible('entry-edit')
  },
  /** Save the change: keep the old answer (crossed out) beside the new one, or overwrite it. */
  async saveChange(keep: boolean) {
    const edit = this.entryEdit
    const words = answerText(edit?.options ?? [], edit?.picked ?? [], edit?.words ?? '')
    if (!edit || !words || edit.saving) return
    edit.saving = true
    try {
      this.putOwner(await changeEntry(edit.owner, edit.run, `${words}${edit.suffix ?? ''}`, keep))
      this.entryEdit = null
      this.flash(keep ? 'Saved as a new answer. The old one stays, crossed out.' : 'Changed.')
    } catch (err) {
      edit.saving = false
      this.flash(errorText(err))
    }
  },
  /** What a changed entry says about itself. */
  changeLabel(e: Entry): string {
    if (e.superseded) return 'Changed, see below'
    if (e.retake) return 'Changed after your agent read it. It takes it up on its next run.'
    if (e.afterClaude) return 'Changed after your agent read it, taken up'
    return e.changed ? 'Changed' : ''
  },

  flash(text: string) {
    this.note = text
    clearTimeout(noteTimer)
    noteTimer = setTimeout(() => (this.note = ''), 4000)
  },
})

/**
 * Markdown as HTML for x-markup. Sanitized: files can hold text from anyone who
 * sent a comment, quoted by Claude into a report or a brief. Stricter than
 * DOMPurify's defaults: no styles, forms or embedded content (they can restyle
 * or cover the map, say hide a pairing request), no Alpine attributes (kept out
 * even though x-markup starts nothing on what it inserts), and pictures only from grndwrk itself,
 * so rendering a file never tells another server that it was opened.
 */
export function md(text: string): string {
  return DOMPurify.sanitize(marked.parse(text, { async: false }) as string, SANITIZE)
}

const SANITIZE = {
  FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'svg', 'math', 'iframe', 'object', 'embed', 'video', 'audio', 'source', 'link', 'meta', 'base', 'template', 'dialog'],
  // No class either: the map's own classes (fixed inset-0 z-50) would let a file draw a fake panel over the map.
  FORBID_ATTR: ['style', 'class', 'srcset', 'action', 'formaction', 'autofocus', 'tabindex', 'id', 'name'],
  ALLOW_DATA_ATTR: false,
}


DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
  // Alpine's own attributes: x-data, x-init, :href, @click.
  if (/^(x-|:|@)/i.test(data.attrName)) data.keepAttr = false
})
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'IMG') {
    // Only one exact picture of the map (pictures.ts), as one canonical path; anything else loads nothing.
    const path = picturePath(node.getAttribute('src') ?? '', { shots: !PAGE })
    node.removeAttribute('src')
    // On the page the picture is read with the token (watchPictures): no address for the browser to ask with its cookies.
    if (path && PAGE) node.setAttribute('data-store-src', path)
    else if (path) node.setAttribute('src', `/${path}`)
  }
  if (node.tagName === 'A') {
    const href = node.getAttribute('href') ?? ''
    // A path starting with a backslash after the slash is read as '//host' by browsers: outside too.
    if (/^(https?:|[/\\]{2})/i.test(href)) {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer')
    } else if (href && !/^(#|\/|\.)/.test(href)) node.removeAttribute('href')
  }
})

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

const NODE_ID = /\b(n_[a-z0-9]{4,8})\b/g

/** What a thought, screen or feature is called, cut to a glance; '' when the map does not have it. */
function titleOf(id: string, max = 60): string {
  const t = state.nodes[id]?.title ?? state.screens.find((x) => x.id === id)?.title ?? state.features.find((x) => x.id === id)?.name ?? ''
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}\u2026` : t
}

/**
 * Node ids in rendered text, like (n_bz8p), become links to the thought.
 * Done on the parsed text nodes, never on the HTML as a string: a rewrite of
 * sanitized markup can turn an attribute's text into live markup again.
 */
function linkIds(html: string): string {
  if (!html.includes('n_')) return html
  const t = document.createElement('template')
  t.innerHTML = html
  const walk = document.createTreeWalker(t.content, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!(n.parentElement?.closest('a, code, pre')) && NODE_ID.test((n as Text).data)) texts.push(n as Text)
    NODE_ID.lastIndex = 0
  }
  for (const text of texts) {
    const parts = text.data.split(NODE_ID)
    const frag = document.createDocumentFragment()
    parts.forEach((part, i) => {
      if (i % 2 === 0) {
        if (part) frag.append(part)
        return
      }
      const a = document.createElement('a')
      a.href = '#'
      a.className = 'node-link'
      a.dataset.node = part
      // The thought by its title, the id on hover: an id alone means nothing at a glance.
      const title = titleOf(part)
      a.textContent = title ? `\u201C${title}\u201D` : part
      a.title = part
      frag.append(a)
    })
    text.replaceWith(frag)
  }
  return t.innerHTML
}

function stripFrontmatter(text: string): string {
  return text.replace(/^---\n[\s\S]*?\n---\n?/, '')
}

export type Theme = 'system' | 'light' | 'dark'

function readTheme(): Theme {
  const t = readStored<string>('grndwrk.theme', 'system')
  return t === 'light' || t === 'dark' ? t : 'system'
}

/** The colors follow the system (prefers-color-scheme) unless <html> has .light or .dark. */
export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('light', theme === 'light')
  document.documentElement.classList.toggle('dark', theme === 'dark')
}

/**
 * A QR code as one SVG path in a square of its module count, drawn by the map:
 * no markup from elsewhere. The encoder loads only when someone is invited.
 */
async function qrPath(text: string): Promise<string> {
  const { default: qrcode } = await import('qrcode-generator')
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
  return `${n}|${d}`
}

/** Layout choices are remembered per browser. Storage can be blocked, so fall back quietly. */
function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}
function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The setting still applies for this visit.
  }
}


/**
 * Focus a field as soon as Alpine has shown it, so keys typed right away land
 * in the field. Falls back to waiting a few frames if it is still hidden.
 */
function focusWhenVisible(id: string, tries = 20, select = false) {
  Alpine.nextTick(() => {
    const el = document.getElementById(id)
    if (el && el.offsetParent !== null) {
      el.focus()
      if (select) (el as HTMLInputElement).select?.()
      return
    }
    if (tries > 0) requestAnimationFrame(() => focusWhenVisible(id, tries - 1, select))
  })
}

/** Scroll the open card into view on the board or the outline. */
function revealSelection() {
  Alpine.nextTick(() => {
    const id = state.selectedId ?? (state.selectedGapId ? `gap:${state.selectedGapId}` : null)
    if (!id) return
    for (const el of document.querySelectorAll<HTMLElement>(`[data-card="${CSS.escape(id)}"]`)) {
      if (el.offsetParent !== null) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    }
  })
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

Alpine.store('gw', state)
