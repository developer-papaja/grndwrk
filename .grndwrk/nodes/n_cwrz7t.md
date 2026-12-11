---
id: n_cwrz7t
type: idea
title: Transcribe live during the session and let the agent suggest follow-up questions beside the slides
topic: working with Claude
page: Feedback
altitude: 3
links: [n_lij9fr, n_nzlfi6]
status: open
created: 2026-11-30
summary: "Built: Live help in a meeting suggests follow-ups, explanations and answers beside Together; your test is left."
built: 2026-12-11
---
During a session (n_lij9fr), it helps to see what was said on the current question and get follow-ups while the person is still in the room.

How it was done:
- **A small local server** (Python, standard library only, 127.0.0.1) serves the page and starts `whisper-server` from whisper.cpp with a large multilingual model, kept loaded.
- **The page cuts the microphone into pieces:** an AudioWorklet collects samples, downsampled to 16 kHz mono WAV. A piece is sent at a pause (at least 10 s of audio and 600 ms of quiet), at every slide change, and at most every 25 s. Pieces with no speech are dropped, and so are lines whisper invents on silence ("thanks for watching").
- **Each piece is transcribed in about 3 seconds** and appended to `<session>-live.jsonl`: slide id, label, time, text.
- **The agent follows that file** (the coding agent's own session, watching the file) and writes `<session>-followups.json`: follow-ups per slide, plus general things to come back to. The page polls it every few seconds; new follow-ups show in yellow. In practice they come 20 to 60 seconds after something is said. A direct API call from the server would be faster, but needs a key.
- **The panel** beside the slides shows the question, the follow-ups and what has been said on this slide. **T** hides it before the screen is shared, since the other side should not see it.
- Only text reaches the agent. Audio stays on the machine.

Tried with synthetic speech in place of a microphone: each sentence landed on the right slide, and a written follow-up showed in the panel within five seconds. Not yet tried in a real room.
