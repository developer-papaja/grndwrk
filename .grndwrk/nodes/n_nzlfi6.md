---
id: n_nzlfi6
type: idea
title: Record the session and log which question was on screen at every moment
topic: working with Claude
page: Feedback
altitude: 2
links: [n_lij9fr, n_cwrz7t]
status: open
created: 2026-11-30
summary: "Local page records the microphone and logs every slide change and mark with its time; nothing leaves the machine."
---
A published web page could not use the microphone the way this needed, but a page on localhost can. The session page (n_lij9fr) shows the slides and records the room.

How it was done:
- **Start recording** asks for the microphone. MediaRecorder writes the full audio (webm/opus) in 5-second pieces into IndexedDB, so a closed tab or a crash loses nothing. On the next open, the page offers to save an unsaved recording.
- **A log** of events with their time from the start: start, every slide change (slide number, id, label), marks, stop. Arrow keys and clicks move between slides; **M** marks a moment to come back to.
- **Stop and save** downloads the audio and the log as JSON.
- A script then transcribes the whole recording with whisper.cpp (`whisper-cli`, language set, one segment per word with `-ml 1 -sow`), and uses the log to split the words per slide. It writes a markdown file with one block per question: the question, its map ids, when it was on screen, marks, and what was said. With word timestamps, a sentence that runs over a slide change lands on the right side; with whisper's default segments, 17 seconds came back as one segment.
- Recordings sit in a folder ignored by git. Audio never leaves the machine.
