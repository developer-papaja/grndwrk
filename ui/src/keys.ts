import { state } from './state'

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export function bindKeys(captureInput: () => HTMLElement | null, actions: { layout: () => void }) {
  window.addEventListener('keydown', (e) => {
    // Cmd+Z (Ctrl+Z on Windows) outside a field takes back the answer just given.
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && (state.undoAnswer || state.meetingUndo) && !isTyping(e.target)) {
      e.preventDefault()
      void state.undoLast()
      return
    }
    // Going through questions together: Alt and a number changes who is at the keyboard, also while typing.
    if (state.together && state.view === 'focus' && e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code)) {
      e.preventDefault()
      state.typistAt(Number(e.code.slice(5)) - 1)
      return
    }
    // Together: Alt and an arrow steps from anywhere, the answer box too.
    if (state.together && state.view === 'focus' && e.altKey && !e.metaKey && !e.ctrlKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !state.meetAsk) {
      e.preventDefault()
      if (e.key === 'ArrowRight') state.togetherNext()
      else state.togetherStep(-1)
      return
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return

    // A picture open on top of everything takes the keys: Esc closes, arrows step.
    if (state.viewing) {
      if (e.key === 'Escape') state.closeShot()
      else if (e.key === 'ArrowLeft') state.stepShot(-1)
      else if (e.key === 'ArrowRight') state.stepShot(1)
      e.preventDefault()
      return
    }

    // The agent's clips open in their viewer: it takes the keys, except while a note is written in it.
    if (state.proofView && !isTyping(e.target)) {
      state.proofKey(e)
      return
    }

    // A meeting in the Inbox (n_izim2g): with a meeting item focused, outside a field, its keys; Esc closes its layers first.
    if (state.view === 'focus' && !state.together && !isTyping(e.target) && !state.viewing && meetingKey(e)) {
      e.preventDefault()
      return
    }

    // Starting a meeting: its popover keeps the keys (Enter starts, Esc closes, both on the popover itself).
    if (state.meetAsk) {
      if (e.key === 'Escape') {
        e.preventDefault()
        state.closeMeetAsk()
      }
      return
    }

    // Together, in the answer box: the arrows step only while it is empty.
    if (state.together && state.view === 'focus' && e.target instanceof HTMLTextAreaElement && e.target.id === 'together-answer' && !e.target.value && !e.shiftKey) {
      if (e.key === 'ArrowRight') state.togetherNext()
      else if (e.key === 'ArrowLeft') state.togetherStep(-1)
      else return
      e.preventDefault()
      return
    }

    // Together, outside the answer box: numbers pick options, arrows step, Enter answers, R records, M marks, Esc leaves.
    if (state.together && state.view === 'focus' && !isTyping(e.target) && !state.viewing) {
      const k = e.key
      // A focused button keeps Enter and Space as its own click.
      if ((k === 'Enter' || k === ' ') && e.target instanceof HTMLButtonElement) return
      if (/^[1-9]$/.test(k)) state.togetherPick(Number(k) - 1)
      else if (k === 'ArrowRight') state.togetherNext()
      else if (k === 'ArrowLeft') state.togetherStep(-1)
      else if (k === 'Enter') void state.togetherAnswer()
      else if (k === 'r' || k === 'R') state.recordTogether()
      else if ((k === 'm' || k === 'M') && state.recHere) state.markMeeting()
      else if ((k === 'a' || k === 'A') && state.liveShown) void state.liveAsk()
      else if (k === 'Escape') (state.togetherStopAsk ? (state.togetherStopAsk = '') : state.exitTogether())
      else return
      e.preventDefault()
      return
    }

    // The Inbox, outside a field: J and K move between questions, D marks the focused one For a discussion,
    // M starts a meeting on the questions in view, G goes through them without recording.
    if (state.view === 'focus' && !state.together && !isTyping(e.target) && !state.viewing) {
      const k = e.key.toLowerCase()
      const card = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-inbox]') : null
      if (k === 'j' || k === 'k') {
        const cards = [...document.querySelectorAll<HTMLElement>('#inbox > [data-inbox]')]
        const at = card ? cards.indexOf(card) : -1
        const next = cards[k === 'j' ? Math.min(cards.length - 1, at + 1) : Math.max(0, at - 1)]
        next?.focus()
        next?.scrollIntoView({ block: 'nearest' })
      } else if (k === 'd' && card) state.toggleDiscussKey(card.dataset.inbox ?? '')
      else if (k === 'm') state.meetOn()
      else if (k === 'g') state.startTogether()
      else return
      e.preventDefault()
      return
    }

    if (isTyping(e.target)) {
      // Esc leaves the field. Every other key belongs to the field.
      if (e.key === 'Escape') (e.target as HTMLElement).blur()
      return
    }

    switch (e.key) {
      case 'n':
      case 'N':
        e.preventDefault()
        captureInput()?.focus()
        break
      case 'l':
      case 'L':
        state.toggleLinkMode()
        break
      case '/':
        e.preventDefault()
        state.openList()
        break
      // A card hidden by another view (selectionInView) is never changed or closed by a key.
      case '[':
        if (state.selectionInView) state.nudgeAltitude(-1)
        break
      case ']':
        if (state.selectionInView) state.nudgeAltitude(1)
        break
      case 'v':
      case 'V':
        if (state.view === 'map') actions.layout()
        break
      case 'Delete':
      case 'Backspace':
        e.preventDefault()
        if (state.selectionInView) state.requestDelete()
        break
      case 'Escape':
        if (state.view === 'focus') state.setView('map')
        else if (state.mode === 'link') state.toggleLinkMode()
        else if (state.selectionInView && (state.selectedId || state.selectedGapId || state.selectedStoryId || state.reportOpen)) state.closePanel()
        break
    }
  })
}

/**
 * The keys of a meeting group in the Inbox, when a meeting item (its row or
 * card) has the focus: J K step, Space opens, Enter adds, Backspace leaves
 * out, 1 2 3 pick what it does, E changes the words, T the transcript,
 * Shift+Enter adds its section, ? the keys. Esc closes the keys, a menu, the
 * transcript and the open card, in that order. Returns whether it took the key.
 */
function meetingKey(e: KeyboardEvent): boolean {
  const k = e.key
  if (k === 'Escape') {
    if (state.meetingKeys) state.meetingKeys = ''
    else if (state.meetingMenu) state.meetingMenu = ''
    else if (state.meetingTranscriptFor) state.closeMeetingTranscript()
    else if (state.meetingOpen) {
      const key = state.meetingOpen
      state.meetingOpen = ''
      state.focusMeetingRow(key)
    } else return false
    return true
  }
  const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-mitem]') : null
  const hit = el ? state.meetingItemByKey(el.dataset.mitem ?? '') : null
  if (!hit) return false
  // The row's own Add and Leave out buttons keep Enter and Space as their click.
  if ((k === 'Enter' || k === ' ') && e.target instanceof HTMLButtonElement && !e.target.hasAttribute('data-mrow')) return false
  const { m, i } = hit
  const open = i.state === 'open'
  if (k === 'j' || k === 'ArrowDown') state.stepMeeting(1)
  else if (k === 'k' || k === 'ArrowUp') state.stepMeeting(-1)
  else if (k === ' ') state.toggleMeetingItem(m, i)
  else if (k === 'Enter' && e.shiftKey) {
    const sec = state.meetingSections(m).find((x) => x.items.includes(i))
    if (sec) void state.addMeetingSection(m, sec)
  } else if (k === 'Enter' && open) void state.addMeetingItem(m, i)
  else if (k === 'Backspace' && open) void state.leaveOutMeetingItem(m, i)
  else if (/^[1-3]$/.test(k) && open) {
    const choice = state.meetingChoices(i)[Number(k) - 1]
    if (!choice) return false
    state.setMeetingOutcome(m, i, choice.key)
  } else if ((k === 'e' || k === 'E') && open) state.editMeetingItem(m, i)
  else if (k === 't' || k === 'T') void state.showMeetingTranscript(m, i)
  else if (k === '?') state.meetingKeysToggle(m.id)
  else return false
  return true
}
