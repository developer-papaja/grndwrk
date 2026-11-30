---
id: n_lij9fr
type: idea
title: Go through the open questions with someone in a session, as slides, and bring the answers back to the map
topic: working with Claude
page: Feedback
altitude: 4
links: [n_rsi4qt, n_kk4fxs, n_aq0e0q, n_5v21n5, n_nzlfi6, n_cwrz7t, n_km57fu]
status: open
created: 2026-11-30
summary: "Idea from a real project: questions become a deck for a meeting, recorded and transcribed live, with follow-ups."
---
A map that is new to a product collects many questions only someone else can answer: the client, a stakeholder, the people doing the work. Marking them as waiting for someone (n_rsi4qt) finds them, but sitting down with that person still means reading cards aloud. A session mode would turn those questions into something you can run a meeting with, and bring what was said back into the map.

Tried by hand in one project, with the agent doing every step. It worked well enough to want it in every project:

1. **Answer what can already be answered** (n_aq0e0q). The person on the other side had already written a short wish list. The agent matched it against every open question, wrote answers where it settled one, and added context where it only half did. About a third of the questions moved.
2. **Pick the questions only that person can answer.** A second pass kept questions about how they work, what they want and business choices. It dropped what the code or data already shows, technical questions, and questions about the map itself. Related questions were merged into one, grouped into eight sections, and kept to about thirty, so the meeting fits in 90 minutes. Each got a priority; low ones are tagged "if time allows" so they can be skipped.
3. **Make each question a slide** (n_5v21n5). The question, what we found today, and our proposal, with follow-ups and the map ids in the speaker notes. Each section opens with "this is what we have seen and heard, is that right?".
4. **Run the meeting from a local page** that shows the slides and records (n_nzlfi6). It logs which slide was on screen at every moment.
5. **Transcribe live and suggest follow-ups** (n_cwrz7t) in a panel beside the slides that only the presenter sees.
6. **Write the answers back** (n_km57fu): the conversation split per slide becomes answers on the right thoughts.

The deck went through two rounds with the person before it felt right (see n_5v21n5): the first version had guessed example answers and named internal sources, which read as clunky in front of a client.
