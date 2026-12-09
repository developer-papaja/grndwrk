// grndwrk: a caption over the page while your agent records a step of its own test (n_1mp8q0).
// Add it with Playwright as context.addInitScript({ content }), then before and after each step:
// page.evaluate(([o, el]) => window.__gwCaption({ ...o, mark: el }), [{ step, of, id, text, check, seen, ok }, elementHandle])

window.__gwCaption = ({ step, of, id, text, check, seen, ok, mark }) => {
  let c = document.getElementById('grndwrk-proof')
  if (!c) { c = document.createElement('div'); c.id = 'grndwrk-proof'; c.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483647;padding:12px 16px;border-radius:12px;background:rgba(17,17,17,.94);color:#fff;font:15px/1.45 system-ui,sans-serif;pointer-events:none;box-shadow:0 8px 30px rgba(0,0,0,.35)'; document.documentElement.append(c) }
  const line = (t, css) => { const d = document.createElement('div'); d.textContent = t; d.style.cssText = css; return d }
  c.replaceChildren(line(`Step ${step} of ${of}${id ? ' · ' + id : ''}`, 'font-size:12px;opacity:.6'), line(text, 'font-weight:600'), line(`Checking: ${check}`, 'opacity:.85'))
  if (seen) c.append(line(`${ok ? '✓' : '✕'} Seen: ${seen}`, `font-weight:600;color:${ok ? '#4ade80' : '#fb7185'}`))
  // One mark at a time, wherever it is (also inside a shadow root, which querySelector does not reach).
  if (window.__gwMarked && window.__gwMarked !== mark) { window.__gwMarked.style.outline = ''; window.__gwMarked.style.outlineOffset = '' }
  window.__gwMarked = mark || null
  if (mark) { mark.style.outline = '3px solid #0d99ff'; mark.style.outlineOffset = '3px' }
  // The caption keeps clear of what it marks: beside it when it is narrow, else above or below it.
  const r = mark ? mark.getBoundingClientRect() : null
  const W = window.innerWidth
  Object.assign(c.style, { left: '16px', right: '16px', top: 'auto', bottom: '16px' })
  if (r && r.width < W * 0.6) {
    if (r.left + r.width / 2 > W / 2) c.style.right = `${Math.max(16, W - r.left + 24)}px`
    else c.style.left = `${Math.min(W - 280, r.right + 24)}px`
  } else if (r && r.bottom > window.innerHeight * 0.55) Object.assign(c.style, { top: '16px', bottom: 'auto' })
}
