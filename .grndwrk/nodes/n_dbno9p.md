---
id: n_dbno9p
type: decision
title: A project says once whether it ships versions or deploys, and the agent recommends which
topic: stories
page: Product
screen: p_6nmjgc
feature: Releases
altitude: 3
links: [n_rls4vq]
status: settled
created: 2026-11-18
by: Måns Brengesjö
---
`ships:` in project.md is `versions`, `deploys` or `not yet`. A deploy release is a day something went live, named by its date; history from before the first release is filled in per version tag, per change of the declared version, or per week of commits for deploys, never as one lump. Without `ships:`, /release recommends one from what the project shows and asks. Planning releases ahead waits. Checked against the sixteen grndwrk projects on the person's Mac.

Decided in 908dad0.
