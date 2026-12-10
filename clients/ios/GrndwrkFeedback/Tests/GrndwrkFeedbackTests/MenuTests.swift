import XCTest
@testable import GrndwrkFeedback

/// The long-press menu's words (n_itzhv9). Android's MenuTest holds Menu.kt to the same strings.
final class MenuTests: XCTestCase {
  func testStatusLine() {
    XCTAssertEqual(MenuText.status(.connected, project: "Clinic", waiting: 0), "Connected to \u{201C}Clinic\u{201D}")
    XCTAssertEqual(MenuText.status(.connected, project: "", waiting: 0), "Connected to grndwrk")
    XCTAssertEqual(MenuText.status(.notPaired, project: "Clinic", waiting: 1), "\u{201C}Clinic\u{201D} is not paired \u{00B7} 1 waiting")
    XCTAssertEqual(MenuText.status(.relay, project: "", waiting: 2), "Through your team's relay \u{00B7} 2 waiting")
    XCTAssertEqual(MenuText.status(.store, project: "", waiting: 0), "Through your team's store")
    XCTAssertEqual(MenuText.status(.offline, project: "", waiting: 0), "Not connected")
    XCTAssertEqual(MenuText.status(.unknown, project: "", waiting: 0), "Looking for grndwrk...")
  }

  func testStatusLineSpoken() {
    XCTAssertEqual(MenuText.spoken(.connected, project: "Clinic", waiting: 2), "Connected to Clinic. 2 comments waiting. Opens settings.")
    XCTAssertEqual(MenuText.spoken(.offline, project: "", waiting: 1), "Not connected. 1 comment waiting. Opens settings.")
    XCTAssertEqual(MenuText.spoken(.unknown, project: "", waiting: 0), "Looking for grndwrk. Opens settings.")
  }

  func testOneFixAtMost() {
    XCTAssertEqual(MenuText.fix(.notPaired, storeRefused: true, relayRefused: true, joinedTeam: true), .pair)
    XCTAssertNil(MenuText.fix(.connected, storeRefused: true, relayRefused: false, joinedTeam: true))
    XCTAssertEqual(MenuText.fix(.offline, storeRefused: false, relayRefused: false, joinedTeam: false), .address)
    XCTAssertNil(MenuText.fix(.offline, storeRefused: false, relayRefused: false, joinedTeam: true))
    XCTAssertEqual(MenuText.fix(.offline, storeRefused: false, relayRefused: true, joinedTeam: true), .digits)
    XCTAssertEqual(MenuText.fix(.offline, storeRefused: true, relayRefused: false, joinedTeam: true), .storeAgain)
    XCTAssertNil(MenuText.fix(.relay, storeRefused: false, relayRefused: false, joinedTeam: true))
  }

  func testTilesAndRows() {
    XCTAssertEqual(MenuText.test(0), "Nothing to test")
    XCTAssertEqual(MenuText.test(1), "Test 1 fix")
    XCTAssertEqual(MenuText.test(2), "Test 2 fixes")
    XCTAssertEqual(MenuText.share(1), "Share 1 comment as a file")
    XCTAssertEqual(MenuText.share(2), "Share 2 comments as a file")
  }

  func testMeetingBar() {
    XCTAssertEqual(MenuText.elapsed(5), "0:05")
    XCTAssertEqual(MenuText.elapsed(724), "12:04")
    XCTAssertEqual(MenuText.elapsed(3723), "1:02:03")
    XCTAssertEqual(MenuText.recording(title: "Booking review", seconds: 724), "Recording \u{00B7} Booking review \u{00B7} 12:04")
    XCTAssertEqual(MenuText.recording(title: " ", seconds: 5), "Recording \u{00B7} 0:05")
    XCTAssertEqual(MenuText.macRecords, "Your Mac is recording this meeting")
    XCTAssertEqual(MenuText.toRead(" Weekly check-in "), "\u{201C}Weekly check-in\u{201D} is ready to read")
    XCTAssertEqual(MenuText.toRead(""), "A meeting is ready to read")
  }

  func testScreenCard() {
    XCTAssertEqual(MenuText.forLine(["Clinic coordinator", "Vet"]), "For Clinic coordinator, Vet")
    XCTAssertNil(MenuText.forLine([]))
    XCTAssertEqual(MenuText.cardSpoken(title: "Appointments", purpose: "See the day.", personas: ["Vet"]), "This screen, Appointments. See the day. For Vet.")
    XCTAssertEqual(MenuText.cardSpoken(title: "App", purpose: nil, personas: []), "This screen, App.")
    XCTAssertEqual(MenuText.picture(nil), "No picture yet")
    let about = ScreenAbout(["title": "Appointments", "purpose": "See the day.", "personas": [
      ["name": "Clinic coordinator", "summary": "Runs the day.", "jobs": ["Move a visit"]], ["name": ""],
    ]], name: "AppointmentsView")
    XCTAssertEqual(about.title, "Appointments")
    XCTAssertEqual(about.purpose, "See the day.")
    XCTAssertEqual(about.personas, [ScreenAbout.Persona(name: "Clinic coordinator", summary: "Runs the day.", jobs: ["Move a visit"])])
    XCTAssertEqual(ScreenAbout([:], name: "App").title, "App")
  }
}
