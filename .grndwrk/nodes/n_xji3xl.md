---
id: n_xji3xl
type: decision
title: Transcription stays on auto language; each piece gets its own language once live transcription comes
topic: working with Claude
page: Product
altitude: 2
links: [n_izim2g, n_cwrz7t]
status: settled
created: 2026-12-09
---
Decided in this session: Whisper runs with the language on auto, since the person switches between Swedish and English a lot. Tried on the meeting of 2026-12-09 and on a made-up Swedish then English recording: both came out right. Whisper picks the language once per run, so long stretches in the other language can get translated; cutting the recording at pauses and running each piece on its own fixes that, and is built together with live transcription (n_cwrz7t), not before. Several pieces in one Whisper run do not work: it keeps the first language and translates the rest.
