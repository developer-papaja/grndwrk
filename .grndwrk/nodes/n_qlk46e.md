---
id: n_qlk46e
type: idea
title: On a phone, tapping text with the web Comment button opened no comment card
topic: comments
page: Feedback
screen: p_40zs7s
altitude: 1
links: [n_cs5yiu]
status: settled
created: 2026-12-01
built: 2026-12-01
summary: "Built and tried on your iPhone: a tap now opens the card; the hint says Tap on a phone."
---
Found while testing --tailscale on an iPhone: after Comment, a tap on a line of text highlighted it, but the card with the field and Send never opened, so nothing could be sent. iOS Safari sends no click for a tap on something it does not count as clickable (plain text), and the button opened the card on click. This holds for any phone using the web button, also on a staging site through the relay or the store, not only over Tailscale. The hint also said "Click ... Esc to stop", which a phone has neither of.

## Thread

**Claude** · 2026-12-01
Fixed in `overlay/feedback.js` (not committed yet). A finger now picks when it is lifted (pointerup), only when it did not move, so scrolling the page still works and picks nothing; the click that may follow is swallowed. On a phone the hint says "Tap what you want to comment on. Tap Comment again to stop."

To test:
1. On an iPhone, open the product with the Comment button, tap Comment, then tap a line of text. The comment card opens with the field and Send to grndwrk. [agent: you did this on your iPhone over Tailscale, and "Now I can leave a comment!!" arrived with its picture]
2. While picking, scroll the page with a finger. Nothing is picked until you tap without moving.
3. Tap a button on the page while picking. The card opens on the button and the page's own button does not act.
4. On the Mac, click to pick as before; Esc still stops. [agent: picked and sent a comment with the mouse in Chrome on the ts.net address]
