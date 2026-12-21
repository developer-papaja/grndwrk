---
id: n_2m4z4v
type: decision
title: A product's own login may only comment, and grndwrk ships a general hook for it, never one product's token format
topic: comments
page: Feedback
altitude: 3
links: [n_14ess3]
status: settled
created: 2026-12-21
by: Måns Brengesjö
---
Decided on 2026-12-21, when a product asked the store to take its own sign-in tokens (not committed yet):

- grndwrk is public, so it never takes one product's token format. It ships a hook and one general format: the function's `verify` gets the map and may answer `{ uid, role: 'comment', name }`, and `gl1.` tokens (HMAC-SHA256 with `GRNDWRK_LOGIN_SECRET`, `signedLogin` and `signLogin` in `stores/firebase/functions.mjs`) are taken when the secret is set. A product with another format changes `verify` in its own copy of `index.mjs`.
- Such a tester is a commenter and never more. No member document is read for them, so a token cannot borrow a teammate's role. They read no team map, list no maps, and the comment limits hold.
- The login secret lives in Secret Manager, never in a file in git.
- The staging page hands the button its link (`window.__grndwrkStoreLink`). The button takes only a link to its own store, and a link the person pasted is never dropped by the page.
