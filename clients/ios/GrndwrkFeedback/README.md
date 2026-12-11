# GrndwrkFeedback

Comment on your running iOS app, straight into the grndwrk map.

A small **grndwrk** button floats over the app. Tap it, tap what you want to comment on, then write or say a line. The comment lands in grndwrk on the Feedback page, in a topic named after the screen, with:
- the element, as VoiceOver reads it, and its accessibility identifier
- the screen, from its navigation title
- a picture of the spot
- the stories that cover that screen

## Never ship it

GrndwrkFeedback is for your own debug builds. It shows a button that sends what is on screen to a Mac, it finds that Mac on the local network, and to read what was tapped on a real iPhone it uses an accessibility switch that is not public API. None of that belongs in an app people download.

- **Wrap both the import and `start()` in `#if DEBUG`**, as below. A Release build then never calls it, and nothing references it, so the linker leaves it out (check with `nm` below). For certainty, link the package to the Debug configuration only.
- **In an App Store build it never runs,** even if `start()` is called: it finds the App Store receipt, logs a fault and does nothing.
- **In any other build that is not Debug** (Ad Hoc, TestFlight) it does nothing unless you call `start(allowOutsideDebug: true)`, and Xcode shows a warning that it is compiled in. The private accessibility switch is compiled only into Debug builds.
- **Keep the debug-only keys out of the shipping Info.plist:** `NSLocalNetworkUsageDescription`, `NSBonjourServices`, `NSAllowsLocalNetworking`, and the microphone and speech keys if they are only for comments and meetings. Put them in a debug-only Info.plist, or add them with a build setting for Debug.
- **Check an archive:** `nm -gU <App>.app/<App> | grep -i grndwrk` should print nothing for an App Store build.

## Add it

1. In Xcode: File > Add Package Dependencies, paste `https://github.com/developer-papaja/grndwrk`, and pick **Up to Next Minor Version** from the version of grndwrk you run (`npm ls -g grndwrk`), so the phone and the map stay in step. Everyone on the team gets it from GitHub when they build, CI too; nothing is copied into the app's repository. Add the library to the app target only.

   Working on grndwrk itself? Drag your checkout's `clients/ios/GrndwrkFeedback` folder into the app's project navigator: Xcode then builds your local copy instead of the one from GitHub, and the project file does not change.
2. Start it in debug builds only:

   ```swift
   #if DEBUG
   import GrndwrkFeedback
   #endif

   @main struct MyApp: App {
     init() {
       #if DEBUG
       GrndwrkFeedback.start()
       #endif
     }
     var body: some Scene { WindowGroup { ContentView() } }
   }
   ```

3. Run `grndwrk` in the project, and run the app in the Simulator. The Simulator reaches your Mac as `localhost:7777`.

## Use it without changing your app (Simulator)

For trying it on your own Mac, in the Simulator, the grndwrk button can be put into an app at launch, with no package in the project, no `start()` call and no Info.plist edits. Nothing of it reaches the app's repository.

1. Build the loader once, and again after updating grndwrk:

   ```
   grndwrk build-ios-loader
   ```

   It builds the package for the Simulator (arm64 and x86_64, iOS 15 and later) and prints where it put it, by default `~/Library/Developer/grndwrk/GrndwrkFeedbackLoader.dylib`. Without the `grndwrk` command, `sh clients/ios/build-loader.sh` in the grndwrk folder does the same.

2. In Xcode, make a personal copy of the app's scheme: Product > Scheme > Manage Schemes, select the app's scheme, Duplicate from the gear menu, and untick **Shared** on the copy. A personal scheme lives in `xcuserdata` and is never committed.

3. Edit the copy: Run > Arguments > Environment Variables, add

   | Name | Value |
   | --- | --- |
   | `DYLD_INSERT_LIBRARIES` | the path the build printed, in full (no `~`) |
   | `GRNDWRK_FEEDBACK` | `1` |

4. Run the app with that scheme in the Simulator, with `grndwrk` running on the Mac. The grndwrk button appears once the first screen is up, and finds grndwrk at localhost:7777. When grndwrk runs on another port, add `GRNDWRK_SERVER` with its address, like `http://localhost:7790`.

Loading the library alone does nothing: it starts only with `GRNDWRK_FEEDBACK=1`, only in the Simulator, and not when the app already links and starts GrndwrkFeedback itself, so there is never a second button.

What does not work this way:
- **A real iPhone.** iOS does not allow injecting libraries there. Link the package and call `start()` (see Add it).
- **Speak, and recording a meeting on the phone,** unless the app's Info.plist already has `NSMicrophoneUsageDescription` and `NSSpeechRecognitionUsageDescription`. Typed comments work, and so does the keyboard's own mic; joining a meeting the Mac records works too, since the phone records nothing then.

## Pictures of the screens

While the app is connected, it sends grndwrk a picture of each screen the first time it stays on it for about a second, once per launch. A small camera shows on the grndwrk button when one is taken. The long-press menu's screen card says whether the screen you are on has a picture ("Picture taken 17:09" or "No picture yet"), and **Take a picture** takes one now, as it is, replacing the one before: for when the first showed the wrong data, or none was taken. Walk through the app once and the Sitemap view shows what every screen looks like. The grndwrk button is never in the picture. Pictures stay on the Mac, in `.grndwrk/shots/ios/`, out of git, each with a small `.json` of the texts and accessibility identifiers the screen showed.

A picture is named after the screen's navigation title, or its view type. Screens without a title often share a name like `App` or `ContentView`; the app tells them apart by what they show and sends one picture for each, kept as `App.jpg`, `App-2.jpg` and so on. A screen that comes back looking much the same replaces its own picture.

Pictures whose name matches a screen land on it by themselves. `/sitemap` places the others by what they show (it writes `shots: [ios/App-2.jpg]` on the screen, and asks when unsure), or drag them from "pictures not placed yet" onto a screen in the Sitemap view. "Not this screen" under a picture takes it off again.

**Naming a screen without a title.** Give its root view a name only grndwrk reads:

```swift
PlannerView()
  #if DEBUG
  .grndwrkScreen("Planner")
  #endif
```

It changes nothing on screen, and nothing VoiceOver or UI tests see. Comments made on that screen get the name too. A navigation title still wins when there is one. In UIKit, add a `GrndwrkScreenName("Planner")` view to the screen's view. (With the injected loader the app cannot call this; there, `/sitemap` and dragging place the pictures.)

To turn it off: `GrndwrkFeedback.collectsScreenshots = false` after `start()`.

## Commenting

1. Tap **Comment**, then tap what you mean. A blue outline shows what was picked, and a bar at the bottom names it.
2. Not quite right? The two arrows in the bar make the pick **smaller** or **bigger**: from a label out to its card, or from the card back in to a button. Or drag the **round handles** on the corners of the blue box to frame any area yourself, and drag inside the box to move it: the bar then says **Your area** and what it holds, and the picture is exactly that area. Or tap somewhere else.
3. Tap **Comment** in the bar. A sheet opens with a picture of the spot:
   - type, or tap **Speak** and say it. The language button next to it picks which language to listen for.
   - or tap **Write on the Mac**: the comment opens in grndwrk in the browser, with its title ready to type over. Handy when you sit at the Mac anyway.

Speaking needs two more keys in the debug Info.plist (without them the Speak button says what to add, and the keyboard's own mic still works):

```xml
<key>NSMicrophoneUsageDescription</key>
<string>Speak comments for grndwrk.</string>
<key>NSSpeechRecognitionUsageDescription</key>
<string>Turn spoken comments into text for grndwrk.</string>
```

Recognition runs on the phone when it can. When the language is not on the phone for listening offline, it listens online instead, and the sheet says so ("Listening online…"): what is said then goes to Apple's speech service. Android does the same with the phone's speech service.

**Finding elements on a real iPhone.** iOS only builds the list of elements VoiceOver reads while something asks for it. When the package finds none, it asks iOS to build it, the way UI test tools do, and turns that off again when the app leaves the front.

## Out of the way

Drag the grndwrk button anywhere. Flick it against the left or right side of the screen, like a video in picture in picture, and it tucks away: only a small tab shows on that edge. Tap the tab, or pull it out, and the button comes back where it was.

Long press it for the menu, a sheet from the bottom (tap outside or swipe it down to close it):

- **The status line**: a dot and how comments go now ("Connected to “Vet Clinic”", "“Vet Clinic” is not paired", "Through your team's relay", "Through your team's store", "Not connected"), ending in " · 2 waiting" when comments wait on the phone. It and the gear open **Settings**.
- **One row to fix things**, only when something is needed: **Pair with the Mac** and **Enter pairing code**, **Connect with the Mac's address**, **Show the digits to be allowed**, or **Join again with a store link**.
- **The meeting**, while one runs: "Recording · <title> · 12:04" (or "Your Mac is recording this meeting") and **Mark this moment**.
- **Three tiles**: **Comment** (as tapping the button), **Test 1 fix** / **Test N fixes** (dimmed, "Nothing to test", when there is none), and **Start a meeting**, **Stop the meeting** or **Leave the meeting**.
- **This screen** as the map has it (away from the Mac, from what the team's relay or store last sent): its title and its purpose, in full up to four lines, as plain text ("No purpose written yet." without one). Under it a row **Who it is for** with the personas' names: a tap opens each persona's name, summary and "What they come here to do" with their jobs, and the purpose in full; another tap closes it. No row when the screen names nobody. Under it, whether the screen has a picture, and **Take a picture**.
- **Show comments**, and **Share N comments as a file** when some wait.

**Settings** (Back returns to the menu) has four sections with headings, each starting with where it stands and then only what can be done from there:

- **Connection**: the project's name (or Your Mac) with the address under it and the state with a dot (Connected, Not paired, Not connected, Looking...); then **Pair with the Mac** and **Enter pairing code** when grndwrk is found but not paired, otherwise **Connect with the Mac's address**. A line under it says what to do when not paired or not connected.
- **Your team**: **Join with a store link or invite**; once joined, **Relay** or **Store** with its address and state (Joined, Waiting to be allowed, Refused), **Your digits** while the relay waits for someone to allow this phone, **Join again with a store link** when the store refused it, and **Leave the relay** or **Leave your team's store** in red.
- **Transcription**: **Transcribe with** (This phone, "You read it before it is sent.", or My Mac's Whisper, "The sound goes to Whisper on your Mac.") and, with This phone, **Language**.
- **The button**: **Hide the grndwrk button**, "It comes back when the app is opened again."

At the largest text sizes the tiles stack into rows. VoiceOver reads the status line as one button ("Connected to Vet Clinic. 2 comments waiting. Opens settings.") the screen card's text as one element ("This screen, Appointments. See the day."), and **Who it is for** as a button that expands ("Who it is for, Clinic coordinator, Vet"). In Settings each status row reads as one element ("Vet Clinic, Connected, localhost") and the digits one by one.

## Connected or not

The dot on the button is **green** when grndwrk answers, **orange** when it does not. When it does not, the button says **Offline · 2**, with how many comments wait. A short message says when grndwrk is found or lost.

## On your iPhone, over Wi-Fi

Start grndwrk with `grndwrk --lan`. The app finds your Mac by itself on the same Wi-Fi, so there is no address to type. Two keys in the app's debug Info.plist let iOS allow that:

```xml
<key>NSLocalNetworkUsageDescription</key>
<string>Send comments to grndwrk on your Mac.</string>
<key>NSBonjourServices</key>
<array><string>_grndwrk._tcp</string></array>
```

The first time, iOS asks whether the app may find devices on the local network. Answer yes.

Then the phone asks to pair: grndwrk in the browser on the Mac shows "wants to send comments", with four digits and the phone's address. The phone shows the same four digits. Click **Allow** only if they match, then confirm on the phone that you did; the phone gets its own key and is paired for that project for good. (Something else on the Wi-Fi could pose as grndwrk and allow at once: the phone asks you, because only you know whether you clicked Allow on your own Mac.) If the map is not open on the Mac, or nobody answers, the app asks for the **pairing code** grndwrk prints in the terminal (`Pairing code: ABC234`) instead; it is sent once, for a key of the phone's own. Until paired, comments wait on the phone and the dot on the grndwrk button is yellow. To pair again, long press the grndwrk button, then **Pair with the Mac** or **Enter pairing code** (or **Settings**, then the same). Delete `.grndwrk/lan-code` on the Mac for a new code, and `.grndwrk/lan-devices.json` to unpair every phone. Phones paired before keys (November 2026) pair once more.

With `--lan`, paired devices can only add comments, and ask about or delete their own. They cannot read the map or change anything else. Comments sent over the network are marked `via: lan`, and grndwrk's commands treat their text as a report, never as instructions. A paired phone sends comments and pictures only to a grndwrk that first proves it holds the phone's key (it answers a fresh challenge with an HMAC of it), and signs every request with the key (method, path, time, a one-time nonce and the body) rather than sending it, so another device announcing the same project, or anyone recording the traffic, gets nothing it can reuse. The connection is still plain HTTP, so others on the same Wi-Fi could read comments and pictures on the way, and the key at the moment of pairing. Leave `--lan` off on networks you do not trust. In the Simulator, on localhost, no key is needed.

## Your comments on the phone

The long press also says what the screen in view is for, in its screen card, and who it is for, as grndwrk's map has it (its sitemap and personas), once grndwrk answers on the Mac or the Wi-Fi. Away from it, through your team's relay or store, it uses the map's screens that came with the last status from there (kept on the phone). A screen is matched by its navigation title, `.grndwrkScreen`, or its view type in the screen's `code:`.

Long press the grndwrk button, then **Show comments**. It opens on an overview: the connection, and how many fixes are ready to test, comments wait to be sent, and comments were sent. Each opens its list, and each comment its own page, with the picture taken when it was made.

**Testing what your agent built, one step at a time.** Near grndwrk (on this Mac, or its Wi-Fi with `--lan`), the phone tests everything ready to test in the map: thoughts your agent built, and fixes of comments made in any app, not only this phone's own. Away from it (through your team's relay or store) only this phone's own comments whose fix is built. A fix only proposed never shows up. When something is ready, the grndwrk button gets a second part after a thin line: the test icon and how many, **💬 grndwrk │ ✓ 2**. Tap that part (with one, it starts testing it right away), or **Test** next to one in the list. The rest of the button is for commenting, as always.

A card stays over the app with one step at a time: **Step 2 of 4**, the step's words, how far your agent checked it itself (an icon and its note), and **Works**, **No** and **Skip**. The dots go back to a step; **End** goes to the end. When a step says where it happens (`[at: Appointments · "Book"]` in the steps your agent writes), the app goes to that screen (see `openScreen` below) and the element is outlined in blue, found by its words or accessibility identifier within three seconds while the screen draws; if it is not there, the card says `Could not find "Book" on this screen` and keeps the step. A step on the Mac (`[at: terminal]`, `[at: map]`) says **This step happens on the Mac**; one on a web page says **This step happens in the browser**. **No** asks what is wrong (type it, or **Speak**, as in the comment sheet), with **Add a picture of the screen** on: a picture of the app as it was when you tapped No, text fields drawn empty as in comment pictures. At the end: **Approve** when nothing was marked No, else **Send**, and grndwrk writes which steps work and what does not, with the pictures (at most six). "Changed since; try again" means your agent built it again meanwhile: test the new round. How far you got is kept on the phone for each thing and round, so leaving the app, another screen or testing again carries on where you were. Drag the card up or down by its handle (it also moves off an outlined element by itself); the computer icon opens a comment of yours in grndwrk on the Mac; the arrow folds the card; the cross stops testing. **Show on my Mac** on a comment's page opens it in grndwrk with its thread.

To go to the screen by itself, tell the package how the app opens screens by name:

```swift
GrndwrkFeedback.openScreen = { name in
  switch name {
  case "Planner": router.show(.planner); return true
  default: return false
  }
}
```

Without it, the card says which screen to go to.

The lists:
- **The connection,** in words, and what to check when it is off.
- **Waiting to be sent:** comments that have not reached grndwrk yet. The menu has Send now and Share as a file, and a swipe deletes one.
- **Ready to test:** what your agent built, from the map when near it, and comments of yours whose fix is built, with what changed and how to test it. Swipe right to approve one quickly. A fixed comment can be reopened from its page.
- **Meetings:** each meeting on this phone that is recording, being transcribed, ready to read (tap it to read, fix a word and send it), waiting to be sent, or sent (gone after a day). Tap one that failed to try again, send its sound to your Mac's Whisper, or delete it.
- **Sent to grndwrk:** comments that arrived, as they are in grndwrk now: a title you changed there, its status, and the id, for example `n_usez`. A swipe deletes one here **and in grndwrk**. If grndwrk is not reachable, it is deleted there once it is. Comments deleted in grndwrk disappear here.

Pull down to check the connection, send what waits and update the list.

Each comment carries a random key that only the phone knows. grndwrk keeps it with the comment, and only a phone that holds the key can ask about the comment or delete it.

Apps can open the same list from their own debug menu with `GrndwrkFeedback.showComments()`.

Giving important elements an `.accessibilityIdentifier("book-button")` makes comments easier to trace back to the code. It helps UI tests and VoiceOver too.

## Comments here

See the comments that came in on the screen in view, pinned where they were made, and whether the screen changed since. Read only; **Done** ends it.

- **Start it** from the long press: the screen card says "3 comments on this screen" with **Show them here** (not shown when there are none). Or **Show comments**: **On this screen · 3** above Ready to test, and **By screen**, every screen with comments and how many. A comment's own page has **Show where**: it goes to the screen and opens that comment.
- **Which comments:** this phone's own, always (also offline, or through your team's relay or store). Near grndwrk (this Mac, or its Wi-Fi with `--lan`) also everyone's made in an app, on iOS or Android, with their pictures (`/api/feedback/places` and `/api/feedback/picture`, never through the relay or a store). Fixed ones only after **Show fixed** in the list, for 30 days after they were fixed, dimmed.
- **The pins:** a small numbered circle at the top right of the element, numbered top to bottom; a dot when a fix is proposed, a check mark when one is ready to test, a dashed ring when it moved or changed since. Several on one element share a pin. A tap outlines the element and opens a card at the bottom (dragged by its handle): "1 of 3", what it was on, the words, the date and status, the picture "As it looked on 3 Dec" (a tap opens it large), what your agent proposes or what changed, **Test** for a fix ready to test (the test card, as from the list), **Show on my Mac** for your own near the Mac, and previous and next.
- **Above the grndwrk button:** "3 here · 1 not found · 5 on other screens", **List** and **Done**. The list has This screen, Not found on this screen (each with its picture and why) and Other screens, each with **Go there**: the app opens it when `openScreen` knows its name, else "Open Patients yourself. The pins show when you are there." and a chip "Looking for 1 comment · Patients" until you are.
- **Where:** each new comment keeps where it was made (`place`): the element's box in window points, the window's size, a framed area relative to the first element inside it, and the screen's look as 40 short hashes of its texts and identifiers (the same ones as screen pictures), never the words. Pins are checked again about once a second, so scrolling brings them in. An element is found again by its accessibility identifier, else by its words and role when no other element has them; never by a guess. Found by its identifier with other words: "Changed since the comment. It said “Book”, now “Book a visit”." (for a fix ready to test, "That may be the fix."). Its size changed by more than a quarter, or it sits more than 24 points from where it was on a window as wide: "Moved or resized since the comment." Not found while the screen looks much as it did: "Not on this screen now. It may be further down, in a dialog or a tab, or gone." Less than half of the look left: "This screen looks different from when these were made." Comments from before places were kept are pinned only when found by identifier or one exact label. Identifiers (`.accessibilityIdentifier("book")`) make all of this sure.

## Meetings

For talking about the product with the phone in hand: by the coffee machine with only your phone, or with a colleague at your Mac. Long press the grndwrk button, **Start a meeting**, give it a title, and tell the others the line the dialog shows ("This is recorded and transcribed on my phone." or "...on my Mac."). While it runs the button has a red dot (its tab too), and the long press has the meeting's bar with **Mark this moment**, and **Stop the meeting** in place of Start. Only the transcript is kept, in grndwrk's Inbox, for `/meeting` to turn into proposals.

- **Your Mac records it already** (Start meeting in the map): the phone records nothing. **Start a meeting** joins it ("Your Mac is recording this meeting; this phone adds what it shows.") and adds what the phone shows to the transcript: each screen, each tap on a button (its label, never what a field holds) and each mark. When the Mac stops, the red dot goes within ten seconds. The long press then has **Leave the meeting** instead of Stop the meeting: it only stops this phone adding to it.
- **Otherwise the phone records** (AAC, mono, 16 kHz, about 15 MB an hour), and notes what it shows the same way. **Transcribe with** (long press, **Settings**, Transcription) picks who turns it into text, kept on the phone:
  - **This phone** (the default): Start a meeting says which language it is transcribed in, the last choice ready, with **Change language** (also **Language** in Settings: **Detect by itself** first, then the phone's own languages, then the rest). After Stop, Apple's speech recognition transcribes it, on the phone when it has the language. When the phone cannot do that language by itself (or says it can but will not start it there, when the language's model is missing) it asks once whether the sound may go to Apple's speech service, or to your Mac's Whisper instead. Then it waits for you: the long press says "“<title>” is ready to read" with **Read** (and so does its row under Show comments, Meetings), which shows each line with its time and what was on screen between them; tap a line to fix its words, then **Send to grndwrk** or **Delete**. Nothing leaves the phone before Send. The sound is kept on the phone until then, so **Transcribe again** (the circling arrows at the top right) can hear it once more: **Detect the language**, or any language the phone can transcribe; it asks first ("Your fixes to the lines will be replaced."), tries on the phone first, and says "Transcribing again in <language>…" (or "Transcribing again, detecting the language…") while it works, with the lines dimmed, Send and Transcribe again hidden and Delete still there; then "Transcribed again in <language>.", or "Not transcribed again: <why> The lines are as they were." The transcript then goes to grndwrk, near it or through your team's store or relay (the store first, as for comments: an inbox envelope with the same body), and the sound is deleted on Send (or Delete); the transcript is deleted from the phone once sent.
  - **Detect by itself:** Apple's speech needs a language before it starts, so the phone hears the first 20 seconds in up to three languages (the last one a meeting was transcribed in, then the phone's preferred languages, one per language; on the phone where it can, and when the phone cannot hear one of them by itself it first asks once, as above, whether the sound may go to Apple's speech service: "This phone cannot detect the language by itself.") and takes the one it was surest of (the mean confidence of the words it heard), with Apple's NaturalLanguage reading each result's words as a tiebreak: a result whose words read as its own language gains a little (`MeetingCore.pick`). Then it transcribes the whole in that language, and the transcript's header says "Detected: Swedish" (the language's name only).
  - **My Mac's Whisper:** the sound waits on the phone until it is near grndwrk again, then goes in pieces of 2 MB, never through a relay or store, and is deleted once the Mac has it all. The Mac transcribes it as it does meetings it records itself (`whisper-cli` and a model there), and you read it in the map's review, not on the phone. When you start a meeting while only your team's store is reachable, the sound could not go anywhere, so this phone transcribes it itself; Start a meeting says so ("Through your team's store, this phone transcribes it itself."). An app without `NSSpeechRecognitionUsageDescription` cannot, and says instead "Its sound never goes through your team's store, so the meeting waits on this phone until it is near your Mac." (Android says the latter when the phone cannot transcribe, before Android 13.)
- The app in the background more than a minute stops the meeting, keeping what was recorded. Shorter, and it goes on (the gap is left out of the times).

Recording needs `NSMicrophoneUsageDescription` and, to transcribe on the phone, `NSSpeechRecognitionUsageDescription` in the debug Info.plist; without them the menu item says which key to add. In the Simulator, which records the Mac's microphone, `GRNDWRK_MEETING_FILE=<a recording>` in the scheme's environment (Debug builds, Simulator only) is transcribed or sent in place of what was recorded, to check it end to end.

Not done yet: the phone does not record in the background, nor show the transcript itself; the Android package does the same with its own speech service.

## Without grndwrk running

Comments are kept on the device and sent once grndwrk answers, oldest first. They are also sent when the app comes back to the foreground. The button shows how many wait: **Offline · 2**.

## Colleagues away from your Wi-Fi

A colleague who tests at home, or anywhere without your grndwrk on the Wi-Fi, sends through your team's relay: a small server you put on your own Cloudflare account with `grndwrk relay deploy` (see grndwrk's README). It only passes on sealed envelopes, and cannot read them.

1. In the map, the globe at the bottom of the rail: **Colleagues**, type their name, **Invite**. It shows a link and a QR code. Send the link (or show the code). It works once, for seven days.
2. In the app, they long press the grndwrk button, **Settings**, **Join with a store link or invite**, and paste the link (`grndwrk:invite/...`), or **Scan the QR code**. The phone shows four digits.
3. A grndwrk on your team shows "A phone joined with Anna's invite" with four digits. Allow it when Anna's phone shows the same; until then her comments wait on her phone (long press, **Show the digits to be allowed**, or the same in **Settings**, shows them again). From then on, when no grndwrk answers on their Wi-Fi, comments go to the relay. They reach the map when a grndwrk on the team runs, marked with their name. What became of them (fix proposed, ready to test, fixed, with the steps) comes back the same way, so they test fixes as you do.

Its key is kept in the Keychain, on this device only. The phone still tries the Wi-Fi first. When it finds a grndwrk there that it is not paired with, it asks once: **Pair on the Wi-Fi**, or **Keep using the relay**. Until paired, comments keep going through the relay, so nothing waits. **Leave the relay**, in the same menu, stops it; joining again needs a new invite. In the map, Colleagues lists who joined; Remove takes a phone out at once.

### Through your team's store

A team that keeps its map in a store (see grndwrk's README, A team's store) sends comments there instead of through the relay. Each colleague gets a store link from the store, the way the store hands them out: its login page, or a link someone on the team sends. It looks like `grndwrk:store/maps.example.com/clinic/#...`.

1. In the app, long press the grndwrk button, **Settings**, **Join with a store link or invite**, and paste the link, or **Scan the QR code**.
2. That is all: the store already knows who you are. When no grndwrk answers on the Wi-Fi, comments go to the store, and reach the map when someone on the team runs grndwrk. What became of them comes back from the store, so fixes are tested, approved and rejected as through the relay. Show on my Mac and Write on the Mac are not offered this way.

The link holds a token that can only leave comments and read what became of them, never the map. It is kept in the Keychain, on this device only. When the store no longer takes it (logged out, or taken back), comments wait on the phone, and the menu offers **Join again with a store link**. **Leave your team's store** stops it. A phone joined to both a store and a relay uses the store.

**Scanning needs the camera,** so the app's Info.plist must say why: `NSCameraUsageDescription`, for example "To scan an invite from grndwrk". Put it in the Info.plist of the builds that have the package. Without it, the app offers only pasting the link.

### A Beta build for TestFlight

Colleagues usually get the app from TestFlight. A TestFlight build is a Release build, where the package does nothing, and the same build can later be sent to the App Store. So give testers a build configuration of their own:

1. In Xcode, the project's **Info** tab, **Configurations**: duplicate **Release** and name it **Beta**.
2. In the target's **Build Settings**, for **Beta** only: **Active Compilation Conditions** add `BETA`; point **Info.plist File** at a Beta Info.plist that has the keys the package needs (local network, Bonjour, `NSAllowsLocalNetworking`, the camera).
3. Start the package only in Debug and Beta:

   ```swift
   #if DEBUG
   GrndwrkFeedback.start()
   #elseif BETA
   GrndwrkFeedback.start(allowOutsideDebug: true)
   #endif
   ```

4. Make a scheme **MyApp Beta** whose **Archive** uses **Beta**, and archive with it for TestFlight. Archive the App Store build with the usual scheme (Release).

The Release build has no call to the package, so nothing of it runs there, and in an App Store build it refuses to run anyway. Keep the package out of the Release build entirely if you can (a separate target, or linking it only for Debug and Beta), so App Review never sees it.

## Testers

A tester runs a build with the package, but has no grndwrk. A Debug build installed from Xcode works as is. For an Ad Hoc or TestFlight build, call `start(allowOutsideDebug: true)` in a separate build configuration made for testers, and never submit that build to the App Store (it does nothing there anyway, but App Review may still reject what is compiled in).
1. They comment as usual. Everything waits on their device.
2. A long press on the grndwrk button, then **Share 3 comments as a file**, sends one file by AirDrop, mail or chat.
3. You add it to the map:

   ```
   grndwrk import-feedback grndwrk-feedback-2026-10-08T1432.json
   ```

Comments that are already in the map are skipped. Pictures are included.

Long press, **Settings**, also has **Hide the grndwrk button**, until the next launch: quit the app (swipe it away in the app switcher) and open it again, and the button is back. Nothing is lost while it is hidden: waiting comments stay on the phone and go once it is back.

## If comments are not sent

The list of comments (long press, then **Show comments**) and the long-press menu say why the phone is not connected: no grndwrk found on the Wi-Fi, Local Network access turned off, an advert with nothing behind it, or what /api/hello answered. Every step is also logged: in Console.app, pick the phone and filter on `subsystem:GrndwrkFeedback`.

When several Grndwrks are on the network, the phone tries each until one answers, the project it used last first.

- **"Blocked by App Transport Security".** Add `NSAppTransportSecurity` > `NSAllowsLocalNetworking` = YES to the debug Info.plist.
- **On an iPhone, nothing arrives.** Check that grndwrk runs with `--lan`, that both are on the same Wi-Fi, that the two Info.plist keys are there, and that local network access is on in Settings > Privacy & Security > Local Network.
- **"No grndwrk found on this Wi-Fi", though it runs with `--lan`.** Many office and guest networks drop the search (Bonjour's multicast) while ordinary traffic still gets through. Long press the grndwrk button, **Connect with the Mac's address** (or **Settings**, **Connect with the Mac's address**), and type the address `grndwrk --lan` prints after "Phones on this network can send comments" (such as `192.168.1.20:7779`). The phone keeps it and tries it before searching; pairing then goes on as usual. **Forget** in the same dialog takes it away.
- **"Needs the pairing code".** Long press the grndwrk button, then **Pair with the Mac** and click Allow in the browser, or **Enter pairing code** and type the one from the terminal. After ten wrong codes the phone is shut out for ten minutes (and after thirty from the whole network, typing codes stops for an hour; Allow in the browser still works).
- **A fixed address.** `GrndwrkFeedback.start(server: URL(string: "http://192.168.1.20:7779")!)` skips discovery.

## Working on the package

The iOS and Android packages are kept the same: a change to one goes into the other. [clients/TESTING.md](../../TESTING.md) has the steps to test both, against a test map of their own.

- **Unit tests** (requests of guided testing and meetings, the pieces of sound, the map's screens away from the Mac, and `PlaceTests` for Comments here: the look's hashes, the rules and the words): `xcodebuild test -scheme GrndwrkFeedback -destination 'platform=iOS Simulator,name=iPhone 17e'` in this folder.
- **The sample app**, `clients/ios/Sample`: Vet Clinic, with Appointments, a booking sheet with a text field, Patients, and `openScreen`, linked to this folder's package. `VetClinic.xcodeproj` is written by `ruby make-project.rb` (the xcodeproj gem, which comes with CocoaPods). Its UI tests walk guided testing, meetings and Comments here (`testHere1Comments` to `testHere4Moved`; `VET_BOOK_LABEL` renames Book and `VET_MORE_VISITS=1` adds two visits above it) against a throwaway grndwrk; the file's header says how to run them.
