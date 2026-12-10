#if canImport(UIKit)
import UIKit

/// Guided testing (n_exhy0w): everything ready to test, one step at a time.
///
/// Near grndwrk (on this Mac or its Wi-Fi), the phone asks for everything ready
/// to test in the map (`POST /api/feedback/tests`): thoughts the agent built,
/// and fixes of comments made in an app, not only this phone's own. Away from
/// it (through the relay or a team's store) only this phone's own comments
/// whose fix is built. A step can say where it happens (`places`): a screen of
/// the app and an element on it, by its words or accessibility identifier.
///
/// The person marks each step Works, No (a note, and a picture of the screen)
/// or Skip. The run is kept on the device per thought and round, so leaving
/// the app or testing again carries on. Near, the result goes as
/// `POST /api/feedback/tested-steps`, with pictures; away, as
/// `/api/feedback/tested`, the notes folded into one.
@MainActor
enum Guide {
  /// Where a step happens, as `stepPlace` in grndwrk's src/shared/feedback.ts reads `[at: ...]`.
  struct Place: Equatable {
    /// web, screen, terminal, map or here.
    var kind: String
    var path: String?
    var screen: String?
    var text: String?
    var id: String?
  }

  /// One step's place from grndwrk, or nil. Words are capped; anything else is dropped.
  nonisolated static func place(_ raw: Any?) -> Place? {
    guard let o = raw as? [String: Any], let kind = o["kind"] as? String, ["web", "screen", "terminal", "map", "here"].contains(kind) else { return nil }
    let s = { (k: String) in (o[k] as? String).map { String($0.prefix(200)) }.flatMap { $0.isEmpty ? nil : $0 } }
    return Place(kind: kind, path: s("path"), screen: s("screen"), text: s("text"), id: s("id"))
  }

  nonisolated static func places(_ raw: Any?) -> [Place?] {
    ((raw as? [Any]) ?? []).prefix(20).map(place)
  }

  /// A round as grndwrk makes them: 16 hex characters.
  nonisolated static func isRound(_ s: String) -> Bool {
    s.range(of: "^[0-9a-f]{16}$", options: .regularExpression) != nil
  }

  // MARK: What to test

  /// Everything ready to test in the map, from the last time grndwrk near the phone answered.
  private(set) static var fromMap: [Outbox.Item] = []
  private static var loaded = false

  /// `/api/feedback/tests`' answer as items. Only those with an id and round as grndwrk makes them.
  nonisolated static func items(from answer: [String: Any]?) -> [Outbox.Item]? {
    guard let tests = answer?["tests"] as? [[String: Any]] else { return nil }
    return tests.prefix(100).compactMap { t in
      guard let id = t["id"] as? String, id.range(of: "^n_[a-z0-9]{4,12}$", options: .regularExpression) != nil,
        let round = t["round"] as? String, isRound(round) else { return nil }
      let cap = { (v: Any?, n: Int) in (v as? String).map { String($0.prefix(n)) } }
      let checks: [Outbox.Check?] = ((t["checks"] as? [Any]) ?? []).prefix(20).map { x in
        guard let o = x as? [String: Any], let kind = o["kind"] as? String, ["automated", "agent", "outdated"].contains(kind) else { return nil }
        return Outbox.Check(kind: kind, note: String((o["note"] as? String ?? "").prefix(200)))
      }
      let screens = ((t["screen"] as? [Any]) ?? []).compactMap { ($0 as? String).map { String($0.prefix(120)) } }.prefix(6)
      return Outbox.Item(file: nil, node: id, text: cap(t["title"], 300) ?? id, detail: "", written: nil, state: "ready", fix: cap(t["fix"], 1500),
        screen: screens.first, test: cap(t["test"], 1500), steps: ((t["steps"] as? [Any]) ?? []).prefix(20).compactMap { ($0 as? String).map { String($0.prefix(400)) } },
        checks: checks, checkSummary: cap(t["check_summary"], 200), round: round, places: places(t["places"]), fromMap: true,
        kind: t["kind"] as? String == "comment" ? "comment" : "thought", screens: Array(screens), own: false)
    }
  }

  /// Ask grndwrk near the phone what is ready to test. Away from it the list is empty: those results could not be sent.
  static func refresh() async {
    guard Outbox.isNear else {
      if !fromMap.isEmpty {
        fromMap = []
        NotificationCenter.default.post(name: Outbox.changed, object: nil)
      }
      return
    }
    guard let (status, answer) = await Outbox.near("api/feedback/tests", [:]), status == 200, let list = items(from: answer) else { return }
    let first = !loaded
    loaded = true
    let before = Set(all.compactMap(\.node))
    let changed = list.map { "\($0.node ?? "")\($0.round ?? "")" } != fromMap.map { "\($0.node ?? "")\($0.round ?? "")" }
    fromMap = list
    // Runs of what is no longer ready to test (settled, or tested elsewhere) are dropped.
    keepRuns(of: Set(all.compactMap { item in item.node.map { "\($0)-\(item.round ?? "none")" } }))
    if changed { NotificationCenter.default.post(name: Outbox.changed, object: nil) }
    let now = all.compactMap(\.node)
    // Not at the first answer after launch: those were there before.
    if !first, !Set(now).subtracting(before).isEmpty {
      NotificationCenter.default.post(name: Outbox.newFixes, object: nil, userInfo: ["count": now.count])
    }
  }

  /// The map's list and this phone's own ready comments, once each. A comment of this phone's in
  /// the map's list keeps what only the phone knows: its key, its picture, the screen it was made on.
  static var all: [Outbox.Item] {
    let own = Outbox.toTest
    var out = fromMap.map { item -> Outbox.Item in
      guard let mine = own.first(where: { $0.node == item.node }) else { return item }
      var merged = item
      merged.own = true
      merged.screen = merged.screen ?? mine.screen
      return merged
    }
    let ids = Set(out.compactMap(\.node))
    out += own.filter { !ids.contains($0.node ?? "") }
    return out
  }

  /// The steps to go through: one each, or the whole test text as one step from an older grndwrk.
  static func steps(_ item: Outbox.Item) -> [String] {
    if !item.steps.isEmpty { return item.steps }
    return [item.test?.isEmpty == false ? item.test! : "Try what the comment was about, and see whether it is right now."]
  }

  // MARK: The run, kept on the device

  /// How far the person got: each step (1-based, as text) marked works, no or skip, notes and pictures of steps marked No.
  struct Run: Codable, Equatable {
    var id: String
    var round: String
    /// The step shown, from 0; the number of steps means the end.
    var at = 0
    var marks: [String: String] = [:]
    var notes: [String: String] = [:]
    /// Step number to the picture's file name, in the run's folder.
    var pictures: [String: String] = [:]

    func mark(_ n: Int) -> String? { marks[String(n)] }
  }

  private static var base: URL {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("GrndwrkFeedback/runs", isDirectory: true)
  }

  nonisolated static func runName(_ id: String, _ round: String?) -> String? {
    guard id.range(of: "^n_[a-z0-9]{4,12}$", options: .regularExpression) != nil else { return nil }
    let r = round.flatMap { isRound($0) ? $0 : nil } ?? "none"
    return "\(id)-\(r)"
  }

  static func folder(_ run: Run) -> URL? { runName(run.id, run.round).map { base.appendingPathComponent($0, isDirectory: true) } }

  /// The run of this test and round, carried on; runs of other rounds of it are dropped.
  static func run(for item: Outbox.Item) -> Run? {
    guard let id = item.node, let name = runName(id, item.round) else { return nil }
    let file = base.appendingPathComponent("\(name).json")
    for other in (try? FileManager.default.contentsOfDirectory(atPath: base.path)) ?? [] where other.hasPrefix("\(id)-") && !other.hasPrefix(name) {
      try? FileManager.default.removeItem(at: base.appendingPathComponent(other))
    }
    if let data = try? Data(contentsOf: file), let run = try? JSONDecoder().decode(Run.self, from: data), run.id == id { return run }
    return Run(id: id, round: item.round.flatMap { isRound($0) ? $0 : nil } ?? "none")
  }

  static func save(_ run: Run) {
    guard let name = runName(run.id, run.round), let data = try? JSONEncoder().encode(run) else { return }
    try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
    try? data.write(to: base.appendingPathComponent("\(name).json"))
  }

  static func drop(_ run: Run) {
    guard let name = runName(run.id, run.round) else { return }
    try? FileManager.default.removeItem(at: base.appendingPathComponent("\(name).json"))
    try? FileManager.default.removeItem(at: base.appendingPathComponent(name, isDirectory: true))
  }

  /// Only the runs still to carry on: of what is ready to test now, in this round.
  private static func keepRuns(of names: Set<String>) {
    for file in (try? FileManager.default.contentsOfDirectory(atPath: base.path)) ?? [] {
      let name = file.hasSuffix(".json") ? String(file.dropLast(5)) : file
      if !names.contains(name) { try? FileManager.default.removeItem(at: base.appendingPathComponent(file)) }
    }
  }

  /// A picture of the app as it is now, for step n of the run: JPEG, fields drawn empty, at most about 1.5 MB.
  static func keepPicture(_ image: UIImage, step n: Int, in run: inout Run) {
    guard let folder = folder(run), let jpeg = jpeg(image, under: 1_500_000) else { return }
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let name = "step-\(n).jpg"
    guard (try? jpeg.write(to: folder.appendingPathComponent(name))) != nil else { return }
    run.pictures[String(n)] = name
  }

  static func picture(step n: Int, of run: Run) -> UIImage? {
    guard let name = run.pictures[String(n)], let folder = folder(run) else { return nil }
    return UIImage(contentsOfFile: folder.appendingPathComponent(name).path)
  }

  /// A JPEG of the picture no larger than `limit` bytes, smaller in quality and then in size until it fits.
  static func jpeg(_ image: UIImage, under limit: Int) -> Data? {
    var picture = image
    for _ in 0..<6 {
      for quality in [0.7, 0.5, 0.35] as [CGFloat] {
        if let data = picture.jpegData(compressionQuality: quality), data.count <= limit { return data }
      }
      let size = CGSize(width: picture.size.width * 0.7, height: picture.size.height * 0.7)
      let format = UIGraphicsImageRendererFormat()
      format.scale = picture.scale
      picture = UIGraphicsImageRenderer(size: size, format: format).image { _ in picture.draw(in: CGRect(origin: .zero, size: size)) }
    }
    return nil
  }

  // MARK: The result

  /// What a phone may send at once: `--lan` takes at most 12 MB for a result (LAN_RESULT_LIMIT), and pictures grow by a third in base64.
  nonisolated static let pictureBudget = 8_500_000
  nonisolated static let maxPictures = 6

  /// `POST /api/feedback/tested-steps`' body: `{ id, round, works, note?, steps: [{ n, works, note?, image? }], platform }`.
  /// Skipped steps are left out; pictures go with steps marked No, at most six.
  nonisolated static func resultBody(id: String, round: String, works: Bool, run: Run, steps count: Int, note: String = "", pictures: [Int: Data] = [:]) -> [String: Any] {
    var steps: [[String: Any]] = []
    var sent = 0
    for n in 1...max(1, count) {
      guard let mark = run.mark(n), mark == "works" || mark == "no" else { continue }
      var step: [String: Any] = ["n": n, "works": mark == "works"]
      if mark == "no" {
        if let text = run.notes[String(n)]?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty { step["note"] = text }
        if let jpeg = pictures[n], sent < maxPictures {
          step["image"] = "data:image/jpeg;base64," + jpeg.base64EncodedString()
          sent += 1
        }
      }
      steps.append(step)
    }
    var body: [String: Any] = ["id": id, "round": round, "works": works, "steps": steps, "platform": "ios"]
    if !note.isEmpty { body["note"] = note }
    return body
  }

  /// Away from the Mac, `/api/feedback/tested` takes one note: each step marked No as "Step N does not work: ...",
  /// with its note (or its words when it has none), then the steps that worked, as grndwrk writes them.
  nonisolated static func foldedNote(steps: [String], run: Run) -> String {
    var lines: [String] = []
    var worked: [Int] = []
    for (i, words) in steps.enumerated() {
      let n = i + 1
      if run.mark(n) == "works" { worked.append(n) }
      guard run.mark(n) == "no" else { continue }
      let note = run.notes[String(n)]?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
      lines.append("Step \(n) does not work: \(note.isEmpty ? words : note)")
    }
    if !worked.isEmpty, !lines.isEmpty { lines.append("Steps that work: \(worked.map(String.init).joined(separator: ", ")).") }
    return lines.joined(separator: "\n")
  }

  /// The pictures of steps marked No, the first six, each made smaller until all fit in one request.
  static func pictures(of run: Run, steps count: Int) -> [Int: Data] {
    let marked = (1...max(1, count)).filter { run.mark($0) == "no" && run.pictures[String($0)] != nil }.prefix(maxPictures)
    guard !marked.isEmpty, let folder = folder(run) else { return [:] }
    let share = min(1_500_000, pictureBudget / marked.count)
    var out: [Int: Data] = [:]
    for n in marked {
      guard let name = run.pictures[String(n)], let data = try? Data(contentsOf: folder.appendingPathComponent(name)) else { continue }
      if data.count <= share { out[n] = data } else if let image = UIImage(data: data), let smaller = jpeg(image, under: share) { out[n] = smaller }
    }
    return out
  }

  enum Sent { case done(fixed: Bool), changed, unreachable }

  /// Send what the person found. Near grndwrk, step by step with pictures; away, a comment of this phone's own as before.
  static func send(_ item: Outbox.Item, run: Run, works: Bool) async -> Sent {
    guard let id = item.node else { return .unreachable }
    let words = steps(item)
    if Outbox.isNear, let round = item.round {
      let body = resultBody(id: id, round: round, works: works, run: run, steps: words.count, pictures: pictures(of: run, steps: words.count))
      if let (status, answer) = await Outbox.near("api/feedback/tested-steps", body, timeout: 30), status == 200 {
        drop(run)
        await Outbox.sync()
        await refresh()
        switch answer?["state"] as? String {
        case "fixed": return .done(fixed: true)
        case "incoming": return .done(fixed: false)
        default: return .changed
        }
      }
      if !item.own { return .unreachable }
    }
    // Away from the Mac, or it did not answer: only this phone's own comments, through the relay or store.
    guard item.own else { return .unreachable }
    guard await Outbox.tested(node: id, works: works, note: works ? "" : foldedNote(steps: words, run: run)) else { return .unreachable }
    drop(run)
    await refresh()
    return .done(fixed: works)
  }
}

// MARK: - The card, one step at a time

extension OverlayController {
  /// Test one: the list closes, and a card stays over the app with one step at a time.
  func startTesting(_ item: Outbox.Item) {
    guard let run = Guide.run(for: item) else { return }
    here.stop()
    testing = item
    testRun = run
    dismiss(animated: true)
    cardOpen = true
    enterStep()
    updateTestPill()
  }

  func stopTesting() {
    testing = nil
    testRun = nil
    guideTimer?.invalidate()
    guideTimer = nil
    guideBox.isHidden = true
    testCard.isHidden = true
    updateTestPill()
  }

  private var stepCount: Int { testing.map { Guide.steps($0).count } ?? 0 }

  /// Show the step the run is at: go to its screen when the app can, and look for its element.
  func enterStep() {
    guard let item = testing, var run = testRun else { return }
    run.at = max(0, min(run.at, stepCount))
    testRun = run
    Guide.save(run)
    guideTimer?.invalidate()
    guideBox.isHidden = true
    guideTarget = nil
    placeLine = nil
    guideMoved = false
    stepStart = Date()
    if run.at < stepCount {
      let place = item.places.indices.contains(run.at) ? item.places[run.at] : nil
      switch place?.kind {
      case "screen":
        let name = place?.screen ?? ""
        let opened = GrndwrkFeedback.openScreen?(name) ?? false
        guideTarget = (place?.text, place?.id)
        if !opened, !onScreen([name]) { placeLine = "Go to \(name) in the app." }
      case "here": guideTarget = (place?.text, place?.id)
      case "web": placeLine = "This step happens in the browser"
      case "terminal", "map": placeLine = "This step happens on the Mac"
      default:
        // Step 1 without a place: the thought's screen, or where the comment was made.
        if run.at == 0 {
          let names = item.screens.isEmpty ? [item.screen].compactMap { $0 } : item.screens
          let opened = names.contains { GrndwrkFeedback.openScreen?($0) ?? false }
          if !opened, !names.isEmpty, !onScreen(names) { placeLine = "Go to \(names[0]) in the app." }
          if !opened, names.isEmpty, item.kind != "thought" { placeLine = "Go to where the comment was made." }
        }
      }
      if guideTarget?.text != nil || guideTarget?.id != nil {
        guideTimer = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] _ in
          MainActor.assumeIsolated { self?.followElement() }
        }
      }
    }
    buildCard()
  }

  /// Whether the app shows one of these screens now, by its name or view.
  private func onScreen(_ names: [String]) -> Bool {
    guard let window = appWindow() else { return false }
    let screen = Inspector.screen(of: window)
    let shown = Set([screen.name, screen.component].compactMap { $0?.lowercased() })
    return names.contains { shown.contains($0.lowercased()) }
  }

  /// Outline the step's element while it is on screen; say so when it was not found within three seconds.
  private func followElement() {
    guard let target = guideTarget, let window = appWindow(), testing != nil else { return }
    if let frame = Inspector.find(text: target.text, id: target.id, in: window) {
      let box = view.convert(frame, from: window).insetBy(dx: -4, dy: -4)
      guideBox.frame = box
      guideBox.isHidden = false
      view.bringSubviewToFront(guideBox)
      view.bringSubviewToFront(testCard)
      if placeLine != nil, placeLine?.hasPrefix("This step") != true {
        placeLine = nil
        buildCard()
      }
      // The card moves away from the element once, so it does not cover it.
      if !guideMoved, !testCard.isHidden, testCard.frame.intersects(box) {
        guideMoved = true
        let room = floorY - view.safeAreaInsets.top - testCard.bounds.height - 8
        cardOffset = box.midY < view.bounds.midY ? max(8, room) : 8
        UIView.animate(withDuration: 0.2) {
          self.cardTop?.constant = self.cardOffset
          self.view.layoutIfNeeded()
        }
      }
      return
    }
    guideBox.isHidden = true
    if Inspector.elementCount == 0 { _ = Inspector.wakeAccessibility() }
    if Date().timeIntervalSince(stepStart) > 3, placeLine == nil {
      placeLine = "Could not find \u{201C}\(target.text ?? target.id ?? "")\u{201D} on this screen"
      buildCard()
    }
  }

  private func mark(_ value: String) {
    guard var run = testRun else { return }
    let n = run.at + 1
    run.marks[String(n)] = value
    if value != "no" {
      run.notes[String(n)] = nil
      if let name = run.pictures[String(n)], let folder = Guide.folder(run) { try? FileManager.default.removeItem(at: folder.appendingPathComponent(name)) }
      run.pictures[String(n)] = nil
    }
    run.at += 1
    testRun = run
    enterStep()
  }

  /// No: a picture of the app as it is now, then what is wrong.
  private func markNo() {
    guard let item = testing, let run = testRun else { return }
    let n = run.at + 1
    let picture = appWindow().map { Inspector.picture(of: $0) }
    let sheet = StepNoteController(step: n, words: Guide.steps(item)[run.at], note: run.notes[String(n)] ?? "", picture: picture)
    sheet.onDone = { [weak self] note, keepPicture in
      guard let self, var run = self.testRun else { return }
      run.notes[String(n)] = note
      if let name = run.pictures[String(n)], let folder = Guide.folder(run) { try? FileManager.default.removeItem(at: folder.appendingPathComponent(name)) }
      run.pictures[String(n)] = nil
      if keepPicture, let picture { Guide.keepPicture(picture, step: n, in: &run) }
      self.testRun = run
      self.mark("no")
    }
    let nav = UINavigationController(rootViewController: sheet)
    if let presentation = nav.sheetPresentationController {
      presentation.detents = [.medium(), .large()]
      presentation.prefersGrabberVisible = true
    }
    present(nav, animated: true)
  }

  private func goTo(_ index: Int) {
    guard var run = testRun else { return }
    run.at = index
    testRun = run
    enterStep()
  }

  func buildCard() {
    guard let item = testing, let run = testRun else { return }
    testStack.arrangedSubviews.forEach { $0.removeFromSuperview() }
    let light = UIColor(white: 0.91, alpha: 1)
    let words = Guide.steps(item)
    func text(_ t: String, _ size: CGFloat, _ weight: UIFont.Weight, _ color: UIColor, lines: Int = 0) -> UILabel {
      let l = UILabel()
      l.text = t
      l.font = .systemFont(ofSize: size, weight: weight)
      l.textColor = color
      l.numberOfLines = lines
      return l
    }
    func small(_ icon: String, _ label: String, _ action: @escaping () -> Void) -> UIButton {
      var c = UIButton.Configuration.plain()
      c.image = UIImage(systemName: icon, withConfiguration: UIImage.SymbolConfiguration(pointSize: 14, weight: .semibold))
      c.baseForegroundColor = light
      let b = UIButton(configuration: c, primaryAction: UIAction { _ in action() })
      b.accessibilityLabel = label
      b.widthAnchor.constraint(equalToConstant: 44).isActive = true
      b.heightAnchor.constraint(equalToConstant: 44).isActive = true
      return b
    }
    func action(_ title: String, _ color: UIColor, filled: Bool, _ run: @escaping () -> Void) -> UIButton {
      var c: UIButton.Configuration = filled ? .filled() : .tinted()
      c.title = title
      c.cornerStyle = .capsule
      c.baseBackgroundColor = color
      c.baseForegroundColor = filled ? .white : color
      c.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 14, bottom: 10, trailing: 14)
      let b = UIButton(configuration: c, primaryAction: UIAction { _ in run() })
      b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
      return b
    }

    let title = text("Testing: \(item.text)", 15, .semibold, light, lines: 2)
    let fold = small(cardOpen ? "chevron.up" : "chevron.down", cardOpen ? "Show less" : "Show the steps") { [weak self] in
      guard let self else { return }
      self.cardOpen.toggle()
      self.buildCard()
    }
    let close = small("xmark", "Stop testing") { [weak self] in self?.stopTesting() }
    var top: [UIView] = [title]
    // The comment in grndwrk on the Mac, with its whole thread: only a comment this phone holds the key of, and not through a store.
    if item.own, !Connection.throughStore {
      top.append(small("desktopcomputer", "Show on my Mac") { [weak self] in
        guard let node = item.node else { return }
        Task {
          let ok = await Outbox.showOnMac(node: node)
          self?.flash(ok ? "Open on your Mac" : "grndwrk is not reachable. Try again when connected.")
        }
      })
    }
    let head = UIStackView(arrangedSubviews: top + [fold, close])
    head.alignment = .center
    testStack.addArrangedSubview(head)

    if cardOpen {
      if run.at < words.count {
        let i = run.at
        if let fix = item.fix, !fix.isEmpty {
          let what = text(fix, 13, .regular, light.withAlphaComponent(0.75), lines: 3)
          what.isUserInteractionEnabled = true
          what.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(toggleFix(_:))))
          what.accessibilityHint = "Shows all of what changed"
          testStack.addArrangedSubview(what)
        }
        // Step 2 of 4, with a dot for each step to go back to it.
        let counter = text("Step \(i + 1) of \(words.count)", 12, .semibold, light.withAlphaComponent(0.6))
        let dots = UIStackView(arrangedSubviews: words.indices.map { dot(for: $0, current: i, run: run, light: light) })
        dots.spacing = words.count > 10 ? 0 : 2
        let row = UIStackView(arrangedSubviews: [counter, UIView(), dots])
        row.alignment = .center
        testStack.addArrangedSubview(row)
        testStack.addArrangedSubview(text(words[i], 16, .medium, light))
        if let check = item.checks.indices.contains(i) ? item.checks[i] : nil {
          let icon = UIImageView(image: UIImage(systemName: check.symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 12, weight: .semibold)))
          icon.tintColor = check.color
          icon.setContentHuggingPriority(.required, for: .horizontal)
          let note = text(check.words, 12, .regular, check.color)
          let line = UIStackView(arrangedSubviews: [icon, note])
          line.spacing = 6
          line.alignment = .firstBaseline
          testStack.addArrangedSubview(line)
        }
        if let placeLine { testStack.addArrangedSubview(text(placeLine, 13, .semibold, UIColor.systemYellow)) }
        if run.mark(i + 1) == "no" {
          let note = run.notes[String(i + 1)] ?? ""
          let pictured = run.pictures[String(i + 1)] != nil
          testStack.addArrangedSubview(text([note.isEmpty ? "Marked No." : "Your note: \(note)", pictured ? "With a picture of the screen." : nil].compactMap { $0 }.joined(separator: " "), 12, .regular, UIColor.systemRed.withAlphaComponent(0.9)))
        }
        let mark = run.mark(i + 1)
        let works = action("Works", .systemGreen, filled: mark == "works") { [weak self] in self?.mark("works") }
        let no = action("No", .systemRed, filled: mark == "no") { [weak self] in self?.markNo() }
        let skip = action("Skip", .systemGray, filled: mark == "skip") { [weak self] in self?.mark("skip") }
        let end = action("End", .systemGray, filled: false) { [weak self] in self?.goTo(words.count) }
        var c = end.configuration
        c?.background.backgroundColor = .clear
        c?.baseForegroundColor = light
        end.configuration = c
        let buttons = UIStackView(arrangedSubviews: [works, no, skip, UIView(), end])
        buttons.spacing = 6
        buttons.alignment = .center
        if let last = testStack.arrangedSubviews.last { testStack.setCustomSpacing(12, after: last) }
        testStack.addArrangedSubview(buttons)
      } else {
        // The end: what was found, then Approve, or Send what is still wrong.
        let ok = words.indices.filter { run.mark($0 + 1) == "works" }.count
        let bad = words.indices.filter { run.mark($0 + 1) == "no" }
        let skipped = words.count - ok - bad.count
        let parts = ["\(ok) \(ok == 1 ? "works" : "work")", bad.isEmpty ? nil : "\(bad.count) \(bad.count == 1 ? "does" : "do") not", skipped > 0 ? "\(skipped) not tried" : nil].compactMap { $0 }
        testStack.addArrangedSubview(text(parts.joined(separator: ", ") + ".", 15, .semibold, light))
        let dots = UIStackView(arrangedSubviews: words.indices.map { dot(for: $0, current: -1, run: run, light: light) })
        dots.spacing = 2
        let dotRow = UIStackView(arrangedSubviews: [dots, UIView()])
        dotRow.alignment = .center
        testStack.addArrangedSubview(dotRow)
        for i in bad {
          let note = run.notes[String(i + 1)] ?? ""
          testStack.addArrangedSubview(text("\u{2715} Step \(i + 1): \(note.isEmpty ? words[i] : note)", 13, .regular, light.withAlphaComponent(0.85)))
        }
        let back = action("Back", .systemGray, filled: false) { [weak self] in self?.goTo(max(0, words.count - 1)) }
        let send = bad.isEmpty
          ? action("Approve", .systemGreen, filled: true) { [weak self] in self?.sendRun(works: true) }
          : action("Send", .systemRed, filled: true) { [weak self] in self?.sendRun(works: false) }
        let row = UIStackView(arrangedSubviews: [back, UIView(), send])
        row.alignment = .center
        if let last = testStack.arrangedSubviews.last { testStack.setCustomSpacing(14, after: last) }
        testStack.addArrangedSubview(row)
      }
    } else {
      title.text = run.at < words.count ? "Testing: \(item.text) · Step \(run.at + 1) of \(words.count)" : "Testing: \(item.text)"
    }

    testCard.isHidden = false
    view.bringSubviewToFront(testCard)
    view.layoutIfNeeded()
    let room = floorY - view.safeAreaInsets.top - testCard.bounds.height - 8
    cardOffset = max(8, min(cardOffset, room))
    cardTop?.constant = cardOffset
  }

  @objc private func toggleFix(_ tap: UITapGestureRecognizer) {
    guard let label = tap.view as? UILabel else { return }
    label.numberOfLines = label.numberOfLines == 0 ? 3 : 0
    view.layoutIfNeeded()
  }

  /// A step's dot: green when it works, red when not, grey when skipped, ringed when shown. Goes to that step.
  private func dot(for i: Int, current: Int, run: Run, light: UIColor) -> UIButton {
    let mark = run.mark(i + 1)
    let color: UIColor = mark == "works" ? .systemGreen : mark == "no" ? .systemRed : mark == "skip" ? .systemGray : light.withAlphaComponent(0.25)
    var c = UIButton.Configuration.plain()
    c.image = UIImage(systemName: i == current ? "circle.inset.filled" : "circle.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: i == current ? 13 : 9, weight: .bold))
    c.baseForegroundColor = i == current ? light : color
    c.contentInsets = NSDirectionalEdgeInsets(top: 6, leading: 3, bottom: 6, trailing: 3)
    let b = UIButton(configuration: c, primaryAction: UIAction { [weak self] _ in self?.goTo(i) })
    let state = mark == "works" ? "works" : mark == "no" ? "does not work" : mark == "skip" ? "skipped" : "not tried yet"
    b.accessibilityLabel = "Step \(i + 1), \(state)"
    return b
  }

  private typealias Run = Guide.Run

  private func sendRun(works: Bool) {
    guard let item = testing, let run = testRun else { return }
    flash(works ? "Sending…" : "Sending what is still wrong…")
    Task {
      switch await Guide.send(item, run: run, works: works) {
      case .done(let fixed):
        stopTesting()
        flash(fixed ? "Approved. It is done in grndwrk." : "Sent back to grndwrk with your notes.")
      case .changed:
        stopTesting()
        flash("Changed since; try again")
      case .unreachable:
        flash("grndwrk is not reachable. Try again when connected.")
      }
      updateTestPill()
    }
  }
}

/// No on a step: what is wrong, typed or spoken, and a picture of the screen as it was, on by default.
@MainActor
final class StepNoteController: UIViewController, UITextViewDelegate {
  private let step: Int
  private let words: String
  private let picture: UIImage?
  private let field = UITextView()
  private let placeholder = UILabel()
  private let keep = UISwitch()
  private let speaker = Speaker()
  var onDone: (String, Bool) -> Void = { _, _ in }

  init(step: Int, words: String, note: String, picture: UIImage?) {
    self.step = step
    self.words = words
    self.picture = picture
    super.init(nibName: nil, bundle: nil)
    field.text = note
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    title = "Step \(step) does not work"
    navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in
      self?.speaker.stop()
      self?.dismiss(animated: true)
    })
    navigationItem.rightBarButtonItem = UIBarButtonItem(title: "Done", primaryAction: UIAction { [weak self] _ in self?.done() })
    navigationItem.rightBarButtonItem?.style = .done

    let about = UILabel()
    about.text = words
    about.numberOfLines = 3
    about.font = .preferredFont(forTextStyle: .footnote)
    about.textColor = .secondaryLabel

    field.font = .preferredFont(forTextStyle: .body)
    field.backgroundColor = .secondarySystemBackground
    field.layer.cornerRadius = 10
    field.textContainerInset = UIEdgeInsets(top: 10, left: 6, bottom: 10, right: 6)
    field.delegate = self
    field.accessibilityLabel = "What is wrong?"
    field.heightAnchor.constraint(greaterThanOrEqualToConstant: 88).isActive = true
    placeholder.text = "What is wrong?"
    placeholder.font = field.font
    placeholder.textColor = .placeholderText
    placeholder.isHidden = !field.text.isEmpty
    placeholder.translatesAutoresizingMaskIntoConstraints = false
    field.addSubview(placeholder)
    NSLayoutConstraint.activate([
      placeholder.leadingAnchor.constraint(equalTo: field.leadingAnchor, constant: 11),
      placeholder.topAnchor.constraint(equalTo: field.topAnchor, constant: 10),
    ])
    speaker.attach(to: field) { [weak self] in self?.placeholder.isHidden = !(self?.field.text.isEmpty ?? true) }

    let thumb = UIImageView(image: picture)
    thumb.contentMode = .scaleAspectFit
    thumb.layer.cornerRadius = 6
    thumb.clipsToBounds = true
    thumb.backgroundColor = .secondarySystemBackground
    thumb.widthAnchor.constraint(equalToConstant: 40).isActive = true
    thumb.heightAnchor.constraint(equalToConstant: 64).isActive = true
    let keepLabel = UILabel()
    keepLabel.text = "Add a picture of the screen"
    keepLabel.font = .preferredFont(forTextStyle: .body)
    keepLabel.numberOfLines = 0
    keep.isOn = picture != nil
    keep.isEnabled = picture != nil
    keep.accessibilityLabel = "Add a picture of the screen"
    let pictureRow = UIStackView(arrangedSubviews: [thumb, keepLabel, keep])
    pictureRow.spacing = 10
    pictureRow.alignment = .center
    thumb.isHidden = picture == nil

    let stack = UIStackView(arrangedSubviews: [about, field, speaker.tools, speaker.note, pictureRow])
    stack.axis = .vertical
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(stack)
    NSLayoutConstraint.activate([
      stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
      stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
      stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    field.becomeFirstResponder()
  }

  func textViewDidChange(_ textView: UITextView) {
    placeholder.isHidden = !field.text.isEmpty
  }

  private func done() {
    speaker.stop()
    let note = field.text.trimmingCharacters(in: .whitespacesAndNewlines)
    let keepIt = keep.isOn
    dismiss(animated: true)
    onDone(note, keepIt)
  }
}

/// Speak instead of typing, into a text view: the Speak button, the language button and a line saying
/// what happens, with the same words as the comment sheet.
@MainActor
final class Speaker {
  let tools = UIStackView()
  let note = UILabel()
  private let mic = UIButton(type: .system)
  private let language = UIButton(type: .system)
  private let dictation = Dictation()
  private weak var field: UITextView?
  private var changed: () -> Void = {}
  private var spokenAfter = ""

  func attach(to field: UITextView, changed: @escaping () -> Void) {
    self.field = field
    self.changed = changed
    var micConfig = UIButton.Configuration.tinted()
    micConfig.image = UIImage(systemName: "mic.fill")
    micConfig.title = "Speak"
    micConfig.imagePadding = 6
    micConfig.cornerStyle = .capsule
    mic.configuration = micConfig
    mic.addAction(UIAction { [weak self] _ in self?.toggle() }, for: .touchUpInside)
    let languages = Dictation.languages
    var langConfig = UIButton.Configuration.plain()
    langConfig.title = short(Dictation.language)
    language.configuration = langConfig
    language.showsMenuAsPrimaryAction = true
    language.menu = UIMenu(title: "Listen for", children: languages.map { locale in
      UIAction(title: Locale.current.localizedString(forIdentifier: locale.identifier) ?? locale.identifier, state: locale.identifier == Dictation.language.identifier ? .on : .off) { [weak self] _ in
        Dictation.language = locale
        self?.language.configuration?.title = self?.short(locale)
      }
    })
    language.isHidden = languages.count < 2
    tools.addArrangedSubview(mic)
    tools.addArrangedSubview(language)
    tools.addArrangedSubview(UIView())
    tools.spacing = 4
    tools.alignment = .center
    note.font = .preferredFont(forTextStyle: .footnote)
    note.textColor = .secondaryLabel
    note.numberOfLines = 0
    note.isHidden = true
  }

  private func short(_ locale: Locale) -> String { String(locale.identifier.prefix(2)).uppercased() }

  private func say(_ text: String?) {
    note.text = text
    note.isHidden = text == nil
  }

  private func toggle() {
    if dictation.running { return stop() }
    guard Dictation.allowed else {
      return say("To speak comments, add NSMicrophoneUsageDescription and NSSpeechRecognitionUsageDescription to the app's debug Info.plist. The keyboard's own mic works meanwhile.")
    }
    let before = field?.text.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    spokenAfter = before.isEmpty ? "" : before + " "
    set(true)
    let name = Locale.current.localizedString(forIdentifier: Dictation.language.identifier) ?? Dictation.language.identifier
    say("Listening in \(name). Tap Stop when done.")
    Task { [weak self] in
      await self?.dictation.start(heard: { [weak self] text in
        guard let self else { return }
        self.field?.text = self.spokenAfter + text
        self.changed()
      }, ended: { [weak self] reason in
        self?.set(false)
        self?.say(reason)
      }, online: { [weak self] in
        self?.say("Listening online in \(name): offline speech is not on this phone, so what you say goes to Apple's speech service. Tap Stop when done.")
      })
    }
  }

  func stop() {
    guard dictation.running else { return }
    dictation.stop()
    set(false)
    say(nil)
  }

  private func set(_ on: Bool) {
    var config = mic.configuration
    config?.image = UIImage(systemName: on ? "stop.fill" : "mic.fill")
    config?.title = on ? "Stop" : "Speak"
    config?.baseForegroundColor = on ? .systemRed : nil
    config?.baseBackgroundColor = on ? .systemRed : nil
    mic.configuration = config
    if on { field?.resignFirstResponder() }
  }
}
#endif
