---
id: n_0gveg6
type: idea
title: A thread entry an agent names wrongly is lost without a word
topic: working with Claude
page: Product
altitude: 2
links: [n_3a54rv]
status: settled
created: 2026-12-07
built: 2026-12-07
summary: "Built, not committed: check names a misnamed entry, the map reads one without the dash, and the rules show an example name."
---
Found in a pull request on 2026-12-04: a contributor's agent named a thread entry `1796379490060e6.md`, without the dash. The map read only `<ms>-<two characters>.md`, so it left the entry out, steps to test and all, and `grndwrk check`, which agents run after writing, said nothing.