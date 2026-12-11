---
id: n_uqm4ki
type: decision
title: Make proposals starts your agent in Claude Code's restricted mode, with grndwrk's own /meeting words
topic: security
page: Product
altitude: 2
links: [n_izim2g, n_dcu0g3]
status: settled
created: 2026-12-11
---
Decided in d5923be, from the security review before 0.7.0: a transcript is words from whoever was there, so the agent it is given to must not be able to do more than write that meeting's proposals. Your own Claude Code settings could widen it, and it could read files outside the project. Now it runs with --restricted and only the file tools, writes only proposals.json (and transcript.md), and gets the shipped /meeting instructions as its prompt, since restricted mode reads no project commands and a repository then cannot change them. A Claude Code without restricted mode is not started.
