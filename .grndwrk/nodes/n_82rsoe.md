---
id: n_82rsoe
type: decision
title: An agent in a product's repo never changes grndwrk itself; it uses the store grndwrk ships and reports what is missing
topic: the map
page: Feedback
altitude: 4
links: [n_rzscb1, n_htewko]
status: settled
created: 2026-12-21
by: Måns Brengesjö
---
Decided on 2026-12-21, when an agent setting up a store for a product asked whether it could write its own function and change `overlay/store.js` in this repo. The person said no to the second.

- The store's function in a product's repo is the one grndwrk ships, copied by `grndwrk store firebase` into `tools/grndwrk-firebase/`, never one written by hand. Settings such as the region are changed in that copy.
- An agent working for a product never edits grndwrk's own code. When grndwrk lacks something, it says what fails, what it expected and how to see it, and the work is done in this repo, with its map, tests and security review.
- What such an agent reported on 2026-12-21 is in the map as thoughts: the product's own login (n_14ess3), the setup in one go (n_rzscb1), the first sync (n_o995tl) and a responsive map (n_hgqhow).
