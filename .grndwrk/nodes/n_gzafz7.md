---
id: n_gzafz7
type: question
title: Agent reports show up as questions in the Inbox
topic: working with Claude
altitude: 2
links: [n_x0i6]
status: open
created: 2026-12-08
by: Måns Brengesjö
summary: "Found from your answers on n_f4z880, n_fg89wy and n_htewko: reports written as questions. A fix that changes n_x0i6 waits for your yes."
---
Three entries ("The security audit (run-5) found ... Fixed: ...") showed in the Inbox though they ask nothing. The agent wrote them as questions on purpose: a plain agent entry closes every open question above it (decided in n_x0i6, 2026-10-03, so an agent can close questions a session answered). Writing a report under an open question would have closed it, so the agent wrote the report as a question instead.
