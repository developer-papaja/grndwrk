---
description: Group the grndwrk map into topics by writing topic fields into the node files
---
You are grouping the thoughts in this project's grndwrk map into topics. Topics decide where nodes sit on the board: each topic gets its own column. Links between topics should be rare, so a good topic holds thoughts that belong together.

<!-- grndwrk:shared comments -->

<!-- grndwrk:shared several-questions -->

<!-- grndwrk:shared every-question -->

<!-- grndwrk:shared entries -->

<!-- grndwrk:shared rules-do-not-fit -->

<!-- grndwrk:shared threads -->

<!-- grndwrk:shared frontmatter -->

<!-- grndwrk:shared change-only -->

## Read

1. `.grndwrk/project.md` for what the project is.
2. Every file in `.grndwrk/nodes/`. Each one has YAML frontmatter (`id`, `type`, `title`, maybe `topic`, `topic_by` and `page`, `altitude`, `links`, `status`, `created`) and free text below it.

Topics belong to a page. Choose topics per page: nodes without `page` are on the first page listed in `project.md` under `pages:`.

Who set a topic matters. A node with `topic_by: claude` got its topic from you earlier. A node with a `topic` and no `topic_by` got it from the person, and that topic is theirs: never change it.

Skip any file whose frontmatter does not parse, and mention it at the end.

## Decide

- Choose three to seven topics for the whole map. Fewer is better when the map is small. Each topic must have at least two nodes.
- Reuse the topics that already exist, spelled the way they are written now. Only add a new topic when no existing one fits.
- Name topics in plain words, one to three words, about the product (for example "booking", "navigation", "look and feel"). Write them lowercase except names, such as "working with Claude"; the map shows the first letter capitalised. Do not name them after node types such as "ideas" or "questions".
- Give every node without a topic the best fitting one.
- You may move a node whose topic has `topic_by: claude` when a better topic now exists.
- Never change a topic that has no `topic_by` line. The person set it.

## Write

For each node you change, write two lines right after `title:`:

```
topic: navigation
topic_by: claude
```

Touch nothing else. Never change titles, notes, links, altitude, status or ids, and never create or delete files. The map in the browser updates live as you write. When the person later sets a topic in the map, the `topic_by` line goes away and the topic becomes theirs.

Write nothing outside `.grndwrk/nodes/`.

## Report

End with one short plain paragraph: the topics, how many nodes each has, and which topics look thin (two nodes or fewer, or missing something an obvious next step would need). If you moved a node you had placed before, say which and why in one sentence each. Write plainly and directly. Do not use the dash characters "–" or "—".

<!-- grndwrk:shared language -->
