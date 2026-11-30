---
id: n_aq0e0q
type: idea
title: Answer open questions from a document someone already wrote, before asking anyone
topic: working with Claude
page: Feedback
altitude: 3
links: [n_lij9fr, n_5dqs]
status: open
created: 2026-11-30
summary: "Match a document against every open question: write the clear answers with their source, add the partial ones as context."
---
Often someone has already written down part of the answers: a wish list, a spreadsheet of requirements, notes from an earlier workshop. Before a session (n_lij9fr), the agent goes through that document against every open question in the map.

How it was done by hand: the document (a spreadsheet of short keywords) was dumped cell by cell. A second agent read every open question and sorted each as answered, partly answered or not at all, citing the cells. It was told to be strict: naming the same topic without taking a stand is not an answer.

- **Answered:** a `who: you` entry quoting the question, with the answer and where it came from ("From the wish list, cells O14 and O19: ..."). That closes the question.
- **Partly answered:** a short paragraph in the thought ("From the wish list: ... Still to ask: ..."), and the question stays open. Writing a narrowed question for every partial one would have doubled the inbox.
- **Things the document wants that the map never asked about** go into one new thought, so they are not lost.

Close to importing a document (n_5dqs), but the document answers questions instead of becoming thoughts. Possibly an `/answer-from <file>` command.
