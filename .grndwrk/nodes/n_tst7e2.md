---
id: n_tst7e2
type: decision
title: The agent goes through its own test steps first, as written and to the end, in the real product
topic: working with Claude
page: Feedback
altitude: 3
links: [n_uvdxr1, n_1da3ew]
status: settled
created: 2026-11-27
by: Måns Brengesjö
---
Decided on 2026-11-27, after the disabled button fix (n_0bujq3) was first checked only on a test page: before handing steps over, the agent goes through each one as written and to its end, the way the person will, in the real product through grndwrk (the --app proxy, the phone package, the map), and says which steps it could not try and why. A step tried only in part, or somewhere else, says so in its mark. Written into the map's rules (templates/CLAUDE.md, Work to test), the root block init adds (rootRules in src/init.ts), /feedback and /decisions. Not committed yet.
