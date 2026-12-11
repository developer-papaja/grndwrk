---
id: n_jkh6el
type: feature
title: Record a video call, both sides, from Start meeting
topic: working with Claude
page: Product
altitude: 2
links: [n_izim2g]
status: open
created: 2026-12-10
summary: "Built: tick Also record a call, share the Meet tab with its sound; both sides are transcribed by your Whisper as You and The call. Try it with a real call."
built: 2026-12-11
---
You want a Google Meet call next week to land in the map like a meeting in the room: everything transcribed from the start, both what you say and what the person on the other end says, without a hassle.

## The plan

The microphone alone hears only you when you wear headphones, and the other side only faintly from the speakers. The call's own sound is in the browser tab that runs Meet. Chrome, Arc, Edge and Brave let a page take a tab's sound when you share that tab with "Also share tab audio" (Safari and Firefox cannot).

1. **Start meeting** in the map gets a choice: "Also record a call". It asks the browser to share a tab; you pick the Meet tab and tick "Also share tab audio". Nothing to install.
2. grndwrk records two tracks side by side: your microphone and the call's sound. The call's sound never holds your own voice (Meet does not play you back to yourself), so the two tracks say who spoke: lines are "You" or "The call", without telling voices apart by sound.
3. At Stop, Whisper transcribes each track on this Mac, and the lines are merged by time into one `transcript.md`, with what was on screen between them as today. Then Make proposals, as for any meeting.
4. With speakers instead of headphones your microphone also hears the call: a line heard on both tracks at the same time is kept once, on the call's side. Headphones are still better.
5. Start meeting already shows a sentence to say to the others that it is recorded; for a call it says it is transcribed on your Mac and never sent anywhere else.

The call may be in English: your Whisper model now writes English out in Swedish, so the model question on n_izim2g matters here.

## Without building anything

- **Meet's own transcript** (on Google Workspace plans that have it): turn on Transcripts in the call; a Google Doc comes after. Paste it or give its file to `/meeting`. No screen log, and the speaker names are real names.
- **A notetaker that joins the call** (such as Claude's own meetings notetaker on claude.ai, when your account has it): it writes the transcript, which your agent can read and turn into proposals with `/meeting`. Everyone in the call sees it join.
