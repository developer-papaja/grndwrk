import XCTest
@testable import GrndwrkFeedback

/// The requests of guided testing and meetings, as grndwrk's src/server/feedback.ts and src/server/meeting.ts
/// read them (test/phone-work.test.ts is the server's side).
@MainActor
final class PhoneWorkTests: XCTestCase {
  // MARK: Guided testing

  func testReadsWhatIsReadyToTest() {
    let answer: [String: Any] = ["tests": [
      ["id": "n_vetbk1", "kind": "thought", "round": "0123456789abcdef", "title": "Book a visit", "fix": "Built it.", "test": "1. Open",
       "steps": ["Open Appointments.", "Pick a day."], "checks": [NSNull(), ["kind": "agent", "note": "in the Simulator"]],
       "places": [["kind": "screen", "screen": "Appointments", "text": "Book"], NSNull()], "screen": ["Appointments", "AppointmentsView"]],
      // Not a round grndwrk makes, nor an id: left out.
      ["id": "n_bad", "round": "nope", "title": "x", "steps": []],
      ["id": "../etc", "round": "0123456789abcdef", "title": "x"],
    ]]
    let items = Guide.items(from: answer)!
    XCTAssertEqual(items.count, 1)
    let t = items[0]
    XCTAssertEqual(t.node, "n_vetbk1")
    XCTAssertEqual(t.round, "0123456789abcdef")
    XCTAssertEqual(t.steps, ["Open Appointments.", "Pick a day."])
    XCTAssertEqual(t.places, [Guide.Place(kind: "screen", path: nil, screen: "Appointments", text: "Book", id: nil), nil])
    XCTAssertNil(t.checks[0])
    XCTAssertEqual(t.checks[1]?.kind, "agent")
    XCTAssertEqual(t.screens, ["Appointments", "AppointmentsView"])
    XCTAssertTrue(t.fromMap)
    XCTAssertFalse(t.own)
    XCTAssertNil(Guide.items(from: ["nothing": true]))
  }

  func testReadsPlaces() {
    XCTAssertEqual(Guide.place(["kind": "here", "id": "book"]), Guide.Place(kind: "here", id: "book"))
    XCTAssertEqual(Guide.place(["kind": "terminal"]), Guide.Place(kind: "terminal"))
    XCTAssertNil(Guide.place(["kind": "shell", "text": "rm"]))
    XCTAssertNil(Guide.place(NSNull()))
  }

  private func run() -> Guide.Run {
    var run = Guide.Run(id: "n_vetbk1", round: "0123456789abcdef")
    run.marks = ["1": "works", "2": "no", "3": "skip", "4": "no"]
    run.notes = ["2": " Greyed out ", "4": ""]
    return run
  }

  func testResultStepByStep() {
    let jpeg = Data([0xFF, 0xD8, 0xFF, 0xE0, 1, 2])
    let body = Guide.resultBody(id: "n_vetbk1", round: "0123456789abcdef", works: false, run: run(), steps: 5, pictures: [2: jpeg])
    XCTAssertEqual(body["id"] as? String, "n_vetbk1")
    XCTAssertEqual(body["round"] as? String, "0123456789abcdef")
    XCTAssertEqual(body["works"] as? Bool, false)
    XCTAssertEqual(body["platform"] as? String, "ios")
    let steps = body["steps"] as! [[String: Any]]
    // The skipped step and the one not marked are left out.
    XCTAssertEqual(steps.map { $0["n"] as? Int }, [1, 2, 4])
    XCTAssertEqual(steps[0]["works"] as? Bool, true)
    XCTAssertEqual(steps[1]["note"] as? String, "Greyed out")
    XCTAssertEqual(steps[1]["image"] as? String, "data:image/jpeg;base64,/9j/4AEC")
    XCTAssertNil(steps[2]["note"])
    XCTAssertNil(steps[2]["image"])
    XCTAssertNoThrow(try JSONSerialization.data(withJSONObject: body))
  }

  func testAtMostSixPictures() {
    var r = Guide.Run(id: "n_vetbk1", round: "0123456789abcdef")
    var pictures: [Int: Data] = [:]
    for n in 1...8 {
      r.marks[String(n)] = "no"
      pictures[n] = Data([0xFF, 0xD8, 0xFF])
    }
    let steps = Guide.resultBody(id: "n_vetbk1", round: "0123456789abcdef", works: false, run: r, steps: 8, pictures: pictures)["steps"] as! [[String: Any]]
    XCTAssertEqual(steps.filter { $0["image"] != nil }.count, 6)
  }

  func testFoldedNoteAwayFromTheMac() {
    let note = Guide.foldedNote(steps: ["Open it.", "Pick a day.", "Skip me.", "Press Book.", "Done."], run: run())
    XCTAssertEqual(note, "Step 2 does not work: Greyed out\nStep 4 does not work: Press Book.\nSteps that work: 1.")
    var all = Guide.Run(id: "n_vetbk1", round: "0123456789abcdef")
    all.marks = ["1": "works"]
    XCTAssertEqual(Guide.foldedNote(steps: ["Open it."], run: all), "")
  }

  func testRunNames() {
    XCTAssertEqual(Guide.runName("n_vetbk1", "0123456789abcdef"), "n_vetbk1-0123456789abcdef")
    XCTAssertEqual(Guide.runName("n_vetbk1", nil), "n_vetbk1-none")
    XCTAssertEqual(Guide.runName("n_vetbk1", "../.."), "n_vetbk1-none")
    XCTAssertNil(Guide.runName("../n_x", "0123456789abcdef"))
  }

  func testPicturesFitOneRequest() {
    // Six steps marked No with pictures: each made to fit its share of what --lan takes for a result (12 MB).
    XCTAssertLessThan(Double(Guide.pictureBudget) * 4 / 3 + 100_000, 12_000_000)
    XCTAssertGreaterThanOrEqual(Guide.pictureBudget / Guide.maxPictures, 1_400_000)
    let big = UIGraphicsImageRenderer(size: CGSize(width: 1200, height: 2600)).image { ctx in
      for i in 0..<400 {
        UIColor(hue: CGFloat(i % 37) / 37, saturation: 1, brightness: 1, alpha: 1).setFill()
        ctx.fill(CGRect(x: (i * 53) % 1200, y: (i * 97) % 2600, width: 90, height: 70))
      }
    }
    let fitted = Guide.jpeg(big, under: Guide.pictureBudget / 6)
    XCTAssertNotNil(fitted)
    XCTAssertLessThanOrEqual(fitted!.count, Guide.pictureBudget / 6)
    XCTAssertEqual(Array(fitted!.prefix(3)), [0xFF, 0xD8, 0xFF])
  }

  // MARK: Meetings

  func testKey() {
    let key = MeetingCore.newKey()
    XCTAssertTrue(MeetingCore.isKey(key))
    // grndwrk takes 16 to 64 of these characters.
    XCTAssertNotNil(key.range(of: "^[A-Za-z0-9-]{16,64}$", options: .regularExpression))
    XCTAssertFalse(MeetingCore.isKey("short"))
    XCTAssertFalse(MeetingCore.isKey("m-" + String(repeating: "a", count: 22) + "/"))
  }

  func testLinesFromWords() {
    let words = [
      MeetingCore.Word(text: "Where", start: 0.5, end: 0.8), MeetingCore.Word(text: "is", start: 0.8, end: 0.9), MeetingCore.Word(text: "it?", start: 0.9, end: 1.2),
      MeetingCore.Word(text: "Free", start: 1.3, end: 1.5), MeetingCore.Word(text: "times", start: 1.5, end: 1.8),
      // A pause of over a second starts a new line, and so does a pause in the recording.
      MeetingCore.Word(text: "Bella", start: 4.0, end: 4.3),
    ]
    let lines = MeetingCore.lines(words, pauses: [MeetingCore.Pause(audioAt: 3000, length: 60_000)])
    XCTAssertEqual(lines, [MeetingCore.Line(t: 500, text: "Where is it?"), MeetingCore.Line(t: 1300, text: "Free times"), MeetingCore.Line(t: 64_000, text: "Bella")])
    XCTAssertEqual(MeetingCore.wall(2000, pauses: [MeetingCore.Pause(audioAt: 3000, length: 5000)]), 2000)
    XCTAssertEqual(MeetingCore.wall(3000, pauses: [MeetingCore.Pause(audioAt: 3000, length: 5000)]), 8000)
    let many = (0..<30).map { MeetingCore.Word(text: "w\($0)", start: Double($0) * 0.3, end: Double($0) * 0.3 + 0.2) }
    XCTAssertEqual(MeetingCore.lines(many).count, 2)
  }

  // Read before it goes (n_i7y898): what was said and what was on screen in order, and a line's words fixed.
  func testTranscriptToRead() {
    let lines = [MeetingCore.Line(t: 500, text: "Where is it?"), MeetingCore.Line(t: 4000, text: "On the left")]
    let events = [
      MeetingCore.Event(t: 0, kind: "screen", title: "Booking", text: nil),
      MeetingCore.Event(t: 4000, kind: "tap", title: "Booking", text: "Book"),
      MeetingCore.Event(t: 5000, kind: "mark", title: "Booking", text: nil),
      MeetingCore.Event(t: 6000, kind: "other", title: nil, text: nil),
    ]
    XCTAssertEqual(MeetingCore.rows(lines, events: events), [
      .screen(t: 0, title: "Booking"), .said(t: 500, text: "Where is it?", index: 0),
      .tap(t: 4000, text: "Book"), .said(t: 4000, text: "On the left", index: 1), .mark(t: 5000),
    ])
    XCTAssertEqual(MeetingCore.fixed(lines, at: 1, to: "  On the right \n"), [lines[0], MeetingCore.Line(t: 4000, text: "On the right")])
    XCTAssertEqual(MeetingCore.fixed(lines, at: 1, to: "   "), lines)
    XCTAssertEqual(MeetingCore.fixed(lines, at: 5, to: "x"), lines)
  }

  func testTranscriptBody() {
    let body = MeetingCore.transcriptBody(key: "m-0123456789abcdef0123456789abcdef", title: "Coffee", started: 1_796_000_000_000,
      lines: [MeetingCore.Line(t: 2000, text: "Var är bokningen?")], events: [MeetingCore.Event(t: 1000, kind: "screen", title: "Appointments", text: nil), MeetingCore.Event(t: 8000, kind: "tap", title: "Appointments", text: "Book")])
    XCTAssertEqual(body["platform"] as? String, "ios")
    XCTAssertEqual(body["transcriber"] as? String, "apple")
    XCTAssertEqual(body["started"] as? Int64, 1_796_000_000_000)
    XCTAssertEqual((body["lines"] as? [[String: Any]])?.first?["text"] as? String, "Var är bokningen?")
    let events = body["events"] as! [[String: Any]]
    XCTAssertEqual(events[0]["kind"] as? String, "screen")
    XCTAssertNil(events[0]["text"])
    XCTAssertEqual(events[1]["text"] as? String, "Book")
    XCTAssertNoThrow(try JSONSerialization.data(withJSONObject: body))
  }

  func testSoundInPieces() {
    XCTAssertEqual(MeetingCore.pieceCount(0), 1)
    XCTAssertEqual(MeetingCore.pieceCount(MeetingCore.pieceSize), 1)
    XCTAssertEqual(MeetingCore.pieceCount(MeetingCore.pieceSize + 1), 2)
    let first = MeetingCore.audioBody(key: "k", title: "t", started: 1, events: [MeetingCore.Event(t: 1, kind: "mark")], seq: 0, last: false, piece: Data("aaa".utf8))
    XCTAssertEqual(first["audio"] as? String, "YWFh")
    XCTAssertEqual(first["seq"] as? Int, 0)
    XCTAssertEqual(first["last"] as? Bool, false)
    XCTAssertEqual((first["events"] as? [Any])?.count, 0)
    let last = MeetingCore.audioBody(key: "k", title: "t", started: 1, events: [MeetingCore.Event(t: 1, kind: "mark")], seq: 1, last: true, piece: Data())
    XCTAssertEqual((last["events"] as? [Any])?.count, 1)

    // As grndwrk answers in test/phone-work.test.ts.
    XCTAssertEqual(MeetingCore.afterPiece(state: "receiving", next: 1, count: 3), .send(1))
    // The same piece again, or one out of order: the piece it wants.
    XCTAssertEqual(MeetingCore.afterPiece(state: "receiving", next: 1, count: 3), .send(1))
    XCTAssertEqual(MeetingCore.afterPiece(state: "missing", next: 0, count: 3), .restart)
    XCTAssertEqual(MeetingCore.afterPiece(state: "transcribing", next: 3, count: 3), .done)
    XCTAssertEqual(MeetingCore.afterPiece(state: "receiving", next: 3, count: 3), .done)
    XCTAssertEqual(MeetingCore.afterPiece(state: "transcribed", next: 1, count: 3), .done)
    XCTAssertEqual(MeetingCore.afterPiece(state: nil, next: nil, count: 3), .restart)
  }

  // MARK: Detecting the language

  func testCandidates() {
    // The last language first, then the phone's own; one per language, at most 3.
    XCTAssertEqual(MeetingCore.candidates(preferred: ["en-US", "sv-SE", "en-GB", "de-DE", "fr-FR"], last: "sv-SE"), ["sv-SE", "en-US", "de-DE"])
    XCTAssertEqual(MeetingCore.candidates(preferred: ["en-US"], last: nil), ["en-US"])
    XCTAssertEqual(MeetingCore.candidates(preferred: ["en_US", "en-GB"], last: "detect"), ["en_US"])
    XCTAssertEqual(MeetingCore.candidates(preferred: [], last: nil), [])
    XCTAssertEqual(MeetingCore.code("sv_SE"), "sv")
    XCTAssertEqual(MeetingCore.code("zh-Hans-CN"), "zh")
  }

  private func heard(_ language: String, _ text: String, _ confidence: Float) -> MeetingCore.Trial {
    let words = text.split(separator: " ").enumerated().map { MeetingCore.Word(text: String($0.element), start: Double($0.offset), end: Double($0.offset) + 0.5, confidence: confidence) }
    return MeetingCore.Trial(language: language, words: words)
  }

  func testPicksTheLanguageItWasSurestOf() {
    let sv = heard("sv-SE", "Bella behöver sin vaccination på fredag", 0.8)
    let en = heard("en-US", "Bella be her seen vaccination poo Friday", 0.4)
    XCTAssertEqual(sv.confidence, 0.8, accuracy: 0.0001)
    XCTAssertEqual(MeetingCore.pick([en, sv], heardAs: { _ in nil }), "sv-SE")
    // Close: the one whose words read as its own language wins.
    let a = heard("en-US", "Luna needs her booster", 0.62)
    let b = heard("de-DE", "Luna nieds her Booster", 0.64)
    XCTAssertEqual(MeetingCore.pick([b, a], heardAs: { $0.hasPrefix("Luna needs") ? "en" : "en" }), "en-US")
    // Clearly surer of another: reading as its own language does not outweigh it.
    let c = heard("en-US", "Luna needs her booster", 0.3)
    XCTAssertEqual(MeetingCore.pick([c, b], heardAs: { _ in "en" }), "de-DE")
    // Equal: the earlier candidate.
    XCTAssertEqual(MeetingCore.pick([heard("sv-SE", "ja", 0.5), heard("en-US", "ja", 0.5)], heardAs: { _ in nil }), "sv-SE")
    // Nothing heard in any: no pick; a trial that heard nothing never wins.
    XCTAssertNil(MeetingCore.pick([MeetingCore.Trial(language: "sv-SE", words: [])]))
    XCTAssertEqual(MeetingCore.pick([MeetingCore.Trial(language: "sv-SE", words: []), heard("en-US", "hello", 0.1)], heardAs: { _ in nil }), "en-US")
  }

  func testNaturalLanguageReadsTheText() {
    XCTAssertEqual(MeetingCore.dominantLanguage("Bella behöver sin vaccination på fredag och hon är rädd för sprutor"), "sv")
    XCTAssertEqual(MeetingCore.dominantLanguage("Luna needs her booster on Friday and she is afraid of needles"), "en")
  }

  // MARK: Meetings through the team's store

  func testMeetingGoesToTheStoreAsAnEnvelope() throws {
    let body = MeetingCore.transcriptBody(key: "m-0123456789abcdef0123456789abcdef", title: "Coffee", started: 1_796_000_000_000,
      lines: [MeetingCore.Line(t: 2000, text: "Var är bokningen?")], events: [MeetingCore.Event(t: 1000, kind: "screen", title: "Appointments", text: nil)])
    let data = try JSONSerialization.data(withJSONObject: body)
    let file = try XCTUnwrap(Store.inboxFile(path: "api/feedback/meeting", body: data, at: Date(timeIntervalSince1970: 1_796_000_100)))
    XCTAssertTrue(file.name.hasPrefix("r_"))
    let envelope = try XCTUnwrap(JSONSerialization.jsonObject(with: file.bytes) as? [String: Any])
    XCTAssertEqual(envelope["path"] as? String, "/api/feedback/meeting")
    XCTAssertEqual(envelope["at"] as? Int64, 1_796_000_100_000)
    // The body exactly as it goes to grndwrk near the Mac.
    XCTAssertEqual(envelope["body"] as? NSDictionary, try JSONSerialization.jsonObject(with: data) as? NSDictionary)
    // Sound for the Mac's Whisper never goes through a store.
    XCTAssertNil(Store.inboxFile(path: "api/feedback/meeting/audio", body: data))
    XCTAssertNil(Store.inboxFile(path: "api/feedback/meeting/log", body: data))
    XCTAssertEqual(Store.inboxFile(path: "api/feedback/tested", body: Data("{\"key\":\"k\"}".utf8))?.name.hasPrefix("r_"), true)
  }

  // MARK: The map's screens away from the Mac

  func testFindsTheScreenByName() {
    let list: [[String: Any]] = [
      ["match": ["status"], "screen": ["title": "Status"]],
      ["match": ["appointments", "booking"], "screen": ["title": "Appointments", "purpose": "Book a visit."]],
    ]
    XCTAssertEqual(TeamScreens.find(names: ["AppointmentsView"], in: list)?["title"] as? String, "Appointments")
    XCTAssertEqual(TeamScreens.find(names: ["App", "BookingViewController"], in: list)?["title"] as? String, "Appointments")
    XCTAssertEqual(TeamScreens.find(names: ["Status Page"], in: list)?["title"] as? String, "Status")
    XCTAssertNil(TeamScreens.find(names: ["Settings"], in: list))
    XCTAssertEqual(TeamScreens.variants("PlannerScreen"), ["plannerscreen", "planner"])
    XCTAssertEqual(TeamScreens.variants("View"), ["view"])
  }
}
