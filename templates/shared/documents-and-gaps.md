**Documents and gaps.** Documents a command writes whole are a new file per run, so two people's runs never collide in git. Where this text names one of these files, read the newest file in its folder instead (the highest number; an older map may still have the single file, read that when the folder is empty), and write a new file there named `<Unix time in milliseconds>-<two random lowercase letters or digits>` with the same extension, never overwriting an older one. Keep the five newest files in each folder and delete the rest.

| Named in this text | Lives in |
| --- | --- |
| `outputs/brief.md` | `outputs/brief/` |
| `outputs/CLAUDE.starter.md` | `outputs/claude-starter/` |
| `outputs/survey.md` | `outputs/survey/` |
| `readiness/report.md` | `readiness/report/` |
| `readiness/foundations.json` | `readiness/foundations/` |
| `readiness/design.json` | `readiness/design/` |
| `readiness/focus.json` | `readiness/focus/` |

Gaps are one file each, `readiness/gaps/<gap id>.json`, holding that one gap's object, so answering or closing one gap touches only its file. Where this text says to write `gaps.json`, write one file per gap instead: change a gap's file only when the gap changed, delete it when the gap is closed, and leave the others as they are. An older map may still have `readiness/gaps.json`: read it too, and when you write gaps, move its gaps into files and delete it.
