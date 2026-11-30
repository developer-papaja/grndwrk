---
id: n_tmk1r4
type: decision
title: A team map is read with the project's own key, read only, and writes nothing back yet
topic: the map
page: Feedback
altitude: 3
links: [n_f4z880]
status: settled
created: 2026-11-30
by: Måns Brengesjö
---
Decided while building step 1 of n_f4z880 (not committed yet):

- grndwrk reaches the team map with the project's own token, and only on the same store (`sharedAddress`). A store lets the read and write members of a project read the team map that project names, never change it (Firebase: `readerVia`). A commenter never learns the team map.
- A project without `product:` is its own product, by its name. Nothing is written into the team map's `products:` yet, since step 1 only fetches.
- The team map is fetched while the map runs and by `grndwrk store sync` too, so an agent has `.grndwrk/shared/` without the map open.
- A principle marked Not for this project stays listed, crossed out, and the agent is told it does not apply.
