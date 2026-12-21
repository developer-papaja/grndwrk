---
id: n_rzscb1
type: feature
title: grndwrk store firebase sets up everything a working store needs, in one go
topic: the map
page: Feedback
altitude: 2
links: [n_htewko]
status: open
created: 2026-12-21
by: Måns Brengesjö
---
Found 2026-12-21, setting up a store on Firebase for a real product. Each of these cost a failed step:

- **Storage is not checked.** Setup checks Firestore only. A map with comment pictures has files over 900 KB, so it needs Storage, and the advice after the failure ("turn it on when you have such files") reads as optional (`firebaseAdvice`, src/shared-store/firebase-setup.ts).
- **The button's files are a separate step.** `store.js` answers 404 until `grndwrk store assets page` has run and the function is deployed again. Setup neither does it nor says it is needed.
- **The function's address is lost in git.** `GRNDWRK_STORE_URL` goes in `.env` next to `index.mjs`, and many projects ignore `.env`, so the next person who deploys gets a function without its address (503). The function could work out its own address from the project id and region the runtime knows when the variable is not set, never from a request.
- **`members.mjs` cannot find the project** ("Unable to detect a Project Id") unless `GOOGLE_CLOUD_PROJECT` is set. It could read `projectId` from `.grndwrk/store.json`.
- **The copied folder fails the project's own checks.** A formatter flagged 8 files in `tools/grndwrk-firebase/`. Setup should say to leave the folder out of the project's formatter and linter.
