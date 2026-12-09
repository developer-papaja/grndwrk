---
id: n_uvdxr1
type: feature
title: Show which test steps were already checked automatically or by the agent, and which are left for me
topic: working with Claude
page: Feedback
screen: p_dmnht1
feature: To test
altitude: 2
links: [n_99xafl, n_8bdpka]
status: settled
created: 2026-11-17
built: 2026-11-18
summary: "Built: step marks, later Checked marks, folded reports and threads, summaries and ids. Your test is left."
---
When the agent builds a fix it often checks part of it itself: an automated test in the app's own project (a unit or UI test on Android or iOS), or trying it in the emulator or Simulator. Today the To test list does not say so, so every step looks equally unchecked. Each step should say how far it was checked: tested automatically (by which test), checked by the agent (and how), or not checked, only I can do it. The fix still waits for my own Works or No; I just see where my attention matters most.