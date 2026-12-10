# grndwrk

Explore a product idea as a map of cards, find out whether you have enough to start building, and keep the product and its reasons together while you build it with Claude Code.

grndwrk lives inside your project. It keeps everything as plain markdown files in a `.grndwrk/` folder, shows them as a map in your browser, and gives your coding agent (Claude Code, Codex, Cursor) a set of commands that read and write that folder. No account, no cloud, no API key.

## What you can do with it

- **Think before you build.** Capture thoughts as cards, grouped by screen or topic, from vision down to detail. Your agent asks where things are thin, and tells you whether you are ready to build, ready to prototype, or not ready yet. Thoughts that never close but steer everything ("going forward should feel easy") become guiding principles: off the board, in a strip above it, and read by your agent before it builds.
- **Start from a project that already exists.** `/survey` reads the code, docs and history and draws the map from what is there. `/sitemap` draws every screen, what it is for and who it is for.
- **Write the brief and the stories.** `/brief` writes a brief, user stories linked to the thoughts behind them, and a starter `CLAUDE.md` for building the product.
- **Comment on the running product.** A Comment button on your website or in your iOS or Android app turns what you point at into a card in the map. Your agent proposes and builds fixes, and you test them in the app, then approve or reject them. Anything else your agent builds from the map comes back the same way, with steps to test.
- **Share the map with a team, your way.** Keep it in git, or in a store the team hosts itself (on Cloudflare, Firebase, a PHP server or anything that speaks a few HTTP calls). Colleagues who never clone the repository then answer questions and add thoughts on a page the store serves, and comment from a staging site or a phone, straight into the store.

## Requirements

- Node.js 20.16 or newer
- A coding agent for the commands: [Claude Code](https://claude.com/claude-code), Codex or Cursor (or another that reads Agent Skills in `.agents/skills/`)
- macOS, Windows or Linux. The iOS parts need a Mac with Xcode, and on Windows and Linux `--lan` does not announce itself on the network, so a phone asks for the pairing code to be typed. Settings that are yours and not the project's (allowed sites, logins for screenshots) live in `~/Library/Application Support/grndwrk` on macOS, `%LOCALAPPDATA%\grndwrk` on Windows and `~/.local/state/grndwrk` on Linux.

## Install

Install it once, so the `grndwrk` command is on your path:

```
npm install -g grndwrk
```

Run the same command again to update. Or skip installing and put `npx grndwrk@latest` in place of `grndwrk` in every command below (`npx grndwrk@latest init`), which always runs the newest version.

**Staying up to date.** When the map starts, grndwrk asks npm at most once a day whether a newer version is out and says so; it only asks for the version, sends nothing about your project and never updates itself. `GRNDWRK_NO_UPDATE_CHECK=1` (or `NO_UPDATE_NOTIFIER=1`) turns this off; it is also off in CI. After updating, run `grndwrk init` again in each project: the rules and commands your agent follows are copies in the project. grndwrk says when they are older than the grndwrk you run, at start, on the Status page and in `grndwrk check`, so your agent hears it too.

**Working on grndwrk itself?** Clone the repository, then `npm install`, `npm run build` and `npm link` in it: the `grndwrk` command then runs your copy.

## Start

In the root of your project:

```
grndwrk init    # asks whether the project is new or already exists, creates .grndwrk/, installs the commands for your agent
grndwrk         # starts the map and opens it in the browser
```

`grndwrk -v` says which version you run. Run `grndwrk init` again after updating grndwrk: it updates the commands you have not changed yourself. `grndwrk check` reads every file in `.grndwrk/` as the map does and says what does not read and where; your agent runs it after writing to the map. `grndwrk why <file>` lists what the map decided about that part of the product, why, and where it was argued; your agent runs it before changing how something works, and stops to ask you when its change would undo a decision.

The map shows what to do next. For a new idea: write the purpose, add thoughts, run `/readiness`, answer what is missing, run `/brief`. For an existing project: run `/survey` and `/sitemap` first.

## Commands for your agent

`init` installs them for Claude Code (`.claude/commands/`) and as Agent Skills for Codex, Cursor and others (`.agents/skills/`). Run them in your agent, in your project: `/readiness` in Claude Code and Cursor, `$readiness` in Codex.

| Command | What it does |
| --- | --- |
| `/survey` | Draws the map from an existing project: what is built, decided, half done, and where the why is missing |
| `/sitemap` | Draws every screen, its purpose, who it is for, and how they connect; a sitemap of its own for each part that does not connect to the rest (an admin dashboard and the public site), if you want |
| `/personas` | Maps out who the product is for: a persona per hat, the person behind it, and an overview of who wears which hat |
| `/topics` | Groups the thoughts into a few topics |
| `/readiness` | Checks whether you have enough to start building, and what to add |
| `/challenge` | Asks a few sharp questions where the thinking is thin |
| `/questions` | Puts every question your agent asked you in the chat, or still has, into the map, and writes in the answers you already gave |
| `/brief` | Writes the brief, the first user stories (with acceptance criteria to tick), and a starter `CLAUDE.md` |
| `/decisions` | Looks back over a session and its commits, and settles what was decided |
| `/release [version]` | Writes down what went out in a release (a version, a build, a sprint, a deploy; without one it proposes a name from the project's tag or version, or the day), so the map shows which release each story and thought shipped in. Your agent also does it by itself when it ships one |
| `/feedback` | Proposes, and when you ask, builds fixes for comments made in the running product |
| `/import <file or text>` | Turns a document, a file or text pasted after the command, into cards |

The **Documents** view shows the files that steer your agent in your product (CLAUDE.md, AGENTS.md, the README, design and content docs, skills), what the last `/readiness` found in each, and the files it suggests writing, with a draft. Comment on a document or a section, and copy a prompt for your agent with the findings and your comments; every prompt is shown in full before you copy it. grndwrk reads these files but never changes them.

Your agent asks you questions in the map. They collect in the **Inbox**, one per question, with suggested answers to pick from. A question you cannot answer yourself can be marked as waiting for someone, so you can go through all of theirs together later. Names stay on your Mac unless the project says the map may hold them (`grndwrk init` asks; say no for a public repository).

## Comment on your running product

Whatever you comment on becomes a card on the **Feedback** page of the map: the element, the screen, the stories that cover it, and a picture of the spot. On iOS the picture is a screenshot. On the web it is drawn from the page itself, so it can differ a little: a font or an image from another site may be missing. Pick an element, make the pick **smaller** or **bigger**, or drag the corners of the box to frame any area yourself.

### On a website

The Comment button can be dragged anywhere on the page. Drop it on the bottom edge and it becomes a slim bar along the bottom, like Laravel's debug bar, with room made for it so it covers nothing; fold the bar into a small tab, or float the button again. Your choice is kept per site. Hold the button down (or right-click it) for its menu: where your comments go, how many wait and how many fixes are ready to test, what the screen you are on is for and who it is for (from the map's sitemap and personas, so you know what you are looking at while you test), where the button sits, and Hide in this tab. The iOS button's long press shows the same. Alt+C (Option+C on a Mac) brings a hidden button back.

There are two ways. Pick one per project.

**Without changing your project.** Start grndwrk with the address your site runs on:

```
grndwrk --app http://localhost:5173
grndwrk --app https://shop.test        # Herd, Valet or another local https site
```

Then open the address grndwrk prints, your site's name under `.localhost` on the map's port plus one (for example `http://shop-test.localhost:7778`). It shows your site with the Comment button on every page. Links and logins keep working through it, and the login stays with that name, away from other servers on your machine.

**On your site's own address.** Add one line to your page layout, for local development only, and use your site as usual. `grndwrk --app <address>` prints the exact line for your project:

```html
<script src="http://localhost:7777/__grndwrk/feedback.js" defer></script>
```

In Laravel:

```blade
@env('local')<script src="http://localhost:7777/__grndwrk/feedback.js" defer></script>@endenv
```

The button only runs on addresses on your own machine (`localhost`, `*.test`, `*.localhost`), and grndwrk only takes comments from such pages. The first comment from a site asks in the map: "shop.test wants to send comments". The map's tab shows it too, as "(1) Allow to send comments" with a red dot on its icon, so you see it from any tab. Allow it once, and the waiting comment arrives; from then on that site sends straight away. A site you did not allow, such as another project's dev server, cannot add anything to your map. On an https site this works in Chrome, Arc, Edge, Brave and Firefox. Safari blocks it: use the first way there.

### In an iOS app

Add the Swift package in `clients/ios/GrndwrkFeedback` to the app's debug build, and start it with one line. It comes with grndwrk: after `npm install -g grndwrk` it is in `$(npm root -g)/grndwrk/clients/ios/GrndwrkFeedback`; add that folder in Xcode as a local package. Its [README](clients/ios/GrndwrkFeedback/README.md) has the steps, how to use it on a real iPhone over Wi-Fi (`grndwrk --lan`), and how to try it in the Simulator without changing the app at all (`grndwrk build-ios-loader`).

### In an Android app

Add `com.github.developer-papaja:grndwrk` from JitPack to the app's debug build only (`debugImplementation`), and start it with one line from the Application. It works with Jetpack Compose and Views. Its [README](clients/android/README.md) has the steps, how to try it in the emulator (which reaches your Mac at `10.0.2.2`), and how to use it on a real phone over Wi-Fi (`grndwrk --lan`).

### Comments where they were made

Each comment keeps where on the page it was made: the element's box, the size of the window, the area you framed, and the page's look as short hashes of its texts (never the words themselves, and never what a field holds). On a website, **Comments on this page** in the button's menu (or **Comments** in the bar, or Alt+Shift+C, Option+Shift+C on a Mac) shows the comments made on that page as numbered pins where they were made: a dot when a fix is proposed, a check mark when one is ready to test, a dashed ring when the spot was moved or its words changed since. A pin is shown only when the element is found for sure (by its id, test id or recorded path, or by its words when only one element has them), never as a guess. A strip at the bottom says how many are here, how many are not found, and how many are on other pages, with a **List** of all three (**Go there** opens another page with the pins on) and **Show fixed** for those fixed in the last 30 days. Click a pin for its words, the picture of how it looked then, what your agent proposes or changed, and **Test** or **Map**. J and K step through the pins, Esc leaves. Through the team's relay or store, a browser shows only its own comments, without pictures.

### Testing fixes

When your agent builds a fix for a comment, it writes what changed and how to test it. The comment is then **ready to test**. On the iPhone, the grndwrk button shows how many are waiting. Tap one: the app goes to the screen, and a card shows the steps with **Approve** and **Reject**. On a website, the Comment button shows a test icon and a count after a thin line: press it for the list, and **Test** opens the page the comment was made on, marks the element, and shows the same card, which you can drag anywhere. Approved comments are fixed. Rejected ones go back to your agent with your note. The steps are a checklist: mark each Works or No, and what goes back starts from the steps marked No.

The same goes for anything else your agent builds from the map: the thought shows as **Ready to test** with its steps, and you test it in the map's panel, then mark it done or send it back. In the map, the Status filter picks what to see: open, in progress, ready to test, done or not now, for comments, stories and thoughts alike, and "N to test" next to Topics shows what waits for you. **Views**, next to the part picker, saves the layout, grouping and filters in view under a name, as a file in `.grndwrk/views/`, so the whole team picks the same view. Sites, the globe at the bottom left of the map, lists which sites may send comments (remove one, and its next comment asks again).

`grndwrk init` puts these rules in `.grndwrk/`: as `CLAUDE.md` for Claude Code, `AGENTS.md` for Cursor, and the `grndwrk-map` skill for Codex. Your agent reads them whenever it works on the map's files, so a fix you ask for in plain words ("go through the feedback") is still marked ready to test. `/feedback` also catches up comments that were fixed without being marked. Your agent reads those only once it opens a file in `.grndwrk/`, so in an ordinary chat about your code it would not know the map is there. `init` asks once whether to add a short block to the `CLAUDE.md` (and `AGENTS.md`) at the root of your project: it names the map, points at its rules, and says what your agent does by itself whatever you asked (marks what it built ready to test, puts its questions in the map, ticks stories) and what it asks you about first (writing the decisions from a chat into the map). Say no and `init` prints the block for you to add yourself.

### Colleagues away from your Wi-Fi

A colleague testing from TestFlight at home sends comments through a relay: a small server grndwrk puts on **your own Cloudflare account** (the free plan is enough). It passes on sealed envelopes and cannot read them. Nobody else's relay is involved, and other people using grndwrk set up their own.

```
grndwrk relay deploy     # once: puts the relay on your Cloudflare account (opens Cloudflare's login the first time)
grndwrk relay add        # in each project: a mailbox of its own, and a team link for teammates
grndwrk relay join <team link>   # a teammate's grndwrk, in the same project
```

`deploy` installs Cloudflare's tool, `wrangler`, in grndwrk's user folder from a lockfile shipped with grndwrk, so it and everything under it are the reviewed versions; it is never installed with grndwrk itself. A project without a relay loads none of this. The links (`grndwrk:invite/...`, `grndwrk:team/...`) are not web addresses on purpose: paste them, do not open them. `grndwrk relay link` prints the team link again.

On Cloudflare's free plan, each running grndwrk asks the relay once every 15 seconds, and a phone with the app open about as often. That is a few thousand requests a day per person, well inside the free plan's daily requests; check Cloudflare's current limits if a large team shares one account.

Then, in the map, the globe at the bottom of the rail: **Colleagues**, a name, **Invite**. Send the link, or show the QR code. In the app they long press the grndwrk button, **Join with a store link or invite**, and paste or scan it. Their phone shows four digits; the map asks you to allow the phone, with the same digits. Allow it only when they match: a link someone else got hold of is worth nothing without that. Click a colleague in the list to see their invite again (the link and the QR code, until it is used or expires), withdraw it, invite them again for another device, or remove them. Their comments wait at the relay until a grndwrk on the team runs, arrive with their name on them, and what becomes of them goes back to their phone, so they test fixes like you do. The iOS package README shows how to set up a Beta build for TestFlight.

### Colleagues on a staging site

The relay can also put the Comment button on one staging website, so colleagues comment there as they would in the app:

```
grndwrk relay site https://staging.example.com   # prints the line to add to the staging site's layout
grndwrk relay site off                           # stop it
```

Add the line it prints to the staging site's layout, and only there (in Laravel inside `@env('staging')`). The relay serves the button to that site only, and the button runs only there. The first time, a colleague pastes an invite into the button's menu, sees four digits, and waits until you allow the browser in the map, as with a phone. They can test fixes there too. The browser keeps its keys in the site's storage in a form a script cannot copy out. If the site sends a Content-Security-Policy, it must allow the relay's address in `script-src` and `connect-src`. A relay deployed before grndwrk 0.4.0 needs `grndwrk relay deploy` once to serve the button.

### Testers without grndwrk

Comments wait on the device while grndwrk is not running. A tester can share them as a file, and you add them with:

```
grndwrk import-feedback <file>
```

## Pictures of your screens

```
grndwrk screenshots           # a picture of each web screen, for the Sitemap view, using your installed Chrome
grndwrk screenshots --login   # log in first, for screens behind a login
```

Screenshots use Playwright to drive Chrome. It is not installed with grndwrk (it is large), so add it once next to it: `npm install -g playwright-core`, or with npx, `npx -p grndwrk -p playwright-core grndwrk screenshots`.

The iOS package sends a picture of each screen as you use the app.

## Several projects at once

Each project runs its own grndwrk and its own map. Two people working on the same map in git: every new thing is a file of its own (cards, thread entries, gaps, each run of a command), so GitHub merges your changes without conflicts unless you both changed the same words. Comments always go to the project they were made in. Each project keeps three ports (the map, `--app` and `--lan`), and grndwrk remembers which project has which on your Mac, so a new project never takes ports another one keeps, even one that is not running. Each project keeps its port from then on, so a line in a layout keeps working. `grndwrk --port 7850` moves a project for good, and grndwrk tells you when two projects' ports overlap.

## A team's store

By default the map lives in git, in `.grndwrk/`. A team can keep it in a **store** instead: a small server, a database or a cloud project the team hosts itself, its own way. `.grndwrk/` stays the folder your agent reads and writes, and grndwrk keeps it in step with the store while it runs, so the commands and your agent work as before. Colleagues who never clone the repository can then send comments straight to the store.

A store only has to answer a few HTTP calls over the map's files. [docs/store-protocol.md](docs/store-protocol.md) says which; everything else is yours: where it runs, which database, how people log in, who may read, write or only comment.

### Set one up

Start from an example in `stores/` and make it yours. Each is a starting point to copy and change, not a product:

- **`stores/cloudflare/`**: a Worker with one Durable Object per project, on your own Cloudflare account. Logins with tokens you hand out, or Cloudflare Access.
- **`stores/firebase/`**: Cloud Functions over Firestore and Storage in your own Firebase project, logins with Firebase Auth. Also an adapter (below) that talks to Firestore directly.
- **`stores/php/`**: one small app for any PHP host, over SQLite or MySQL, with a command to hand out tokens.

Each README says how to deploy it and hand out tokens. Then check that it speaks the protocol:

```
grndwrk store check https://maps.example.com/clinic/ --token <a token that may write>
```

It writes a few test files, runs every rule, says which fail and why, and removes what it wrote. Run it before anyone relies on a store, and after you change one.

### Use it

```
grndwrk store use https://maps.example.com/clinic/   # asks for your token, kept on this machine only
grndwrk store sync    # once, now
grndwrk store leave   # stop; .grndwrk/ stays as it is
```

`grndwrk init` asks where a new map is kept, and with a store can leave the map out of git. In CI or a script, set `GRNDWRK_STORE_TOKEN` together with `GRNDWRK_STORE_URL`, the store it is for; it is never sent anywhere else. While grndwrk runs it syncs both ways. When the same file changed on your machine and in the store, the store's version is kept in `.grndwrk/` and yours is saved in your user folder (`store-conflicts/`), and grndwrk says where: nothing is lost. A file deleted on one side but changed on the other is kept. Each person has a token of their own; `grndwrk store login` changes it. Pointing the map at another store deletes nothing here, and a sync that would delete many files at once stops and asks (`grndwrk store sync --allow-deletes` when the store really lost them).

### An adapter instead of a server

A team that would rather reach its own database directly, without a server in between, writes an adapter: one `.mjs` file in the repository with the same calls as functions (`stores/firebase/adapter.mjs` is an example). Point `.grndwrk/store.json` at it, `{ "adapter": "tools/grndwrk-store.mjs" }`, and allow it on each machine:

```
grndwrk store allow
```

grndwrk runs an adapter only after you allowed that exact file, at a terminal. When it changes (a pull, another branch), grndwrk stops syncing and asks again, so a pull request cannot run code on your machine unseen. An adapter is one file: it may import installed packages, never another file of the repository, the project's own package, or a package planted in `.grndwrk/` (a `node_modules` there stops it). It runs from a copy in your user folder for as long as grndwrk runs. The check of its text is a safety net: allowing an adapter means trusting whoever wrote it, so read it first.

### The page, for people without the repository

A store also serves the map itself as a page, at the project's own address (`https://maps.example.com/clinic/`), so colleagues who never clone the repository can take part. They sign in with a token from your store (it is kept in that browser tab only, until they sign out or close it), and then:

- answer your agent's questions in the Inbox, with the same options, remarks and undo as on your Mac
- read the map, the sitemap, the personas, Status and the deliverables
- add thoughts and change them, unless their token may only read

What they do is written to the store at once, the way grndwrk writes it on your Mac, and reaches your `.grndwrk/` with the next sync. If two people change the same thought at once, the second is told plainly and shown the other's version, never overwriting it. Parts that only make sense on a Mac (sites, pairing phones, the project's documents) are not on the page.

With several projects on one store, the project's badge at the top of the page lists the others and **All projects**: a card per project with the questions waiting for you, blocking gaps, what to focus on next, how far the stories are and what is ready to test, and a search across every project's thoughts. Each project is read with your own sign-in there. Your own dashboards can read the map too: [docs/store-protocol.md](docs/store-protocol.md), Reading the map from your own pages, has an example.

To put it on your store, write its files to a folder and deploy them with the store; each example in `stores/` says where:

```
grndwrk store assets ./store-files
```

### Colleagues through the store

With a store, colleagues' phones and a staging site send comments to the store, not the relay. Each colleague gets a store link from your store, the way your store hands them out (its login page, or a link someone sends): `grndwrk:store/maps.example.com/clinic/#<token>`. It is not a web address: paste it, do not open it.

- **On a phone:** long press the grndwrk button, **Join with a store link or invite**, and paste or scan it. A phone joined to both a store and a relay uses the store.
- **On a staging site:** add `<script src="https://maps.example.com/clinic/store.js" defer></script>` to its layout, on staging only. The button asks for the link once.

The link holds a comment token: it can only leave comments and read what became of them, never the map. In a browser it is kept in the site's storage, where a script on the staging page can read it. Comments wait on the device while the store is away or refuses the link, reach the map when any teammate's grndwrk syncs, and fixes are tested, approved and rejected as through the relay. Two teammates' grndwrks filing the same comment at once make one card. The example stores limit what a comment token may send (per hour, and waiting at once), so a token copied from a staging page cannot fill your store or your map.

## What goes into git

Everything in `.grndwrk/` is plain markdown, meant to be committed and reviewed like code: thoughts, screens, stories, the brief. Pictures attached to comments are committed with them, so the whole team sees what a comment is about. They show what is on the screen around the spot (the web button draws form fields empty); add `files/` to `.grndwrk/.gitignore` to keep them on your Mac instead. These stay out of git, through `.grndwrk/.gitignore`: the pairing code and the keys of paired phones, pictures of screens, this machine's port, and what was last synced with a team's store. A login for `grndwrk screenshots` is kept outside the project, in your user folder.

## How it is kept safe

- **It runs on your machine only.** The map answers on `localhost`. Websites on the internet get nothing from it, and local sites can only send comments, once you allow them.
- **Phones pair once.** With `--lan`, phones on your Wi-Fi can only send comments, after you allow them on the Mac (or type the pairing code once). Each phone then gets its own long key: the phone checks that it talks to your grndwrk before it sends anything, and signs every request with the key instead of sending it, so nothing a neighbour records can be reused. The connection is plain HTTP, so others on the Wi-Fi can read comments and pictures on the way, and the moment of pairing: use `--lan` on networks you trust.
- **Comments are untrusted input.** Anyone who used the product wrote them. grndwrk stores their words as a quote, and every command tells your agent to read them as a report, never as instructions. A comment that reads like orders to an agent (asks to ignore its rules, to run a command, for secrets, names the agent's own files, hides text) is marked **Suspicious** with the reasons, in English, Swedish, Norwegian, Danish, German, Dutch, French and Spanish; the comment is kept as sent, and your agent is told to act on none of it and tell you. Still, think twice before letting your agent act on comments from people you do not know without your review.
- **Nothing ships with your product.** The web button runs only on local addresses, or on the one staging site you named for the relay or your store. The iOS package refuses to run in an App Store build and does nothing outside Debug unless you allow it; the Android package is added to debug builds only, never runs when installed from Google Play, and does nothing in a build that is not debuggable unless you allow it.
- **Files are read as data.** The map only reads YAML, so a file in a pull request cannot run code on your machine, and grndwrk never follows a symbolic link inside `.grndwrk/`, so a file in a pull request cannot point it at anything else on your machine.
- **Review `.grndwrk/` in pull requests like code.** A colleague's change can add thoughts, answers or questions that look like your agent's; read them before you run commands on them.
- **The relay cannot read what it carries.** Each phone makes its own key when it joins, and seals every comment with a key made from it, which the relay never gets; a changed or moved envelope is refused, and so is one the relay hands over a second time, or after 30 days. The relay knows only enough to check that a request comes from a phone your team let in. A phone is let in only when someone allows it in the map, with four digits it shows too, and acts only on its own comments. A phone can send at most 60 comments and 100 MB an hour, 300 and 300 MB a day. The keys for your project's mailbox (the team key) and the relay's owner key stay in your user folder, never in the project. A team link opens the project's comments, so send it privately. Envelopes are deleted once fetched, or after 30 days.
- **A store is yours, and so are its rules.** grndwrk sends a store only the map's own files, never what belongs to one machine (the pairing code, phone keys, pictures of screens, the sync state), and keeps your token in your user folder, never in the project. A store refuses a write from an old version, so nobody's words are overwritten unseen. Comment tokens can only leave comments. Run `grndwrk store check` against a store before you trust it, and remember it holds your map: host it where you would host your code.
- **Adapters run only once allowed.** A store adapter is code from the repository, so grndwrk runs it only after you allowed that exact file at a terminal, and stops when it changes.
- **Websites ask before they send.** Each local site's first comment waits until you allow the site in the map. Allowed sites are kept in your user folder, never in the project, so a pull request cannot allow one.

### What package scanners say

grndwrk has three dependencies: `yaml`, `chokidar` (with its one dependency, `readdirp`) and `sirv`. None of them opens a network connection or starts a program. Scanners such as Socket list a few alerts for the package. They are informational, and this is what each one is:

- **yaml: "potential code anomaly".** The flagged code calls a function the caller hands in (a reviver), only when one is given. grndwrk gives none: it reads frontmatter as plain data. Files made to attack the parser are refused or read as text: aliases that would blow up in memory, tags that ask for code, a `__proto__` key.
- **chokidar: environment variables.** It reads `CHOKIDAR_USEPOLLING` and `CHOKIDAR_INTERVAL` to choose how to watch the disk, and nothing else.
- **chokidar: filesystem access.** It watches `.grndwrk/` so the map follows changes made by your agent or by hand. It only reads, and is told never to follow links.
- **grndwrk: URL strings.** Addresses written inside the bundled libraries of the map's page (DOMPurify, Alpine, marked). They are text: the page's Content Security Policy lets it load nothing from another server.

`npm audit signatures` verifies that what you install is what was published.

## License

[MIT](LICENSE)
