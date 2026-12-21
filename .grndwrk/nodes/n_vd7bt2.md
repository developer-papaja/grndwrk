---
id: n_vd7bt2
type: feature
title: A Firebase store keeps its map, whichever command syncs it
topic: comments
page: Feedback
altitude: 2
status: open
created: 2026-12-21
by: Måns Brengesjö
built: 2026-12-21
summary: "Built, and changed after the security review: start and store sync agree on the store, and its map is kept. Yours to test."
---
Found by a team on 0.7.5 and 0.7.6, while it set up the Firebase store in an existing project:

- `grndwrk store firebase` wrote the folder's name as `map` in a store.json that already named the team's map, so a new, empty map was made beside it.
- `grndwrk store sync` gave the adapter the folder's name, `grndwrk start` project.md's `name`. The sync's identity held that name, so each switch between the two started the sync afresh, and then the store's older files win over newer local ones (kept in the per-user store-conflicts/). A rename in the map did the same.
