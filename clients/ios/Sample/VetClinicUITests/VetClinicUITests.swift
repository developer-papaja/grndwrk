import XCTest

/// Walks GrndwrkFeedback's guided testing and meetings in the Vet Clinic sample, against a throwaway grndwrk
/// (never a map you use; see clients/TESTING.md). Run one at a time, with the environment for the test runner:
///
///     TEST_RUNNER_GRNDWRK_SERVER=http://localhost:7915 TEST_RUNNER_SHOTS=/tmp/shots \
///       xcodebuild test -project VetClinic.xcodeproj -scheme VetClinic -destination 'platform=iOS Simulator,name=iPhone 17e' \
///       -only-testing:VetClinicUITests/VetClinicUITests/testGuidedSteps
///
/// testGuidedSteps needs a built thought in the map with five steps: `[at: Appointments · "Book"]`, `[at: "Tomorrow"]`,
/// `[at: Patients · "Bella"]`, `[at: terminal]`, `[at: map]`. The meeting tests start and stop the Mac's meeting
/// themselves through the map's own API, and read what arrived there.
final class VetClinicUITests: XCTestCase {
  private var app: XCUIApplication!
  private let env = ProcessInfo.processInfo.environment
  private var server: String { env["GRNDWRK_SERVER"] ?? "http://localhost:7915" }

  override func setUp() {
    continueAfterFailure = false
    app = XCUIApplication()
    app.launchEnvironment["GRNDWRK_SERVER"] = server
    if let file = env["GRNDWRK_MEETING_FILE"] { app.launchEnvironment["GRNDWRK_MEETING_FILE"] = file }
    // Allow the microphone and speech recognition when iOS asks.
    addUIInterruptionMonitor(withDescription: "Permissions") { alert in
      for title in ["Allow", "OK", "Allow While Using App"] where alert.buttons[title].exists {
        alert.buttons[title].tap()
        return true
      }
      return false
    }
  }

  private func shot(_ name: String) {
    let picture = XCUIScreen.main.screenshot()
    let attachment = XCTAttachment(screenshot: picture)
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
    if let dir = env["SHOTS"] {
      try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
      try? picture.pngRepresentation.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
    }
  }

  @discardableResult
  private func wait(_ e: XCUIElement, _ seconds: TimeInterval = 10, _ what: String = "") -> XCUIElement {
    if !e.waitForExistence(timeout: seconds) { shot("failed-\(name.replacingOccurrences(of: " ", with: "_"))") }
    XCTAssertTrue(e.exists, "Not found: \(what.isEmpty ? e.description : what)")
    return e
  }

  private var grndwrk: XCUIElement { app.buttons["grndwrk-comment"] }
  private func text(_ s: String) -> XCUIElement { app.staticTexts[s] }
  private func menu() {
    wait(grndwrk).press(forDuration: 1.3)
    // Springboard alerts are handled on the next interaction.
    app.swipeUp(velocity: .slow)
  }
  /// The long-press menu is a sheet without Cancel: tap above it, or swipe it down when it fills the screen.
  /// (A tap on the status bar does not reach the dimmed app behind it.)
  private func closeMenu() {
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap()
    sleep(1)
    // Filling the screen (the largest text sizes, Settings): drag it down by its grabber.
    for _ in 0..<2 where statusLine.exists || app.navigationBars["Settings"].exists {
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.07)).press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)))
      sleep(1)
    }
    XCTAssertFalse(statusLine.exists || app.navigationBars["Settings"].exists, "the menu closed")
  }
  /// Settings, Transcription, Transcribe with: This phone or My Mac's Whisper.
  private func transcribeWith(_ choice: String) {
    wait(grndwrk).press(forDuration: 1.3)
    wait(app.buttons["Settings"], 5).tap()
    wait(app.cells.staticTexts["Transcribe with"]).tap()
    wait(app.cells.staticTexts[choice]).tap()
    wait(app.navigationBars["Settings"])
    closeMenu()
  }
  private func tapMenu(_ title: String) {
    wait(grndwrk).press(forDuration: 1.3)
    wait(app.buttons[title], 5).tap()
  }

  private func call(_ method: String, _ path: String, _ body: [String: Any]? = nil) -> [String: Any]? {
    var request = URLRequest(url: URL(string: server + path)!)
    request.httpMethod = method
    if let body {
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = try? JSONSerialization.data(withJSONObject: body)
    }
    let done = expectation(description: path)
    var out: [String: Any]?
    URLSession.shared.dataTask(with: request) { data, _, _ in
      out = data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
      done.fulfill()
    }.resume()
    wait(for: [done], timeout: 20)
    return out
  }

  private func openTest(_ title: String) {
    let pill = app.buttons.matching(NSPredicate(format: "label ENDSWITH 'to test'")).firstMatch
    wait(pill, 30, "the test part of the button").tap()
    let row = app.cells.containing(.staticText, identifier: title).firstMatch
    if !row.waitForExistence(timeout: 3) {
      // The list opened on the overview: Ready to test first.
      wait(app.cells.staticTexts["Ready to test"]).tap()
    }
    wait(row, 10, title).buttons["Test"].tap()
  }

  /// One step at a time: the app goes to the step's screen, the element is outlined, No takes a note and a
  /// picture, the run carries on after the app is stopped, and the result goes to grndwrk.
  func testGuidedSteps() {
    let title = "Book a visit from Appointments"
    app.launch()
    wait(grndwrk, 20)
    let pill = app.buttons.matching(NSPredicate(format: "label ENDSWITH 'to test'")).firstMatch
    wait(pill, 30, "the test part of the button")
    shot("g01-button-with-tests")
    pill.tap()
    wait(app.navigationBars["Ready to test"])
    shot("g02-ready-to-test")
    wait(app.cells.containing(.staticText, identifier: title).firstMatch).buttons["Test"].tap()

    wait(text("Step 1 of 5"))
    sleep(2)
    shot("g03-step1-book-outlined")
    app.buttons["Works"].tap()
    wait(text("Step 2 of 5"))

    // Stopped and opened again: the run carries on at step 2.
    app.terminate()
    app.launch()
    wait(grndwrk, 20)
    openTest(title)
    wait(text("Step 2 of 5"), 10, "the run carried on at step 2")
    shot("g04-resumed-at-step2")

    // "Tomorrow" is in the booking sheet, not open yet: said after three seconds.
    wait(text("Could not find \u{201C}Tomorrow\u{201D} on this screen"), 8)
    shot("g05-not-found")
    app.buttons["book"].tap()
    sleep(2)
    shot("g06-step2-tomorrow-outlined")
    XCTAssertFalse(text("Could not find \u{201C}Tomorrow\u{201D} on this screen").exists, "found once the sheet is open")

    app.buttons["No"].tap()
    let field = wait(app.textViews["What is wrong?"])
    field.typeText("Tomorrow is greyed out")
    shot("g07-no-note-and-picture")
    XCTAssertTrue(app.switches["Add a picture of the screen"].exists)
    app.navigationBars["Step 2 does not work"].buttons["Done"].tap()

    // Step 3 is on Patients: the app goes there by itself.
    wait(text("Step 3 of 5"))
    wait(app.navigationBars["Patients"], 5, "the app went to Patients")
    sleep(2)
    shot("g08-step3-patients-bella")
    app.buttons["Works"].tap()
    wait(text("This step happens on the Mac"))
    shot("g09-step4-on-the-mac")
    app.buttons["Skip"].tap()
    wait(text("Step 5 of 5"))
    app.buttons["Works"].tap()

    wait(app.buttons["Send"])
    shot("g10-the-end")
    app.buttons["Send"].tap()
    sleep(4)
    shot("g11-sent")
    XCTAssertFalse(app.buttons["Send"].exists)
  }

  /// A comment from the phone, for testing its fix afterwards (testOwnFix).
  func testCommentForOwnFix() {
    app.launch()
    wait(grndwrk, 20).tap()
    sleep(1)
    app.staticTexts["Max, 10:30, check-up"].tap()
    app.buttons["Comment"].tap()
    wait(app.textViews.firstMatch).typeText("Max's visit should say which vet")
    app.navigationBars["Comment"].buttons["Send"].tap()
    sleep(3)
    shot("o01-comment-sent")
  }

  /// This phone's own comment, its fix built in the map: tested one step at a time and approved.
  func testOwnFix() {
    app.launch()
    wait(grndwrk, 20)
    openTest("Max's visit should say which vet")
    wait(text("Step 1 of 2"))
    shot("o02-own-step1")
    app.buttons["Works"].tap()
    wait(text("Step 2 of 2"))
    app.buttons["Works"].tap()
    wait(app.buttons["Approve"])
    shot("o03-own-approve")
    app.buttons["Approve"].tap()
    sleep(4)
    shot("o04-own-approved")
  }

  /// The Mac records a meeting: the phone joins it and logs the screens, taps and a mark into it.
  func testJoinMacMeeting() {
    guard let started = call("POST", "/api/meetings/start", ["title": "Booking review"]), let id = started["id"] as? String else { return XCTFail("could not start the Mac's meeting") }
    app.launch()
    wait(grndwrk, 20)
    sleep(2)
    tapMenu("Start a meeting")
    wait(text("Your Mac is recording this meeting; this phone adds what it shows."), 8)
    shot("m01-joined")
    app.cells.staticTexts["Patients"].firstMatch.tap()
    sleep(1)
    app.buttons["Bella"].tap()
    sleep(1)
    tapMenu("Mark this moment")
    sleep(3)
    grndwrk.press(forDuration: 1.3)
    sleep(1)
    shot("m02-menu-while-joined")
    XCTAssertTrue(app.buttons["Leave the meeting"].exists)
    XCTAssertFalse(app.buttons["Stop the meeting"].exists)
    closeMenu()
    sleep(3)
    // The Mac stops: the phone notices within ten seconds and the red dot goes.
    _ = call("POST", "/api/meetings/\(id)/stop", [:])
    sleep(13)
    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["Start a meeting"], 5, "the meeting ended on the phone too")
    shot("m03-ended-with-the-mac")
    closeMenu()
  }

  /// The phone records and transcribes with Apple's speech (GRNDWRK_MEETING_FILE stands in for the voice in the Simulator).
  /// Start asks the language, with the last choice ready; the transcript waits to be read, a line's words are fixed,
  /// and only Send takes it to grndwrk (n_i7y898).
  func testPhoneMeeting() {
    app.launch()
    wait(grndwrk, 20)
    sleep(2)
    transcribeWith("This phone")
    tapMenu("Start a meeting")
    wait(app.alerts["Start a meeting"])
    let language = app.alerts.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Transcribed in '")).firstMatch
    XCTAssertTrue(language.label.hasPrefix("Tell the others: \u{201C}This is recorded and transcribed on my phone.\u{201D}"), language.label)
    app.alerts.textFields.firstMatch.typeText("Coffee machine talk")
    shot("p01-start-with-language")
    // Change language keeps the title, and the next Start says the new one.
    app.alerts.buttons["Change language"].tap()
    wait(app.navigationBars["Transcribe in"])
    shot("p01b-languages")
    app.cells.staticTexts["English (United States)"].firstMatch.tap()
    wait(app.alerts["Start a meeting"])
    XCTAssertTrue(app.alerts.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Transcribed in English (United States) on this phone.'")).firstMatch.exists)
    XCTAssertEqual(app.alerts.textFields.firstMatch.value as? String, "Coffee machine talk")
    app.alerts.buttons["Start"].tap()
    sleep(4)
    shot("p02-recording")
    app.cells.staticTexts["Patients"].firstMatch.tap()
    sleep(1)
    app.buttons["Luna"].tap()
    tapMenu("Mark this moment")
    sleep(2)
    tapMenu("Stop the meeting")
    sleep(1)
    shot("p03-stopped-transcribing")
    // The online question, when this language is not on the phone for listening offline.
    if app.alerts["Transcribe online?"].waitForExistence(timeout: 20) {
      shot("p04-transcribe-online")
      app.alerts.buttons["Use Apple's speech"].tap()
    }
    // Transcribed: it waits for the person. The menu offers Read.
    let read = app.buttons["grndwrk-menu-read"]
    for _ in 0..<12 where !read.exists {
      sleep(5)
      grndwrk.press(forDuration: 1.3)
      if !read.waitForExistence(timeout: 3) { closeMenu() }
    }
    wait(read, 3, "Read in the menu")
    XCTAssertTrue(app.staticTexts["\u{201C}Coffee machine talk\u{201D} is ready to read"].exists)
    shot("p05-menu-ready-to-read")
    read.tap()
    let list = wait(app.tables["grndwrk-transcript"], 5, "the transcript")
    wait(list.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'On Patients \u{00B7} '")).firstMatch, 5, "what was on screen")
    XCTAssertTrue(list.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'Tapped \u{201C}Luna\u{201D}'")).firstMatch.exists)
    XCTAssertTrue(list.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'Marked this moment'")).firstMatch.exists)
    shot("p06-transcript")
    // Fix the words of the first line said.
    let said = list.cells.containing(NSPredicate(format: "label MATCHES '^[0-9]+:[0-9]{2}\\. .+'")).firstMatch
    wait(said, 5, "a line said").tap()
    let field = wait(app.textViews["grndwrk-transcript-line"])
    field.press(forDuration: 1.2)
    if app.menuItems["Select All"].waitForExistence(timeout: 3) { app.menuItems["Select All"].tap() }
    field.typeText("Luna needs her booster on Friday.")
    shot("p07-fix-a-line")
    app.buttons["grndwrk-transcript-save"].tap()
    wait(list.staticTexts["Luna needs her booster on Friday."], 5, "the fixed words")
    shot("p08-fixed")
    app.buttons["grndwrk-transcript-send"].tap()
    sleep(3)
    tapMenu("Show comments")
    wait(app.cells.staticTexts["Meetings"]).tap()
    let sent = app.cells.containing(NSPredicate(format: "label CONTAINS 'Sent'")).firstMatch
    _ = sent.waitForExistence(timeout: 60)
    shot("p09-meetings-list-sent")
    XCTAssertTrue(sent.exists, "sent once Send was pressed")
  }

  /// The phone records; the sound goes to the Mac's Whisper in pieces.
  func testMacWhisperMeeting() {
    app.launch()
    wait(grndwrk, 20)
    sleep(2)
    transcribeWith("My Mac's Whisper")
    tapMenu("Start a meeting")
    XCTAssertTrue(wait(app.alerts["Start a meeting"]).staticTexts["Tell the others: \u{201C}This is recorded and transcribed on my Mac.\u{201D}"].exists)
    app.alerts.textFields.firstMatch.typeText("Whisper on the Mac")
    app.alerts.buttons["Start"].tap()
    sleep(4)
    tapMenu("Stop the meeting")
    tapMenu("Show comments")
    wait(app.cells.staticTexts["Meetings"]).tap()
    let sent = app.cells.containing(NSPredicate(format: "label CONTAINS 'Sent'")).firstMatch
    _ = sent.waitForExistence(timeout: 90)
    shot("w01-meetings-list")
    // Back to the default for the next run.
    app.navigationBars.buttons.firstMatch.tap()
    app.navigationBars.buttons["Done"].tap()
    transcribeWith("This phone")
  }

  /// Away from the app for more than a minute while recording: the meeting stops, with what was recorded kept.
  func testBackgroundStopsTheMeeting() {
    app.launch()
    wait(grndwrk, 20)
    sleep(2)
    tapMenu("Start a meeting")
    app.alerts.textFields.firstMatch.typeText("Left the app")
    app.alerts.buttons["Start"].tap()
    sleep(3)
    XCUIDevice.shared.press(.home)
    sleep(66)
    app.activate()
    sleep(3)
    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["Start a meeting"], 5, "the meeting stopped while away")
    shot("b01-stopped-after-a-minute-away")
    closeMenu()
    tapMenu("Show comments")
    wait(app.cells.staticTexts["Meetings"]).tap()
    wait(app.cells.staticTexts["Left the app"], 5)
    shot("b02-kept-in-meetings")
  }

  /// Detect by itself, then Transcribe again (the sound is kept until Send or Delete). Run with
  /// TEST_RUNNER_GRNDWRK_MEETING_FILE set to a recording in Swedish: the app's languages are English and Swedish,
  /// so the phone tries both and should pick Swedish. Then Transcribe again in English replaces the lines, the
  /// fixed one with them, and Detect the language picks Swedish again. Delete ends it.
  func testTranscribeAgain() {
    app.launchArguments += ["-AppleLanguages", "(en-US, sv-SE)"]
    app.launch()
    wait(grndwrk, 20)
    sleep(2)
    transcribeWith("This phone")
    tapMenu("Start a meeting")
    wait(app.alerts["Start a meeting"])
    app.alerts.textFields.firstMatch.typeText("Booking talk")
    app.alerts.buttons["Change language"].tap()
    wait(app.navigationBars["Transcribe in"])
    // Detect by itself first, then the languages.
    XCTAssertEqual(app.tables["grndwrk-languages"].cells.element(boundBy: 0).staticTexts.firstMatch.label, "Detect by itself")
    shot("\(prefix)a01-detect-by-itself")
    app.cells.staticTexts["Detect by itself"].tap()
    wait(app.alerts["Start a meeting"])
    XCTAssertTrue(app.alerts.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Transcribed on this phone, in the language it detects.'")).firstMatch.exists)
    XCTAssertEqual(app.alerts.textFields.firstMatch.value as? String, "Booking talk")
    shot("\(prefix)a02-start-detects")
    app.alerts.buttons["Start"].tap()
    sleep(4)
    tapMenu("Stop the meeting")
    // Asked once, when the phone cannot hear one of the languages by itself (the Simulator often cannot).
    let online = app.alerts["Transcribe online?"]
    if online.waitForExistence(timeout: 20) {
      shot("\(prefix)a02b-detect-online")
      online.buttons["Use Apple's speech"].tap()
    }
    let read = app.buttons["grndwrk-menu-read"]
    for _ in 0..<18 where !read.exists {
      sleep(5)
      if online.exists { online.buttons["Use Apple's speech"].tap() }
      grndwrk.press(forDuration: 1.3)
      if !read.waitForExistence(timeout: 3) { closeMenu() }
    }
    wait(read, 3, "Read in the menu").tap()
    let list = wait(app.tables["grndwrk-transcript"], 5, "the transcript")
    wait(list.staticTexts.containing(NSPredicate(format: "label ENDSWITH '\u{00B7} Detected: Swedish'")).firstMatch, 5, "the detected language in the header, its name only")
    XCTAssertTrue(list.staticTexts["Only this phone has it until you press Send. The sound is kept until then, so it can be transcribed again."].exists)
    shot("\(prefix)a03-detected-swedish")

    // Fix a line, then transcribe again in English: the fix is replaced.
    let said = list.cells.containing(NSPredicate(format: "label MATCHES '^[0-9]+:[0-9]{2}\\. .+'")).firstMatch
    wait(said, 5, "a line said").tap()
    let field = wait(app.textViews["grndwrk-transcript-line"])
    field.press(forDuration: 1.2)
    if app.menuItems["Select All"].waitForExistence(timeout: 3) { app.menuItems["Select All"].tap() }
    field.typeText("A fix made by hand.")
    app.buttons["grndwrk-transcript-save"].tap()
    wait(list.staticTexts["A fix made by hand."], 5, "the fixed words")
    wait(app.buttons["grndwrk-transcript-again"]).tap()
    let languages = wait(app.tables["grndwrk-transcript-languages"], 5, "the languages")
    XCTAssertEqual(languages.cells.element(boundBy: 0).staticTexts.firstMatch.label, "Detect the language")
    shot("\(prefix)a04-again-languages")
    languages.cells.staticTexts["English (United States)"].firstMatch.tap()
    let confirm = wait(app.alerts["Transcribe again in English (United States)?"], 5, "the confirmation")
    XCTAssertTrue(confirm.staticTexts["Your fixes to the lines will be replaced."].exists)
    shot("\(prefix)a05-again-confirm")
    confirm.buttons["Transcribe again"].tap()
    let working = app.staticTexts["grndwrk-transcript-working"]
    if working.waitForExistence(timeout: 5) {
      XCTAssertTrue(working.label.hasPrefix("Transcribing again in English (United States)"), working.label)
      // Send and Transcribe again are hidden meanwhile; Delete stays.
      XCTAssertFalse(app.buttons["grndwrk-transcript-send"].exists)
      XCTAssertFalse(app.buttons["grndwrk-transcript-again"].exists)
      XCTAssertTrue(app.buttons["grndwrk-transcript-delete"].exists)
      shot("\(prefix)a06-transcribing-again")
    }
    let doneWords = app.staticTexts["Transcribed again in English (United States)."]
    for _ in 0..<60 where !doneWords.exists && !app.alerts["Transcribe online?"].exists { sleep(1) }
    if app.alerts["Transcribe online?"].waitForExistence(timeout: 5) { app.alerts.buttons["Use Apple's speech"].tap() }
    for _ in 0..<60 where working.exists { sleep(1) }
    XCTAssertFalse(working.exists, "done transcribing again")
    XCTAssertFalse(list.staticTexts["A fix made by hand."].exists, "the fix was replaced")
    XCTAssertTrue(list.staticTexts.containing(NSPredicate(format: "label ENDSWITH '\u{00B7} English (United States)'")).firstMatch.exists, "the header names English, not detected")
    shot("\(prefix)a07-again-in-english")

    // Detect the language again: Swedish.
    app.buttons["grndwrk-transcript-again"].tap()
    wait(app.tables["grndwrk-transcript-languages"]).cells.staticTexts["Detect the language"].tap()
    wait(app.alerts["Transcribe again and detect the language?"], 5).buttons["Transcribe again"].tap()
    XCTAssertTrue(app.staticTexts["Transcribing again, detecting the language\u{2026}"].waitForExistence(timeout: 3))
    shot("\(prefix)a07b-detecting-again")
    for _ in 0..<90 where working.exists { sleep(1) }
    wait(list.staticTexts.containing(NSPredicate(format: "label ENDSWITH '\u{00B7} Detected: Swedish'")).firstMatch, 5, "detected Swedish again")
    shot("\(prefix)a08-again-detected")

    // Delete: gone, with its sound.
    app.buttons["grndwrk-transcript-delete"].tap()
    let delete = wait(app.alerts["Delete this meeting?"])
    XCTAssertTrue(delete.staticTexts["The transcript and the sound are deleted from this phone and never go to grndwrk."].exists)
    delete.buttons["Delete"].tap()
    sleep(2)
    XCTAssertFalse(app.tables["grndwrk-transcript"].exists)
    // Back to the phone's language for the next run.
    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["Settings"], 5).tap()
    wait(app.cells.staticTexts["Language"]).tap()
    wait(app.cells.staticTexts["English (United States)"]).tap()
    wait(app.navigationBars["Settings"])
    closeMenu()
  }

  /// The transcript page and Transcribe again without speech recognition (for dark mode and the largest text, or a
  /// Simulator whose speech will not start): put a meeting waiting to be read into the app's container first,
  /// `Library/Application Support/GrndwrkFeedback/meetings/<key>.json` with `"state": "review"`, `"detected": true`
  /// and `lines`, and its sound as `<key>.m4a`. Nothing is transcribed or sent.
  func testTranscriptPage() {
    app.launch()
    wait(grndwrk, 20)
    sleep(2)
    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["grndwrk-menu-read"], 5, "Read in the menu").tap()
    let list = wait(app.tables["grndwrk-transcript"], 5, "the transcript")
    XCTAssertTrue(list.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Detected: '")).firstMatch.exists)
    shot("\(prefix)t01-transcript")
    list.swipeUp()
    shot("\(prefix)t02-transcript-footer")
    wait(app.buttons["grndwrk-transcript-again"]).tap()
    wait(app.tables["grndwrk-transcript-languages"])
    XCTAssertTrue(app.staticTexts["Which language is spoken in the meeting?"].exists || app.staticTexts["WHICH LANGUAGE IS SPOKEN IN THE MEETING?"].exists)
    shot("\(prefix)t03-again-languages")
    app.cells.staticTexts["Detect the language"].tap()
    let confirm = wait(app.alerts["Transcribe again and detect the language?"])
    shot("\(prefix)t04-again-confirm")
    confirm.buttons["Cancel"].tap()
    app.navigationBars.buttons.firstMatch.tap()
    wait(list)
  }

  // MARK: The long-press menu (n_itzhv9)

  private var statusLine: XCUIElement { app.buttons["grndwrk-menu-status"] }
  private var screenCard: XCUIElement { app.descendants(matching: .any)["grndwrk-menu-screen"].firstMatch }
  private var whoRow: XCUIElement { app.buttons["grndwrk-menu-who"] }
  /// Run with SHOT_PREFIX set to tell light, dark and the largest text size apart.
  private var prefix: String { env["SHOT_PREFIX"] ?? "" }

  /// Connected: the green line without the address, three tiles, the screen card folded; then the card opened,
  /// Settings with the address, and Comment starting to pick. Needs the map's Vet Clinic screens and personas.
  func testMenuConnected() {
    app.launch()
    wait(grndwrk, 20)
    sleep(4)
    grndwrk.press(forDuration: 1.3)
    let status = wait(statusLine, 5, "the status line")
    XCTAssertTrue(status.label.hasPrefix("Connected to Vet Clinic."), status.label)
    XCTAssertTrue(status.label.hasSuffix("Opens settings."), status.label)
    XCTAssertTrue(app.buttons["Settings"].exists)
    XCTAssertTrue(app.buttons["Comment"].isEnabled)
    let test = app.buttons["grndwrk-menu-test"]
    // Nothing to test is dimmed; with a built fix in the map it reads Test 1 fix.
    XCTAssertEqual(test.isEnabled, test.label != "Nothing to test", test.label)
    XCTAssertTrue(app.buttons["Start a meeting"].exists)
    XCTAssertTrue(app.buttons["Show comments"].exists)
    XCTAssertFalse(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'localhost'")).firstMatch.exists, "no address on the main page")
    // The card's text is one element, not a button: the purpose shows as the menu opens (n_itzhv9).
    wait(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'See the day'")).firstMatch, 6, "the screen's purpose")
    XCTAssertEqual(screenCard.label, "This screen, Appointments. See the day's visits at the clinic and book a new one in a few taps.")
    XCTAssertFalse(app.buttons["grndwrk-menu-screen"].exists, "the card's text is no button")
    // Who it is for, and why, is the row under it, with the names as its value.
    XCTAssertEqual(whoRow.label, "Who it is for, Clinic coordinator, Vet")
    XCTAssertEqual(whoRow.value as? String, "Collapsed")
    XCTAssertFalse(app.staticTexts["Runs the clinic's day, and the product with it. Not IT."].exists, "closed")
    sleep(1)
    shot("\(prefix)menu-01-connected")
    if #available(iOS 17, *), env["AUDIT"] != nil {
      // Accessibility Inspector's audit, on the menu only: labels, hit areas, contrast, Dynamic Type.
      try? app.performAccessibilityAudit { issue in
        let mine = issue.element.map { $0.identifier.hasPrefix("grndwrk-menu") || ["Settings", "Comment", "Show comments", "Take a picture", "Mark this moment"].contains($0.label) } ?? false
        print("AUDIT \(mine ? "menu" : "app"): \(issue.auditType) \(issue.compactDescription) [\(issue.element?.label ?? "")]")
        return !mine
      }
    }

    whoRow.tap()
    wait(app.staticTexts["\u{2022} Move appointments when a vet calls in sick."], 5, "a persona's jobs")
    XCTAssertTrue(app.staticTexts["Clinic coordinator"].exists)
    XCTAssertTrue(app.staticTexts["Runs the clinic's day, and the product with it. Not IT."].exists)
    XCTAssertTrue(app.staticTexts["What they come here to do"].exists)
    XCTAssertTrue(app.staticTexts["\u{2022} See who comes next and why."].exists, "the second persona's jobs")
    XCTAssertEqual(whoRow.value as? String, "Expanded")
    sleep(1)
    shot("\(prefix)menu-02-card-open")
    whoRow.tap()
    sleep(1)

    status.tap()
    wait(app.navigationBars["Settings"])
    // Four sections with headings; Connection starts with where it stands, the address under the project's name.
    for heading in ["Connection", "Your team", "Transcription"] {
      XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label ==[c] %@", heading)).firstMatch.exists, heading)
    }
    let mac = wait(app.descendants(matching: .any)["grndwrk-settings-mac"].firstMatch, 5, "the Connection status row")
    XCTAssertTrue(mac.label.hasPrefix("Vet Clinic, Connected, localhost"), mac.label)
    for row in ["Connect with the Mac's address", "Join with a store link or invite", "Transcribe with", "Language", "Hide the grndwrk button"] {
      XCTAssertTrue(app.cells.staticTexts[row].exists, row)
    }
    // Connected: nothing to pair, so no pairing rows.
    XCTAssertFalse(app.cells.staticTexts["Pair with the Mac"].exists)
    XCTAssertFalse(app.cells.staticTexts["Enter pairing code"].exists)
    XCTAssertTrue(app.staticTexts["For sending comments when you are away from the Mac."].exists)
    XCTAssertTrue(app.staticTexts["It comes back when the app is opened again."].exists)
    sleep(1)
    shot("\(prefix)menu-03-settings")
    app.swipeUp()
    sleep(1)
    shot("\(prefix)menu-03b-settings-end")
    app.cells.staticTexts["Transcribe with"].tap()
    wait(app.navigationBars["Transcribe with"])
    XCTAssertTrue(app.staticTexts["You read it before it is sent."].exists)
    XCTAssertTrue(app.staticTexts["The sound goes to Whisper on your Mac."].exists)
    shot("\(prefix)menu-03c-transcribe-with")
    app.navigationBars["Transcribe with"].buttons.firstMatch.tap()
    wait(app.navigationBars["Settings"])
    app.navigationBars["Settings"].buttons.firstMatch.tap()
    wait(statusLine)
    closeMenu()

    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["Comment"], 5).tap()
    wait(text("Tap what you want to comment on"), 5, "picking started")
    shot("\(prefix)menu-04-comment-picks")
    grndwrk.tap()
  }

  /// The map stopped: Not connected, grey, and the one row to type the Mac's address.
  func testMenuOffline() {
    app.launch()
    wait(grndwrk, 20)
    sleep(6)
    grndwrk.press(forDuration: 1.3)
    let status = wait(statusLine, 5)
    XCTAssertTrue(status.label.hasPrefix("Not connected."), status.label)
    wait(app.buttons["Connect with the Mac's address"], 5)
    XCTAssertTrue(app.staticTexts["Appointments"].exists, "the screen's name without the map")
    XCTAssertFalse(app.buttons["Take a picture"].exists)
    sleep(1)
    shot("\(prefix)menu-05-offline")
    status.tap()
    wait(app.navigationBars["Settings"])
    let mac = wait(app.descendants(matching: .any)["grndwrk-settings-mac"].firstMatch, 5, "the Connection status row")
    XCTAssertTrue(mac.label.hasPrefix("Your Mac, Not connected, ") || mac.label.hasPrefix("Vet Clinic, Not connected, "), mac.label)
    XCTAssertTrue(app.cells.staticTexts["Connect with the Mac's address"].exists)
    XCTAssertTrue(app.staticTexts["Start grndwrk with --lan on the Mac, on the same Wi-Fi. Comments wait on this phone."].exists)
    sleep(1)
    shot("\(prefix)menu-06-offline-settings")
    closeMenu()
  }

  /// A built fix in the map: Test 1 fix opens Ready to test.
  func testMenuWithFix() {
    app.launch()
    wait(grndwrk, 20)
    sleep(4)
    grndwrk.press(forDuration: 1.3)
    let test = wait(app.buttons["Test 1 fix"], 8, "the Test tile")
    XCTAssertTrue(test.isEnabled)
    shot("\(prefix)menu-07-test-1-fix")
    test.tap()
    wait(app.navigationBars["Ready to test"])
    shot("\(prefix)menu-08-ready-to-test")
  }

  /// A meeting on the phone: the red bar with the time, Mark this moment, Stop the meeting.
  func testMenuMeeting() {
    app.launch()
    wait(grndwrk, 20)
    sleep(2)
    tapMenu("Start a meeting")
    wait(app.alerts["Start a meeting"]).textFields.firstMatch.typeText("Menu check")
    app.alerts.buttons["Start"].tap()
    sleep(4)
    app.swipeUp(velocity: .slow)
    grndwrk.press(forDuration: 1.3)
    let bar = wait(app.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'Recording \u{00B7} Menu check \u{00B7} '")).firstMatch, 5, "the meeting bar")
    let first = bar.label
    XCTAssertTrue(app.buttons["Mark this moment"].exists)
    let stop = app.buttons["Stop the meeting"]
    XCTAssertTrue(stop.exists)
    sleep(2)
    XCTAssertNotEqual(bar.label, first, "the time runs")
    shot("\(prefix)menu-09-meeting")
    app.buttons["Mark this moment"].tap()
    wait(text("Marked"), 3)
    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["Stop the meeting"], 5).tap()
    sleep(2)
    shot("\(prefix)menu-10-meeting-stopped")
    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["Start a meeting"], 5)
    XCTAssertFalse(app.buttons["Mark this moment"].exists)
    closeMenu()
  }

  // MARK: Comments here (n_ycyesy)

  /// Pick an element and send a comment on it.
  private func comment(on element: XCUIElement, _ words: String) {
    wait(grndwrk, 20).tap()
    sleep(1)
    wait(element).tap()
    wait(app.buttons["Comment"]).tap()
    wait(app.textViews.firstMatch).typeText(words)
    app.navigationBars["Comment"].buttons["Send"].tap()
    sleep(3)
  }

  private func launch(_ extra: [String: String] = [:]) {
    for (k, v) in extra { app.launchEnvironment[k] = v }
    app.launch()
    wait(grndwrk, 20)
    sleep(3)
  }

  private func pin(_ n: Int) -> XCUIElement { app.buttons["grndwrk-pin-\(n)"] }
  private var counts: XCUIElement { app.staticTexts["grndwrk-here-counts"] }

  /// Step 1: comments with their place. Book and Bella on Appointments, Luna on Patients, then Milo, a visit
  /// only there with VET_MORE_VISITS=1. Then mark Book's fix built and Bella fixed in the map (see testHere2Pins).
  func testHere1Comments() {
    launch()
    comment(on: app.buttons["book"], "Book is easy to miss")
    comment(on: app.staticTexts["Bella, 09:00, vaccination"], "Bella's row should show the vet")
    app.cells.staticTexts["Patients"].firstMatch.tap()
    wait(app.navigationBars["Patients"])
    comment(on: app.buttons["Luna"], "Luna is cut off")
    app.terminate()
    launch(["VET_MORE_VISITS": "1"])
    comment(on: app.staticTexts["Milo, 11:00, dental"], "Milo needs the vet's name")
    shot("h01-comments-sent")
  }

  /// Step 2, after the map changed: Book's fix built, Bella fixed, and Max on Patients commented from an Android
  /// phone (not this one's). The menu counts them, the pins, the card, Test, the list, Show fixed, Go there, Show where.
  func testHere2Pins() {
    launch()
    grndwrk.press(forDuration: 1.3)
    let count = wait(app.staticTexts["grndwrk-menu-here-count"], 8, "the menu's count")
    XCTAssertEqual(count.label, "2 comments on this screen")
    shot("\(prefix)h02-menu-count")
    app.buttons["grndwrk-menu-here"].tap()
    wait(pin(1), 8, "a pin on Book")
    XCTAssertEqual(pin(1).label, "Comment 1 of 2, on the button Book, fix ready to test.")
    XCTAssertFalse(pin(2).exists, "Milo is not on this screen now")
    XCTAssertEqual(counts.label, "1 comment here, 1 not found.")
    shot("\(prefix)h03-pins")

    // The card: what it was about, its state, what changed, Test.
    pin(1).tap()
    wait(app.staticTexts["grndwrk-here-position"])
    XCTAssertEqual(app.staticTexts["grndwrk-here-position"].label, "1 of 2")
    XCTAssertTrue(app.staticTexts["On the button \u{201C}Book\u{201D}"].exists)
    XCTAssertTrue(app.staticTexts["Book is easy to miss"].exists)
    XCTAssertTrue(app.staticTexts["What changed"].exists)
    wait(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'As it looked on '")).firstMatch, 5, "the picture")
    shot("\(prefix)h04-card")
    // The next one is Milo, not found: said so, with its picture.
    app.buttons["Next comment"].tap()
    wait(app.staticTexts["Not on this screen now. It may be further down, in a dialog or a tab, or gone."], 5)
    shot("\(prefix)h05-card-not-found")
    app.buttons["Previous comment"].tap()
    wait(app.buttons["grndwrk-here-test"]).tap()
    wait(text("Step 1 of 2"), 8, "the test card")
    shot("\(prefix)h06-test-from-card")
    app.buttons["Stop testing"].tap()

    // The list: this screen, not found, other screens; Show fixed brings Bella in, dimmed.
    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["grndwrk-menu-here"], 8).tap()
    wait(app.buttons["grndwrk-here-list"]).tap()
    wait(app.staticTexts["Not found on this screen"])
    XCTAssertTrue(app.staticTexts["Other screens"].exists)
    XCTAssertTrue(app.staticTexts["Patients \u{00B7} 2"].exists, "Luna and Max on Patients")
    shot("\(prefix)h07-list")
    app.switches["grndwrk-here-fixed"].tap()
    sleep(1)
    shot("\(prefix)h08-list-show-fixed")
    app.navigationBars.buttons["Done"].tap()
    // Bella sits above Book: pin 1 now, dimmed, with its check mark.
    wait(pin(2), 5, "Bella, fixed")
    XCTAssertEqual(pin(1).label, "Comment 1 of 3, on the text Bella, 09:00, vaccination, fixed.")
    XCTAssertEqual(pin(2).label, "Comment 2 of 3, on the button Book, fix ready to test.")
    shot("\(prefix)h09-fixed-pin")

    // Go there: the app opens Patients, the pins show there; Max is from an Android phone.
    app.buttons["grndwrk-here-list"].tap()
    wait(app.staticTexts["Not found on this screen"])
    app.tables.firstMatch.swipeUp()
    wait(app.buttons["Go there, Patients"]).tap()
    wait(app.navigationBars["Patients"], 5, "the app went to Patients")
    wait(pin(1), 6, "a pin on Patients")
    XCTAssertTrue(pin(2).exists)
    shot("\(prefix)h10-patients-pins")
    let max = (0..<2).map { pin($0 + 1) }.first { $0.label.contains("Max") }
    XCTAssertNotNil(max, "Max's pin")
    max?.tap()
    wait(app.staticTexts["Made on an Android phone."], 5)
    wait(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'As it looked'")).firstMatch, 6, "its picture from grndwrk")
    shot("\(prefix)h11-card-android")
    app.buttons["Close"].tap()
    app.buttons["grndwrk-here-done"].tap()
    XCTAssertFalse(pin(1).exists, "Done ends it")
    app.navigationBars.buttons.firstMatch.tap()

    // Show comments: On this screen and By screen; a comment's page has Show where.
    tapMenu("Show comments")
    // Book, and Milo, which is not found here: both made on this screen.
    wait(app.cells.staticTexts["On this screen \u{00B7} 2"], 8)
    XCTAssertTrue(app.cells.staticTexts["By screen"].exists)
    shot("\(prefix)h12-overview")
    app.cells.staticTexts["Sent to grndwrk"].tap()
    wait(app.cells.staticTexts["Luna is cut off"]).tap()
    wait(app.buttons["grndwrk-show-where"]).tap()
    wait(app.navigationBars["Patients"], 6, "Show where went to Patients")
    wait(app.staticTexts["Luna is cut off"], 6, "and opened its card")
    shot("\(prefix)h13-show-where")
  }

  /// Step 3: Book renamed and two visits above it. Book changed since (found by its id), Milo found again.
  func testHere3Changed() {
    launch(["VET_BOOK_LABEL": "Book a visit", "VET_MORE_VISITS": "1"])
    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["grndwrk-menu-here"], 8).tap()
    let book = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Comment' AND label CONTAINS 'Book'")).firstMatch
    // At the largest text sizes Book is further down: not pinned until scrolled to, then pinned within a second or so.
    if !book.waitForExistence(timeout: 8) {
      XCTAssertTrue(counts.label.contains("not found"), counts.label)
      shot("\(prefix)h14a-book-further-down")
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)))
      sleep(2)
    }
    wait(book, 8)
    XCTAssertTrue(book.label.contains("Changed or moved since."), book.label)
    if prefix.isEmpty { XCTAssertEqual(counts.label, "2 comments here.") }
    shot("\(prefix)h14-changed-pins")
    if book.isHittable && prefix.isEmpty { book.tap() } else {
      // At the largest text sizes the capsule can cover the pin: the list opens the same card.
      app.buttons["grndwrk-here-list"].tap()
      wait(app.cells.staticTexts["Book is easy to miss"]).tap()
    }
    wait(app.staticTexts["Changed since the comment. It said \u{201C}Book\u{201D}, now \u{201C}Book a visit\u{201D}. That may be the fix."], 5)
    shot("\(prefix)h15-card-changed")
  }

  /// Step 4: two visits above Book, its words the same: moved since.
  func testHere4Moved() {
    launch(["VET_MORE_VISITS": "1"])
    grndwrk.press(forDuration: 1.3)
    wait(app.buttons["grndwrk-menu-here"], 8).tap()
    let book = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Comment' AND label CONTAINS 'Book'")).firstMatch
    wait(book, 8).tap()
    wait(app.staticTexts["Moved or resized since the comment."], 5)
    shot("\(prefix)h16-card-moved")
  }
}
