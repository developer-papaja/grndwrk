import { state } from './state'

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export function bindKeys(captureInput: () => HTMLElement | null, actions: { layout: () => void }) {
  window.addEventListener('keydown', (e) => {
    // Cmd+Z (Ctrl+Z on Windows) outside a field takes back the answer just given.
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && state.undoAnswer && !isTyping(e.target)) {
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
    // Reviewing a meeting: Cmd+Enter adds from anywhere, even a field.
    if (state.meetingReview && state.view === 'focus' && !state.meetingReview.done && (e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      void state.reviewAdd()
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

    // Reviewing a meeting, outside a field: move, tick, pick what an answer does, open, read the transcript.
    if (state.meetingReview && state.view === 'focus' && !isTyping(e.target) && !state.viewing) {
      const k = e.key
      if (state.meetingReview.done) {
        if (k === 'Escape') state.exitMeetingReview()
        else return
      } else if (k === 'j' || k === 'ArrowDown') state.reviewStep(1)
      else if (k === 'k' || k === 'ArrowUp') state.reviewStep(-1)
      else if (k === 'X') state.reviewToggleGroup()
      else if (k === 'x' || k === ' ') state.reviewToggle()
      else if (k === '1') state.setReviewOutcome('answer')
      else if (k === '2') state.setReviewOutcome('note')
      else if (k === '3') state.setReviewOutcome('unclear')
      else if (k === 'e') state.reviewEditTitle()
      else if (k === 't') state.reviewShowTranscript()
      else if (k === '?') state.meetingReview.keys = !state.meetingReview.keys
      else if (k === 'Enter') state.reviewOpen(state.meetingReview.focus)
      else if (k === 'Escape') {
        // One layer at a time: the menu, the open item, the transcript, then the review.
        const r = state.meetingReview
        if (r.menu) r.menu = ''
        else if (r.keys) r.keys = false
        else if (r.open) r.open = ''
        else if (r.transcript) r.transcript = false
        else state.exitMeetingReview()
      }
      else return
      e.preventDefault()
      return
    }

    // Together, outside the answer box: numbers pick options, arrows step, Enter answers, Esc leaves.
    if (state.together && state.view === 'focus' && !isTyping(e.target) && !state.viewing) {
      const k = e.key
      if (/^[1-9]$/.test(k)) state.togetherPick(Number(k) - 1)
      else if (k === 'ArrowRight') state.togetherStep(1)
      else if (k === 'ArrowLeft') state.togetherStep(-1)
      else if (k === 'Enter') void state.togetherAnswer()
      else if (k === 'Escape') (state.togetherStopAsk ? (state.togetherStopAsk = false) : state.exitTogether())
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
