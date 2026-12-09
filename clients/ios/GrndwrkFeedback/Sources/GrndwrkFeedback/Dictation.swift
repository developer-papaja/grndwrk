#if canImport(UIKit)
import AVFoundation
import Speech
import UIKit

/// Speak a comment instead of typing it. Uses Apple's speech recognition, on
/// the device when it can. Needs two keys in the app's debug Info.plist,
/// NSMicrophoneUsageDescription and NSSpeechRecognitionUsageDescription;
/// without them iOS would stop the app, so the mic explains what to add instead.
@MainActor
final class Dictation {
  static var allowed: Bool {
    ["NSMicrophoneUsageDescription", "NSSpeechRecognitionUsageDescription"].allSatisfy { Bundle.main.object(forInfoDictionaryKey: $0) != nil }
  }

  /// The languages to speak in: the person's preferred ones that speech recognition knows.
  static var languages: [Locale] {
    let supported = SFSpeechRecognizer.supportedLocales()
    var seen = Set<String>()
    return Locale.preferredLanguages
      .compactMap { id -> Locale? in
        let locale = Locale(identifier: id)
        if supported.contains(locale) { return locale }
        // "sv" or "sv-US": the phone's own region for that language when it is supported, else the first one.
        let language = id.split(separator: "-").first.map(String.init) ?? id
        func inRegion(_ region: String?) -> Locale? {
          guard let region else { return nil }
          return supported.first { $0.identifier == "\(language)-\(region)" || $0.identifier == "\(language)_\(region)" }
        }
        if let own = inRegion(Locale.current.regionCode) { return own }
        // Not in the phone's region (English in Sweden): the language's most likely one (en-US, sv-SE).
        if #available(iOS 16, *), let likely = inRegion(Locale.Language(identifier: language).maximalIdentifier.split(separator: "-").last.map(String.init)) { return likely }
        return supported.filter { $0.identifier.hasPrefix(language + "-") || $0.identifier.hasPrefix(language + "_") }.sorted { $0.identifier < $1.identifier }.first
      }
      .filter { seen.insert($0.identifier).inserted }
  }

  private static let languageKey = "GrndwrkFeedback.language"
  static var language: Locale {
    get {
      let saved = UserDefaults.standard.string(forKey: languageKey)
      return languages.first { $0.identifier == saved } ?? languages.first ?? Locale.current
    }
    set { UserDefaults.standard.set(newValue.identifier, forKey: languageKey) }
  }

  private let engine = AVAudioEngine()
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var previous: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?
  private(set) var running = false

  /// Listen, and call `heard` with everything recognized so far. `ended` gets
  /// a reason when it could not start or stopped by itself on an error.
  /// On the device first, when the phone can; when that fails at once, before
  /// anything was heard (the language is not on the phone for listening
  /// offline), once more online, as on Android, calling `online` so the person
  /// is told that what they say goes to Apple's speech service.
  func start(heard: @escaping (String) -> Void, ended: @escaping (String?) -> Void, online: @escaping () -> Void = {}, onDevice: Bool = true) async {
    guard !running else { return }
    let speech = await withCheckedContinuation { (done: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in
      SFSpeechRecognizer.requestAuthorization { done.resume(returning: $0) }
    }
    guard speech == .authorized else { return ended("Speech recognition is off for this app. Turn it on in Settings > Privacy & Security > Speech Recognition.") }
    guard await Self.microphone() else { return ended("The microphone is off for this app. Turn it on in Settings > Privacy & Security > Microphone.") }
    // Why it cannot listen, in words a person can act on, as on Android.
    let name = (Self.language.localizedString(forIdentifier: Self.language.identifier) ?? Self.language.identifier).capitalized(with: Self.language)
    guard let recognizer = SFSpeechRecognizer(locale: Self.language) else {
      return ended("Speech in \(name) is not on this phone. Pick another language with the language button.")
    }
    guard recognizer.isAvailable else {
      return ended("Speech in \(name) needs the internet here, and none was reached. Try again online, or use the keyboard's own mic meanwhile.")
    }

    let session = AVAudioSession.sharedInstance()
    previous = (session.category, session.mode, session.categoryOptions)
    do {
      try session.setCategory(.record, mode: .measurement, options: .duckOthers)
      try session.setActive(true, options: .notifyOthersOnDeactivation)
    } catch {
      restore()
      return ended("The microphone could not start.")
    }

    let request = SFSpeechAudioBufferRecognitionRequest()
    request.shouldReportPartialResults = true
    let local = onDevice && recognizer.supportsOnDeviceRecognition
    if local { request.requiresOnDeviceRecognition = true } else { online() }
    let began = Date()
    self.request = request
    let input = engine.inputNode
    input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0), block: Self.feed(request))
    engine.prepare()
    do {
      try engine.start()
    } catch {
      stop()
      return ended("The microphone could not start.")
    }
    running = true
    task = recognizer.recognitionTask(with: request, resultHandler: Self.results { [weak self] text, final, failed in
      MainActor.assumeIsolated {
        guard let self, self.running else { return }
        if let text { heard(text) }
        if final || failed {
          self.stop()
          // Failed on the device at once, nothing heard: the language is not there for listening offline. Online, once.
          if local && failed && text == nil && Date().timeIntervalSince(began) < 2 {
            Task { await self.start(heard: heard, ended: ended, online: online, onDevice: false) }
            return
          }
          ended(failed && text == nil ? "Nothing was heard." : nil)
        }
      }
    })
  }

  func stop() {
    running = false
    if engine.isRunning { engine.stop() }
    engine.inputNode.removeTap(onBus: 0)
    request?.endAudio()
    task?.finish()
    request = nil
    task = nil
    restore()
  }

  /// Give the app its own audio setup back.
  private func restore() {
    guard let (category, mode, options) = previous else { return }
    previous = nil
    let session = AVAudioSession.sharedInstance()
    try? session.setActive(false, options: .notifyOthersOnDeactivation)
    try? session.setCategory(category, mode: mode, options: options)
  }

  private static func microphone() async -> Bool {
    await withCheckedContinuation { (done: CheckedContinuation<Bool, Never>) in
      if #available(iOS 17, *) {
        AVAudioApplication.requestRecordPermission { done.resume(returning: $0) }
      } else {
        AVAudioSession.sharedInstance().requestRecordPermission { done.resume(returning: $0) }
      }
    }
  }

  // Audio and results arrive on other threads. These are built outside the
  // main actor, so they never claim to run on it.
  nonisolated private static func feed(_ request: SFSpeechAudioBufferRecognitionRequest) -> AVAudioNodeTapBlock {
    { buffer, _ in request.append(buffer) }
  }

  nonisolated private static func results(_ handle: @escaping @Sendable (String?, Bool, Bool) -> Void) -> (SFSpeechRecognitionResult?, Error?) -> Void {
    { result, error in
      let text = result?.bestTranscription.formattedString
      let final = result?.isFinal ?? false
      let failed = error != nil
      DispatchQueue.main.async { handle(text, final, failed) }
    }
  }
}
#endif
