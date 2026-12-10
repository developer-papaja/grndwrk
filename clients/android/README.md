# GrndwrkFeedback for Android

Comment on your running Android app, straight into the grndwrk map. The same package as [GrndwrkFeedback for iOS](../ios/GrndwrkFeedback/README.md), for Jetpack Compose and Views alike.

A small **grndwrk** button floats over the app. Tap it, tap what you want to comment on, then write or say a line. The comment lands in grndwrk on the Feedback page, in a topic named after the screen, with:
- the element, as TalkBack reads it, and its test tag or view id
- the screen, from its title
- a picture of the spot
- the stories that cover that screen

## Never ship it

GrndwrkFeedback is for your own debug builds. It shows a button that sends what is on screen to a Mac, and finds that Mac on the local network. None of that belongs in an app people download.

- **Add it with `debugImplementation` only.** A release build then does not contain it at all. Call it from code in `src/debug/` (see below), so the release build has nothing that refers to it.
- **In a build installed from Google Play it never runs,** even if `start()` is called: it logs an error and does nothing.
- **In any other build that is not debuggable** (a release build for testers) it does nothing unless you call `start(context, allowOutsideDebug = true)`. Never upload such a build to Google Play.
- **Its permissions and plain http stay in the debug build.** The package's manifest adds `INTERNET`, Wi-Fi multicast (for finding grndwrk), `RECORD_AUDIO` (asked only when Speak is tapped) and `usesCleartextTraffic`, since grndwrk on the Mac speaks plain http. With `debugImplementation` they are merged into the debug build only.
- **Check a release build:** `apkanalyzer dex packages app-release.apk | grep grndwrk` and `apkanalyzer manifest print app-release.apk | grep -i -e grndwrk -e usesCleartextTraffic` should print nothing. The second matters even when the code is stripped: with `implementation` instead of `debugImplementation`, the button never starts, but the release app would still allow plain http and ask for the microphone.
- **Backups:** the package keeps waiting comments and their pictures in the app's own files, under `GrndwrkFeedback/`. If your debug build backs up to the cloud, exclude that folder in your debug backup rules. Its keys are sealed in the Android Keystore and never restore elsewhere.

## Add it

1. Add JitPack to the repositories in `settings.gradle.kts`:

   ```kotlin
   dependencyResolutionManagement {
     repositories {
       google()
       mavenCentral()
       exclusiveContent {
         forRepository { maven("https://jitpack.io") }
         filter { includeGroup("com.github.developer-papaja") }
       }
     }
   }
   ```

   `exclusiveContent` ties the two together both ways: JitPack serves only this package, and this package comes only from JitPack, never from another repository that might hold something under the same name. Use a release tag (`v0.4.1`), never a branch or a commit: a tag is what grndwrk's tests and review went through.

2. Add the package to debug builds, with the tag of the grndwrk you run (`grndwrk -v`), so the phone and the map stay in step:

   ```kotlin
   dependencies {
     debugImplementation("com.github.developer-papaja:grndwrk:v0.4.1")
   }
   ```

   JitPack builds it from that tag of the grndwrk repository on GitHub the first time someone asks for it. Everyone on the team gets the same build, CI too; nothing is copied into the app's repository.

   Working on grndwrk itself? Point the app at your checkout in its `settings.gradle.kts` (keep this line out of the app's repository, or behind a property only you set):

   ```kotlin
   includeBuild("/path/to/grndwrk/clients/android") {
     dependencySubstitution { substitute(module("com.github.developer-papaja:grndwrk")).using(project(":feedback")) }
   }
   ```

   Gradle then builds your checkout instead of the one from JitPack.

3. Start it in debug builds only. In `src/debug/java/<your package>/DebugTools.kt`:

   ```kotlin
   object DebugTools {
     fun start(app: Application) = GrndwrkFeedback.start(app)
   }
   ```

   and an empty one in `src/release/java/<your package>/DebugTools.kt`:

   ```kotlin
   object DebugTools {
     fun start(app: Application) {}
   }
   ```

   Then, in your Application:

   ```kotlin
   class App : Application() {
     override fun onCreate() {
       super.onCreate()
       DebugTools.start(this)
     }
   }
   ```

4. Run `grndwrk` in the project, and run the app in the emulator. The emulator reaches your Mac as `10.0.2.2`, and the package looks for grndwrk at `10.0.2.2:7777` first. When grndwrk runs on another port, say where: `GrndwrkFeedback.start(app, server = "http://10.0.2.2:7790")`. Or forward the port once with `adb reverse tcp:7777 tcp:7777`, and the package finds it at `localhost:7777`.

`clients/android/sample` in this repository is a small app (a Compose screen and a Views screen) set up this way. `./gradlew :sample:installDebug -PgrndwrkServer=http://10.0.2.2:7790` from `clients/android` installs it pointed at the grndwrk on port 7790.

## On a phone

On a phone on the same Wi-Fi as the Mac, run `grndwrk --lan`. The package finds it by itself (NSD, `_grndwrk._tcp`). The first time, it asks to be allowed: the map on the Mac shows "wants to send comments" with four digits, the phone shows the same four, and you allow it. Or type the pairing code `grndwrk --lan` prints. From then on the phone has a key of its own for that project, kept in the Android Keystore on this phone only, and signs every request with it; the key itself is never sent again.

Away from the Wi-Fi, colleagues' phones send comments through the team's relay or the team's store: long press the button, **Settings**, **Join with a store link or invite**, and paste the link or scan its QR code.

## Pictures of the screens

While the app is connected, it sends grndwrk a picture of each screen the first time it stays on it for about a second, once per launch. A small camera shows on the grndwrk button when one is taken. The long-press menu's screen card says whether the screen you are on has a picture ("Picture taken 17:09" or "No picture yet"), and **Take a picture** takes one now. Walk through the app once and the Sitemap view shows what every screen looks like. The grndwrk button is never in the picture, and text fields are drawn empty. Pictures stay on the Mac, in `.grndwrk/shots/android/`, out of git, each with a small `.json` of the texts and ids the screen showed.

A picture is named after the screen's title, or its activity. Screens without a title often share a name like `MainActivity` (every Compose screen of a one-activity app does); the app tells them apart by what they show and sends one picture for each, kept as `MainActivity.jpg`, `MainActivity-2.jpg` and so on. `/sitemap` places them on screens, or drag them there in the Sitemap view.

**Naming a screen without a title.** In Compose:

```kotlin
PlannerScreen(Modifier.grndwrkScreen("Planner"))
```

In Views, add a `GrndwrkScreenName(context, "Planner")` to the screen's layout. Neither changes anything on screen, or anything TalkBack or UI tests read. Comments made on that screen get the name too. A title still wins when there is one. Since the package is in debug builds only, call these from code that is in debug builds only too, or keep a no-op of the same name in `src/release`.

To turn it off: `GrndwrkFeedback.collectsScreenshots = false` after `start()`.

## Commenting

1. Tap **Comment**, then tap what you mean. A blue outline shows what was picked, and a bar at the bottom names it.
2. Not quite right? The two arrows in the bar make the pick **smaller** or **bigger**. Or drag the **round handles** on the corners of the blue box to frame any area yourself: the bar then says **Your area** and what it holds.
3. Tap **Comment** in the bar. A sheet opens with a picture of the spot: type, or tap **Speak** and say it (the language button picks which language to listen for), or tap **Write on the Mac** to write it in grndwrk in the browser. Speech is recognized on the phone when it can; when the language is not there for listening offline, it listens online instead and the sheet says so ("Listening online…"): what is said then goes to the phone's speech service, as on iOS with Apple's. When it cannot listen at all, it says why.

Elements are read the way TalkBack reads them: Compose semantics (text, content description, role, test tag) and each View's accessibility details. A text field's contents are never sent, only its label.

## Out of the way

Drag the grndwrk button anywhere. Flick it against the left or right side and it tucks away into a small tab on that edge; tap the tab, or pull it out, to bring it back. Long press it for the menu, a sheet from the bottom (tap outside, swipe it away or Back to close it):

- **The status line**: a dot and how comments go now ("Connected to “Vet Clinic”", "“Vet Clinic” is not paired", "Through your team's relay", "Through your team's store", "Not connected"), ending in " · 2 waiting" when comments wait on the phone. It and the gear open **Settings**.
- **One row to fix things**, only when something is needed: **Pair with the Mac** and **Enter pairing code**, **Connect with the Mac's address**, **Show the digits to be allowed**, or **Join again with a store link**.
- **The meeting**, while one runs: "Recording · <title> · 12:04" (or "Your Mac is recording this meeting") and **Mark this moment**.
- **Three tiles**: **Comment** (as tapping the button), **Test 1 fix** / **Test N fixes** (dimmed, "Nothing to test", when there is none), and **Start a meeting**, **Stop the meeting** or **Leave the meeting**.
- **This screen** as the map has it (away from the Mac, from what the team's relay or store last sent): its title, purpose and who it is for; a tap shows each persona's summary and jobs. Under it, whether the screen has a picture, and **Take a picture**.
- **Show comments**, and **Share N comments as a file** when some wait.

**Settings** (Back returns to the menu): **Connection**, with where the phone is connected and **Pair with the Mac**, **Enter pairing code** and **Connect with the Mac's address**; **Your team**, to join or leave the team's relay or store; **Meetings**, **Transcribe with** and **Transcribe in**; and **Hide the grndwrk button**.

At the largest text sizes the tiles stack into rows. TalkBack reads the status line as one button ("Connected to Vet Clinic. 2 comments waiting. Opens settings.") and the screen card as a button that expands.

## Testing, one step at a time

Near grndwrk (the emulator on this Mac, or a phone paired over `--lan`), the button's second part counts everything ready to test in the map: thoughts your agent built and fixes of comments made in an app, not only this phone's own. Away from it (through the team's relay or store) it counts this phone's own fixes only.

Tap it (or **Ready to test** in Show comments, then **Test**). A card goes through the steps one at a time: "Step 2 of 4", the step, how far your agent checked it, and **Works**, **No** and **Skip**, with a dot per step to go back and **End**.

- A step written with a place (`[at: Settings · "Allow online booking"]`, or `#a_test_tag`) opens that screen through `GrndwrkFeedback.openScreen`, finds the element by its words or test tag within three seconds, and outlines it; the card moves to the half of the screen away from it. Not found: `Could not find "…" on this screen`. Steps on the Mac or in the browser say so.
- **No** asks what is wrong (type it, or Speak), with **Add a picture of the screen** on by default: the screen as it was when No was tapped, text fields drawn empty, never of a secure window.
- At the end: "2 work, 1 does not, 1 not tried.", then **Approve** or **Send**. Near, each step's result and picture goes to grndwrk; away, this phone's own comments only, the notes folded into one, without pictures. A result for an older round settles nothing: "Changed since; try again".
- The run is kept on the phone per test and round, so leaving the app or Test again carries on where it was.

```kotlin
GrndwrkFeedback.openScreen = { name ->
  when (name) {
    "Planner" -> { navController.navigate("planner"); true }
    else -> false
  }
}
```

## Meetings

Long press, **Start a meeting**. Tell the others what the alert says ("This is recorded and transcribed on my phone." or "...on my Mac.").

- **Your Mac records already** (a meeting started in the map): the phone does not record. It adds what it shows: each screen, each tap on a control (its label, never what a field holds) and each **Mark this moment**, sent every two seconds. **Leave the meeting** stops adding; the Mac goes on recording.
- **Otherwise the phone records** (AAC, mono, 16 kHz). **Transcribe with: This phone** (the default, in Settings, Meetings) transcribes with Android's own speech recognition, on the device when the phone has it (Android 13 or later; a language not on the phone yet is downloaded, and meanwhile it asks once whether to use Google's speech online or your Mac's Whisper). **My Mac's Whisper** keeps the sound until the phone is near the Mac and sends it in pieces. Start a meeting says which language it is transcribed in, the last choice ready, with **Change language** (also **Transcribe in** in Settings). After transcribing on the phone it waits for you: the long press says "“<title>” is ready to read" with **Read** (and its row under Show comments, Meetings), which shows each line with its time and what was on screen between them; tap a line to fix its words, then **Send to grndwrk** or **Delete**. Nothing leaves the phone before Send. Only the transcript is kept: the sound is deleted once transcribed, and the transcript once it reached grndwrk. A transcript goes near the Mac or through the team's relay, never through a team's store; the sound goes near the Mac only.
- A red dot on the button (and its tab) while a meeting runs. Leaving the app for more than a minute stops the meeting and keeps what was recorded.
- Show comments, **Meetings**: each meeting on this phone and where it stands; a failed one offers Try again, Send to my Mac's Whisper, Delete.

The microphone is `android.permission.RECORD_AUDIO`, which the package's manifest already adds to debug builds; it is asked for the first time a meeting starts. If the app's manifest removes it, the menu says so.

Not done yet: taps inside the app's own dialogs and bottom sheets are not logged (only the screen behind them); before Android 13 a meeting is always sent to the Mac's Whisper.

## Without grndwrk running

Comments are kept on the phone and sent once grndwrk answers. Long press, **Show comments**, then **Save waiting comments as a file** shares them as one file, which `grndwrk import-feedback <file>` adds to the map.

## Troubleshooting

Logcat, tag `GrndwrkFeedback`, shows every step of finding and reaching grndwrk.

- **"blocked by Android: plain http is not allowed"**: the app has its own `networkSecurityConfig`, which overrides `usesCleartextTraffic`. Add a debug-only config that allows cleartext to `10.0.2.2` and your Mac's address, or to everything in debug.
- **Nothing found on the Wi-Fi**: is `grndwrk --lan` running, on the same network? Many office and guest networks drop the search (multicast) while ordinary traffic still gets through. Long press the grndwrk button, **Connect with the Mac's address** (or **Settings**, **Connect with the Mac's address**), and type the address `grndwrk --lan` prints after "Phones on this network can send comments" (such as `192.168.1.20:7779`). The phone keeps it and tries it before searching; pairing then goes on as usual. **Forget** in the same dialog takes it away.

## Working on the package

The iOS and Android packages are kept the same: a change to one goes into the other. [clients/TESTING.md](../TESTING.md) has the steps to test both, against a test map of their own.
