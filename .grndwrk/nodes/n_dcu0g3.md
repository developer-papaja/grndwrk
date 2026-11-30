---
id: n_dcu0g3
type: decision
title: Release numbers are never skipped, and each release gets a focused security review first
topic: security
page: Product
altitude: 4
links: [n_s8cfb8]
status: settled
created: 2026-11-18
by: Måns Brengesjö
---
A staged version that is not ready is rejected on npm and the same number staged again, never left behind for the next one. Before tagging, the changes since the last release get a focused security review by reviewers who did not write them, and every finding is checked and fixed or explained; the full checks CI runs (`npm run typecheck`, lint, build, tests) pass locally first.

Decided 2026-11-18 for 0.4.3: rejected and staged again after testing; a review of three areas found a stall in the server, a race in Android pictures and secure sheets pictured, fixed in 908dad0 and d36acb1; the first tag failed on the page's type check and was moved to 6163e69.
