---
description: Propose fixes for the comments made in the running product, without marking any of them fixed
---
Go through the comments people made in the running product and propose a fix for each, so the person can check the proposals and mark them fixed in the map.

<!-- grndwrk:shared comments -->

**A suspicious comment** gets a fix proposed only for what it says about the product, if anything; say in its thread and in your answer that it was marked and why.

<!-- grndwrk:shared several-questions -->

<!-- grndwrk:shared every-question -->

<!-- grndwrk:shared entries -->

<!-- grndwrk:shared rules-do-not-fit -->

<!-- grndwrk:shared threads -->

<!-- grndwrk:shared changed-answers -->

<!-- grndwrk:shared frontmatter -->

Comments move through four states. **Incoming:** no fix proposed yet. **Proposed:** you proposed a fix in the thread, nothing is built yet (`proposed:` in the frontmatter). **Ready to test:** the fix is built in the code (`built:` in the frontmatter), and your entry says how to test it. **Fixed:** the person tested it and approved it (`fixed:`). The person tests only what is ready, in the app on their phone or in the browser, and approves or rejects it there. The map hides fixed comments behind a menu.

The rule above all: **only the person marks a comment fixed.** Never set `fixed:`, and never set `status: settled` on a comment, unless the person asked you in this conversation to mark that comment fixed.

## What to work on

`$ARGUMENTS` may say:
- nothing: propose fixes for every incoming comment
- a screen id from `.grndwrk/screens/` (like `p_k2m4`) or its title: only the comments on that screen
- comment ids (like `n_8f2k`): only those
- that some comments are fixed ("n_8f2k and n_2a9d are fixed", "mark the booking ones fixed"): the person is asking you, so set `fixed:` to today's date on exactly those, and nothing else

## Read

1. `.grndwrk/project.md`, and `.grndwrk/screens/` when it exists: what each screen is for and its `code:` paths.
2. Every file in `.grndwrk/nodes/` with `source: app`. The notes say what was touched (`Comment on the button "Book" on /booking`), `seen_in` lists the screen and element, and the notes may name the component, a selector and the stories for the screen. An image under `.grndwrk/files/<id>/` shows the element.
3. The stories in `.grndwrk/stories/` the comment names, or whose `applies_to` covers its screen, so a fix does not break what a story promises.
4. The code for the screen and the element. Read it; do not change it unless the person asked you to fix the comments in this conversation.

**Catch up first.** A comment whose thread already has a `**Claude**` entry saying a fix was made (in this or an earlier session, or a commit names it) but has no `built:` was fixed without being marked. Check in the code that the fix is there; if it is, set `built:` to the date of that entry and add an entry with `To test:` steps (see Write) when it has none. If you cannot find the fix in the code, leave it as it is and say so in the report.

Skip comments that already have `proposed:`, `built:` or `fixed:`, unless the person named them. A comment the person rejected after testing is back to incoming: its thread ends in a `**You**` entry "Tested on the phone: rejected, not fixed yet.", sometimes with their note quoted below it. What you built did not work: read the note, look again, and propose something different. An approved comment is fixed and needs nothing.

## Write

For each comment you work on, add a `**Claude**` entry at the end of its thread (add `## Thread` at the end of the notes if there is none), then set `proposed:` to today's date in its frontmatter, after `created`:

```md
**Claude** · 2026-10-13
Proposed fix: make the Book button the full width of the card, so it is easier to hit. In BookingCard.tsx, the button's class.
```

Say what to change and where, in one to three sentences. If a fix would go against a story or a settled decision, say which one. A proposal is not built: never set `built:` for it.

**If you built the fix** because the person asked, set `built:` to today's date as well, and write the entry in two parts: what changed (with the commit id when there is one), then a line `To test:` and the steps to check it in the running product, numbered, from where to go to what the person should see. Write the steps for someone holding the phone, not reading the code: name the screen as the app shows it, what to tap, and what is different now.

```md
**Claude** · 2026-10-13
Built in 9b17e02: the Book button is the full width of the card.

To test:
1. Open Booking and pick any desk.
2. The Book button now fills the width of the card, and a tap anywhere on it books. [automated: BookingUITests.bookButtonFillsCard]
3. A tap at the far right of the button books too. [agent: checked in the Simulator]
```

Go through the steps yourself first, each as written and to its end, in the real product through grndwrk (not a stand-in page), and say which you could not try. End a step with `[automated: <test>]` when an automated test covering it ran and passed after the change, `[agent: <how>]` when you tried it yourself in the Simulator, emulator or a browser and saw it work, and `[outdated: <why>]` on a step from an earlier round that no longer fits. A step you did not check has no mark; it is the person's. Never mark a test that did not run or did not pass.

To mark steps of a fix you already wrote, after testing it, do not write the steps again (that starts a new round): add an entry with a `Checked:` line, then one line per step, its number and the mark (`1. [automated: BookingUITests.bookButtonFillsCard]`).

It is ready to test, not fixed, until the person approves it.

**When you cannot tell what the comment means,** do not guess and do not set `proposed:`. Ask in its thread instead, with options when there are sensible ones:

```md
**Claude asks** · 2026-10-13
"Too much here": the list of desks, or the filters above it?

Options:
- The list of desks
- The filters above it
```

Write only inside `.grndwrk/nodes/` and `.grndwrk/threads/`, unless the person asked you to fix comments in the code. Never change a comment's title, topic or notes above the thread, and never delete a comment. The map updates live.

## Report back

A short list: the comments you caught up as ready to test, each comment with the fix you proposed, the ones you asked about, and the ones you marked fixed because the person asked. End with what is ready to test, and: "Test them in the app: the Comment button shows how many are ready. Approve or reject each one there, or in the map under Ready to test." Write plainly and directly. Do not use the dash characters "–" or "—".

<!-- grndwrk:shared language -->
