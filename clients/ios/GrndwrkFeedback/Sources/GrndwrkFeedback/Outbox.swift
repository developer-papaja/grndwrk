#if canImport(UIKit)
import UIKit

/// Comments on the device: the ones waiting to be sent, one JSON file each in
/// Application Support, sent in the order they were written once grndwrk
/// answers; and the ones sent, kept in sent.json so the person can look back,
/// delete them, and see what became of them in grndwrk.
///
/// Every comment carries a random key. grndwrk keeps it, and only a device
/// that holds the key can ask about the comment or delete it.
@MainActor
enum Outbox {
  /// relayed: left at the team's store or relay, for a grndwrk on the team to fetch; its id in grndwrk comes later, with its status.
  enum Result { case sent(id: String, project: String?), relayed, rejected(Int), blockedByATS, unreachable, needsCode }

  /// Taken: by grndwrk, or by the relay for it.
  static func taken(_ r: Result) -> Bool {
    switch r {
    case .sent, .relayed: return true
    default: return false
    }
  }

  /// A comment as the list shows it.
  struct Item {
    var file: URL?
    /// The node id in grndwrk, for sent comments.
    var node: String?
    var text: String
    var detail: String
    var written: Date?
    /// incoming, proposed or fixed, as grndwrk last said.
    var state: String?
    /// What Claude wrote about the fix it proposed or made.
    var fix: String?
    /// The screen it was made on, as the app named it.
    var screen: String?
    /// How to test the fix, as Claude wrote it after "To test:".
    var test: String?
    /// The same, one step each, from a grndwrk that sends them.
    var steps: [String] = []
    /// How far the agent checked each step itself, in step order: nil where it did not.
    var checks: [Check?] = []
    /// One line on it from grndwrk: "1 tested automatically, 1 left for you."
    var checkSummary: String?
    /// Which round of fixing this is, as grndwrk said: a result for another round settles nothing.
    var round: String?
    /// Where each step happens, in step order: nil where the step does not say.
    var places: [Guide.Place?] = []
    /// From grndwrk's list of everything ready to test (near the Mac): a thought, or a comment made in an app.
    var fromMap = false
    /// thought or comment, for one from the map.
    var kind: String?
    /// The names the app may know the thought's screen by, to go there for step 1.
    var screens: [String] = []
    /// A comment this phone sent: it holds its key, so Show on my Mac and the result over the relay work.
    var own = true
  }

  /// A check the agent made: `automated` (a test ran and passed), `agent` (it tried it) or `outdated` (the step no longer fits).
  struct Check {
    var kind: String
    var note: String
    var symbol: String { kind == "automated" ? "flask" : kind == "agent" ? "sparkles" : "clock" }
    var color: UIColor { kind == "automated" ? .systemGreen : kind == "agent" ? .systemTeal : .systemYellow }
    var words: String {
      let what = kind == "automated" ? "Tested automatically" : kind == "agent" ? "Checked by your agent" : "Looks out of date"
      return note.isEmpty ? what : "\(what): \(note)"
    }
  }

  static let changed = Notification.Name("GrndwrkFeedback.outbox")
  /// Claude proposed fixes for comments sent from here, since the last look. userInfo["count"]: how many to test now.
  static let newFixes = Notification.Name("GrndwrkFeedback.newFixes")
  private static var flushing = false
  private static var base: URL {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("GrndwrkFeedback", isDirectory: true)
  }
  private static var dir: URL { base.appendingPathComponent("outbox", isDirectory: true) }
  private static var files: [URL] {
    let list = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? []
    return list.filter { $0.pathExtension == "json" }.sorted { $0.lastPathComponent < $1.lastPathComponent }
  }
  static var count: Int { files.count }

  /// A new comment, ready to send.
  static func comment(text: String, found: Inspector.Found, screen: Inspector.Screen, image: Data?, place: Place? = nil, onMac: Bool = false) -> Data? {
    var element: [String: String] = ["role": found.role]
    if let v = found.label { element["label"] = v }
    if let v = found.identifier { element["id"] = v }
    if let v = screen.component { element["component"] = v }
    var body: [String: Any] = [
      "text": text, "platform": "iOS", "screen": screen.name, "element": element,
      "written": ISO8601DateFormatter().string(from: Date()), "key": UUID().uuidString,
    ]
    if onMac { body["on_mac"] = true }
    // Where on the screen, to show it there again (n_ycyesy). Kept with the comment on the phone too.
    if let place, !place.json.isEmpty { body["place"] = place.json }
    if let image { body["image"] = "data:image/png;base64," + image.base64EncodedString() }
    return try? JSONSerialization.data(withJSONObject: body)
  }

  static func save(_ data: Data) {
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let name = String(format: "%.0f", Date().timeIntervalSince1970 * 1000) + "-" + UUID().uuidString.prefix(6) + ".json"
    try? data.write(to: dir.appendingPathComponent(name))
    NotificationCenter.default.post(name: changed, object: nil)
  }

  static func post(_ data: Data, to path: String = "api/feedback") async -> Result {
    // No grndwrk on this Wi-Fi, and the phone joined the team's relay: it goes there.
    // Or grndwrk is here but this phone is not paired with it: never held back for that.
    if Connection.sendsToTeam { return await viaTeam(data, path) }
    guard let server = await Locator.url() else {
      Connection.reached(false, why: Locator.problem)
      return Relay.joined != nil || Store.joined != nil ? await viaTeam(data, path) : .unreachable
    }
    // Only to the grndwrk that proved it holds this phone's key: anything on the Wi-Fi can answer
    // as grndwrk. Not paired yet: through the team when this phone joined it, else it waits.
    guard Connection.mayPost(server) else {
      return Relay.joined != nil || Store.joined != nil ? await viaTeam(data, path) : .needsCode
    }
    var request = URLRequest(url: server.appendingPathComponent(path))
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = data
    request.timeoutInterval = 10
    Pairing.sign(&request)
    do {
      let (body, response) = try await URLSession.shared.data(for: request)
      let status = (response as? HTTPURLResponse)?.statusCode ?? 0
      let answer = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any]
      // Without the pairing code nothing is lost: it waits until the code is entered.
      if status == 401 {
        Connection.codeRefused()
        return .needsCode
      }
      // Too many at once: keep it and try again later.
      if status == 429 { return .unreachable }
      if status == 200 || status == 201 {
        Connection.reached(true, project: answer?["project"] as? String)
        return .sent(id: answer?["id"] as? String ?? "", project: answer?["project"] as? String)
      }
      // An old grndwrk without comments, or a server error: keep it for later.
      if status == 404 || status >= 500 {
        gwLog.error("Sending to \(server.absoluteString, privacy: .public) got \(status)")
        Locator.forget()
        Connection.reached(false, why: "grndwrk at \(server.host ?? "") answered \(status) to a comment.")
        return .unreachable
      }
      return .rejected(status)
    } catch let error as URLError where error.code == .appTransportSecurityRequiresSecureConnection {
      return .blockedByATS
    } catch {
      // grndwrk may have moved, or stopped: look for it again next time.
      gwLog.error("Sending to \(server.absoluteString, privacy: .public) failed: \(Connection.words(error), privacy: .public)")
      Locator.forget()
      Connection.reached(false, why: "Sending to \(server.host ?? "") failed: \(Connection.words(error)).")
      return .unreachable
    }
  }

  /// Whether a grndwrk on this Mac or the Wi-Fi takes requests now: connected, to the address that proved the key.
  static var isNear: Bool {
    guard case .connected = Connection.state, let server = Locator.current else { return false }
    return Connection.mayPost(server)
  }

  /// A request only a grndwrk near the phone answers (`api/feedback/tests`, `api/feedback/tested-steps`,
  /// the meeting paths): never through the relay or a store. Nil when none answers; else the status and the answer.
  static func near(_ path: String, _ body: [String: Any], timeout: TimeInterval = 10) async -> (status: Int, answer: [String: Any]?)? {
    guard isNear, let server = Locator.current, let data = try? JSONSerialization.data(withJSONObject: body) else { return nil }
    var request = URLRequest(url: server.appendingPathComponent(path))
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = data
    request.timeoutInterval = timeout
    Pairing.sign(&request)
    guard let (out, response) = try? await URLSession.shared.data(for: request) else { return nil }
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    if status == 401 { Connection.codeRefused() }
    return (status, (try? JSONSerialization.jsonObject(with: out)) as? [String: Any])
  }

  /// To the team's store when this phone joined one, else through the relay.
  private static func viaTeam(_ data: Data, _ path: String) async -> Result {
    let sent = Store.joined != nil ? await Store.send(path: path, body: data) : await Relay.send(path: path, body: data)
    switch sent {
    case .left: return .relayed
    case .notLetIn, .unreachable: return .unreachable
    case .refused: return .rejected(400)
    }
  }

  // MARK: Sent

  private static var sentFile: URL { base.appendingPathComponent("sent.json") }
  private static var deletesFile: URL { base.appendingPathComponent("deletes.json") }

  private static func read(_ file: URL) -> [[String: Any]] {
    ((try? Data(contentsOf: file)).flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [[String: Any]]) ?? []
  }

  private static func write(_ list: [[String: Any]], to file: URL) {
    try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
    if let out = try? JSONSerialization.data(withJSONObject: list) { try? out.write(to: file) }
    NotificationCenter.default.post(name: changed, object: nil)
  }

  /// Keep a sent comment, without its picture. The last 200.
  private static var pictures: URL { base.appendingPathComponent("pictures", isDirectory: true) }

  /// A card id as grndwrk makes them (n_ and four to twelve letters or digits). Ids come back
  /// from the store or the relay, where a teammate's write could put anything; only such an id
  /// is ever used as a file name, so a picture never goes outside its folder.
  static func isNodeId(_ s: String) -> Bool {
    s.range(of: "^n_[a-z0-9]{4,12}$", options: .regularExpression) != nil
  }

  /// The picture taken with a sent comment, to show when testing its fix.
  static func picture(node: String) -> UIImage? {
    guard isNodeId(node) else { return nil }
    return UIImage(contentsOfFile: pictures.appendingPathComponent("\(node).png").path)
  }

  /// The picture of a waiting comment, from the comment itself.
  static func picture(file: URL) -> UIImage? {
    guard let data = try? Data(contentsOf: file), let c = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
      let image = c["image"] as? String, let comma = image.firstIndex(of: ","), let bytes = Data(base64Encoded: String(image[image.index(after: comma)...])) else { return nil }
    return UIImage(data: bytes)
  }

  /// Through the relay the id in grndwrk is not known yet: the comment is kept by its key until its status names it.
  static func remember(_ data: Data, id: String, project: String?, relayed: Bool = false) {
    guard var entry = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return }
    // The picture stays on the phone, beside the list, to show when testing a fix.
    let id = isNodeId(id) ? id : ""
    let name = id.isEmpty ? (entry["key"] as? String).flatMap { $0.range(of: "^[A-Za-z0-9-]{16,64}$", options: .regularExpression) != nil ? "key-\($0)" : nil } : id
    if let image = entry["image"] as? String, let comma = image.firstIndex(of: ","), let bytes = Data(base64Encoded: String(image[image.index(after: comma)...])), let name {
      try? FileManager.default.createDirectory(at: pictures, withIntermediateDirectories: true)
      try? bytes.write(to: pictures.appendingPathComponent("\(name).png"))
    }
    entry["image"] = nil
    entry["node"] = id.isEmpty ? nil : id
    if relayed { entry["relay"] = true }
    entry["project"] = relayed ? nil : project ?? Connection.project
    entry["sent"] = ISO8601DateFormatter().string(from: Date())
    let kept = Array((read(sentFile) + [entry]).suffix(200))
    write(kept, to: sentFile)
    // Pictures of comments that fell off the list go too.
    let ids = Set(kept.compactMap { $0["node"] as? String } + kept.compactMap { ($0["key"] as? String).map { "key-\($0)" } })
    for file in (try? FileManager.default.contentsOfDirectory(at: pictures, includingPropertiesForKeys: nil)) ?? [] where !ids.contains(file.deletingPathExtension().lastPathComponent) {
      try? FileManager.default.removeItem(at: file)
    }
  }

  static var waiting: [Item] {
    files.compactMap { file in
      (try? Data(contentsOf: file)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }.map { item(from: $0, file: file) }
    }
  }

  static var sent: [Item] { read(sentFile).reversed().map { item(from: $0, file: nil) } }

  /// This phone's own comments to show in place (n_ycyesy): the sent ones with their id, and the ones still waiting here.
  static var placed: [PlacedComment] {
    read(sentFile).reversed().compactMap { PlacedComment(own: $0) } + files.compactMap { file in
      (try? Data(contentsOf: file)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }.flatMap { PlacedComment(own: $0, file: file) }
    }
  }

  private static func item(from c: [String: Any], file: URL?) -> Item {
    let element = c["element"] as? [String: Any]
    let on = [element?["role"] as? String, (element?["label"] as? String).map { "\u{201C}\($0.prefix(40))\u{201D}" }].compactMap { $0 }.joined(separator: " ")
    var parts = [c["screen"] as? String, on.isEmpty ? nil : on].compactMap { $0 }
    if let status = c["status"] as? String, status != "open" { parts.append(status) }
    let node = c["node"] as? String
    if let node, !node.isEmpty { parts.append(node) }
    let written = (c["written"] as? String).flatMap { ISO8601DateFormatter().date(from: $0) }
    // What it is called in grndwrk now, when the person edited it there.
    var text = c["title"] as? String ?? c["text"] as? String ?? ""
    if text.isEmpty, c["on_mac"] as? Bool == true { text = "Written on the Mac" }
    if node == nil, c["relay"] as? Bool == true, file == nil { parts.append("at the relay") }
    return Item(file: file, node: node, text: text, detail: parts.joined(separator: " · "), written: written, state: c["state"] as? String, fix: c["fix"] as? String, screen: c["screen"] as? String, test: c["test"] as? String, steps: (c["steps"] as? [String]) ?? [],
      checks: ((c["checks"] as? [Any]) ?? []).map { x in
        guard let o = x as? [String: Any], let kind = o["kind"] as? String, ["automated", "agent", "outdated"].contains(kind) else { return nil }
        return Check(kind: kind, note: String((o["note"] as? String ?? "").prefix(200)))
      },
      checkSummary: (c["check_summary"] as? String).map { String($0.prefix(200)) },
      round: (c["round"] as? String).flatMap { Guide.isRound($0) ? $0 : nil },
      places: Guide.places(c["places"]))
  }

  /// The screen the app shows, as the map has it: what it is for and who it is
  /// for (each persona's summary and jobs), in lines for the long-press menu.
  /// Only from grndwrk on this Mac or the Wi-Fi, never through the relay.
  static func screenAbout(_ screen: Inspector.Screen) async -> ScreenAbout? {
    // Away from the Mac: the screens the last status from the team's relay or store held.
    guard case .connected = Connection.state, let server = await Locator.url(), Connection.mayPost(server) else {
      return TeamScreens.find(screen).map { ScreenAbout($0, name: screen.name) }
    }
    var ask: [String: String] = ["screen": screen.name]
    if let component = screen.component { ask["component"] = component }
    guard let data = try? JSONSerialization.data(withJSONObject: ask) else { return nil }
    var request = URLRequest(url: server.appendingPathComponent("api/feedback/screen"))
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = data
    request.timeoutInterval = 5
    Pairing.sign(&request)
    guard let (body, response) = try? await URLSession.shared.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200,
      let found = ((try? JSONSerialization.jsonObject(with: body)) as? [String: Any])?["screen"] as? [String: Any] else { return nil }
    return ScreenAbout(found, name: screen.name)
  }

  /// A screen as the map has it (`/api/feedback/screen`'s answer, or one from the team's status), in lines.
  static func aboutLines(_ found: [String: Any], name: String) -> String {
    var lines = ["This screen: \(found["title"] as? String ?? name)"]
    if let purpose = found["purpose"] as? String, !purpose.isEmpty { lines.append(purpose) }
    for p in found["personas"] as? [[String: Any]] ?? [] {
      lines.append("")
      lines.append("For \(p["name"] as? String ?? "")")
      if let summary = p["summary"] as? String, !summary.isEmpty { lines.append(summary) }
      for job in p["jobs"] as? [String] ?? [] { lines.append("\u{2022} \(job)") }
    }
    return lines.joined(separator: "\n")
  }

  /// Ask grndwrk what became of the sent comments: their title and status
  /// now. Comments deleted there are dropped here too. Only comments sent to
  /// the project that answers are asked about.
  static func sync() async {
    await syncRelay()
    guard let project = Connection.project else { return }
    let list = read(sentFile)
    let ask = list.compactMap { c -> [String: String]? in
      guard let id = c["node"] as? String, let key = c["key"] as? String, !id.isEmpty, (c["project"] as? String ?? project) == project else { return nil }
      return ["id": id, "key": key]
    }
    guard !ask.isEmpty, let data = try? JSONSerialization.data(withJSONObject: ["comments": ask]),
      let server = await Locator.url(), Connection.mayPost(server) else { return }
    var request = URLRequest(url: server.appendingPathComponent("api/feedback/status"))
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = data
    request.timeoutInterval = 10
    Pairing.sign(&request)
    guard let (body, response) = try? await URLSession.shared.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200,
      let answer = ((try? JSONSerialization.jsonObject(with: body)) as? [String: Any])?["comments"] as? [[String: Any]] else { return }
    let now = Dictionary(answer.compactMap { a in (a["id"] as? String).map { ($0, a) } }, uniquingKeysWith: { a, _ in a })
    let before = Set(read(sentFile).filter { $0["state"] as? String == "ready" }.compactMap { $0["node"] as? String })
    // Read again: something may have changed while asking.
    var next: [[String: Any]] = []
    for var c in read(sentFile) {
      guard let id = c["node"] as? String, let a = now[id] else {
        next.append(c)
        continue
      }
      if a["gone"] as? Bool == true { continue }
      c["title"] = a["title"]
      c["status"] = a["status"]
      c["state"] = a["state"]
      c["fix"] = a["fix"]
      c["test"] = a["test"]
      c["steps"] = a["steps"]
      c["checks"] = a["checks"]
      c["check_summary"] = a["check_summary"]
      c["round"] = a["round"]
      c["places"] = a["places"]
      next.append(c)
    }
    write(next, to: sentFile)
    tellNewFixes(next, before: before)
    await Guide.refresh()
  }

  private static func tellNewFixes(_ next: [[String: Any]], before: Set<String>) {
    let ready = next.filter { $0["state"] as? String == "ready" }.compactMap { $0["node"] as? String }
    if !Set(ready).subtracting(before).isEmpty {
      NotificationCenter.default.post(name: newFixes, object: nil, userInfo: ["count": ready.count])
    }
  }

  /// The status of comments sent through the team's store or relay, by their key: their id in grndwrk once a grndwrk on the team took them, and what became of them.
  private static func syncRelay() async {
    // Asked even with nothing sent this way: the status also holds the map's screens, for the long-press menu away from the Mac.
    guard Relay.joined != nil || Store.joined != nil else { return }
    let fromStore = Store.joined != nil ? await Store.statuses() : nil
    let fromRelay = Relay.joined != nil ? await Relay.statuses() : nil
    guard fromStore != nil || fromRelay != nil else { return }
    let list = (fromStore ?? []) + (fromRelay ?? [])
    let now = Dictionary(list.compactMap { a in (a["key"] as? String).map { ($0, a) } }, uniquingKeysWith: { a, _ in a })
    let before = Set(read(sentFile).filter { $0["state"] as? String == "ready" }.compactMap { $0["node"] as? String })
    var next: [[String: Any]] = []
    for var c in read(sentFile) {
      guard c["relay"] as? Bool == true, let key = c["key"] as? String, let a = now[key], let id = a["id"] as? String, isNodeId(id) else {
        next.append(c)
        continue
      }
      if c["node"] == nil {
        // Its picture was kept by its key until now.
        let from = pictures.appendingPathComponent("key-\(key).png")
        try? FileManager.default.moveItem(at: from, to: pictures.appendingPathComponent("\(id).png"))
      }
      c["node"] = id
      for field in ["title", "status", "state", "fix", "test", "steps", "checks", "check_summary", "round", "places"] { c[field] = a[field] }
      next.append(c)
    }
    write(next, to: sentFile)
    tellNewFixes(next, before: before)
  }

  /// Sent comments whose fix is built: the ones to test in the app. A fix only proposed is not tested.
  static var toTest: [Item] { sent.filter { $0.state == "ready" } }

  /// The person tested a fix here: it works (fixed), or not yet (back to
  /// grndwrk with a note). With onMac, a reject opens the comment in the map
  /// on the Mac, to write there what is still wrong. Needs grndwrk to answer;
  /// true when it did.
  static func tested(node: String, works: Bool, note: String = "", onMac: Bool = false) async -> Bool {
    guard let entry = read(sentFile).first(where: { $0["node"] as? String == node }), let key = entry["key"] as? String else { return false }
    // Which round of fixing was tested, as grndwrk last said: a result for an earlier fix never settles a newer one.
    var comment: [String: Any] = ["id": node, "key": key]
    if let round = entry["round"] as? String { comment["round"] = round }
    var body: [String: Any] = ["comments": [comment], "works": works]
    if !note.isEmpty { body["note"] = note }
    if onMac && !works { body["on_mac"] = true }
    guard let data = try? JSONSerialization.data(withJSONObject: body), taken(await post(data, to: "api/feedback/tested")) else { return false }
    await sync()
    NotificationCenter.default.post(name: changed, object: nil)
    return true
  }

  /// Open the comment in grndwrk on the Mac: in the map when it is open, else in a new tab. True when grndwrk took it.
  static func showOnMac(node: String) async -> Bool {
    guard let entry = read(sentFile).first(where: { $0["node"] as? String == node }), let key = entry["key"] as? String,
      let data = try? JSONSerialization.data(withJSONObject: ["comments": [["id": node, "key": key]]]) else { return false }
    return taken(await post(data, to: "api/feedback/show"))
  }

  enum Deleted { case everywhere, later, onlyHere }

  /// Delete a sent comment here and in grndwrk. When grndwrk is not
  /// reachable, it is deleted there once it is.
  static func deleteSent(node: String) async -> Deleted {
    let list = read(sentFile)
    guard let entry = list.first(where: { $0["node"] as? String == node }) else { return .onlyHere }
    write(list.filter { $0["node"] as? String != node }, to: sentFile)
    if isNodeId(node) { try? FileManager.default.removeItem(at: pictures.appendingPathComponent("\(node).png")) }
    // Sent before comments had keys: grndwrk would not know it is ours.
    guard let key = entry["key"] as? String else { return .onlyHere }
    var deletes = read(deletesFile)
    deletes.append(["id": node, "key": key, "project": entry["project"] as? String ?? "", "relay": entry["relay"] as? Bool == true])
    write(deletes, to: deletesFile)
    return await flushDeletes() ? .everywhere : .later
  }

  /// Send the deletes that wait. True when none are left.
  @discardableResult
  private static func flushDeletes() async -> Bool {
    let deletes = read(deletesFile)
    guard !deletes.isEmpty else { return true }
    let project = Connection.project
    // To the grndwrk on the Wi-Fi, its own; without one, the ones sent through the relay go there.
    let mine = deletes.filter { d in
      if let project { return (d["project"] as? String ?? "").isEmpty || d["project"] as? String == project }
      return d["relay"] as? Bool == true && (Relay.joined != nil || Store.joined != nil)
    }
    let ask = mine.map { ["id": $0["id"] as? String ?? "", "key": $0["key"] as? String ?? ""] }
    guard !mine.isEmpty, let data = try? JSONSerialization.data(withJSONObject: ["comments": ask]) else { return false }
    guard taken(await post(data, to: "api/feedback/remove")) else { return false }
    let done = Set(mine.compactMap { $0["id"] as? String })
    let left = read(deletesFile).filter { !done.contains($0["id"] as? String ?? "") }
    write(left, to: deletesFile)
    return left.isEmpty
  }

  // MARK: Waiting

  /// Every waiting comment in one file: { "grndwrk": "feedback", "comments": [...] }.
  static func export() -> (URL, [URL])? {
    let list = files
    let comments = list.compactMap { (try? Data(contentsOf: $0)).flatMap { try? JSONSerialization.jsonObject(with: $0) } }
    guard !comments.isEmpty, let data = try? JSONSerialization.data(withJSONObject: ["grndwrk": "feedback", "comments": comments]) else { return nil }
    let stamp = ISO8601DateFormatter().string(from: Date()).prefix(16).replacingOccurrences(of: ":", with: "")
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("grndwrk-feedback-\(stamp).json")
    guard (try? data.write(to: url)) != nil else { return nil }
    return (url, list)
  }

  static func remove(_ list: [URL]) {
    for file in list { try? FileManager.default.removeItem(at: file) }
    NotificationCenter.default.post(name: changed, object: nil)
  }

  /// Send what waits, oldest first. Stops at the first one that cannot go yet.
  static func flush() async {
    guard !flushing else { return }
    flushing = true
    defer { flushing = false }
    var sent = 0
    for file in files {
      guard let data = try? Data(contentsOf: file) else { continue }
      switch await post(data) {
      case .sent(let id, let project):
        remember(data, id: id, project: project)
        try? FileManager.default.removeItem(at: file)
        sent += 1
      case .relayed:
        remember(data, id: "", project: nil, relayed: true)
        try? FileManager.default.removeItem(at: file)
        sent += 1
      case .rejected:
        // Sent, or refused for good: either way it should not be tried again.
        try? FileManager.default.removeItem(at: file)
        sent += 1
      case .unreachable, .blockedByATS, .needsCode:
        return
      }
    }
    await flushDeletes()
    if sent > 0 {
      NotificationCenter.default.post(name: changed, object: nil)
      GrndwrkFeedback.didFlush(sent)
    }
  }
}

/// The map's screens as the last status from the team's relay or store held them (`screens: [{ match, screen }]`),
/// for the long-press menu's "this screen" part when the phone is away from the Mac. Kept on the device.
@MainActor
enum TeamScreens {
  private static var file: URL {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("GrndwrkFeedback/screens.json")
  }

  static func keep(_ list: [[String: Any]]) {
    // Only what the menu shows: names to match and the screen as /api/feedback/screen returns it. At most 500.
    let clean: [[String: Any]] = list.prefix(500).compactMap { e in
      guard let match = e["match"] as? [String], let screen = e["screen"] as? [String: Any] else { return nil }
      return ["match": match.prefix(40).map { String($0.prefix(120)).lowercased() }, "screen": screen]
    }
    try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    if let data = try? JSONSerialization.data(withJSONObject: clean) { try? data.write(to: file) }
  }

  static var kept: [[String: Any]] {
    ((try? Data(contentsOf: file)).flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [[String: Any]]) ?? []
  }

  static func find(_ screen: Inspector.Screen) -> [String: Any]? {
    find(names: [screen.name, screen.component].compactMap { $0 }, in: kept)
  }

  /// The first entry whose `match` holds the app's name for the screen or its view's name, lowercased,
  /// each also without a trailing View, Screen, Controller, Page or ViewController.
  nonisolated static func find(names: [String], in list: [[String: Any]]) -> [String: Any]? {
    let wanted = Set(names.flatMap(variants))
    return list.first { e in ((e["match"] as? [String]) ?? []).contains { wanted.contains($0.lowercased()) } }?["screen"] as? [String: Any]
  }

  nonisolated static func variants(_ name: String) -> [String] {
    let low = name.trimmingCharacters(in: .whitespaces).lowercased()
    guard !low.isEmpty else { return [] }
    var out = [low]
    for suffix in ["viewcontroller", "controller", "view", "screen", "page"] where low.hasSuffix(suffix) && low.count > suffix.count {
      out.append(String(low.dropLast(suffix.count)).trimmingCharacters(in: .whitespaces))
    }
    return out
  }
}
#endif
