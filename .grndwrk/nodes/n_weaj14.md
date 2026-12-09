---
id: n_weaj14
type: question
title: The commands and the map's rules disagree about a thought's summary
topic: working with Claude
page: Product
altitude: 2
links: []
status: settled
created: 2026-12-01
built: 2026-12-01
---
Found by a test agent running /challenge on 2026-12-01. The commands say to leave a card's own file untouched when all they add is a thread entry, so two people adding to a thread never collide in git. The map's rules say to set `summary:` in that same file whenever the agent adds to a thought's thread. The agent followed the command and left the summary out of date.

## Thread

**Claude asks** · 2026-12-01
Which should win when an agent only adds a thread entry?

Options:
- Update the summary line too: only that one line changes, so a clash in git is rare and small (recommended)
- Leave the card's file alone: the summary may lag until the next real change
