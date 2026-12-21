---
id: n_hgqhow
type: constraint
title: The map stays responsive when many files change at once
topic: the map
page: Feedback
altitude: 2
status: open
created: 2026-12-21
by: Måns Brengesjö
---
Found 2026-12-21: after an agent wrote about 160 files and switched git branches, Chrome said "Page Unresponsive". Loading the map blocked the page for about 3.7 s, and each file event redrew the map (`ui/src/main.ts` handles every `node:*` and `file:change` event on its own).

Wanted: file events that arrive together become one update, and loading a large map does not block the page for seconds. Measure first, on a map of a few thousand files and a branch switch.
