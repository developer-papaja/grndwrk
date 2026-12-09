---
id: n_gt8gka
type: idea
title: Watching the agent's clips should be easy, full size, with the step and its result beside them
topic: working with Claude
page: Product
screen: p_dmnht1
feature: To test
altitude: 2
links: [n_1mp8q0]
status: open
built: 2026-12-09
created: 2026-12-09
by: Måns Brengesjö
summary: "Built: the result shows before playing, and clips open in a viewer with the steps beside them. Yours to test."
---
"Expanding to full width is not as easy as it should be, and seeing the step it did is also not as good as it could be."

## What Fable found

- A clip shows at a fifth of its size in the panel, so its caption cannot be read, and the player's controls cover it.
- It rests on its first frame, which shows nothing yet.
- Full size is only the small fullscreen icon, and fullscreen loses the step and Works / No.
- The agent's result ("Seen: ...") is only inside the video, not in the list.
- The clips are separate players: two can play at once, and nothing plays the run in order.
- Half of each clip is a still picture.

## The design

1. **In the panel:** under each step, the agent's result as text (✓ or ✕ "Seen: ..."), and a picture of the moment it was seen with a play mark. The whole picture opens the viewer.
2. **The viewer:** the clip as large as fits, nothing drawn over it, and the steps beside it: the step's full text, what was checked, what was seen, and Works / No right there.
3. **One player for the round:** the steps as chapters on the timeline, colored by the result, played one after another.
4. **Keys:** Space plays, left and right scrub, up and down change step, W and N mark Works and No, Esc closes.
5. **The agent records differently:** a picture and a small result file per step, so the result shows before playing; clips of 3 to 5 seconds that stop soon after the result; no caption that differs from the step's words.

Ideas came from viewers that list steps beside a recording (a test runner's trace viewer), video help with a list beside the player, and lightboxes with a key legend.
