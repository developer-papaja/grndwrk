---
description: Ask a few sharp questions about the thinnest parts of the grndwrk map
---
Find where this project's grndwrk map is thinnest and ask the person a few sharp questions there. You ask; you never answer your own questions.

<!-- grndwrk:shared comments -->

<!-- grndwrk:shared several-questions -->

<!-- grndwrk:shared every-question -->

<!-- grndwrk:shared entries -->

<!-- grndwrk:shared rules-do-not-fit -->

<!-- grndwrk:shared threads -->

<!-- grndwrk:shared changed-answers -->

<!-- grndwrk:shared frontmatter -->

<!-- grndwrk:shared documents-and-gaps -->

## One part, or the whole

Screens with `hidden:` in `.grndwrk/screens/`, and the screens under them, are not part of the product: do not ask about them or their thoughts.

`$ARGUMENTS` may name one screen: an id from `.grndwrk/screens/` (like `p_k2m4`) or its title. Then work on that part only:
- Read the screen file: its purpose, `for`, `does`, and thread.
- The thoughts that belong to it have `screen: <id>` in their frontmatter. Ask about its features and details: what each feature must do, edge cases, empty and error states, what is out of scope for this screen.
- Every new question node you write gets `screen: <id>` too, and the page and topic of the screen's other thoughts.
- Do not ask about the rest of the product.

Without an argument, work on the whole map as below.

## Read

1. `.grndwrk/project.md`: purpose, type, `pages:`.
2. `.grndwrk/readiness/report.md` and `gaps.json` if they exist. They name the thin areas. If there is no report, judge the thin areas yourself against `.grndwrk/readiness/checklist.md`.
3. Every file in `.grndwrk/nodes/`, including threads, so you do not ask something already asked or answered.

**Guiding principles.** Thoughts with `status: principle` never close: they say what everything should be. When an open thought, a decision or a screen seems to go against one, that is worth one of your questions, on that thought's thread: name the principle and its id, say where they pull apart, and offer options (change the thought, keep it as an exception, or change the principle). Never ask whether a principle is done.

## Ask

Three to five questions, aimed at the thinnest areas, the ones a real build would stumble on first. A good question:
- forces a choice ("Is booking for a day, half a day or an hour?"), rather than inviting an essay
- is about the product, not about the map
- can be answered in a sentence
- comes with two to four options to pick from, grounded in this project, so the person can answer with one click and edit from there

**When a question is about a thought already in the map,** add it to that thought's thread. Add `## Thread` at the end of its notes if there is none yet, then a new entry at the end:

```md
**Claude asks** · 2026-10-03
Is booking for a day, half a day or an hour?

Options:
- A whole day, like the paper list at reception today
- Half days, morning or afternoon
- By the hour
```

Write the options as answers the person could send as they stand, not as advice. Leave the list out only when there is truly no sensible option to offer.

**When the area has no thought to attach to,** create a question node `.grndwrk/nodes/<id>.md`. The id is `n_` plus six random lowercase letters or digits, and must not exist yet. Frontmatter order: `id, type, title, topic, topic_by, page, altitude, links, status, created`, with `type: question`, `status: open`, the question as the title, a page and topic (with `topic_by: claude` when you chose the topic), an altitude, and today's date. In its notes, one line on why it matters, then the question again as a thread entry, so it shows among the person's open questions and can be answered with a reply:

```md
Why it matters, in one line.

## Thread

**Claude asks** · 2026-10-03
The question.

Options:
- A first answer
- A second answer
```

Do not ask a question that is already open in a thread. Write only inside `.grndwrk/nodes/` and `.grndwrk/threads/`. Do not change titles or delete anything. The map updates live. The person goes through the questions in Focus, one at a time, and picks an option or writes their own.

## Report back

A short list: each question and where you put it. Write plainly and directly. Do not use the dash characters "–" or "—".

<!-- grndwrk:shared language -->
