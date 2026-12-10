#if canImport(UIKit)
import CoreGraphics
import CryptoKit
import Foundation

/// Where on the screen a comment was made (n_ycyesy), so "Comments here" can show it there again, and say
/// so when the screen changed since. The same fields and rules as grndwrk's src/shared/place.ts, the web
/// button and Android's Place.kt:
///
/// - `box`: the element's box in window points (for a framed area, its anchor element's box)
/// - `view`: the window's size then
/// - `area`: a framed area relative to the anchor's box, as fractions `[x, y, w, h]`
/// - `look`: the screen's look, up to 40 short hashes of its texts and identifiers, never the words
struct Place: Equatable {
  var box: CGRect?
  var view: CGSize?
  var area: CGRect?
  var look: [String] = []

  // MARK: The look

  /// One text or identifier as the look keeps it: lowercase, spaces joined, digits as `#`.
  static func lookText(_ s: String) -> String {
    s.lowercased()
      .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
      .trimmingCharacters(in: .whitespaces)
      .replacingOccurrences(of: "[0-9]+", with: "#", options: .regularExpression)
  }

  /// The first 8 hex characters of SHA-256 of `lookText(s)` in UTF-8.
  static func hash(_ s: String) -> String {
    SHA256.hash(data: Data(lookText(s).utf8)).prefix(4).map { String(format: "%02x", $0) }.joined()
  }

  /// The screen's texts and identifiers in reading order: the first 40 distinct hashes.
  static func look(_ items: [String]) -> [String] {
    var seen = Set<String>(), out: [String] = []
    for s in items where !lookText(s).isEmpty {
      let h = hash(s)
      if seen.insert(h).inserted { out.append(h) }
      if out.count == 40 { break }
    }
    return out
  }

  /// How much two looks share: what both hold over what either holds.
  static func shared(_ a: [String], _ b: [String]) -> Double {
    let x = Set(a), y = Set(b)
    let all = x.union(y)
    return all.isEmpty ? 1 : Double(x.intersection(y).count) / Double(all.count)
  }

  // MARK: To and from JSON

  /// As it goes in a comment's body.
  var json: [String: Any] {
    var o: [String: Any] = [:]
    let r = { (v: CGFloat) in (Double(v) * 10).rounded() / 10 }
    if let box { o["box"] = [r(box.minX), r(box.minY), r(box.width), r(box.height)] }
    if let view { o["view"] = [r(view.width), r(view.height)] }
    if let area { o["area"] = [area.minX, area.minY, area.width, area.height].map { (Double($0) * 1000).rounded() / 1000 } }
    if !look.isEmpty { o["look"] = look }
    return o
  }

  /// What grndwrk or the phone's own list holds as `place`, checked: numbers only, hex only. Nil when nothing is left.
  static func parse(_ raw: Any?) -> Place? {
    guard let o = raw as? [String: Any] else { return nil }
    func nums(_ v: Any?, _ n: Int, _ max: Double) -> [CGFloat]? {
      guard let a = v as? [Any], a.count == n else { return nil }
      let out = a.compactMap { ($0 as? NSNumber).map(\.doubleValue) }.filter { $0.isFinite && abs($0) <= max }
      return out.count == n ? out.map { CGFloat($0) } : nil
    }
    var p = Place()
    if let b = nums(o["box"], 4, 1_000_000), b[2] >= 0, b[3] >= 0 { p.box = CGRect(x: b[0], y: b[1], width: b[2], height: b[3]) }
    if let v = nums(o["view"], 2, 100_000), v[0] > 0, v[1] > 0 { p.view = CGSize(width: v[0], height: v[1]) }
    if let a = nums(o["area"], 4, 100) { p.area = CGRect(x: a[0], y: a[1], width: a[2], height: a[3]) }
    let hashes = (o["look"] as? [Any])?.compactMap { $0 as? String } ?? (o["look"] as? String)?.split(separator: " ").map(String.init) ?? []
    var seen = Set<String>()
    p.look = hashes.filter { $0.range(of: "^[0-9a-f]{8}$", options: .regularExpression) != nil && seen.insert($0).inserted }.prefix(40).map { $0 }
    return p.box == nil && p.view == nil && p.area == nil && p.look.isEmpty ? nil : p
  }

  /// The area relative to its anchor's box, as fractions.
  static func fractions(of area: CGRect, in anchor: CGRect) -> CGRect? {
    guard anchor.width > 0, anchor.height > 0 else { return nil }
    return CGRect(x: (area.minX - anchor.minX) / anchor.width, y: (area.minY - anchor.minY) / anchor.height, width: area.width / anchor.width, height: area.height / anchor.height)
  }

  /// The area drawn again on the anchor's box as it is now.
  static func draw(_ area: CGRect, on anchor: CGRect) -> CGRect {
    CGRect(x: anchor.minX + area.minX * anchor.width, y: anchor.minY + area.minY * anchor.height, width: area.width * anchor.width, height: area.height * anchor.height)
  }

  // MARK: Has it changed since?

  /// An element on the screen now: what VoiceOver reads, or anything with an accessibility identifier.
  struct Seen: Equatable {
    var frame: CGRect
    var label: String?
    var id: String?
    var role: String
  }

  /// What the comment says about its element.
  struct Mark: Equatable {
    var label = ""
    var id: String?
    var role: String?
    /// A framed area or a box picked around several elements: found by its anchor.
    var area = false
    /// Made on Android: found by its identifier or its words only.
    var otherPlatform = false
    var place: Place?
  }

  enum Outcome: Equatable {
    case matches(CGRect)
    case moved(CGRect)
    case changed(CGRect, was: String, now: String)
    /// Not found, and the screen still looks as it did: further down, in a dialog or a tab, or gone.
    case notInView
    /// Not found, and the screen shares less than half of its look.
    case screenChanged
    /// Not found, made before grndwrk kept the place: shown with its picture only.
    case noPlace

    /// Where to pin it, when it is pinned.
    var frame: CGRect? {
      switch self {
      case .matches(let f), .moved(let f), .changed(let f, _, _): return f
      default: return nil
      }
    }
    var pinned: Bool { frame != nil }
    /// Moved or changed: the pin's dashed ring.
    var differs: Bool {
      switch self {
      case .moved, .changed: return true
      default: return false
      }
    }
  }

  private static func distance(_ a: CGPoint, _ b: CGPoint) -> CGFloat { hypot(a.x - b.x, a.y - b.y) }

  /// The rules, first that holds wins (the same on the web and Android):
  /// 1. Find it: by its identifier; else by its words (and role) when exactly one element has them, or when
  ///    several do, the look matches and exactly one is within 24 points of where it was. Never a guess.
  /// 2. Found by its identifier but its words or role differ: changed.
  /// 3. Its size differs by more than a quarter, or on a window about as wide its corner moved more than 24: moved.
  /// 4. Found: it matches.
  /// 5. Not found, the look still alike (half or more shared, or no look kept): not in view.
  /// 6. Not found, less than half shared: the screen changed.
  static func classify(_ mark: Mark, elements: [Seen], look: [String], view: CGSize) -> Outcome {
    let place = mark.place
    let lookAlike = (place?.look.isEmpty ?? true) || look.isEmpty || shared(place!.look, look) >= 0.5
    var found: Seen?
    var strong = false
    if let id = mark.id, !id.isEmpty {
      let hits = elements.filter { $0.id == id }
      if hits.count == 1 { found = hits[0] } else if hits.count > 1 {
        found = place?.box.flatMap { box in hits.min { distance($0.frame.origin, box.origin) < distance($1.frame.origin, box.origin) } } ?? hits[0]
      }
      strong = found != nil
    } else {
      // A framed area's anchor is the first element inside it: the first of its words.
      let words = lookText(mark.area ? (mark.label.components(separatedBy: " \u{00B7} ").first ?? "") : mark.label)
      if !words.isEmpty {
        let anyRole = mark.area || mark.otherPlatform || (mark.role ?? "").isEmpty
        let hits = elements.filter { lookText($0.label ?? "") == words && (anyRole || $0.role.lowercased() == mark.role!.lowercased()) }
        if hits.count == 1 {
          found = hits[0]
        } else if hits.count > 1, lookAlike, let box = place?.box {
          let near = hits.filter { distance($0.frame.origin, box.origin) <= 24 }
          if near.count == 1 { found = near[0] }
        }
      }
    }
    guard let el = found else {
      guard let place else { return .noPlace }
      return place.look.isEmpty || lookAlike ? .notInView : .screenChanged
    }
    let frame = mark.area ? place?.area.map { draw($0, on: el.frame) } ?? el.frame : el.frame
    if strong, !mark.area {
      let was = mark.label, now = el.label ?? ""
      if !was.isEmpty, lookText(was) != lookText(now) { return .changed(frame, was: was, now: now) }
      if !mark.otherPlatform, let role = mark.role, !role.isEmpty, role.lowercased() != el.role.lowercased() { return .changed(frame, was: was, now: now) }
    }
    if let box = place?.box {
      let f = el.frame
      let resized = abs(f.width - box.width) > box.width / 4 || abs(f.height - box.height) > box.height / 4
      let sameWidth = place?.view.map { abs(view.width - $0.width) <= $0.width * 0.1 } ?? false
      if resized || (sameWidth && distance(f.origin, box.origin) > 24) { return .moved(frame) }
    }
    return .matches(frame)
  }

  // MARK: Which screen

  /// Whether a comment made on a screen by these names is on the screen in view, by its name or view,
  /// each also without a trailing View, Screen, Controller, Page or ViewController.
  static func sameScreen(_ names: [String], _ shown: [String]) -> Bool {
    let now = Set(shown.flatMap(TeamScreens.variants))
    return names.flatMap(TeamScreens.variants).contains { now.contains($0) }
  }
}

/// A comment to show in place: one of this phone's own, or one grndwrk near the phone lists (`/api/feedback/places`).
struct PlacedComment: Equatable {
  var id: String
  var title: String
  var text: String
  /// incoming, proposed, ready or fixed.
  var state: String
  var written: Date?
  var label = ""
  var elementId: String?
  var role: String?
  var place: Place?
  var fix: String?
  var test: String?
  var steps: [String] = []
  var round: String?
  /// Whether grndwrk holds a picture of it (others' comments), fetched when shown.
  var picture = false
  var suspicious = false
  /// The names the app may know its screen by: the app's own first.
  var screens: [String] = []
  /// ios or android.
  var platform = "ios"
  /// This phone sent it: it holds its key and its picture.
  var own = false
  /// A comment still waiting on the phone: its file, for its picture.
  var file: URL?

  var mark: Place.Mark {
    Place.Mark(label: label, id: elementId, role: role, area: role == "area", otherPlatform: platform != "ios", place: place)
  }

  static func date(_ s: String?) -> Date? {
    guard let s else { return nil }
    if let d = ISO8601DateFormatter().date(from: s) { return d }
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = TimeZone(identifier: "UTC")
    f.dateFormat = "yyyy-MM-dd"
    return f.date(from: String(s.prefix(10)))
  }

  /// One of `/api/feedback/places`' comments. Words are capped; an id or state grndwrk does not make is dropped.
  init?(server c: [String: Any]) {
    guard let id = c["id"] as? String, id.range(of: "^n_[a-z0-9]{4,12}$", options: .regularExpression) != nil else { return nil }
    let cap = { (k: String, n: Int) in (c[k] as? String).map { String($0.prefix(n)) } }
    self.id = id
    title = cap("title", 300) ?? id
    text = cap("text", 2000) ?? title
    let s = c["state"] as? String ?? "incoming"
    state = ["incoming", "proposed", "ready", "fixed"].contains(s) ? s : "incoming"
    written = Self.date(cap("written", 40))
    label = cap("label", 200) ?? ""
    elementId = cap("elementId", 200).flatMap { $0.isEmpty ? nil : $0 }
    role = cap("role", 40)
    place = Place.parse(c["place"])
    fix = cap("fix", 1500)
    test = cap("test", 1500)
    steps = ((c["steps"] as? [Any]) ?? []).prefix(20).compactMap { ($0 as? String).map { String($0.prefix(400)) } }
    round = (c["round"] as? String).flatMap { Guide.isRound($0) ? $0 : nil }
    picture = c["picture"] as? Bool == true
    suspicious = c["suspicious"] as? Bool == true
    screens = ((c["screen"] as? [Any]) ?? []).prefix(6).compactMap { ($0 as? String).map { String($0.prefix(120)) } }
    platform = c["platform"] as? String == "android" ? "android" : "ios"
  }

  /// One of this phone's own, from its list of sent comments (with `node`) or a comment waiting on the phone (with its file).
  init?(own c: [String: Any], file: URL? = nil) {
    let node = c["node"] as? String
    guard let id = node.flatMap({ $0.range(of: "^n_[a-z0-9]{4,12}$", options: .regularExpression) != nil ? $0 : nil }) ?? (file != nil ? (c["key"] as? String).map { "w-\($0)" } : nil) else { return nil }
    let element = c["element"] as? [String: Any]
    self.id = id
    text = c["text"] as? String ?? ""
    title = c["title"] as? String ?? text
    if title.isEmpty { title = c["on_mac"] as? Bool == true ? "Written on the Mac" : "Comment" }
    if text.isEmpty { text = title }
    let s = c["state"] as? String ?? "incoming"
    state = ["incoming", "proposed", "ready", "fixed"].contains(s) ? s : "incoming"
    written = Self.date(c["written"] as? String)
    label = element?["label"] as? String ?? ""
    elementId = (element?["id"] as? String).flatMap { $0.isEmpty ? nil : $0 }
    role = element?["role"] as? String
    place = Place.parse(c["place"])
    fix = c["fix"] as? String
    test = c["test"] as? String
    steps = (c["steps"] as? [String]) ?? []
    round = (c["round"] as? String).flatMap { Guide.isRound($0) ? $0 : nil }
    screens = [c["screen"] as? String, element?["component"] as? String].compactMap { $0 }.filter { !$0.isEmpty }
    platform = "ios"
    own = true
    self.file = file
  }
}

/// The words of "Comments here", apart from UIKit, so the tests hold them to Android's (PlaceText in Place.kt).
/// "page" on the web is "screen" on the phones.
enum PlaceText {
  // Entry
  static func onThisScreen(_ n: Int) -> String { n == 1 ? "1 comment on this screen" : "\(n) comments on this screen" }
  static let showThemHere = "Show them here"
  static func overviewRow(_ n: Int) -> String { "On this screen \u{00B7} \(n)" }
  static let byScreen = "By screen"
  static let showWhere = "Show where"

  // The capsule
  static func capsule(here: Int, notFound: Int, elsewhere: Int) -> String {
    (["\(here) here"] + (notFound > 0 ? ["\(notFound) not found"] : []) + (elsewhere > 0 ? ["\(elsewhere) on other screens"] : [])).joined(separator: " \u{00B7} ")
  }
  static func capsuleSpoken(here: Int, notFound: Int) -> String {
    (here == 1 ? "1 comment here" : "\(here) comments here") + (notFound > 0 ? ", \(notFound) not found" : "") + "."
  }
  static let list = "List"
  static let done = "Done"

  // The card
  static func position(_ i: Int, of n: Int) -> String { "\(i) of \(n)" }
  /// "On the button “Book”", "Your area “Bella · Vaccination”", or "On the button" without words.
  static func on(role: String?, label: String) -> String {
    let words = label.trimmingCharacters(in: .whitespacesAndNewlines)
    if role == "area" { return words.isEmpty ? "Your area" : "Your area \u{201C}\(words)\u{201D}" }
    let what = (role ?? "").isEmpty ? "element" : role!.lowercased()
    return words.isEmpty ? "On the \(what)" : "On the \(what) \u{201C}\(words)\u{201D}"
  }
  static func asItLooked(_ day: String?) -> String { day.map { "As it looked on \($0)" } ?? "As it looked then" }
  /// "3 Dec".
  static func day(_ date: Date?) -> String? {
    guard let date else { return nil }
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_GB")
    f.dateFormat = "d MMM"
    return f.string(from: date)
  }
  static let proposes = "What your agent proposes"
  static let whatChanged = "What changed"
  static let test = "Test"
  static let showOnMac = "Show on my Mac"
  static let suspicious = "Suspicious"

  static func state(_ s: String) -> String {
    switch s {
    case "proposed": return "Fix proposed"
    case "ready": return "Ready to test"
    case "fixed": return "Fixed"
    default: return "Incoming"
    }
  }

  // Results
  static let moved = "Moved or resized since the comment."
  static func changed(was: String, now: String) -> String {
    was.isEmpty || now.isEmpty || Place.lookText(was) == Place.lookText(now) ? "Changed since the comment." : "Changed since the comment. It said \u{201C}\(was)\u{201D}, now \u{201C}\(now)\u{201D}."
  }
  static let mayBeTheFix = "That may be the fix."
  static let notInView = "Not on this screen now. It may be further down, in a dialog or a tab, or gone."
  static let screenChanged = "This screen looks different from when these were made."
  static let noPlace = "Made before grndwrk kept the place. Here is the picture."
  static func madeOn(_ platform: String) -> String { platform == "android" ? "Made on an Android phone." : "Made on an iPhone." }

  /// The result line under a comment, or nil when it matches.
  static func result(_ o: Place.Outcome, state: String) -> String? {
    switch o {
    case .matches: return nil
    case .moved: return moved
    case .changed(_, let was, let now): return changed(was: was, now: now) + (state == "ready" ? " " + mayBeTheFix : "")
    case .notInView: return notInView
    case .screenChanged: return screenChanged
    case .noPlace: return noPlace
    }
  }

  // The list
  static let thisScreen = "This screen"
  static let notFoundHere = "Not found on this screen"
  static let otherScreens = "Other screens"
  static let goThere = "Go there"
  static let showFixed = "Show fixed"
  static func screenCount(_ name: String, _ n: Int) -> String { "\(name) \u{00B7} \(n)" }

  // Going there
  static func openYourself(_ name: String) -> String { "Open \(name) yourself. The pins show when you are there." }
  static func lookingFor(_ n: Int, _ name: String) -> String { "Looking for \(n) \(n == 1 ? "comment" : "comments") \u{00B7} \(name)" }

  // Connection
  static let notAnswering = "grndwrk is not answering. Showing the comments this phone sent."
  static let couldNotGet = "Could not get the comments. Try again."

  // Spoken
  static func stateSpoken(_ s: String) -> String {
    switch s {
    case "proposed": return "fix proposed"
    case "ready": return "fix ready to test"
    case "fixed": return "fixed"
    default: return "incoming"
    }
  }
  /// "Comment 1 of 3, on the button Book, fix ready to test."
  static func pinSpoken(_ i: Int, of n: Int, role: String?, label: String, state: String, differs: Bool = false, more: Int = 0) -> String {
    let on = Self.on(role: role, label: label).replacingOccurrences(of: "\u{201C}", with: "").replacingOccurrences(of: "\u{201D}", with: "")
    var s = "Comment \(i) of \(n), \(on.prefix(1).lowercased() + on.dropFirst()), \(stateSpoken(state))."
    if differs { s += " Changed or moved since." }
    if more > 0 { s += more == 1 ? " And 1 more here." : " And \(more) more here." }
    return s
  }
}
#endif
