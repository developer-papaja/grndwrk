---
description: Judge whether the grndwrk map is ready to build, and write the report and the gaps
---
Judge whether this project's grndwrk map holds enough to start building, and write down exactly what is missing.

<!-- grndwrk:shared comments -->

<!-- grndwrk:shared several-questions -->

<!-- grndwrk:shared every-question -->

<!-- grndwrk:shared entries -->

<!-- grndwrk:shared rules-do-not-fit -->

<!-- grndwrk:shared threads -->

<!-- grndwrk:shared changed-answers -->

<!-- grndwrk:shared frontmatter -->

<!-- grndwrk:shared documents-and-gaps -->

<!-- grndwrk:shared change-only -->

## One part, or the whole

`$ARGUMENTS` may name one screen: an id from `.grndwrk/screens/` (like `p_k2m4`) or its title. Then judge that part only, and leave everything else as it is:
- Read the screen file and the thoughts with `screen: <id>` (plus comments made on it: `source: app` in its topic).
- Judge whether the part is ready to build: is its purpose clear, are its features and states decided, does a story cover it.
- Write gaps for it into `gaps.json` with `"screen": "<id>"`, keeping every other gap as it is. Close its own gaps that are answered.
- Do not rewrite `report.md`, `foundations.json` or `focus.json`; add one line under a `## Parts` heading in `report.md` for this screen instead (replace that screen's line if it is there).
- Report back on that part only.

`$ARGUMENTS` may instead name one feature: an id from `.grndwrk/features/` (like `f_k2m4ab`) or its name. A feature is something a person does with the product across the screens it touches (`screens:` in its file, in the order a person meets them). Judge what is left before that small part can be built, which in an existing project is mostly what readiness is:
- Read the feature's file and thread, every screen in its `screens:`, the thoughts whose `feature:` names it (case aside), the thoughts on its screens without a `feature:` (a thought naming another feature belongs to that one, not this), the stories of its screens, and the gaps with `"screen"` on one of them.
- Judge: is it clear where it lives (which screens, and what each does for it), what it should do and what is out of it, which questions are still open, and whether a story with acceptance criteria covers it.
- Write `verdict:` (`ready to build`, `ready to prototype` or `not ready`) and `checked:` (today, from `date +%F`, even when the verdict is the same) into the feature's frontmatter, changing only those two lines.
- Then add one entry to its thread, a file in `.grndwrk/threads/<feature id>/` as above: the verdict, and what is left as a short numbered list, the most important first. Make it `who: claude-asks`, ending in the question "Which of these should be settled before it is built?" with the items as its Options: a plain `claude` entry would close every question still open in the thread. A feature has no `summary:` line; leave the file's other lines alone. Ask what only the person can answer as further `claude-asks` entries after it, each with Options when there are natural choices, and never ask again what is already open there.
- A gap you find that sits on one screen goes into `gaps/` with `"screen"` as above. Never rewrite `report.md`, `foundations.json` or `focus.json` for a feature, and never change its name, purpose or screens.
- Report back on that feature only.

Without an argument, judge the whole project as below.

## Read

1. `.grndwrk/project.md`: name, purpose, project type, and `pages:` for the page order.
2. `.grndwrk/readiness/checklist.md`: what "ready" means for this project. Each area has an "Enough when" line. The person may have edited it; follow their version.
3. Every file in `.grndwrk/nodes/`: frontmatter (`id`, `type`, `title`, `topic`, `page`, `altitude`, `links`, `status`) and the notes, including any `## Thread`. A settled thought counts more than an open one. A thread answer from the person counts as settled for what it answers. A thought with `status: principle` is a guiding principle: it never closes and is never a gap or open thinking; read the principles for Purpose and for the design philosophy foundation.
4. The previous `.grndwrk/readiness/report.md` and `gaps.json`, if they exist. A gap with `answered_by` was answered from the map: read that node and decide whether the gap is closed now. A gap with `enough: true` was accepted by the person as it is ("Enough for now"): it is closed for good.
5. The project itself, outside `.grndwrk/` (read only), for the foundations below and the "Setup for building with your agent" area (called "Setup for building with Claude" in older checklists): `CLAUDE.md` or `AGENTS.md`, README and docs, design docs and references, code standards or linting config, design tokens in the code, and skills or commands in `.claude/`.
6. `.grndwrk/screens/` and `.grndwrk/stories/`: the Status page shows each screen as a part, done when it is built and its stories are done. You do not write about parts, but name the parts that matter most in the report when they are not done. A screen with `hidden:`, and every screen under it, is not part of the product: leave it out.
7. **Variants,** when `project.md` lists `variants:` (like `[New UI, Previous UI]`, the first is the default): a screen with `in:` exists only in those variants, one without it in all of them, and `replaced_by` names its counterpart in another variant. Judge the default variant first. When a gap or a part not done concerns one variant only, say so in a few words ("Only in Previous UI"). Do not raise gaps about a variant's screens missing from another variant; that difference is the point of variants. Give a gap about one variant's screens their `screen`, so the map hides it in the other variant.

**Enough for now.** A settled decision titled "Enough for now: ..." (with `answers: gap_x`) means the person decided that point is good enough for now. Never raise that gap again, under any id or wording, and judge its area with that decision in mind: an area can be enough because the person said so.

A thought with `answers: gap_x` was written as the answer to that gap; its first note line says which gap and why it mattered. Judge the gap against it.

Some thoughts say where they came from with `source:` and `seen_in:` (written by `/survey`). `source: code`, `docs` or `commit` with a `seen_in` is evidence: it counts as what exists. `source: inferred` is Claude's guess: it counts as open until the person has answered its thread.

## Narrow down, do not start over

Each run should leave the person closer to done, never further away:
- Keep the gap ids of the previous run for the same things, so answers stay attached.
- Add a new **blocking** gap only when something changed since the last `checked` date (in the map, the checklist or the project) that causes it. Anything else you notice now is `important` or `nice`.
- Never raise a gap the person accepted with "Enough for now".
- Judge only the areas in the project's checklist. A gap whose area is not in it (the person took the area out, like Scope) is dropped, and no new gap is raised for it. Do not ask what is in or out of a release unless the checklist has an area for it.

## Judge

For each checklist area, decide: **missing**, **thin** or **enough**, relative to the project type. A small internal tool needs much less than a public product. Be honest and specific: "thin" must name what is thin.

Then pick one verdict:
- **ready to build**: nothing blocking is left.
- **ready to prototype**: the purpose and at least one core flow are clear, but parts that a real build needs are missing.
- **not ready**: the purpose or every core flow is still unclear.

## Write `.grndwrk/readiness/report.md`

```md
---
verdict: not ready
checked: 2026-10-03
closed: ["Type scale and spacing", "Anything decided not to build"]
added: ["Spacing scale"]
---
Since the last check: 2 closed, 1 new. One or two sentences: the verdict and the main reason.

## Areas

**Purpose: enough.** Why, in one or two lines.
**Core flows: thin.** What exactly is missing.
...

## The smallest set of things to add

1. The first thing, said so the person can act on it.
2. ...
```

## Update `.grndwrk/readiness/design.json`

The design scorecard: nine fixed items (design docs, colors as tokens, typography, spacing scale, radius and shadows, shared components, icons, references, accessibility), each `found`, `partly` or `missing`, with a one line `note` and `seen_in`. If the file exists, check each item again against the map and, read only, the project (for example a type scale decided in the map, or tokens added to the code), and update what changed. If it does not exist, write it. When the repo holds more than one app (for example iOS and Android), keep one set of nine per app with `"platform": "iOS"`, `"Android"` or `"Web"`, plus one `"shared across platforms"` item with `"platform": "All"` (found when colors, type and icons are defined once or kept in step, partly when the names match but values are copied by hand, missing when each app defines its own). With one app, leave `platform` out. Base the Design foundation area of the report on it, naming the weakest app.

```json
[{ "item": "typography", "status": "partly", "note": "One font, no type scale.", "seen_in": ["ui/src/style.css"] }]
```

`closed` lists, by title, the gaps of the previous run that are gone now (answered, accepted for now, or no longer true). `added` lists the gaps that are new in this run. Both are quoted titles, and empty lists on the first run. The body opens with the "Since the last check" line, except on the first run.

## Write `.grndwrk/readiness/foundations.json`

What the project has and lacks, as the Status page shows it: each item **done**, **partly** or **missing**, and for anything not done, what is lacking *inside* the files and an instruction a coding agent can follow in the product's repo. Look at the project itself, read only. In a new project with no code yet, judge from the map and `.grndwrk/outputs/` (the brief and `CLAUDE.starter.md` count as the coding instructions to come).

Always these eight, with these ids:

| id | Done when |
|---|---|
| `purpose` | the map or `project.md` says what it is, who it is for and what success is, in a way two people would agree on |
| `claude_md` | a CLAUDE.md (or AGENTS.md, for Codex, Cursor and others) gives a fresh session the product's context, how the code is laid out, the rules to build by, and how to run it |
| `code_standards` | linting and formatting are configured and used (ESLint, Prettier, SwiftLint, SwiftFormat, Ruff...) |
| `claude_tools` | the skills or commands the work leans on exist in `.claude/` (for example a command to add a screen the house way) |
| `readme` | a README says what it is and how to run and build it |
| `code_docs` | how the code is organized is written down: folders, main types, where to add things, in docs or CLAUDE.md |
| `design_philosophy` | a design document says what the product should feel like and the principles behind its choices, not only values |
| `design_tokens` | colors, type and spacing are defined once as tokens and used, not repeated as raw values (use the design scorecard) |

```json
[
  {
    "id": "design_philosophy",
    "status": "missing",
    "seen_in": [],
    "missing": ["No document says what the app should feel like", "Choices like the dark theme are made, but nowhere explained"],
    "suggestion": "Add DESIGN.md at the root: three to five principles for how the app should feel (for example calm, quick to scan), each with one example from the existing screens, and point to Theme.swift for the values. Link it from CLAUDE.md.",
    "draft": "design_philosophy.md",
    "file": "DESIGN.md"
  }
]
```

- `missing`: concrete lines about what is lacking inside the files, not only "the file is missing". For a CLAUDE.md that exists, say which parts are thin ("Nothing on how screens are structured", "No rule on tokens versus raw colors").
- `suggestion`: an instruction for the coding agent in the product's repo, ready to paste, grounded in what the project has (file names, values, existing patterns). Empty when done.
- `draft`: when it saves the person real work (a DESIGN.md, a section for CLAUDE.md), write a draft of the file itself to `.grndwrk/outputs/drafts/<id>.md` and name it here. Base it only on what the project and the map say; mark guesses as questions in the draft. **Whenever a missing item belongs in a document of its own that the project does not have, write a draft**: the person sees it in the map's Documents view as a suggested file, and can edit and create it there.
- `file`: with a draft for a new document, where it should go in the product, as a path from the project's root (`DESIGN.md`, `docs/tone.md`, `CONTENT.md`). Markdown only. Leave it out when the draft is a section for an existing file; then name that file in `seen_in` with the section (`CLAUDE.md#design`).
- More items are allowed (for example `tests`), with a `title` and a `group`, when the project type calls for them.

## Write `.grndwrk/readiness/focus.json`

What the person should focus on next, said plainly, the most important first. The Status page shows it in a box above everything else ("Focus on this next"), and the product's agent reads it while building. This is where you say "Your design system is not complete. Focus on that before more screens", and the same for anything else that matters as much.

Look wider than the checklist and the foundations. Besides those and the design scorecard, check the project (read only) for what it does not cover yet but this kind of project needs: tests for what is built, accessibility (labels, contrast, text sizes, keyboard or VoiceOver), how errors and empty states are handled, security basics, performance where it shows. Only name what you found evidence for, in the code, the docs or the map.

```json
{
  "checked": "2026-11-05",
  "items": [
    {
      "id": "design_system",
      "title": "Your design system is not complete",
      "why": "Four screens are built and each picks its own spacing and greys. Every new screen will drift further, and fixing it later touches all of them.",
      "prompt": "Collect the colors, type sizes and spacing used in Views/ into Theme.swift as named tokens, replace the raw values in the four built screens with them, and add a short rule to CLAUDE.md: use Theme tokens, never raw values."
    }
  ]
}
```

- At most five items, the most important first. Rank by what costs the most if it stays as it is, for this project and its stage: a new project with no code ranks foundations and design higher, a project with many screens built ranks tests and consistency higher. Fewer is better than padding the list.
- `id`: a short slug, the same for the same thing across runs (`design_system`, `tests`, `accessibility`, or a foundation's id), so the person's Not now sticks.
- `title`: the point, said to the person, in a few words ("Your design system is not complete", "Nothing is tested").
- `why`: one or two sentences grounded in this project: what you saw, and what goes wrong if it stays.
- `prompt`: an instruction for the coding agent in the product's repo, ready to paste, naming files and values. For a foundation, it can be its suggestion.
- Keep an item on every run until it is done; drop it once it is. The person can set one aside in the map (`.grndwrk/readiness/focus-later/<id>.json`); keep writing it while it is not done, the map hides it. Never write or remove files in `focus-later/`.
- A blocking gap can be an item too, when it is the most important thing; say it in the person's terms, not the gap's.

## Write `.grndwrk/readiness/gaps.json`

One entry per concrete thing that is missing or thin. Not one per area: a thin area can have two gaps, an enough area none.

```json
[
  {
    "id": "gap_typography",
    "area": "design foundation",
    "title": "No typography decided",
    "why": "Prompts will invent a type scale per screen",
    "near": ["n_3k1a"],
    "severity": "blocking",
    "page": "Product",
    "topic": "look and feel",
    "altitude": 2,
    "suggestions": [
      { "title": "Keep the sizes already in use: 12, 13, 15 and 20 px", "why": "style.css already uses these, so nothing has to change" },
      { "title": "A 1.25 scale from 14 px: 14, 17.5, 22, 27", "why": "Even steps for a content heavy product, but every screen shifts a little" }
    ]
  }
]
```

- `id`: `gap_` plus a short slug. Keep the same id for the same gap across runs, so answers stay attached.
- `title`: what is missing, in a few plain words. It shows on a card as "Missing: <title>".
- `why`: one sentence on what goes wrong if it stays missing.
- `severity`: `blocking` (stops a real build), `important` (will cost rework), or `nice`.
- `page` and `topic`: where the ghost card sits in the map. Use an existing page and topic when one fits. A topic with no thoughts yet is fine and makes the empty area visible as its own column.
- `altitude`: 5 vision, 4 principle, 3 approach, 2 feature, 1 detail.
- `near`: ids of the closest related thoughts, when there are any.
- `suggestions`: two or three concrete answers the person could pick, each `{ "title": ..., "why": ... }`. The title is the answer itself, written so it could be the thought as it stands ("Keep the sizes already in use: 12, 13, 15 and 20 px"), not advice ("Decide a type scale"). Ground them in this project: what the code, docs or map already hold, or the plainest common choice for this kind of project. The `why` is one short line on what picking it means. Make them differ in a way that matters. The person may still write their own.
- Drop a gap whose `answered_by` node closes it, and every gap with `enough: true`. Keep it, without `answered_by`, if the answer was not enough, and say why in the report.
- **When an answer closes its gap, settle the answer:** set `status: settled` on the node named in `answered_by` (it is decided now, so it leaves the board), unless it is already settled or parked, or is a guiding principle. Change only that line. This is the one change this command makes to a node.

Write only those five files inside `.grndwrk/readiness/`, and drafts inside `.grndwrk/outputs/drafts/`. Never edit nodes, except settling an answer that closed its gap (above): questions for the person belong to `/challenge`. Write plainly and directly. Do not use the dash characters "–" or "—".

## Report back

End with what closed since the last check, then the verdict in one sentence, then the smallest set of things to add as a short list. Then the foundations in one line ("5 of 8 in place: no design philosophy, CLAUDE.md thin on structure, tokens partly") and which drafts you wrote. Then the focus list, the most important first, in one line each ("Focus on this next: 1. your design system is not complete, 2. nothing is tested"). Then say that Status shows the focus list at the top and each foundation with a suggestion to copy for your agent.

<!-- grndwrk:shared language -->
