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

  func testSettings() {
    XCTAssertEqual(MenuText.headings, ["Connection", "Your team", "Transcription", "The button"])
    XCTAssertEqual(MenuText.macTitle(""), "Your Mac")
    XCTAssertEqual(MenuText.macTitle("Vet Clinic"), "Vet Clinic")
    XCTAssertEqual(MenuText.macState(.connected), "Connected")
    XCTAssertEqual(MenuText.macState(.notPaired), "Not paired")
    XCTAssertEqual(MenuText.macState(.offline), "Not connected")
    XCTAssertEqual(MenuText.macState(.looking), "Looking...")
    XCTAssertNil(MenuText.connectionFooter(.connected, team: false))
    XCTAssertEqual(MenuText.connectionFooter(.notPaired, team: false), "Pairing shows four digits here and in the map on the Mac.")
    XCTAssertEqual(MenuText.connectionFooter(.offline, team: false), "Start grndwrk with --lan on the Mac, on the same Wi-Fi. Comments wait on this phone.")
    XCTAssertEqual(MenuText.connectionFooter(.offline, team: true), "Comments go through your team for now.")
    XCTAssertEqual(MenuText.statusSpoken("Vet Clinic", "Connected", "localhost:7940"), "Vet Clinic, Connected, localhost:7940")
    XCTAssertEqual(MenuText.statusSpoken("Your Mac", "Looking...", nil), "Your Mac, Looking...")
    XCTAssertEqual(MenuText.relayState(waiting: true), "Waiting to be allowed")
    XCTAssertEqual(MenuText.relayState(waiting: false), "Joined")
    XCTAssertEqual(MenuText.storeState(refused: true), "Refused")
    XCTAssertEqual(MenuText.digitsSpoken("4821"), "Your digits, 4, 8, 2, 1")
    XCTAssertEqual(MenuText.teamNone, "For sending comments when you are away from the Mac.")
    XCTAssertEqual(MenuText.relayWaiting, "Tell the digits to whoever invited you. They allow this phone in the map.")
    XCTAssertEqual(MenuText.storeRefused, "The store no longer takes this phone's link. Ask your team for a new one.")
    XCTAssertEqual(MenuText.transcriptionFooter(phone: true), "Only the transcript goes to grndwrk. The sound stays on this phone until the meeting is sent or deleted.")
    XCTAssertEqual(MenuText.transcriptionFooter(phone: false), "The sound goes to your Mac's Whisper when the phone is near it, and is deleted from the phone once the Mac has it.")
    XCTAssertEqual(MenuText.transcriberLine(phone: true), "You read it before it is sent.")
    XCTAssertEqual(MenuText.transcriberLine(phone: false), "The sound goes to Whisper on your Mac.")
    XCTAssertEqual(MenuText.hideFooter, "It comes back when the app is opened again.")
  }

  func testScreenCard() {
    XCTAssertEqual(MenuText.whoTitle, "Who it is for")
    XCTAssertEqual(MenuText.whoValue(["Clinic coordinator", "Vet"]), "Clinic coordinator, Vet")
    XCTAssertNil(MenuText.whoValue([]))
    XCTAssertEqual(MenuText.whoSpoken(["Clinic coordinator", "Vet"]), "Who it is for, Clinic coordinator, Vet")
    XCTAssertEqual(MenuText.jobsCaption, "What they come here to do")
    XCTAssertEqual(MenuText.cardSpoken(title: "Appointments", purpose: "See the day"), "This screen, Appointments. See the day.")
    XCTAssertEqual(MenuText.cardSpoken(title: "App", purpose: nil), "This screen, App. No purpose written yet.")
    XCTAssertEqual(MenuText.purposeOf("  "), "No purpose written yet.")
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
