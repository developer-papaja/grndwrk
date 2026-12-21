---
id: n_567clr
type: constraint
title: A meeting deleted while it is transcribed never stops grndwrk
topic: the map
page: Feedback
altitude: 1
status: open
created: 2026-12-21
by: Måns Brengesjö
built: 2026-12-21
summary: "Built: the background transcription lets a deleted meeting go; yours to test."
---
Found 2026-12-21, when a test failed once on CI: Stop starts transcribing in the background, and when the meeting's folder is gone before it writes `meeting.json` (a test's temp folder, or Delete the meeting while it transcribes), the write failed with nothing to catch it, which can end grndwrk.

## Thread

**Claude** · 2026-12-21
`transcribe` (src/server/meeting.ts) now never throws: a meeting whose folder is gone is let go, any other failure is logged.

To test:
1. Record a short meeting in the map, press Stop, and while it says transcribing, delete the meeting from the Inbox (More, Delete the meeting). grndwrk keeps running and the map stays connected. [at: map]
2. Run `npx vitest run test/meeting-record.test.ts`. [automated: test/meeting-record.test.ts "lets a meeting go that was deleted while it was transcribed, and never throws"]
