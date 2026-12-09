---
id: n_8xlz1f
type: idea
title: grndwrk's commands clash with a project's own of the same name, such as /release
topic: working with Claude
page: Feedback
altitude: 2
links: []
status: settled
created: 2026-12-01
by: Måns Brengesjö
built: 2026-12-08
summary: "Built, not committed: the project's own command wins, and a command you changed says when grndwrk has a newer one. Yours to test."
---
A colleague's project has its own /release, and after grndwrk init there were two, fighting each other. Asked: could grndwrk's commands be prefixed or namespaced? Renaming the project's own command was suggested too; you would rather grndwrk not be the one taking the name.

What init does today, per kind of file:

- **A project's own `.claude/commands/release.md`, from before grndwrk:** init copies it to `.grndwrk/backup/commands/` and puts grndwrk's in its place. The project loses its own command from where it was.
- **A project's own skill, `.claude/skills/release/`:** init never looks there, so both exist and both answer /release. This is the clash in the chat.
- **A project's own `.agents/skills/release/` (Codex, Cursor):** left as it is, and grndwrk's is not installed.
- **grndwrk's own command that you changed:** init keeps yours and says once "you changed it, so it was not updated". After that you never get grndwrk's newer version of that command, and nothing reminds you: the update notice leaves changed files out on purpose.