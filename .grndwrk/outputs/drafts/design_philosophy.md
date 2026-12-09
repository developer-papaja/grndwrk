# Design

What grndwrk should feel like, and the principles behind its choices. The values live in `ui/src/style.css`; this file says why they are what they are. Read it before you change how the map, the Comment button or the phone packages look.

## What it should feel like

grndwrk is a tool a developer keeps open next to their agent, all day. It should feel like a design tool's interface: calm, quiet and quick to scan, so the thinking on the board stands out and the tool does not. Four guiding principles steer it (in the map under Principles): going forward with ideas should feel easy (n_adhc), it should feel intuitive to work with (n_vypj), it should help people ideate (n_wncw), and it should help people (n_jtdo).

## Principles

1. **Less text.** Every hint, label and message is as short as it can be, and a sentence that explains the interface is a sign the interface should change. Example: the hint sentence under the Add bar was removed and labels shortened (n_3ith).
2. **Icons for tools, words for content.** Tools and panel actions are Heroicons, inlined, with their name and key in a tooltip; titles, topics and labels are words. Icons are never used for content (n_bz8p, n_iwro). Example: the map's toolbar is one bar of menus, each an icon and its current value.
3. **Calm colors, one accent.** Neutral greys and one blue accent (`#0d99ff`), subtle shadows. Color on the board means type, shown as a thin edge; weight means status (settled outlined, parked dimmed). Light and dark both follow the system unless Appearance says otherwise.
4. **Few sizes, on a rule of four.** Four text sizes, `text-tag` 10 px, `text-body` 12 px, `text-title` 14 px and `text-heading` 16 px, and spacing in multiples of four, with 6 and 10 allowed (n_78thgf). Never a raw `text-[..px]` or a color that is not a token.
5. **Open in place, never navigate away.** Clicking something opens it in a panel next to what you were looking at (n_low0, n_fjq5).
6. **Capture is never blocked.** Only a title is required; no form or validation stands between a thought and the board.
7. **Accessible, within reason.** WCAG 2.1 AA is the aim: keyboard for everything, a label on every icon button, AA contrast in both themes. A part may fall short where it buys something worth having (the drawn sitemap, dragging cards), as long as a way that works without it remains (n_5r3e4a).

## The Comment button and the phone packages

The Comment button sits on someone else's product, so it stays dark and keeps its own sizes, whatever the product looks like. The iOS and Android packages are one feature in two languages and look the same (n_ph5kq2).

Question: should the button and the packages take the map's names and values where they overlap (the accent, three text sizes), kept in step by hand? See the gap "One set of design values for the Comment button and the phone packages".

## References

A design tool's interface (Figma UI3) is the reference. Question: should a small set of reference screenshots be kept in the repository, for example in `docs/design/`?
