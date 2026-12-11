---
id: n_r5h5om
type: question
title: What must run before a change to the map's page or the Comment button counts as checked?
topic: working with Claude
topic_by: claude
page: Product
altitude: 2
links: [n_exhy0w]
status: open
created: 2026-12-11
---
Nothing opens the map or the Comment button in a browser in the tests, and this Mac has no browser tool for the agent, so every step there is tried by hand.

## Thread

**Claude asks** · 2026-12-11
What must run before a change to the map's page or the Comment button counts as checked?

Options:
- A Playwright test in test/e2e for each change, run in GitHub Actions, marked [automated: ...]
- The agent clicks through it with Playwright MCP and saves a clip per step in proof/, marked [agent: ...]
- Both: a few end-to-end tests for the main flows, the agent's clicks for the rest
- Keep it by hand: the agent hands those steps to you
