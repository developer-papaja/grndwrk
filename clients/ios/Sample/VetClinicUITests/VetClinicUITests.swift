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
    XCTAssertTrue(e.waitForExistence(timeout: seconds), "Not found: \(what.isEmpty ? e.description : what)")
    return e
  }

  private var grndwrk: XCUIElement { app.buttons["grndwrk-comment"] }
  private func text(_ s: String) -> XCUIElement { app.staticTexts[s] }
  private func menu() {
    wait(grndwrk).press(forDuration: 1.3)
    // Springboard alerts are handled on the next interaction.
    app.swipeUp(velocity: .slow)
  }
  /// The long-press menu shows as a popover without Cancel on newer iOS: tap outside it.
  private func closeMenu() {
    if app.buttons["Cancel"].exists { return app.buttons["Cancel"].tap() }
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.06)).tap()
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
  func testPhoneMeeting() {
    app.launch()
    wait(grndwrk, 20)
    sleep(2)
    grndwrk.press(forDuration: 1.3)
    if app.buttons["Transcribe with: My Mac's Whisper"].exists {
      app.buttons["Transcribe with: My Mac's Whisper"].tap()
      wait(app.buttons["This phone"]).tap()
    } else {
      closeMenu()
    }
    tapMenu("Start a meeting")
    wait(app.alerts["Start a meeting"])
    XCTAssertTrue(app.alerts.staticTexts["Tell the others: \u{201C}This is recorded and transcribed on my phone.\u{201D}"].exists)
    app.alerts.textFields.firstMatch.typeText("Coffee machine talk")
    shot("p01-start")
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
    tapMenu("Show comments")
    wait(app.cells.staticTexts["Meetings"]).tap()
    let sent = app.cells.containing(NSPredicate(format: "label CONTAINS 'Sent'")).firstMatch
    _ = sent.waitForExistence(timeout: 90)
    shot("p05-meetings-list")
  }

  /// The phone records; the sound goes to the Mac's Whisper in pieces.
  func testMacWhisperMeeting() {
    app.launch()
    wait(grndwrk, 20)
    sleep(2)
    tapMenu("Transcribe with: This phone")
    wait(app.buttons["My Mac's Whisper"]).tap()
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
    tapMenu("Transcribe with: My Mac's Whisper")
    wait(app.buttons["This phone"]).tap()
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
}
