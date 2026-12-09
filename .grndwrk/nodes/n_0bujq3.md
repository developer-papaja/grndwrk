---
id: n_0bujq3
type: feature
title: The web button can comment on a disabled button
topic: comments
page: Feedback
screen: p_i90hex
altitude: 1
links: []
status: settled
created: 2026-11-27
built: 2026-11-27
by: Måns Brengesjö
summary: "Built: a disabled button can be picked and commented on with the web button."
---
A colleague could not comment on a disabled button with the web Comment button. Browsers send no click, mousedown, mouseup or mousemove to a disabled control, and the button picked on click and followed the mouse with mousemove. A disabled button styled with pointer-events: none (Tailwind's disabled:pointer-events-none, shadcn) passed the click to the box around it instead.