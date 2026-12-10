---
id: n_uef91w
type: idea
title: Pulling the tucked grndwrk button out on Android went Back in the app
topic: comments
page: Feedback
altitude: 1
links: [n_itzhv9]
status: open
created: 2026-12-10
built: 2026-12-10
summary: "Built: the tab's edge is no longer Android's Back swipe, and a tucked button stays tucked on a new screen. Yours to test."
---
Seen when testing in an app: with the button tucked into the right side, pulling its tab out from the edge did Android's Back gesture instead.

## Thread

**Claude** · 2026-12-10
Fixed in the Android package. The tab now tells Android that a swipe starting on it is the tab's, not the system's Back. Found while testing it: when the app opened another screen (activity), a tucked button came out again while its tab stayed at the edge. It now stays tucked.

To test:
1. On an Android phone with gesture navigation, in an app with the package from this branch, flick the grndwrk button into the right edge so only the tab shows. [agent: emulator, Vet Clinic sample]
2. Open another screen of the app (one you can go back from): only the tab shows at the edge, not the button too. [agent: emulator, Settings in the sample]
3. Put your finger on the tab at the very edge and pull it in: the button comes out and the app stays on the same screen. [agent: emulator, still on Settings after the pull]
4. A swipe in from the edge above or below the tab still goes Back as usual.
