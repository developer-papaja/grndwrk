---
id: n_05kty7
type: feature
title: A team on the Firebase store hears in Slack when someone leaves a comment
topic: comments
page: Feedback
altitude: 2
links: [n_14ess3]
status: settled
created: 2026-12-21
by: Måns Brengesjö
built: 2026-12-21
summary: "Released in 0.7.6 and tested by you with a real channel: it works."
---
Asked on 2026-12-21, when a product's testers started commenting from its staging site: nobody sees a comment arrive until someone syncs the map. Decided to build it in grndwrk rather than as a function of the product's own, since every team on a store wants it and the text is untrusted (it needs escaping and a cap, done once).

The store's function posts to a Slack incoming webhook when it takes a new comment, only when a webhook is set (Secret Manager), never a picture. First the Firebase store only; comments over the relay or the Wi-Fi reach the Mac directly and are not covered.
