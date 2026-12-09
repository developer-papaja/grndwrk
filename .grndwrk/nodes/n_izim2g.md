---
id: n_izim2g
type: idea
title: Start a meeting while showing the product, and have what we said land in the map
topic: working with Claude
page: Product
altitude: 3
links: [n_lij9fr, n_nzlfi6, n_cwrz7t, n_km57fu, n_j3ppbc]
status: open
created: 2026-12-09
built: 2026-12-09
by: Måns Brengesjö
summary: "Steps 1 and 2 built, not committed: /meeting with the From the meeting list, and recording on the Mac. The phone comes next."
---
When I show a feature to a colleague, on my phone or in the browser, everything we say is what I later have to write to the agent myself. I want Start meeting: it records the discussion while we go through the UI, transcribes it, and the feedback lands in the map directly. Sometimes it is a presentation of things in grndwrk instead.

## The plan (from Fable)

A meeting is a **recorded walkthrough**: the sound, and a log of what was on screen when.

1. **Start meeting** in the map, in the website's Comment button or in the app's button. A red dot shows it records.
2. While we talk, grndwrk logs each screen opened and each thing tapped. **Mark** (a key or a tap) says "this matters" and takes a picture of the spot.
3. **Stop:** the Mac turns the sound into text, on the Mac itself, and cuts it by what was on screen.
4. **/meeting:** the agent proposes comments on the right screens and elements, answers to open questions, new thoughts, decisions, and the flow we walked. Each with the words and the time it was said.
5. **I confirm** before anything is written as mine.

Kept on my Mac only, never in git: the sound and the transcript (`.grndwrk/meetings/`). What I confirm goes into the map.

Order to build:
1. `/meeting <file>`: turns a transcript I already have into the map. Saves re-typing right away.
2. Record on the Mac, with marks from the map and the website button.
3. A review list in the map: accept, change or drop each item; play the moment it was said.
4. The phone: marks first while the Mac records the room, then recording on the phone.
5. Slides of open questions, then live follow-up questions.

Speaker separation is left out: what I confirm says who it was. The claims about each speech engine are from memory, to check before building.
