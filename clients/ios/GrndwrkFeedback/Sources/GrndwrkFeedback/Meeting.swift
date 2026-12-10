#if canImport(UIKit)
import AVFoundation
import NaturalLanguage
import Speech
import UIKit

/// The parts of a meeting that need no phone: keys, times, lines, request bodies and the pieces of the sound.
/// Kept apart so the unit tests check them against grndwrk's src/server/meeting.ts.
enum MeetingCore {
  struct Event: Codable, Equatable {
    /// Milliseconds from the start.
    var t: Int64
    /// screen, tap or mark.
    var kind: String
    var title: String?
    var text: String?
  }

  struct Line: Codable, Equatable {
    var t: Int64
    var text: String
  }

  /// A stretch the recorder was paused (the app in the background, a call): where in the sound, and how long on the clock.
  struct Pause: Codable, Equatable {
    var audioAt: Int64
    var length: Int64
  }

  /// One word heard, with where it sits in the sound, in seconds, and how sure the recognizer was (0 to 1).
  struct Word: Equatable {
    var text: String
    var start: Double
    var end: Double
    var confidence: Float = 0
  }

  // MARK: Detecting the language

  /// What Start a meeting keeps as the language when the person picked Detect by itself.
  static let detect = "detect"

  /// The languages to try when the phone detects the language: the last one a meeting was transcribed in, then the
  /// phone's preferred ones, one per language (en-US and en-GB are one try), at most 3.
  static func candidates(preferred: [String], last: String?) -> [String] {
    var seen = Set<String>()
    var out: [String] = []
    for id in [last].compactMap({ $0 }) + preferred where id != detect && !id.isEmpty {
      guard seen.insert(code(id)).inserted else { continue }
      out.append(id)
      if out.count == 3 { break }
    }
    return out
  }

  /// "sv" of "sv-SE" or "sv_SE".
  static func code(_ id: String) -> String {
    String(id.split(whereSeparator: { $0 == "-" || $0 == "_" }).first ?? Substring(id)).lowercased()
  }

  /// The first seconds of the meeting, heard in one candidate language.
  struct Trial: Equatable {
    var language: String
    var words: [Word]

    /// The mean of the recognizer's confidence over the words it heard; 0 when it heard none.
    var confidence: Float {
      words.isEmpty ? 0 : words.map(\.confidence).reduce(0, +) / Float(words.count)
    }

    var text: String { words.map(\.text).joined(separator: " ") }
  }

  /// How much a trial gains when the text it heard reads as its own language: enough to settle two that the
  /// recognizer was about as sure of, never enough to outweigh one it was clearly surer of.
  static let agreement: Float = 0.05

  /// The language the meeting is in: the trial the recognizer was surest of (its mean confidence), with the
  /// text checked by `heardAs` (NLLanguageRecognizer on the phone): a trial whose words read as its own language
  /// gains `agreement`. Equal scores go to the earlier candidate. Nil when no trial heard a word.
  static func pick(_ trials: [Trial], heardAs: (String) -> String? = dominantLanguage) -> String? {
    var best: (language: String, score: Float)?
    for trial in trials where !trial.words.isEmpty {
      let agrees = heardAs(trial.text).map { code($0) == code(trial.language) } ?? false
      let score = trial.confidence + (agrees ? agreement : 0)
      if best == nil || score > best!.score { best = (trial.language, score) }
    }
    return best?.language
  }

  /// The language a text reads as ("sv", "en"), by Apple's NaturalLanguage, on the phone.
  static func dominantLanguage(_ text: String) -> String? {
    NLLanguageRecognizer.dominantLanguage(for: text)?.rawValue
  }

  /// Random, made at Start, so a meeting sent twice is kept once: 24 to 40 characters of [A-Za-z0-9-].
  static func newKey() -> String {
    "m-" + UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
  }

  static func isKey(_ s: String) -> Bool {
    s.range(of: "^[A-Za-z0-9-]{24,40}$", options: .regularExpression) != nil
  }

  /// A place in the sound, in milliseconds from the start of the meeting: the pauses before it added.
  static func wall(_ audioMs: Int64, pauses: [Pause]) -> Int64 {
    audioMs + pauses.filter { $0.audioAt <= audioMs }.reduce(0) { $0 + $1.length }
  }

  /// Words into lines: a new line after a pause of a second or more, after a sentence ends, or at 25 words.
  /// Each line's time is its first word's, in milliseconds from the start of the meeting.
  static func lines(_ words: [Word], pauses: [Pause] = []) -> [Line] {
    var out: [Line] = []
    var current: [Word] = []
    func close() {
      guard let first = current.first else { return }
      let text = current.map(\.text).joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
      if !text.isEmpty { out.append(Line(t: wall(Int64((first.start * 1000).rounded()), pauses: pauses), text: String(text.prefix(2000)))) }
      current = []
    }
    for word in words where !word.text.trimmingCharacters(in: .whitespaces).isEmpty {
      if let last = current.last, word.start - last.end >= 1.0 || current.count >= 25 || [".", "?", "!"].contains(last.text.last.map(String.init) ?? "") { close() }
      current.append(word)
    }
    close()
    return out
  }

  /// `POST /api/feedback/meeting`: a meeting the phone transcribed itself.
  static func transcriptBody(key: String, title: String, started: Int64, lines: [Line], events: [Event]) -> [String: Any] {
    ["key": key, "title": title, "started": started, "platform": "ios", "transcriber": "apple",
     "lines": lines.map { ["t": $0.t, "text": $0.text] }, "events": events.map(eventBody)]
  }

  static func eventBody(_ e: Event) -> [String: Any] {
    var o: [String: Any] = ["t": e.t, "kind": e.kind]
    if let title = e.title { o["title"] = title }
    if let text = e.text { o["text"] = text }
    return o
  }

  /// A line the person fixed before sending: its new words, trimmed. Empty words keep the line as it was.
  static func fixed(_ lines: [Line], at index: Int, to text: String) -> [Line] {
    let words = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard lines.indices.contains(index), !words.isEmpty else { return lines }
    var out = lines
    out[index].text = String(words.prefix(2000))
    return out
  }

  /// One row of the transcript as the phone shows it before sending: what was said, or what was on screen then.
  enum Row: Equatable {
    case said(t: Int64, text: String, index: Int)
    case screen(t: Int64, title: String)
    case tap(t: Int64, text: String)
    case mark(t: Int64)
  }

  /// What was said and what was on screen, in time order; what happened on screen comes before words said at the same time.
  static func rows(_ lines: [Line], events: [Event]) -> [Row] {
    let said = lines.enumerated().map { (t: $0.element.t, order: 1, row: Row.said(t: $0.element.t, text: $0.element.text, index: $0.offset)) }
    let shown: [(t: Int64, order: Int, row: Row)] = events.compactMap { e in
      switch e.kind {
      case "screen": return e.title.map { (e.t, 0, Row.screen(t: e.t, title: $0)) }
      case "tap": return e.text.map { (e.t, 0, Row.tap(t: e.t, text: $0)) }
      case "mark": return (e.t, 0, Row.mark(t: e.t))
      default: return nil
      }
    }
    return (shown + said).enumerated().sorted { a, b in
      (a.element.t, a.element.order, a.offset) < (b.element.t, b.element.order, b.offset)
    }.map(\.element.row)
  }

  /// The size of each piece of sound sent to the Mac's Whisper.
  static let pieceSize = 2 * 1024 * 1024

  static func pieceCount(_ bytes: Int) -> Int { max(1, (bytes + pieceSize - 1) / pieceSize) }

  /// `POST /api/feedback/meeting/audio`: one piece, base64. What was on screen goes with the last piece, where grndwrk reads it.
  static func audioBody(key: String, title: String, started: Int64, events: [Event], seq: Int, last: Bool, piece: Data) -> [String: Any] {
    var body: [String: Any] = ["key": key, "title": title, "started": started, "platform": "ios", "seq": seq, "last": last, "audio": piece.base64EncodedString()]
    body["events"] = last ? events.map(eventBody) : []
    return body
  }

  enum Next: Equatable { case send(Int), done, restart }

  /// What to do after grndwrk answered a piece: `next` is the piece it wants. The same `next` for a piece sent
  /// twice or out of order; `missing` means start again from 0; past the last piece, or no longer receiving, it took them all.
  static func afterPiece(state: String?, next: Int?, count: Int) -> Next {
    if state == "missing" { return .restart }
    if let state, state != "receiving" { return .done }
    guard let next, next >= 0 else { return .restart }
    return next >= count ? .done : .send(next)
  }
}

/// Meetings on the phone (n_izim2g, step 4). The Mac records one: the phone logs what it shows into it.
/// Otherwise the phone records the meeting itself, then transcribes it with Apple's speech (on the phone
/// when it can) or sends the sound to the Mac's Whisper. Only the transcript is kept, in grndwrk.
@MainActor
enum Meetings {
  struct Meeting: Codable, Equatable {
    var key: String
    var title: String
    /// Milliseconds since 1970.
    var started: Int64
    /// phone or mac: who transcribes it.
    var transcriber: String
    /// The language it is transcribed in, or `detect` until the phone has detected it.
    var language: String
    /// The phone picked the language itself (Detect by itself, or Detect the language on Transcribe again).
    var detected: Bool?
    /// recording, transcribing, asks (whether to transcribe online), review (transcribed on the phone, waiting for the
    /// person to read it and press Send), waiting (to be sent), sent or failed.
    var state: String
    var why: String?
    var events: [MeetingCore.Event] = []
    var lines: [MeetingCore.Line]?
    var pauses: [MeetingCore.Pause] = []
    var sentAt: Int64?
    var restarts = 0
  }

  static let changed = Notification.Name("GrndwrkFeedback.meetings")
  /// A meeting needs the person: transcribing it online sends the sound to Apple. userInfo["key"].
  static let asks = Notification.Name("GrndwrkFeedback.meetingAsks")
  /// Something to tell the person about a meeting, in a message over the app. userInfo["text"].
  static let says = Notification.Name("GrndwrkFeedback.meetingSays")
  private static func say(_ text: String) { NotificationCenter.default.post(name: says, object: nil, userInfo: ["text": text]) }

  // MARK: Settings, kept on the device

  private static let transcriberKey = "GrndwrkFeedback.meetingTranscriber"
  private static let languageKey = "GrndwrkFeedback.meetingLanguage"
  private static let onlineKey = "GrndwrkFeedback.meetingOnline"
  /// The last language a meeting was transcribed in: tried first when the phone detects the language.
  private static let lastLanguageKey = "GrndwrkFeedback.meetingLastLanguage"

  /// phone (the default) or mac.
  static var transcriber: String {
    get { UserDefaults.standard.string(forKey: transcriberKey) == "mac" ? "mac" : "phone" }
    set { UserDefaults.standard.set(newValue == "mac" ? "mac" : "phone", forKey: transcriberKey) }
  }

  /// The languages the recognizer offers, the person's own first.
  static var languages: [Locale] {
    let mine = Dictation.languages
    let ids = Set(mine.map(\.identifier))
    let rest = SFSpeechRecognizer.supportedLocales().filter { !ids.contains($0.identifier) }
      .sorted { (Locale.current.localizedString(forIdentifier: $0.identifier) ?? $0.identifier) < (Locale.current.localizedString(forIdentifier: $1.identifier) ?? $1.identifier) }
    return mine + rest
  }

  /// The phone's language, unless the person picked another. While Detect by itself is the choice, the phone's language.
  static var language: Locale {
    get {
      if let saved = UserDefaults.standard.string(forKey: languageKey), saved != MeetingCore.detect { return Locale(identifier: saved) }
      return Dictation.languages.first ?? Locale.current
    }
    set { UserDefaults.standard.set(newValue.identifier, forKey: languageKey) }
  }

  /// Detect by itself: the phone hears the first seconds in a few languages and picks one. Kept as the last choice, like a language.
  static var detects: Bool {
    get { UserDefaults.standard.string(forKey: languageKey) == MeetingCore.detect }
    set {
      if newValue { UserDefaults.standard.set(MeetingCore.detect, forKey: languageKey) }
      else if detects { UserDefaults.standard.removeObject(forKey: languageKey) }
    }
  }

  /// The language choice in words: Detect by itself, or the language.
  static var languageChoice: String { detects ? "Detect by itself" : name(language) }

  /// The languages tried when the phone detects the language.
  static var candidates: [String] {
    MeetingCore.candidates(preferred: Dictation.languages.map(\.identifier), last: UserDefaults.standard.string(forKey: lastLanguageKey))
  }

  static func name(_ locale: Locale) -> String {
    Locale.current.localizedString(forIdentifier: locale.identifier) ?? locale.identifier
  }

  /// The language's name only, without its region: "Swedish" for sv-SE.
  static func languageName(_ id: String) -> String {
    Locale.current.localizedString(forLanguageCode: MeetingCore.code(id)) ?? id
  }

  /// Who transcribes a meeting started now. The sound for the Mac's Whisper never goes through a store: when only
  /// the team's store is reachable, this phone transcribes it itself.
  /// (Without the speech key it cannot, and the meeting waits for the Mac.)
  static var transcribesNow: String {
    transcriber == "mac" && storeOnly && Bundle.main.object(forInfoDictionaryKey: "NSSpeechRecognitionUsageDescription") != nil ? "phone" : transcriber
  }

  /// No grndwrk on this Wi-Fi to take the sound, and comments go to the team's store.
  static var storeOnly: Bool { Connection.viaStore }

  /// The Info.plist keys recording needs, and transcribing on the phone. Without them iOS would stop the app.
  static var missingKeys: [String] {
    var keys = ["NSMicrophoneUsageDescription"]
    if transcribesNow == "phone" { keys.append("NSSpeechRecognitionUsageDescription") }
    return keys.filter { Bundle.main.object(forInfoDictionaryKey: $0) == nil }
  }

  /// The line to tell the others.
  static var tellOthers: String {
    transcribesNow == "phone" ? "This is recorded and transcribed on my phone." : "This is recorded and transcribed on my Mac."
  }

  // MARK: What runs now

  /// The meeting this phone records now.
  private(set) static var recording: Meeting?
  /// The Mac's meeting this phone logs into.
  private(set) static var joined: (id: String, title: String)?
  static var isOn: Bool { recording != nil || joined != nil }

  private static var recorder: AVAudioRecorder?
  private static var previous: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
  /// While paused: where in the sound, and when on the clock.
  private static var pausedAt: (audio: Int64, clock: Date)?
  private static var backgroundAt: Date?
  /// Events for the Mac's meeting not sent yet: `{ at, kind, title?, text? }`.
  private static var pending: [[String: Any]] = []
  private static var lastScreen: String?
  private static var ticks = 0
  private static var watching = false

  private static var base: URL {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("GrndwrkFeedback/meetings", isDirectory: true)
  }
  private static func file(_ key: String) -> URL { base.appendingPathComponent("\(key).json") }
  static func sound(_ key: String) -> URL { base.appendingPathComponent("\(key).m4a") }

  static func save(_ m: Meeting) {
    guard MeetingCore.isKey(m.key), let data = try? JSONEncoder().encode(m) else { return }
    try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
    try? data.write(to: file(m.key))
    if recording?.key == m.key { recording = m }
    NotificationCenter.default.post(name: changed, object: nil)
  }

  /// The meetings on this phone, newest first. A sent one is gone after a day.
  static var list: [Meeting] {
    let names = (try? FileManager.default.contentsOfDirectory(atPath: base.path)) ?? []
    let now = Int64(Date().timeIntervalSince1970 * 1000)
    var out: [Meeting] = []
    for name in names where name.hasSuffix(".json") {
      guard let data = try? Data(contentsOf: base.appendingPathComponent(name)), let m = try? JSONDecoder().decode(Meeting.self, from: data) else { continue }
      if m.state == "sent", let at = m.sentAt, now - at > 24 * 3600 * 1000 {
        remove(m.key)
        continue
      }
      // Recording when the app was stopped: what was recorded is kept, for its transcriber.
      if m.state == "recording", recording?.key != m.key {
        var done = m
        done.state = m.transcriber == "phone" ? "transcribing" : "waiting"
        save(done)
        out.append(done)
        continue
      }
      out.append(m)
    }
    return out.sorted { $0.started > $1.started }
  }

  static func remove(_ key: String) {
    try? FileManager.default.removeItem(at: file(key))
    try? FileManager.default.removeItem(at: sound(key))
    NotificationCenter.default.post(name: changed, object: nil)
  }

  static func setUp() {
    guard !watching else { return }
    watching = true
    let center = NotificationCenter.default
    center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in
      MainActor.assumeIsolated {
        guard recording != nil else { return }
        backgroundAt = Date()
        pause()
      }
    }
    center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { _ in
      MainActor.assumeIsolated {
        guard recording != nil, let away = backgroundAt else { return }
        backgroundAt = nil
        // Away more than a minute: stopped, with what was recorded kept.
        if Date().timeIntervalSince(away) > 60 { _ = stop() } else { resume() }
      }
    }
    center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { note in
      let type = (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init(rawValue:))
      MainActor.assumeIsolated {
        guard recording != nil else { return }
        if type == .began { pause() } else if type == .ended, UIApplication.shared.applicationState == .active { resume() }
      }
    }
  }

  // MARK: Start, mark, stop

  /// The meeting the Mac near the phone records now, if any.
  static func onMac() async -> (id: String, title: String)? {
    guard let (status, answer) = await Outbox.near("api/feedback/meeting/current", [:], timeout: 5), status == 200,
      let m = answer?["meeting"] as? [String: Any], let id = m["id"] as? String else { return nil }
    return (id, String((m["title"] as? String ?? "").prefix(80)))
  }

  enum Started { case joined(String), recording, failed(String) }

  /// Start a meeting: join the Mac's when it records one, else record on the phone.
  static func start(title: String) async -> Started {
    setUp()
    if let mac = await onMac() {
      joined = mac
      pending = []
      lastScreen = nil
      ticks = 0
      NotificationCenter.default.post(name: changed, object: nil)
      return .joined(mac.title)
    }
    if let key = missingKeys.first { return .failed("To record a meeting, add \(key) to the app's debug Info.plist.") }
    let allowed = await withCheckedContinuation { (done: CheckedContinuation<Bool, Never>) in
      if #available(iOS 17, *) {
        AVAudioApplication.requestRecordPermission { done.resume(returning: $0) }
      } else {
        AVAudioSession.sharedInstance().requestRecordPermission { done.resume(returning: $0) }
      }
    }
    guard allowed else { return .failed("The microphone is off for this app. Turn it on in Settings > Privacy & Security > Microphone.") }
    let session = AVAudioSession.sharedInstance()
    previous = (session.category, session.mode, session.categoryOptions)
    let key = MeetingCore.newKey()
    do {
      try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothHFP, .mixWithOthers])
      try session.setActive(true)
      try FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
      // AAC in an .m4a, mono, 16 kHz, about 32 kbps: an hour is about 15 MB.
      let settings: [String: Any] = [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 16_000, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 32_000]
      let r = try AVAudioRecorder(url: sound(key), settings: settings)
      guard r.record() else { throw NSError(domain: "GrndwrkFeedback", code: 1) }
      recorder = r
    } catch {
      restoreSession()
      return .failed("The microphone could not start.")
    }
    let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
    let m = Meeting(key: key, title: String((name.isEmpty ? "A meeting on the phone" : name).prefix(80)), started: Int64(Date().timeIntervalSince1970 * 1000),
      transcriber: transcribesNow, language: detects ? MeetingCore.detect : language.identifier, state: "recording")
    recording = m
    lastScreen = nil
    save(m)
    return .recording
  }

  /// Something happened on screen: a screen shown, a control tapped, or a moment marked.
  static func log(_ kind: String, title: String?, text: String? = nil) {
    let title = title.map { String($0.prefix(200)) }
    let text = text.map { String($0.prefix(200)) }
    if joined != nil {
      var e: [String: Any] = ["at": Int64(Date().timeIntervalSince1970 * 1000), "kind": kind]
      if let title { e["title"] = title }
      if let text { e["text"] = text }
      pending = Array((pending + [e]).suffix(500))
    }
    if var m = recording {
      let t = max(0, Int64(Date().timeIntervalSince1970 * 1000) - m.started)
      m.events.append(MeetingCore.Event(t: t, kind: kind, title: title, text: text))
      if m.events.count > 5000 { m.events.removeFirst(m.events.count - 5000) }
      // Kept on the device as it happens: an app stopped mid-meeting keeps what was on screen too.
      save(m)
    }
  }

  /// Stop: leave the Mac's meeting, or stop recording and transcribe. Returns what to say.
  @discardableResult
  static func stop() -> String {
    if joined != nil {
      Task { await sendLog() }
      joined = nil
      NotificationCenter.default.post(name: changed, object: nil)
      return "This phone stopped adding to the meeting. Your Mac still records it."
    }
    guard var m = recording else { return "" }
    if pausedAt != nil { resume() }
    recorder?.stop()
    recorder = nil
    restoreSession()
    recording = nil
    // Nothing in the file (the microphone gave nothing): nothing to keep.
    let size = (try? FileManager.default.attributesOfItem(atPath: sound(m.key).path)[.size] as? Int) ?? 0
    if size < 1024, audioFile(m.key) == sound(m.key) || audioFile(m.key) == nil {
      remove(m.key)
      return "Stopped. Nothing was recorded."
    }
    m.state = m.transcriber == "phone" ? "transcribing" : "waiting"
    save(m)
    Task { await work() }
    return m.transcriber == "phone" ? "Stopped. Transcribing on this phone…" : "Recorded. It goes to your Mac's Whisper once the phone is near it."
  }

  private static func pause() {
    guard let r = recorder, pausedAt == nil else { return }
    pausedAt = (Int64(r.currentTime * 1000), Date())
    r.pause()
  }

  private static func resume() {
    guard let r = recorder, let at = pausedAt, var m = recording else { return }
    pausedAt = nil
    try? AVAudioSession.sharedInstance().setActive(true)
    r.record()
    m.pauses.append(MeetingCore.Pause(audioAt: at.audio, length: Int64(Date().timeIntervalSince(at.clock) * 1000)))
    recording = m
    save(m)
  }

  private static func restoreSession() {
    let session = AVAudioSession.sharedInstance()
    try? session.setActive(false, options: .notifyOthersOnDeactivation)
    if let (category, mode, options) = previous { try? session.setCategory(category, mode: mode, options: options) }
    previous = nil
  }

  /// Every second while a meeting runs: the screen in view, and for the Mac's meeting, sending what was logged.
  static func tick(window: UIWindow?) {
    guard isOn else { return }
    ticks += 1
    if let window {
      watch(window)
      let name = Inspector.screen(of: window).name
      if name != lastScreen {
        lastScreen = name
        log("screen", title: name)
      }
    }
    guard joined != nil else { return }
    if ticks % 2 == 0 { Task { await sendLog() } }
    if ticks % 10 == 0 {
      Task {
        // The Mac stopped its meeting: the dot goes away. Not near any more: it is gone for this phone too.
        let mac = await onMac()
        if joined != nil, mac?.id != joined?.id {
          joined = nil
          NotificationCenter.default.post(name: changed, object: nil)
          say("Your Mac stopped recording the meeting.")
        }
      }
    }
  }

  private static func sendLog() async {
    guard let id = joined?.id ?? nil, !pending.isEmpty else { return }
    let events = pending
    pending = []
    // `sent`: this phone's clock now, so grndwrk moves every `at` by how far the two clocks differ.
    let body: [String: Any] = ["id": id, "events": events, "sent": Int64(Date().timeIntervalSince1970 * 1000)]
    if let (status, _) = await Outbox.near("api/feedback/meeting/log", body, timeout: 5), status == 200 { return }
    // Kept for the next try while the meeting runs.
    pending = Array((events + pending).suffix(500))
  }

  // MARK: Taps on the app's controls

  private static var watched = NSHashTable<UIWindow>.weakObjects()

  private static func watch(_ window: UIWindow) {
    guard !watched.contains(window) else { return }
    watched.add(window)
    window.addGestureRecognizer(TapWatcher { text, screen in
      guard isOn else { return }
      log("tap", title: screen, text: text)
    })
  }

  // MARK: Transcribing and sending

  private static var working = false

  /// Transcribe what waits for it, then send what can go. Called after Stop, on connecting and on each check.
  static func work() async {
    guard !working else { return }
    working = true
    defer { working = false }
    // Asked before, and the answer is now yes (given for another meeting): these go on too.
    if UserDefaults.standard.bool(forKey: onlineKey) {
      for var m in list where m.state == "asks" {
        m.state = "transcribing"
        save(m)
      }
    }
    for m in list where m.state == "transcribing" { await transcribe(m) }
    for m in list where m.state == "waiting" {
      if m.transcriber == "phone" { await sendTranscript(m) } else { await sendSound(m) }
    }
  }

  /// Ask once, then remember: transcribing online sends the sound to Apple's speech service.
  static func allowOnline(_ key: String) {
    UserDefaults.standard.set(true, forKey: onlineKey)
    // Asked once: every meeting that waited for this answer goes on.
    for var m in list where m.key == key || m.state == "asks" {
      m.state = "transcribing"
      m.why = nil
      save(m)
    }
    Task { await work() }
  }

  /// Send this one's sound to the Mac's Whisper instead.
  static func toMac(_ key: String) {
    guard var m = list.first(where: { $0.key == key }), FileManager.default.fileExists(atPath: sound(key).path) || audioFile(key) != nil else { return }
    m.transcriber = "mac"
    m.state = "waiting"
    m.why = nil
    save(m)
    Task { await work() }
  }

  /// Try a failed one again.
  static func retry(_ key: String) {
    guard var m = list.first(where: { $0.key == key }) else { return }
    m.state = m.lines == nil && m.transcriber == "phone" ? "transcribing" : "waiting"
    m.why = nil
    m.restarts = 0
    save(m)
    Task { await work() }
  }

  /// The sound to transcribe. In the Simulator, which has no microphone of its own to speak into,
  /// `GRNDWRK_MEETING_FILE` (Debug only) names a recording to use instead, to check transcribing end to end.
  private static func audioFile(_ key: String) -> URL? {
    #if DEBUG && targetEnvironment(simulator)
    if let path = ProcessInfo.processInfo.environment["GRNDWRK_MEETING_FILE"], FileManager.default.fileExists(atPath: path) {
      gwLog.info("Meeting: using GRNDWRK_MEETING_FILE in place of the recording")
      return URL(fileURLWithPath: path)
    }
    #endif
    let url = sound(key)
    return FileManager.default.fileExists(atPath: url.path) ? url : nil
  }

  private static func fail(_ m: Meeting, _ why: String) {
    var m = m
    m.state = "failed"
    m.why = why
    save(m)
  }

  /// What hearing the sound came to.
  enum Heard {
    case lines([MeetingCore.Line], language: String, detected: Bool)
    /// This language is not on the phone: transcribing it would send the sound to Apple. Not asked yet.
    case asks(language: String, detected: Bool)
    case failed(String)
  }

  /// Turn the sound into lines with Apple's speech, in `wanted` (a language, or `detect`), on the phone first.
  static func hear(_ audio: URL, language wanted: String, pauses: [MeetingCore.Pause]) async -> Heard {
    let status = await withCheckedContinuation { (done: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in
      SFSpeechRecognizer.requestAuthorization { done.resume(returning: $0) }
    }
    guard status == .authorized else { return .failed("Speech recognition is off for this app. Turn it on in Settings > Privacy & Security > Speech Recognition, or send it to your Mac's Whisper.") }
    let asset = AVURLAsset(url: audio)
    let seconds = CMTimeGetSeconds(asset.duration)
    guard seconds.isFinite, seconds > 0 else { return .failed("The recording could not be read.") }
    var language = wanted
    var detected = false
    if wanted == MeetingCore.detect {
      // A language the phone cannot hear by itself: detecting among them sends the start to Apple. Asked once, first.
      if !UserDefaults.standard.bool(forKey: onlineKey), candidates.contains(where: { SFSpeechRecognizer(locale: Locale(identifier: $0))?.supportsOnDeviceRecognition == false }) {
        return .asks(language: MeetingCore.detect, detected: false)
      }
      language = await detect(asset, seconds: seconds) ?? candidates.first ?? Locale.current.identifier
      detected = true
      gwLog.info("Meeting: detected \(language, privacy: .public)")
    }
    let locale = Locale(identifier: language)
    guard let recognizer = SFSpeechRecognizer(locale: locale) else { return .failed("Speech in \(name(locale)) is not on this phone. Pick another language, or send it to your Mac's Whisper.") }
    let online = UserDefaults.standard.bool(forKey: onlineKey)
    var onDevice = recognizer.supportsOnDeviceRecognition
    // Not on the phone for this language: the sound would go to Apple. Asked once.
    if !onDevice, !online { return .asks(language: language, detected: detected) }
    guard onDevice || recognizer.isAvailable else { return .failed("Not transcribed yet: this phone cannot do it by itself right now. Tap to try again, or send it to your Mac's Whisper.") }
    // Apple's speech takes about a minute at a time: pieces of 50 seconds, each with its place in the sound.
    var words: [MeetingCore.Word] = []
    var start = 0.0
    var first = true
    while start < seconds {
      let length = min(50, seconds - start)
      if let piece = await cut(asset, from: start, length: length) {
        var heard = await recognize(piece, with: recognizer, onDevice: onDevice)
        // On the phone first. Said to be there, but it would not start (the language's model is missing): online,
        // when the person allowed it, else asked as for a language the phone does not have.
        if heard == nil, first, onDevice {
          if !online { try? FileManager.default.removeItem(at: piece); return .asks(language: language, detected: detected) }
          onDevice = false
          heard = await recognize(piece, with: recognizer, onDevice: false)
        }
        words += (heard ?? []).map { MeetingCore.Word(text: $0.text, start: $0.start + start, end: $0.end + start, confidence: $0.confidence) }
        try? FileManager.default.removeItem(at: piece)
        first = false
      }
      start += 50
    }
    let lines = MeetingCore.lines(words, pauses: pauses)
    guard !lines.isEmpty else { return .failed("Nothing was heard in the recording. Send it to your Mac's Whisper, or delete it.") }
    UserDefaults.standard.set(language, forKey: lastLanguageKey)
    return .lines(lines, language: language, detected: detected)
  }

  /// Apple's speech needs a language before it starts: hear the first 20 seconds in each candidate (on the phone
  /// where it can; online only when the person allowed it) and pick the one it was surest of (`MeetingCore.pick`).
  private static func detect(_ asset: AVURLAsset, seconds: Double) async -> String? {
    let online = UserDefaults.standard.bool(forKey: onlineKey)
    guard let sample = await cut(asset, from: 0, length: min(20, seconds)) else { return nil }
    defer { try? FileManager.default.removeItem(at: sample) }
    var trials: [MeetingCore.Trial] = []
    for id in candidates {
      guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: id)) else { continue }
      let onDevice = recognizer.supportsOnDeviceRecognition
      guard onDevice || (online && recognizer.isAvailable) else { continue }
      var heard = await recognize(sample, with: recognizer, onDevice: onDevice)
      // Said to be on the phone, but it would not start there (its model is missing): online, when allowed.
      if heard == nil, onDevice, online, recognizer.isAvailable { heard = await recognize(sample, with: recognizer, onDevice: false) }
      let trial = MeetingCore.Trial(language: id, words: heard ?? [])
      gwLog.info("Meeting: \(id, privacy: .public) heard \(trial.words.count) words, confidence \(trial.confidence)")
      trials.append(trial)
    }
    return MeetingCore.pick(trials)
  }

  private static func transcribe(_ m: Meeting) async {
    var m = m
    guard let audio = audioFile(m.key) else { return fail(m, "The recording is gone from the phone.") }
    switch await hear(audio, language: m.language, pauses: m.pauses) {
    case .failed(let why): return fail(m, why)
    case .asks(let language, let detected):
      // The language found is kept, so the question names it and the answer does not detect it again.
      // Still `detect` when detecting itself needs the answer.
      m.language = language
      if detected { m.detected = true }
      m.state = "asks"
      save(m)
      NotificationCenter.default.post(name: asks, object: nil, userInfo: ["key": m.key])
    case .lines(let lines, let language, let detected):
      m.lines = lines
      m.language = language
      if detected { m.detected = true }
      // Nothing goes before the person read it and pressed Send (n_i7y898). The sound is kept until then,
      // so it can be transcribed again.
      m.state = "review"
      save(m)
      say("Transcribed. Read it before it goes to grndwrk: long press the grndwrk button, then Read.")
    }
  }

  // MARK: Transcribe again

  /// What the meetings being transcribed again say now, by key: "Transcribing again, detecting the language…", "Transcribing again in Swedish (Sweden)…".
  private(set) static var again: [String: String] = [:]

  /// Whether the sound of this meeting is still on the phone, to transcribe it again.
  static func canTranscribeAgain(_ key: String) -> Bool { audioFile(key) != nil }

  enum Again: Equatable { case done, asks(String), failed(String) }

  /// Transcribe a meeting waiting to be read again from its kept sound, in `language` (or `detect`). The lines are
  /// replaced, the person's fixes with them. Asks, without starting, when the language is not on the phone and
  /// transcribing online was not allowed yet.
  static func transcribeAgain(_ key: String, language: String) async -> Again {
    guard again[key] == nil, let m = list.first(where: { $0.key == key }), m.state == "review" else { return .failed("It is not waiting to be read any more.") }
    guard let audio = audioFile(key) else { return .failed("The recording is gone from the phone.") }
    again[key] = language == MeetingCore.detect ? "Transcribing again, detecting the language\u{2026}" : "Transcribing again in \(name(Locale(identifier: language)))\u{2026}"
    NotificationCenter.default.post(name: changed, object: nil)
    defer {
      again[key] = nil
      NotificationCenter.default.post(name: changed, object: nil)
    }
    let heard = await hear(audio, language: language, pauses: m.pauses)
    switch heard {
    case .failed(let why): return .failed(why)
    case .asks(let language, _): return .asks(language)
    case .lines(let lines, let language, let detected):
      // Read again: sent or deleted meanwhile, nothing to replace.
      guard var now = list.first(where: { $0.key == key }), now.state == "review" else { return .failed("It is not waiting to be read any more.") }
      now.lines = lines
      now.language = language
      now.detected = detected
      save(now)
      return .done
    }
  }

  /// The person allowed transcribing online, from Transcribe again.
  static func allowOnline() { UserDefaults.standard.set(true, forKey: onlineKey) }

  /// The first meeting transcribed on the phone that waits for the person to read it.
  static var toRead: Meeting? { list.last { $0.state == "review" } }

  /// The person fixed the words of one line.
  static func fix(_ key: String, line index: Int, to text: String) {
    guard var m = list.first(where: { $0.key == key }), m.state == "review", let lines = m.lines else { return }
    m.lines = MeetingCore.fixed(lines, at: index, to: text)
    save(m)
  }

  /// The person read it: it goes to grndwrk now, or once grndwrk is reachable.
  static func send(_ key: String) {
    guard var m = list.first(where: { $0.key == key }), m.state == "review", again[key] == nil else { return }
    m.state = "waiting"
    save(m)
    // Read and sent: the sound was kept only to transcribe it again.
    try? FileManager.default.removeItem(at: sound(key))
    Task { await work() }
  }

  private static func cut(_ asset: AVURLAsset, from start: Double, length: Double) async -> URL? {
    guard let export = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else { return nil }
    let out = FileManager.default.temporaryDirectory.appendingPathComponent("grndwrk-piece-\(UUID().uuidString).m4a")
    export.outputURL = out
    export.outputFileType = .m4a
    export.timeRange = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), duration: CMTime(seconds: length, preferredTimescale: 600))
    let box = ExportBox(export)
    await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
      box.session.exportAsynchronously { done.resume() }
    }
    if box.session.status != .completed { gwLog.error("Meeting: could not cut the sound: \(box.session.error?.localizedDescription ?? "", privacy: .public)") }
    return box.session.status == .completed ? out : nil
  }

  /// The words heard in one piece; nil when the recognizer ended on an error ("No speech detected" is one too).
  private static func recognize(_ url: URL, with recognizer: SFSpeechRecognizer, onDevice: Bool) async -> [MeetingCore.Word]? {
    let request = SFSpeechURLRecognitionRequest(url: url)
    request.shouldReportPartialResults = false
    request.requiresOnDeviceRecognition = onDevice
    if #available(iOS 16, *) { request.addsPunctuation = true }
    return await withCheckedContinuation { (done: CheckedContinuation<[MeetingCore.Word]?, Never>) in
      let once = Once()
      recognizer.recognitionTask(with: request, resultHandler: Self.words(once, done))
    }
  }

  // Results arrive on another thread. Built outside the main actor, so they never claim to run on it.
  nonisolated private static func words(_ once: Once, _ done: CheckedContinuation<[MeetingCore.Word]?, Never>) -> (SFSpeechRecognitionResult?, Error?) -> Void {
    { result, error in
      if let result, result.isFinal {
        let words = result.bestTranscription.segments.map { MeetingCore.Word(text: $0.substring, start: $0.timestamp, end: $0.timestamp + $0.duration, confidence: $0.confidence) }
        if once.take() { done.resume(returning: words) }
      } else if let error {
        gwLog.error("Meeting: recognition ended: \(error.localizedDescription, privacy: .public)")
        // "No speech detected" (1110) heard the piece and found nothing in it; anything else did not hear it.
        if once.take() { done.resume(returning: (error as NSError).code == 1110 ? [] : nil) }
      }
    }
  }

  /// Near grndwrk, or through the team's store or relay when joined (the store first, as for comments): the same body,
  /// in an envelope there.
  private static func sendTranscript(_ m: Meeting) async {
    guard var m = Optional(m), let lines = m.lines else { return }
    let body = MeetingCore.transcriptBody(key: m.key, title: m.title, started: m.started, lines: lines, events: m.events)
    var sent = false
    if Outbox.isNear, let (status, answer) = await Outbox.near("api/feedback/meeting", body, timeout: 30) {
      if status == 200 || status == 201 { sent = true }
      else if status == 400 { return fail(m, "grndwrk did not take it: \(answer?["error"] as? String ?? "status 400").") }
    } else if Store.joined != nil, Store.joined?.refused == nil, let data = try? JSONSerialization.data(withJSONObject: body) {
      switch await Store.send(path: "api/feedback/meeting", body: data) {
      case .left: sent = true
      case .refused: return fail(m, "Your team's store did not take it. Tap to try again.")
      default: break
      }
    } else if Relay.joined != nil, Relay.joined?.refused == nil, let data = try? JSONSerialization.data(withJSONObject: body) {
      sent = await Relay.send(path: "api/feedback/meeting", body: data) == .left
    }
    guard sent else { return }
    // Sent: the transcript goes from the phone; only that it was sent stays, for a day.
    m.state = "sent"
    m.sentAt = Int64(Date().timeIntervalSince1970 * 1000)
    m.lines = nil
    m.events = []
    save(m)
    say("The meeting went to grndwrk. It is in the Inbox on the Mac.")
  }

  /// To the Mac's Whisper, near it only, in pieces of 2 MB. The sound is deleted once the last piece is taken.
  private static func sendSound(_ m: Meeting) async {
    var m = m
    guard Outbox.isNear else { return }
    guard let audio = audioFile(m.key), let data = try? Data(contentsOf: audio) else { return fail(m, "The recording is gone from the phone.") }
    let count = MeetingCore.pieceCount(data.count)
    var seq = 0
    for _ in 0..<(count * 3 + 6) {
      let piece = data.subdata(in: (seq * MeetingCore.pieceSize)..<min(data.count, (seq + 1) * MeetingCore.pieceSize))
      let body = MeetingCore.audioBody(key: m.key, title: m.title, started: m.started, events: m.events, seq: seq, last: seq == count - 1, piece: piece)
      guard let (status, answer) = await Outbox.near("api/feedback/meeting/audio", body, timeout: 60) else { return }
      if status == 400 { return fail(m, "grndwrk did not take it: \(answer?["error"] as? String ?? "status 400").") }
      guard status == 200 else { return }
      switch MeetingCore.afterPiece(state: answer?["state"] as? String, next: (answer?["next"] as? NSNumber)?.intValue, count: count) {
      case .send(let next): seq = next
      case .restart:
        m.restarts += 1
        save(m)
        if m.restarts > 3 { return fail(m, "grndwrk kept losing the recording. Tap to try again.") }
        seq = 0
      case .done:
        m.state = "sent"
        m.sentAt = Int64(Date().timeIntervalSince1970 * 1000)
        m.events = []
        save(m)
        try? FileManager.default.removeItem(at: sound(m.key))
        say("The meeting went to grndwrk. It is in the Inbox on the Mac.")
        return
      }
    }
  }
}

/// Watches touches on the app's window without taking part: never recognizes, never delays or cancels a touch.
/// Notes what was under the finger as it went down, and reports it when it lifts without moving: a tap.
final class TapWatcher: UIGestureRecognizer, UIGestureRecognizerDelegate {
  private let tapped: @MainActor (String, String) -> Void
  private var down: (point: CGPoint, at: Date)?
  /// What the finger went down on, and the screen then: read before the tap changes the screen.
  private var pending: (label: String, screen: String)?

  init(_ tapped: @escaping @MainActor (String, String) -> Void) {
    self.tapped = tapped
    super.init(target: nil, action: nil)
    cancelsTouchesInView = false
    delaysTouchesBegan = false
    delaysTouchesEnded = false
    delegate = self
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    guard touches.count == 1, let window = view as? UIWindow, let touch = touches.first else { return }
    down = (touch.location(in: window), Date())
    let point = touch.location(in: window)
    pending = MainActor.assumeIsolated {
      guard Meetings.isOn, let label = Inspector.control(at: point, in: window) else { return nil }
      return (label, Inspector.screen(of: window).name)
    }
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    defer {
      down = nil
      pending = nil
      state = .failed
    }
    guard let window = view as? UIWindow, let touch = touches.first, let down, let pending else { return }
    let p = touch.location(in: window)
    guard hypot(p.x - down.point.x, p.y - down.point.y) < 12, Date().timeIntervalSince(down.at) < 1 else { return }
    MainActor.assumeIsolated { tapped(pending.label, pending.screen) }
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    down = nil
    pending = nil
    state = .failed
  }

  func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
}

/// A completion that may be called more than once, resumed once.
private final class Once: @unchecked Sendable {
  private var done = false
  private let lock = NSLock()
  func take() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if done { return false }
    done = true
    return true
  }
}

private final class ExportBox: @unchecked Sendable {
  let session: AVAssetExportSession
  init(_ session: AVAssetExportSession) { self.session = session }
}
#endif
