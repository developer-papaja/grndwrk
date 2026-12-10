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
  /// Settings, Meetings, Transcribe with: This phone or My Mac's Whisper.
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

  // MARK: The long-press menu (n_itzhv9)

  private var statusLine: XCUIElement { app.buttons["grndwrk-menu-status"] }
  private var screenCard: XCUIElement { app.buttons["grndwrk-menu-screen"] }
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
    // The card is one button for VoiceOver: what it shows is its label.
    wait(app.buttons.containing(NSPredicate(format: "label CONTAINS 'See the day'")).firstMatch, 6, "the screen's purpose")
    XCTAssertEqual(screenCard.label, "This screen, Appointments. See the day's visits at the clinic and book a new one in a few taps. For Clinic coordinator, Vet.")
    XCTAssertEqual(screenCard.value as? String, "Collapsed")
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

    screenCard.tap()
    wait(app.staticTexts["\u{2022} Move appointments when a vet calls in sick."], 5, "a persona's jobs")
    XCTAssertTrue(app.staticTexts["For Clinic coordinator"].exists)
    XCTAssertTrue(app.staticTexts["Runs the clinic's day, and the product with it. Not IT."].exists)
    XCTAssertEqual(screenCard.value as? String, "Expanded")
    sleep(1)
    shot("\(prefix)menu-02-card-open")
    screenCard.tap()
    sleep(1)

    status.tap()
    wait(app.navigationBars["Settings"])
    wait(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'at localhost'")).firstMatch, 5, "the address in Settings")
    for row in ["Pair with the Mac", "Enter pairing code", "Connect with the Mac's address", "Join with a store link or invite", "Transcribe with", "Hide the grndwrk button"] {
      XCTAssertTrue(app.cells.staticTexts[row].exists, row)
    }
    sleep(1)
    sleep(1)
    shot("\(prefix)menu-03-settings")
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
    XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'Not connected.'")).firstMatch.exists, "the whole status")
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
}
