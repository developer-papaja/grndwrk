---
id: n_vd9yk3
type: feature
title: Give feedback by talking and pointing at the product, instead of writing comments
topic: working with Claude
page: Product
altitude: 3
links: [n_izim2g, n_ycyesy]
status: open
created: 2026-12-22
by: Måns Brengesjö
summary: "Planned, not built: point and talk on the product, and each thing said becomes a comment with its element and a picture. Three questions open."
---
Your idea (2026-12-22): instead of picking an element and writing a comment for each thing, start a meeting on the product, point at things with the cursor and talk about them. What was said, where it was pointed and a picture of it become comments by themselves.

What exists now: a meeting started from the Comment button (n_izim2g) records on the Mac, logs the pages opened and what was clicked, and Make proposals turns the transcript into comments on screens. Comments here (n_ycyesy) record where an element is (`place:`) so it can be found again.

## The plan

**Start:** Talk through this page, a tile in the button's menu next to Start a meeting (or a box in its start card). It records the microphone through the map's tab, as meetings from the button do now.

**While talking:**
- The cursor is followed: where it rests for about a second, the element under it (the same boxes the comment picker steps through) is logged with the time, its words, its selector and `place:`. A faint outline shows what counts as pointed at, so the person knows.
- A click while talking is a strong point: logged as one, never passed on to the page unless Alt is held (or the other way round; question 2).
- A picture is drawn of the pointed element with some margin, as a comment's picture is (fields empty), at most one every few seconds and only when the element changed; kept with the meeting, on this Mac only.
- Mark this moment and Stop stay in the bar, as now.

**After Stop:** the transcript is made as now, with each pointed element written into it where it happened ("Pointed at: Book a visit, /visits"). Make proposals reads it: each thing said about a pointed element becomes a proposed comment on that screen, with the element (`seen_in`, `place:`), the words said, the time, and its picture. They are picked in the Inbox like a meeting's other proposals, and then live as comments made on the product, with pins in Comments here.

**Kept local:** the sound, the pictures and the log never leave the Mac, as for meetings now; only what is added becomes map files, and pictures go into the comment's `files/` only then.

**Not at first:** the phones (pointing is a finger there; taps are logged already), a video of the screen.
