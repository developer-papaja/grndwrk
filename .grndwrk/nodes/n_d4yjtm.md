---
id: n_d4yjtm
type: idea
title: Agent rules that cannot contradict each other, and agents that say so when they do
topic: working with Claude
page: Product
altitude: 3
links: [n_izim2g, n_5j4azj]
status: open
created: 2026-12-09
built: 2026-12-11
summary: "Built: one source for shared rules, one entry table, Rules do not fit, rule files in Status; your test is left."
---
What went wrong on 2026-12-09: one rule said to hand built work over in a plain agent entry with To test steps; another said a plain agent entry closes every open question. The agent disguised the steps as a made-up question instead of raising it, so the person got a question they could not read and the work never showed as Ready to test. The fix reached the templates but not the copies agents read (25 stale), and one paragraph in 11 commands still holds the old rule.

Root causes: shared paragraphs are copied by hand into about 25 files and drift (one has 5 wordings); nothing says what to do when rules do not fit; agents read installed copies only init refreshes.

The plan:
- **One source.** Each shared paragraph is one file in templates/shared/; commands and the map's rules include it, filled in by init. A test fails when a paragraph is copied by hand.
- **One table** for what each kind of thread entry does (asks, answers, remark, plain, hand-over to test, rules do not fit), used by the map, by grndwrk check, and written into the rules text from the same table.
- **When rules do not fit:** the agent stops, does what both allow, tells the person, and writes an entry starting "Rules do not fit:" (it closes nothing). Never one kind of entry dressed as another.
- **grndwrk check flags disguised entries:** a question holding To test steps, a question with no question in it, an option naming something only by its id. The map shows a disguised hand-over under Ready to test anyway.
- **Stale copies:** see the question below.
- **Back to grndwrk:** Status lists "Rules do not fit" entries with a link to report them as an issue, filled with only the version and the two rules.
