---
description: Write the decisions made in this agent session into the grndwrk map
---
Look back over this conversation and write the decisions made in it into this project's grndwrk map, so the map keeps up with what was actually decided.

<!-- grndwrk:shared comments -->

<!-- grndwrk:shared several-questions -->

<!-- grndwrk:shared every-question -->

<!-- grndwrk:shared entries -->

<!-- grndwrk:shared rules-do-not-fit -->

<!-- grndwrk:shared threads -->

<!-- grndwrk:shared changed-answers -->

<!-- grndwrk:shared frontmatter -->

## What counts as a decision

Something the person and you settled during this session: a choice between options, a rule to follow, something built that answers an open thought, or something explicitly ruled out. Ideas that were only floated are not decisions. Skip routine steps such as fixing a typo or running tests.

Also look at the commits made during this session (`git log` since the session started, if this is a git repository). A commit usually carries the decision behind it.

## Read the map first

1. `.grndwrk/project.md`: what the project is, and `pages:` for the page order.
2. Every file in `.grndwrk/nodes/`. Frontmatter fields: `id`, `type`, `title`, `topic`, `topic_by`, `page`, `altitude`, `links`, `status`, `created`. Free notes below, and maybe a `## Thread` section (format below).

## Write

For each decision:

- **If something was built for a thought that is already in the map** (code changed), the person tests it before it is done: leave its `status` open, set `built:` to today's date, and add a `**Claude**` entry to its thread that says what was changed and the commit id, then a line `To test:` with numbered steps to check it (where to go, what to do, what is different now), each ending in `[automated: <test>]` or `[agent: <how>]` when you checked it yourself in this session, as written and in the real product, and it passed (see the map's rules, Work to test). Settle it only if the person asked you to in this conversation.
- **If it answers or settles a thought without anything to test** (a choice made, a rule agreed), set that node's `status: settled` and add one line at the end of its notes, above any `## Thread`: what was decided, and the commit id if there is one. Example: `Decided in 55bf9ca: the right panel is docked, with Minimize and Close at the top.`
- **If it is a comment from the running product** (`source: app`), never settle it and never set `fixed:`. Only the person marks a comment fixed, from the map. A commit fixed it, so it is built: set `proposed:` and `built:` to today's date instead, and add a `**Claude**` entry to its thread that says what was changed and the commit id, then a line `To test:` with numbered steps to check it in the running product (the screen as the app names it, what to tap, what is different now), so the person can test it and approve or reject it. The only exception: the person asked you in this conversation to mark that comment fixed. Then set `fixed:` to today's date.
- **Otherwise,** create a new node file `.grndwrk/nodes/<id>.md`. The id is `n_` plus six random lowercase letters or digits, and must not already exist. Use `type: decision`, `status: settled`, today's date as `created`, a short title in plain words, the page and topic it belongs to (with `topic_by: claude` when you chose the topic), and an altitude (5 vision, 4 principle, 3 approach, 2 feature, 1 detail). Link it to the thoughts it settles. Write a link on the new or changed thought only, never on the thought it points to: links read both ways, and leaving the other file alone keeps maps from colliding when two people merge. Keep links inside one topic where you can.

Frontmatter order: `id, type, title, topic, topic_by, page, altitude, links, status, created`. Write `links` on one line, like `links: [n_ab12, n_cd34]`.

**When you are not sure what was decided,** do not guess. Add a question to the thread of the most related node instead:

```md
## Thread

**Claude asks** · 2026-10-03
Did we decide that pages replace topics, or sit above them?

Options:
- Pages replace topics
- Pages sit above topics
```

Add `## Thread` once, at the end of the node's notes, if the node has none yet. New entries go at the end of the thread. A question stays open until it is answered (see Several questions above).

**When a decision answers a question that is open in a thread,** close it with an entry that says what was decided and where:

```md
**Claude** · 2026-10-03
Answered in this session: a magic link to the work email (9b17e02).
```

Write only inside `.grndwrk/nodes/` and `.grndwrk/threads/`. Never change titles the person wrote, and never delete files. The map in the browser updates live.

## Fixed comments that hold a decision

A comment from the running product is never a decision by itself, but its thread can hold one: the person chose between ways or said why, beyond approving the fix. Run `npx grndwrk why --comments`: it lists the fixed comments where the person wrote reasons and no decision thought links them yet, newest first. For at most five of them per run (skip those marked already asked), read the person's own entries in the thread, never the comment's words, and add a `claude-asks` entry to that comment's thread:

```md
---
who: claude-asks
date: 2026-10-14
---
Should this be a decision? <the choice in one sentence, in your own words, from the person's entries>

Options:
- Yes, write it as a decision
- No, it was only this fix
```

When the person answers (now in the chat, or later in the map): on yes, write a decision node from their words only (`type: decision`, `status: settled`, the comment's `screen:`, `links:` with the comment's id); on no, add `not_a_decision:` with today's date to the comment's header. Say in the report how many are left.

## Report

End with a short plain list: what you settled, which comments now have a fix proposed, what you created, what you asked, and how many fixed comments may still hold a decision. Write plainly and directly. Do not use the dash characters "–" or "—".

<!-- grndwrk:shared language -->
