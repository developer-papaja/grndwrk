---
id: n_8xepg9
type: feature
title: A focused test mode that goes through everything ready to test, one at a time
topic: working with Claude
altitude: 3
links: [n_exhy0w, n_j9etd3, n_1mp8q0, n_uvdxr1]
status: open
created: 2026-12-22
by: Måns Brengesjö
summary: "Planned, not built: a full view to go through what is ready to test, one thing and one step at a time. Six questions open."
---
Like going through questions together (n_j9etd3), but for work to test: one thing at a time, with its steps, and for each step either doing it or watching the agent's clip of it (n_1mp8q0), then Works or No, and on to the next.

What exists now: each thought's panel has its steps with Works and No and the clips under them; "N to test" and the Ready to test filter list what waits; Test in the product (n_exhy0w) goes through one thing's steps on the product's own pages with the Comment button.

Why: testing in the panel on the side is small and tedious (your words, 2026-12-22): the steps, the clips and Works and No are cramped, and each thing is opened by hand.

## The plan

**A view of its own, full width** (`#testing`), like going through questions together, not the side panel. Opened from the "N to test" chip, from Ready to test in the filters, and from Status. It goes through the set in view: everything ready to test in the part and filters shown, the newest first (question 2 may change this).

**The top bar:** `3 of 8`, a segment per thing (done green, sent back red, skipped grey, the current one marked), the thing's title, and an x back to where it was opened from.

**One thing at a time:**
- What changed: the first paragraph of the agent's last entry, its summary, and Open the whole thought.
- Then one step at a time, large: the step's words; the agent's clip or picture of it at full width (played muted from the start, its caption, and the result from `step-<n>.json`, "Checked: ... Seen" or "Not seen", shown before it plays); how far the agent checked it (automated, tried by the agent, or left to you).
- Works (W), No (N: a note and pictures, pasted or dropped), Skip (S or →), Watch again (Space), and Test in the product (opens the step's page with the Comment button's card, as guided testing does) when the step names a place.
- Small dots for the steps, to step back.

**At the end of a thing:** its steps with ✓ and ✕, then Works, mark done, or Send back to the agent with the notes of the steps marked No. The same code as the panel (`POST /api/nodes/<id>/tested`), so the thread reads the same. Then the next thing opens.

**At the end:** "8 gone through: 5 done, 2 sent back, 1 skipped", with Go through the skipped again.

**A tester for each thing** (your idea, 2026-12-22): Tester… on a thing ready to test, in its panel and in the test mode, works like Waiting for… on a question: the project's names, a new name, or Anyone. A file of its own per thing (`testers/<id>.json`), so the card's file is never rewritten and two people never collide. The name is kept in it, and in project.md's `people:`, only when `personal_info: yes`; otherwise on this Mac, as names for waiting questions are. A filter "For <name> to test", and the "N to test" chip and the test mode open on your own set first when names are known. Who tested is written on the result ("Tested in the map by <name>") under the same rule. When the agent hands over work, it never picks a tester.

**Taken to the thing on the live site** (your wish, 2026-12-22): testing with the Comment button should take you to what you test. Guided testing goes to a step's page only when the step ends in a place (`[at: /visits · "Book"]`), and agents often leave it out: of the recent things here, n_14ess3 and n_vd7bt2 have none. Plan:
- In the button's Test list, each thing says where it starts and has Go there; picking one goes to its first place.
- Without a place in its steps, it is found from the thing itself: its `url:` (a web comment), its screen's routes (`code:` or `open:`), or its feature's screens; only when none is known does the card say so and stay on the page.
- `grndwrk check` names steps to test on a thing with a screen or a web comment that carry no place, and the map's rules say the first step in the product always gets one.
- The map's test mode has Test in the product for the whole thing, which opens it on the first place and goes on to the next thing there.

**Kept as you go:** Works, No and notes per thing and round stay in the browser as in the panel now (`grndwrk.testChecks`, `grndwrk.testNotes`), so leaving the view and coming back carries on; a thing settled elsewhere leaves the set.

**Keys:** J and K between things, arrows between steps, W, N, S, Space, Esc.

**How:** Fable designs it first from real review queues, then it is built whole and gone through in a browser with real clips. The words as pure functions (`ui/src/testing.ts`), with tests; the steps, checks and rounds from what the panel uses already (`testSteps`, `stepCheck`, `roundChecks`); no new server route expected. The Comment button and the phones going on to the next thing after one is done comes after.

**Open:** the six questions below: where it runs, which set, what Works means after watching a clip (the decision that every step waits for you, n_uvdxr1, may hold), and whether Fable designs it first.
