# Testing the phone packages

GrndwrkFeedback exists twice: for iOS in `clients/ios/GrndwrkFeedback` (Swift) and for Android in `clients/android/feedback` (Kotlin). They are one feature in two languages and must behave the same: the same features, the same words on screen, the same requests to grndwrk, the same security checks. This file is how to check both. Run the same steps on both whenever either changes.

## Keeping them the same

- A change to one package is made in the other in the same piece of work: a behavior, a message's wording, a field in a request, a check on what comes back. When it cannot be (a platform has no such thing), say so in the commit and in the package's README, as the Android README does for the loader.
- Requests, keys and lines are grndwrk's: `src/server/devices.ts` and `src/server/pairing.ts` (signing, pairing), `src/relay/keys.ts` (relay keys and sealing), `src/shared-store/http.ts` (the store). Both packages follow them byte for byte; the server is the reference, not the other package.
- File for file, they line up: `Locator`, `Connection` (with `Pairing`), `Outbox`, `Relay`, `Store`, `Join`, `Inspector`, `Snapshots`, `ScreenName`, `Dictation`, `Distribution`, `Guide` (testing one step at a time), `Meeting` (meetings on the phone), and the UI (`Overlay`, `Compose` / `ComposeSheet`, `CommentsList`). Look in the same file on the other side.
- The two READMEs have the same sections in the same order. A section added to one is added to the other.

## Automated

| | iOS | Android |
| --- | --- | --- |
| Build | `xcodebuild -scheme GrndwrkFeedback -destination 'generic/platform=iOS Simulator' build` from the repository root (uses the root `Package.swift`) | `./gradlew :feedback:assembleDebug :sample:assembleDebug` in `clients/android` |
| Unit tests | `xcodebuild test -scheme GrndwrkFeedback -destination 'platform=iOS Simulator,name=iPhone 17e'` in `clients/ios/GrndwrkFeedback`: the requests of guided testing and meetings, the pieces of sound, the map's screens away from the Mac, and `MenuTests` for the long-press menu's words (`MenuText`, the same strings as Android's `MenuWords`) | `./gradlew :feedback:testDebugUnitTest` in `clients/android`: keys, sealing, signing, pairing digits and links, checked against values from grndwrk's TypeScript, `PhoneWorkTest` for guided testing, meetings, the pieces of sound and the map's screens away from the Mac, and `MenuWordsTest` for the long-press menu's words, which must match iOS's |
| Server side | `npm test` (`test/shots.test.ts`, the comment, pairing, relay and store tests) | the same |

Android is built and unit-tested in CI (`.github/workflows/android.yml`); iOS is not yet.

## A test map of its own

Never test against a map you use. Start a throwaway one, with its per-user files kept apart too:

```
mkdir -p /tmp/gw-phone/map /tmp/gw-phone/state && cd /tmp/gw-phone/map && git init -q
export GRNDWRK_PORTS_FILE=/tmp/gw-phone/state/ports.json GRNDWRK_SITES_FILE=/tmp/gw-phone/state/sites.json GRNDWRK_RELAY_DIR=/tmp/gw-phone/state/relay GRNDWRK_WAITING_FILE=/tmp/gw-phone/state/waiting.json
grndwrk init </dev/null
grndwrk --port 7790 --no-open --lan
```

The map is at `http://localhost:7790`, the phone listener at port 7792 with the pairing code it prints.

- **iOS Simulator:** the sample is Vet Clinic, `clients/ios/Sample/VetClinic.xcodeproj` (Appointments, a Book sheet with a text field, Patients, and `openScreen`), linked to the local package; run it with `GRNDWRK_SERVER=http://localhost:7790`. Its UI tests (`VetClinicUITests`) walk steps 13 to 15 when given `TEST_RUNNER_GRNDWRK_SERVER`, `TEST_RUNNER_SHOTS` and `TEST_RUNNER_GRNDWRK_MEETING_FILE` (see the test file's header); `testMenuConnected`, `testMenuOffline` (with the map stopped), `testMenuWithFix` (needs a built thought) and `testMenuMeeting` walk step 17, with `TEST_RUNNER_SHOT_PREFIX` (such as `dark-`) to tell runs apart and `TEST_RUNNER_AUDIT=1` for Accessibility Inspector's audit. Any other app works too: start it with `GrndwrkFeedback.start(server: URL(string: "http://localhost:7790"))`, or the loader with `GRNDWRK_SERVER=http://localhost:7790`.
- **Android emulator:** `./gradlew :sample:installDebug -PgrndwrkServer=http://10.0.2.2:7790` in `clients/android`, then open Vet Clinic.

## The same steps on both

Do each on the Simulator and on the emulator. What should happen is the same on both.

1. **Connect.** The button reads grndwrk with a green dot. Drag it anywhere on the screen, sideways too: it stays where you let go. Flick or push it against a side: it tucks into a small tab at that height; tap the tab or pull it out and the button comes back where it was.
2. **Screen pictures.** A small camera blinks once per screen. The Sitemap's "not placed yet" shows them; `.grndwrk/shots/ios/` and `shots/android/` hold each with a `.json` of the texts and ids, never what a text field holds.
3. **Comment.** Tap grndwrk, tap an element, try Smaller and Bigger (press Bigger until it greys out: the bar stays on its side and every press lands on it), drag a corner handle for Your area, then Comment, write a line, Send. With the emulator's hardware keyboard, Gboard shows only a small floating toolbar: the sheet sits at the top, Send uncovered; with the on-screen keyboard, the sheet sits above it. A card lands on the Feedback page with the element, the screen and a picture of the spot, without the button in it and with text fields drawn empty.
4. **Write on the Mac.** The comment opens in the map with its title selected.
5. **Speak** (a device, or a Simulator or emulator with a microphone): Speak fills the field; the language button changes the language. When speech cannot work (offline without the language downloaded, the speech service off), the message says why and what to do, never only that it is not available.
6. **Over a sheet.** Open a dialog or bottom sheet in the app (the sample's Book a visit): the grndwrk button stays above it, a pick finds what is in the sheet, and the comment's picture shows the sheet with its field drawn empty. Close the sheet: the button is back where it was.
7. **Offline.** Stop the test map, comment, start it again: the comment goes by itself. Long press, Show comments, Save waiting comments as a file, then `grndwrk import-feedback <file>` adds it.
8. **Test a fix.** In the test map, add `proposed:` and `built:` to the card and a `**Claude**` entry in its thread with `To test:` and numbered steps (or run `/feedback` and build it). End one step with `[automated: SomeTest.name]`, one with `[agent: checked in the emulator]` and one with `[outdated: the tab is gone]`. Relaunch the app: the button gets a second part with the test icon and 1. Tap it: the card shows what changed and the steps with Works and No; each marked step has an icon in a column of its own before Works, lined up with the others, and tapping it spells out the check under the step. Mark a step No and Reject with a note: the map gets "Tested on the phone: rejected" with the note quoted, and the card is incoming again. Repeat and Approve: the card is fixed.
9. **The list.** Long press, Show comments: connection, Ready to test, Waiting, Sent; a comment's page with its picture, Show on my Mac, Delete (deleted in the map too).
10. **Pair over the network.** Point the app at the phone listener (`http://localhost:7792` in the Simulator, `http://10.0.2.2:7792` in the emulator). The dot turns yellow; long press, Enter pairing code, type the code: connected, and `.grndwrk/lan-devices.json` lists the device. Also try Pair with the Mac: the map shows four digits, the phone the same four; Allow.
11. **The relay and the store** (needs a relay or a store of your own, see the main README): Join with a store link or invite, by pasting and by QR code. Comments go through, Show on my Mac is not offered, and the status of a comment comes back.
13. **Testing one step at a time.** In the test map, add a built thought whose `To test:` steps end in `[at: <a screen> · "<a button>"]`, `[at: "<a text in a sheet>"]` and `[at: terminal]`. The button counts it. Test: the app goes to the screen and outlines the button; an element that is not there says `Could not find "…" on this screen` after 3 seconds and is outlined once it shows. No asks what is wrong (Speak works) with Add a picture of the screen on, a picture with the fields empty. Stop the app and Test again: it carries on at the same step. Send: the thread gets "Tested on the phone: does not work yet." with each step that did not work, its note and its picture, and "Steps that work: …". Build it again and send the old round: "Changed since; try again".
14. **A meeting your Mac records.** Start a meeting in the map, then Start a meeting on the phone: it says the Mac records it. Open screens, tap, Mark this moment: `.grndwrk/meetings/<id>/log.jsonl` has screen, tap and mark lines (a tap names its control, never what a field holds). Leave the meeting on the phone, or stop it in the map: the red dot goes within 10 seconds.
15. **A meeting on the phone.** Transcribe with: This phone, Start a meeting, speak (in the Simulator set `GRNDWRK_MEETING_FILE` to a recording; in the emulator, whose microphone gives silence, replace `files/GrndwrkFeedback/meetings/<key>/audio.m4a` with `run-as` by a recording made with `say` and `ffmpeg -ac 1 -ar 16000 -c:a aac -b:a 32k`, over 30 seconds, and press Try again; it may ask to download the language first), Stop the meeting. Start says the language it is transcribed in, and Change language keeps the title. After transcribing, the long press says the meeting is ready to read: Read, tap a line and fix a word, Save, Send to grndwrk (nothing arrives before Send; in the emulator a `meeting.json` with `"state": "review"` and `lines` put there with `run-as` shows the page without a recording). The transcript lands in `.grndwrk/meetings/` with what was on screen between what was said, and the Inbox shows it with /meeting. Again with My Mac's Whisper and a recording over 2 MB: it goes in pieces and the Mac transcribes it. Leave the app for over a minute while recording: the meeting stops and is kept.
16. **Away from the Mac** (the relay or a store): the long press shows the screen's purpose from the map's screens; Test offers only your own fixes, and the result reads "Step N does not work: …".
12. **Release builds.** iOS: an Archive's binary has no grndwrk symbols (`nm`, see the iOS README). Android: `./gradlew :sample:assembleRelease` holds no `grndwrk.feedback` classes (`apkanalyzer dex packages`), and a debuggable build installed by Google Play would refuse to start.

17. **The long-press menu** (n_itzhv9). Connected: long press shows a sheet with a green "Connected to “<project>”" line (no address), three tiles (Comment, Test, Start a meeting) and This screen collapsed to its title, purpose and "For …". Tap the card: each persona's summary and jobs show in place. Tap the status line or the gear: Settings, with the address in the Connection footnote; Back returns to the menu, and Back again closes it. Comment starts picking. Stop the test map: "Not connected" and a "Connect with the Mac's address" row. Point the app at the phone listener: an orange "“<project>” is not paired" with Pair with the Mac and Enter pairing code. With a built fix in the map: "Test 1 fix"; without one, "Nothing to test", dimmed. Start a meeting: a red bar "Recording · <title> · 0:05" whose time counts up, Mark this moment, and the tile reads Stop the meeting in red. Then dark mode, the largest text size (the tiles stack into rows; Settings values go under their titles) and VoiceOver or TalkBack: the status line reads as one button ("Connected to <project>. 2 comments waiting. Opens settings."), the disabled tile as "Nothing to test, dimmed", and the card as a button that expands. On Android, `uiautomator dump` shows the content descriptions.

**Emulator:** an AVD with a lock-screen PIN cannot start apps from adb; use one without a PIN.

## On real phones

Run grndwrk with `--lan` on the Mac and put the phone on the same Wi-Fi. Without a fixed server address, the package finds grndwrk by itself (Bonjour on iOS, NSD on Android) and asks to be paired. Do steps 1 to 10 there too, without pointing at a server. The Android emulator cannot find the Mac this way (it sits behind its own network), so finding grndwrk on the Wi-Fi is tested on a real Android phone only.
