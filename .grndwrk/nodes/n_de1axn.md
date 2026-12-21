---
id: n_de1axn
type: constraint
title: For a discussion works in the thread panels of thoughts, screens and personas
topic: working with Claude
page: Feedback
altitude: 1
links: [n_j9etd3]
status: open
created: 2026-12-21
by: Måns Brengesjö
built: 2026-12-21
summary: "Built: the button had never worked in those panels; yours to test."
---
Found 2026-12-21: the map logged "Undefined variable: wi" whenever a thread panel showed an open question. The For a discussion button there sat outside the `waitingItem` block that gives it the question, so a click did nothing. The Inbox's button worked.

## Thread

**Claude** · 2026-12-21
Each of the three buttons (thought, screen, persona) now sits in a `waitingItem` of its own (ui/index.html).

To test:
1. Open a thought with an open question on the map and press For a discussion (the chat bubbles) under the question. It turns amber, and the Inbox's For a discussion filter lists it. Press it again: it is off. [at: map] [agent: Playwright in Chromium, marked and unmarked, no errors in the console]
2. Do the same on a screen's question in the Sitemap and a persona's question in Personas. [at: map] [agent: same run, both marked and unmarked]
3. Open the Inbox and the map with the browser's console open: no "Undefined variable: wi". [at: map] [agent: none after the fix, 4 before]
