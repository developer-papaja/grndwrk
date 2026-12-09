# Contributing

Thanks for helping. grndwrk is built with grndwrk: this repository's `.grndwrk/` folder is the map of grndwrk as a product, and every change is recorded there.

Before you open a pull request:

1. **Record the work in the map.** Find the thought your change is about in `.grndwrk/nodes/` (or add one), set `built:` to today, and add a thread entry in `.grndwrk/threads/<its id>/` saying what changed, with `To test:` steps. Your agent does this when you ask it to follow `CLAUDE.md`.
2. **Test it yourself.** Go through the steps in the real product, through grndwrk, to the end.
3. **Mark it done.** Add your own entry, "Tested ...: it works.", and set `status: settled` (or `fixed:` on a comment from the running product).
4. **Run the checks:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` and `npx grndwrk check`.

Thread entry files are named `<Unix time in ms>-<two letters or digits>.md`, with the dash, such as `1796379490060-e6.md`.

The map is public. Never name a real customer or client in it; examples use a made-up product, veterinary clinics.
