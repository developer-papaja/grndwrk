---
id: n_5j4azj
type: decision
title: Agents build the whole feature in one go, after asking more questions, never in small steps
topic: working with Claude
page: Product
altitude: 4
links: [n_j9etd3, n_izim2g]
status: settled
created: 2026-12-09
---
Decided in this session (not committed): when asked to build a feature, the agent asks what it needs to know first, in the map, and then builds the whole thing, not "the smallest version first" or a plan in steps, and never swaps a part for a cheaper stand-in. A partial version is harder to test, steps across long sessions make things weird, and shrinking it often builds the wrong thing. Testing can still change the plan; that is the exception.
