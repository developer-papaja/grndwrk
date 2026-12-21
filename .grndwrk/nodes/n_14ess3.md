---
id: n_14ess3
type: feature
title: Testers on a staging site comment with the product's own login, without pasting a link
topic: comments
page: Feedback
altitude: 3
links: [n_284d3k, n_go8wdt]
status: open
created: 2026-12-21
by: Måns Brengesjö
built: 2026-12-21
summary: "Built and gone through in a browser by your agent; yours to test. Not committed."
---
Found while setting up a team's store on Firebase for a real product (2026-12-21). Testers sign in to the staging site anyway. Asking each of them to paste a store link, or adding each as a member, is a step too many.

Two parts, both general, never one product's token format:

- **The function trusts the product's login.** `verify` in the function's `index.mjs` may answer `{ uid, role: 'comment', name }` for a token the team's own login made. That user is then a comment member without a member document: held to the comment limits, `from` set from that name, never more than a comment token may do. A team writes its check (an HMAC with a shared secret, a JWT) in its own copy of `index.mjs`; grndwrk ships only the hook and an example.
- **The page hands the button its link.** The staging page gives the button the store link of the signed-in tester through a call it can make at any time (single page apps change pages without loading them), and takes it away at sign-out. The button takes only a link to the store that served it (`config.url`), so a script on the page cannot send comments to another store.
