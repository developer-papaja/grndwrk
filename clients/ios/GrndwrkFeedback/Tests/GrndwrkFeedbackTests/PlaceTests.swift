import XCTest
@testable import GrndwrkFeedback

/// Where a comment was made and whether it changed since (n_ycyesy). The hash vectors are grndwrk's
/// (test/place.test.ts); Android's PlaceTest holds Place.kt to the same rules and words.
final class PlaceTests: XCTestCase {
  func testLookHashesAsEveryPlatform() {
    XCTAssertEqual(Place.lookText("  Book   a VISIT 12 "), "book a visit #")
    XCTAssertEqual(Place.hash("Patients"), "9f9c7cfd")
    XCTAssertEqual(Place.hash("Luna, 3 years"), "2504cdd7")
    XCTAssertEqual(Place.hash("luna, 7 years"), "2504cdd7")
    XCTAssertEqual(Place.hash("Book a visit"), "e3fb75ae")
    XCTAssertEqual(Place.hash("book  a visit"), "e3fb75ae")
    XCTAssertEqual(Place.hash("ÅSA  Öberg"), "6892935c")
  }

  func testLookKeepsFortyDistinctInOrder() {
    let items = ["Patients", "patients ", "Luna, 3 years", "", "  "] + (0..<60).map { "Row \($0) of \(String(repeating: "x", count: $0))" }
    let look = Place.look(items)
    XCTAssertEqual(look.count, 40)
    XCTAssertEqual(Array(look.prefix(2)), ["9f9c7cfd", "2504cdd7"])
    XCTAssertEqual(Set(look).count, 40)
  }

  func testPlaceToAndFromJSON() {
    let p = Place(box: CGRect(x: 10.04, y: 20, width: 100, height: 40), view: CGSize(width: 390, height: 844), area: CGRect(x: 0.1, y: 0, width: 0.5, height: 1), look: ["9f9c7cfd"])
    let json = p.json
    XCTAssertEqual(json["box"] as? [Double], [10, 20, 100, 40])
    XCTAssertEqual(json["view"] as? [Double], [390, 844])
    XCTAssertEqual(json["area"] as? [Double], [0.1, 0, 0.5, 1])
    XCTAssertEqual(json["look"] as? [String], ["9f9c7cfd"])
    XCTAssertEqual(Place.parse(json)?.box, CGRect(x: 10, y: 20, width: 100, height: 40))
    // As grndwrk hands it back: the look as one string.
    let back = Place.parse(["box": [1, 2, 3, 4], "look": "9f9c7cfd nothex e3fb75ae 9f9c7cfd"])
    XCTAssertEqual(back?.look, ["9f9c7cfd", "e3fb75ae"])
    XCTAssertNil(Place.parse(["box": [1, 2, 3], "view": ["a", 2], "look": "x"]))
    XCTAssertNil(Place.parse("nothing"))
  }

  func testAreaFractions() {
    let anchor = CGRect(x: 100, y: 200, width: 200, height: 50)
    let area = CGRect(x: 120, y: 200, width: 100, height: 100)
    let f = Place.fractions(of: area, in: anchor)!
    XCTAssertEqual(f, CGRect(x: 0.1, y: 0, width: 0.5, height: 2))
    XCTAssertEqual(Place.draw(f, on: anchor.offsetBy(dx: 0, dy: 30)), area.offsetBy(dx: 0, dy: 30))
  }

  // MARK: Has it changed since?

  private let view = CGSize(width: 390, height: 844)
  private let look = ["Appointments", "Bella, 09:00, vaccination", "Max, 10:30, check-up", "Book", "Patients", "book"].map(Place.hash)
  private func book(_ frame: CGRect = CGRect(x: 20, y: 300, width: 350, height: 44), label: String = "Book") -> Place.Seen {
    Place.Seen(frame: frame, label: label, id: "book", role: "button")
  }
  private func mark(label: String = "Book", id: String? = "book", role: String? = "button", box: CGRect? = CGRect(x: 20, y: 300, width: 350, height: 44), look: [String]? = nil) -> Place.Mark {
    Place.Mark(label: label, id: id, role: role, place: Place(box: box, view: view, look: look ?? self.look))
  }

  func testMatchesByIdentifier() {
    XCTAssertEqual(Place.classify(mark(), elements: [book()], look: look, view: view), .matches(CGRect(x: 20, y: 300, width: 350, height: 44)))
  }

  func testChangedWhenItsWordsOrRoleDiffer() {
    let o = Place.classify(mark(), elements: [book(label: "Book a visit")], look: look, view: view)
    XCTAssertEqual(o, .changed(CGRect(x: 20, y: 300, width: 350, height: 44), was: "Book", now: "Book a visit"))
    XCTAssertEqual(PlaceText.result(o, state: "incoming"), "Changed since the comment. It said \u{201C}Book\u{201D}, now \u{201C}Book a visit\u{201D}.")
    XCTAssertEqual(PlaceText.result(o, state: "ready"), "Changed since the comment. It said \u{201C}Book\u{201D}, now \u{201C}Book a visit\u{201D}. That may be the fix.")
    // Digits and spaces do not count as a change.
    XCTAssertEqual(Place.classify(mark(label: "Book  2"), elements: [book(label: "book 3")], look: look, view: view).pinned, true)
    XCTAssertFalse(Place.classify(mark(label: "Book  2"), elements: [book(label: "book 3")], look: look, view: view).differs)
    var link = book()
    link.role = "link"
    XCTAssertTrue(Place.classify(mark(), elements: [link], look: look, view: view).differs)
    // Made on Android: its role is not compared.
    var other = mark(role: "Button")
    other.otherPlatform = true
    XCTAssertEqual(Place.classify(other, elements: [link], look: look, view: view), .matches(link.frame))
  }

  func testMovedOrResized() {
    // Down two rows on a window as wide.
    XCTAssertEqual(Place.classify(mark(), elements: [book(CGRect(x: 20, y: 388, width: 350, height: 44))], look: look, view: view), .moved(CGRect(x: 20, y: 388, width: 350, height: 44)))
    // Within 24 points: still the same.
    XCTAssertEqual(Place.classify(mark(), elements: [book(CGRect(x: 20, y: 320, width: 350, height: 44))], look: look, view: view), .matches(CGRect(x: 20, y: 320, width: 350, height: 44)))
    // Half again as tall.
    XCTAssertEqual(Place.classify(mark(), elements: [book(CGRect(x: 20, y: 300, width: 350, height: 66))], look: look, view: view), .moved(CGRect(x: 20, y: 300, width: 350, height: 66)))
    // On a much wider window it may sit elsewhere without having moved.
    XCTAssertEqual(Place.classify(mark(), elements: [book(CGRect(x: 200, y: 500, width: 350, height: 44))], look: look, view: CGSize(width: 820, height: 1180)), .matches(CGRect(x: 200, y: 500, width: 350, height: 44)))
  }

  func testByWordsOnlyWhenThereIsNoDoubt() {
    let luna = Place.Seen(frame: CGRect(x: 20, y: 200, width: 350, height: 44), label: "Luna", id: nil, role: "button")
    let m = mark(label: "Luna", id: nil, box: luna.frame)
    XCTAssertEqual(Place.classify(m, elements: [luna], look: look, view: view), .matches(luna.frame))
    // Another role: not the same element.
    var text = luna
    text.role = "text"
    XCTAssertEqual(Place.classify(m, elements: [text], look: look, view: view), .notInView)
    // Two of them: only the one within 24 points of where it was, and only when the look matches.
    let other = Place.Seen(frame: CGRect(x: 20, y: 500, width: 350, height: 44), label: "Luna", id: nil, role: "button")
    XCTAssertEqual(Place.classify(m, elements: [other, luna], look: look, view: view), .matches(luna.frame))
    XCTAssertEqual(Place.classify(m, elements: [other, luna], look: ["00000000"], view: view), .screenChanged)
    let far = Place.Seen(frame: CGRect(x: 20, y: 260, width: 350, height: 44), label: "Luna", id: nil, role: "button")
    XCTAssertEqual(Place.classify(m, elements: [other, far], look: look, view: view), .notInView)
    // Never a guess for a comment from before places were kept.
    var old = m
    old.place = nil
    XCTAssertEqual(Place.classify(old, elements: [other, luna], look: look, view: view), .noPlace)
    XCTAssertEqual(Place.classify(old, elements: [luna], look: look, view: view), .matches(luna.frame))
  }

  func testNotFound() {
    XCTAssertEqual(Place.classify(mark(), elements: [], look: look, view: view), .notInView)
    // Half the look still shared: not in view. Less than half: the screen changed.
    let half = Array(look.prefix(3)) + ["00000001", "00000002", "00000003"]
    XCTAssertEqual(Place.classify(mark(look: Array(look.prefix(6))), elements: [], look: Array(look.prefix(4)) + ["00000001", "00000002"], view: view), .notInView)
    XCTAssertEqual(Place.classify(mark(), elements: [], look: half, view: view), .screenChanged)
    // No look kept: never "the screen changed".
    XCTAssertEqual(Place.classify(mark(look: []), elements: [], look: half, view: view), .notInView)
    XCTAssertEqual(Place.classify(mark(id: nil, box: nil, look: []), elements: [], look: half, view: view), .notInView)
    var old = mark()
    old.place = nil
    XCTAssertEqual(Place.classify(old, elements: [], look: half, view: view), .noPlace)
  }

  func testAreaByItsAnchor() {
    let bella = Place.Seen(frame: CGRect(x: 20, y: 120, width: 200, height: 22), label: "Bella", id: nil, role: "text")
    var m = Place.Mark(label: "Bella \u{00B7} Vaccination", id: nil, role: "area", area: true,
      place: Place(box: bella.frame, view: view, area: CGRect(x: -0.05, y: -0.5, width: 1.5, height: 3), look: look))
    let moved = Place.Seen(frame: bella.frame.offsetBy(dx: 0, dy: 10), label: "Bella", id: nil, role: "text")
    XCTAssertEqual(Place.classify(m, elements: [moved], look: look, view: view), .matches(Place.draw(m.place!.area!, on: moved.frame)))
    m.id = "visit-1"
    XCTAssertEqual(Place.classify(m, elements: [moved], look: look, view: view), .notInView)
  }

  func testWhichScreen() {
    XCTAssertTrue(Place.sameScreen(["Patients"], ["patients", "PatientsView"]))
    XCTAssertTrue(Place.sameScreen(["PatientsView"], ["Patients"]))
    XCTAssertFalse(Place.sameScreen(["Appointments"], ["Patients", "PatientsView"]))
  }

  // MARK: Reading comments

  func testReadsGrndwrksComments() {
    let c = PlacedComment(server: ["id": "n_vet123", "title": "Book is hard to find", "text": "Book is hard to find", "state": "ready", "written": "2026-12-03T09:00:00Z",
      "label": "Book", "elementId": "book", "role": "button", "place": ["box": [20, 300, 350, 44], "view": [390, 844], "look": "9f9c7cfd e3fb75ae"],
      "fix": "Made it blue.", "steps": ["Open Appointments."], "round": "0123456789abcdef", "picture": true, "screen": ["Appointments", "AppointmentsView"], "platform": "android"])!
    XCTAssertEqual(c.state, "ready")
    XCTAssertEqual(c.elementId, "book")
    XCTAssertEqual(c.place?.look, ["9f9c7cfd", "e3fb75ae"])
    XCTAssertEqual(c.screens, ["Appointments", "AppointmentsView"])
    XCTAssertEqual(c.platform, "android")
    XCTAssertTrue(c.mark.otherPlatform)
    XCTAssertEqual(PlaceText.day(c.written), "3 Dec")
    XCTAssertNil(PlacedComment(server: ["id": "../x", "title": "x"]))
    XCTAssertEqual(PlacedComment(server: ["id": "n_vet124", "state": "nonsense"])?.state, "incoming")
  }

  func testReadsThisPhonesOwn() {
    let c = PlacedComment(own: ["node": "n_vet125", "text": "Luna is cut off", "screen": "Patients", "element": ["role": "button", "label": "Luna", "id": "patient-luna", "component": "PatientsView"],
      "place": ["box": [20, 200, 350, 44], "view": [390, 844], "look": ["9f9c7cfd"]], "written": "2026-12-03T09:00:00Z", "state": "proposed"])!
    XCTAssertTrue(c.own)
    XCTAssertEqual(c.screens, ["Patients", "PatientsView"])
    XCTAssertEqual(c.mark, Place.Mark(label: "Luna", id: "patient-luna", role: "button", place: c.place))
    // Waiting on the phone: by its key until grndwrk gives it an id.
    XCTAssertEqual(PlacedComment(own: ["key": "ABC", "text": "x"], file: URL(fileURLWithPath: "/tmp/x.json"))?.id, "w-ABC")
    XCTAssertNil(PlacedComment(own: ["text": "x"]))
  }

  // MARK: Words (the same as Android's PlaceText)

  func testWords() {
    XCTAssertEqual(PlaceText.onThisScreen(3), "3 comments on this screen")
    XCTAssertEqual(PlaceText.onThisScreen(1), "1 comment on this screen")
    XCTAssertEqual(PlaceText.overviewRow(3), "On this screen \u{00B7} 3")
    XCTAssertEqual(PlaceText.capsule(here: 3, notFound: 1, elsewhere: 5), "3 here \u{00B7} 1 not found \u{00B7} 5 on other screens")
    XCTAssertEqual(PlaceText.capsule(here: 0, notFound: 0, elsewhere: 0), "0 here")
    XCTAssertEqual(PlaceText.capsuleSpoken(here: 3, notFound: 1), "3 comments here, 1 not found.")
    XCTAssertEqual(PlaceText.capsuleSpoken(here: 1, notFound: 0), "1 comment here.")
    XCTAssertEqual(PlaceText.position(1, of: 3), "1 of 3")
    XCTAssertEqual(PlaceText.on(role: "button", label: "Book"), "On the button \u{201C}Book\u{201D}")
    XCTAssertEqual(PlaceText.on(role: "area", label: "Bella \u{00B7} Vaccination"), "Your area \u{201C}Bella \u{00B7} Vaccination\u{201D}")
    XCTAssertEqual(PlaceText.on(role: nil, label: ""), "On the element")
    XCTAssertEqual(PlaceText.asItLooked(nil), "As it looked then")
    XCTAssertEqual(PlaceText.asItLooked("3 Dec"), "As it looked on 3 Dec")
    XCTAssertEqual(["incoming", "proposed", "ready", "fixed"].map(PlaceText.state), ["Incoming", "Fix proposed", "Ready to test", "Fixed"])
    XCTAssertEqual(PlaceText.result(.moved(.zero), state: "incoming"), "Moved or resized since the comment.")
    XCTAssertEqual(PlaceText.result(.notInView, state: "incoming"), "Not on this screen now. It may be further down, in a dialog or a tab, or gone.")
    XCTAssertEqual(PlaceText.result(.screenChanged, state: "incoming"), "This screen looks different from when these were made.")
    XCTAssertEqual(PlaceText.result(.noPlace, state: "incoming"), "Made before grndwrk kept the place. Here is the picture.")
    XCTAssertNil(PlaceText.result(.matches(.zero), state: "ready"))
    XCTAssertEqual(PlaceText.madeOn("android"), "Made on an Android phone.")
    XCTAssertEqual(PlaceText.madeOn("ios"), "Made on an iPhone.")
    XCTAssertEqual(PlaceText.openYourself("Patients"), "Open Patients yourself. The pins show when you are there.")
    XCTAssertEqual(PlaceText.lookingFor(1, "Patients"), "Looking for 1 comment \u{00B7} Patients")
    XCTAssertEqual(PlaceText.pinSpoken(1, of: 3, role: "button", label: "Book", state: "ready"), "Comment 1 of 3, on the button Book, fix ready to test.")
    XCTAssertEqual(PlaceText.pinSpoken(2, of: 3, role: "button", label: "Book", state: "incoming", differs: true, more: 1), "Comment 2 of 3, on the button Book, incoming. Changed or moved since. And 1 more here.")
    for s in [PlaceText.notAnswering, PlaceText.couldNotGet, PlaceText.notInView, PlaceText.noPlace] { XCTAssertFalse(s.contains("\u{2013}") || s.contains("\u{2014}"), s) }
  }
}
