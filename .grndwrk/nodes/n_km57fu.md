---
id: n_km57fu
type: idea
title: Write the answers from a session back into the map, on the thoughts they belong to
topic: working with Claude
page: Feedback
altitude: 2
links: [n_lij9fr, n_nzlfi6, n_x0i6]
status: open
created: 2026-11-30
summary: "Each slide knows its map ids, so the transcript per slide becomes answers quoting each question, or narrowed questions."
---
The last step of a session (n_lij9fr). Each slide's notes list the map ids its answer belongs to, and the transcript is split per slide (n_nzlfi6). The agent then reads each slide's block and:

- writes a `who: you` entry (from the person who answered) quoting each question the conversation answered, with the answer in plain words and the time in the recording;
- writes a narrowed `claude-asks` when it was only partly answered;
- adds things that came up outside any question as new thoughts;
- updates each thought's summary.

Not tried yet; the session it was built for has not happened. Open: who an answer is from when `personal_info: no` (the role, as for waiting questions), and whether the person checks the answers before they close questions.
