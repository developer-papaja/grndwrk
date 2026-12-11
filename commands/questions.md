---
description: Write every question from this chat, asked or still open, into the grndwrk map as thread questions
---
Go back over this conversation and put every question you have for the person into this project's grndwrk map, where they answer them in the Inbox. Answers they already gave in the chat go in too, so those questions close. You write questions and the person's answers; you never answer your own questions.

<!-- grndwrk:shared comments -->

<!-- grndwrk:shared several-questions -->

<!-- grndwrk:shared every-question -->

<!-- grndwrk:shared entries -->

<!-- grndwrk:shared rules-do-not-fit -->

<!-- grndwrk:shared threads -->

<!-- grndwrk:shared frontmatter -->

## Find the questions

Go through the whole conversation, from the start, and list:

1. **Questions you asked the person in the chat** that they have not answered yet. A question counts when you asked it outright, or offered choices and waited ("Should I use A or B?", "Do you want me to...?"), or said you were not sure and needed them to decide.
2. **Questions you asked and the person answered in the chat.** Keep the answer in their words, shortened only when it is long.
3. **Questions you still have** but never asked: something you assumed, guessed or left open while working, which the person should decide. Only questions about the product, its screens, the people it is for and how it should behave or look; not about how to run this command.

Leave out questions about the chat itself ("Shall I go on?", "Want me to commit?"), and questions you settled yourself from the code or the docs, with evidence.

`$ARGUMENTS` may add something: a topic, a screen, or questions in the person's own words to include. Take them in too.

## Read the map

1. `.grndwrk/project.md`: `pages:`, and the project's name and purpose.
2. Every file in `.grndwrk/nodes/`, `.grndwrk/screens/` and `.grndwrk/personas/`: titles, `type`, `page`, `topic`, `screen`, `feature`, and the notes.
3. Every thread: the `## Thread` section in those files and the entries in `.grndwrk/threads/<id>/`. Note which questions are open there.

Screens with `hidden:`, and the screens under them, are not part of the product: do not put questions on them.

## Place each question

For each question from the chat, in the order it was asked:

- **Already open in a thread** (the same question, even in other words): write nothing new. If the person answered it in the chat, write their answer to that thread as a `you` entry quoting the open question there.
- **Already answered in a thread:** write nothing.
- **About a thought, screen or persona in the map:** add it to that thread. The one it is most about wins: a field or a button on a screen goes on the thought about it when there is one, otherwise on the screen; who the product is for goes on the persona.
- **About nothing in the map yet:** create a question thought `.grndwrk/nodes/<id>.md`. The id is `n_` plus six random lowercase letters or digits, and must not exist yet. Frontmatter order: `id, type, title, topic, topic_by, page, screen, altitude, status, created`, with `type: question`, `status: open`, the question as the title, the page and topic of the thoughts nearest to it (with `topic_by: claude` when you chose the topic), `screen:` when it is about one screen, an altitude (5 for vision, 1 for a detail), and today's date. In its notes, one line on why it matters; the question itself goes in a thread entry file like any other.

Write each unanswered question as a `claude-asks` entry: the question in one or two plain sentences, with enough context to answer it from the map without this chat (what you saw, what depends on it). Add an `Options:` list of `- ` lines when there are natural choices, written as answers the person could send as they stand, grounded in this project:

```md
---
who: claude-asks
date: 2026-11-09
---
Should a reminder go out by text or by email? The visits page sends none today.

Options:
- By text, a day before
- By email, a day before
- Both, and the client picks
```

Write each question answered in the chat as two entries, in this order, so the map keeps the question and its answer: the `claude-asks` entry, then a `you` entry whose first line quotes the question, with the answer below:

```md
---
who: you
date: 2026-11-09
---
> Should a reminder go out by text or by email?

By text, a day before.
```

When the answer settles a thought you created for it, leave its status as it is: the person settles it.

Never write a plain `claude` entry after an open question in this run. Write only inside `.grndwrk/nodes/` (new question thoughts) and `.grndwrk/threads/`. Do not change titles or delete anything. The map updates live.

## Report back

A short list: each question, where you put it (the card, screen or persona by title), and whether it is open or was answered in the chat. Then name the questions you left out because they were already open in the map. End by saying the open questions are in the Inbox, where the person can answer them one at a time. Write plainly and directly. Do not use the dash characters "–" or "—".

<!-- grndwrk:shared language -->
