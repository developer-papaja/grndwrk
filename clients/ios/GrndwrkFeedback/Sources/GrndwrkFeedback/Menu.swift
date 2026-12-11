#if canImport(UIKit)
import UIKit

/// The long-press menu's words, apart from UIKit, so the tests can hold them to Android's (Menu.kt).
enum MenuText {
  /// What the status line says about the connection.
  enum Kind: Equatable { case connected, notPaired, relay, store, offline, unknown }
  /// The one thing to do, when something is needed.
  enum Fix: Equatable { case pair, address, digits, storeAgain }

  static func line(_ kind: Kind, project: String) -> String {
    let name = project.isEmpty ? "grndwrk" : "\u{201C}\(project)\u{201D}"
    switch kind {
    case .connected: return "Connected to \(name)"
    case .notPaired: return "\(name) is not paired"
    case .relay: return "Through your team's relay"
    case .store: return "Through your team's store"
    case .offline: return "Not connected"
    case .unknown: return "Looking for grndwrk..."
    }
  }

  /// The status line with the comments that wait: "Connected to “Clinic” · 2 waiting". Never the address.
  static func status(_ kind: Kind, project: String, waiting: Int) -> String {
    line(kind, project: project) + (waiting > 0 ? " \u{00B7} \(waiting) waiting" : "")
  }

  /// What VoiceOver reads for the status line: "Connected to Clinic. 2 comments waiting. Opens settings."
  static func spoken(_ kind: Kind, project: String, waiting: Int) -> String {
    let words = line(kind, project: project).replacingOccurrences(of: "\u{201C}", with: "").replacingOccurrences(of: "\u{201D}", with: "")
    var parts = [words.hasSuffix("...") ? String(words.dropLast(3)) : words]
    if waiting > 0 { parts.append(waiting == 1 ? "1 comment waiting" : "\(waiting) comments waiting") }
    parts.append("Opens settings")
    return parts.joined(separator: ". ") + "."
  }

  /// The fix-it row: pairing first, then the team's store or relay refusing this phone, then typing the Mac's address.
  static func fix(_ kind: Kind, storeRefused: Bool, relayRefused: Bool, joinedTeam: Bool) -> Fix? {
    if kind == .notPaired { return .pair }
    if kind == .connected || kind == .unknown { return nil }
    if storeRefused { return .storeAgain }
    if relayRefused { return .digits }
    if kind == .offline, !joinedTeam { return .address }
    return nil
  }

  static func test(_ fixes: Int) -> String {
    fixes == 0 ? "Nothing to test" : fixes == 1 ? "Test 1 fix" : "Test \(fixes) fixes"
  }

  static func share(_ waiting: Int) -> String {
    "Share \(waiting) \(waiting == 1 ? "comment" : "comments") as a file"
  }

  /// How long the phone has recorded: 0:05, 12:04, 1:02:03.
  static func elapsed(_ seconds: Int) -> String {
    let s = max(0, seconds)
    let (h, m, r) = (s / 3600, s / 60 % 60, s % 60)
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, r) : String(format: "%d:%02d", m, r)
  }

  /// "Recording · Weekly check-in · 12:04", or "Recording · 0:05" without a title.
  static func recording(title: String, seconds: Int) -> String {
    let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
    return (["Recording"] + (title.isEmpty ? [] : [title]) + [elapsed(seconds)]).joined(separator: " \u{00B7} ")
  }

  /// What VoiceOver reads for the screen card's text, as TalkBack does: "This screen, Appointments. See the day."
  /// Who it is for is the row under it, read on its own.
  static func cardSpoken(title: String, purpose: String?) -> String {
    "This screen, \(stop(title)) \(stop(purposeOf(purpose)))"
  }

  /// The purpose, or what the card says without one.
  static func purposeOf(_ purpose: String?) -> String {
    let p = (purpose ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    return p.isEmpty ? noPurpose : p
  }
  static let noPurpose = "No purpose written yet."
  private static func stop(_ t: String) -> String {
    let t = t.trimmingCharacters(in: .whitespacesAndNewlines)
    return t.hasSuffix(".") || t.hasSuffix("!") || t.hasSuffix("?") ? t : t + "."
  }

  /// The row that opens who the screen is for, and why: "Who it is for", with the names as its value.
  static let whoTitle = "Who it is for"
  static func whoValue(_ names: [String]) -> String? {
    let names = names.filter { !$0.isEmpty }
    return names.isEmpty ? nil : names.joined(separator: ", ")
  }
  static func whoSpoken(_ names: [String]) -> String {
    ([whoTitle] + names.filter { !$0.isEmpty }).joined(separator: ", ")
  }
  /// Above a persona's jobs, in the opened card.
  static let jobsCaption = "What they come here to do"

  // Settings: four sections with headings.
  static let headings = ["Connection", "Your team", "Transcription", "The button"]

  /// How this phone reaches grndwrk on the Mac, for the Connection section's status row.
  enum Mac: Equatable { case connected, notPaired, offline, looking }
  /// The status row's title: the project's name, or "Your Mac" before grndwrk answered.
  static func macTitle(_ project: String) -> String { project.isEmpty ? "Your Mac" : project }
  static func macState(_ mac: Mac) -> String {
    switch mac {
    case .connected: return "Connected"
    case .notPaired: return "Not paired"
    case .offline: return "Not connected"
    case .looking: return "Looking..."
    }
  }
  static func connectionFooter(_ mac: Mac, team: Bool) -> String? {
    switch mac {
    case .notPaired: return "Pairing shows four digits here and in the map on the Mac."
    case .offline: return team ? "Comments go through your team for now." : "Start grndwrk with --lan on the Mac, on the same Wi-Fi. Comments wait on this phone."
    case .connected, .looking: return nil
    }
  }
  /// A status row as one element: "Vet Clinic, Connected, localhost:7940".
  static func statusSpoken(_ title: String, _ state: String, _ detail: String?) -> String {
    ([title, state] + (detail.flatMap { $0.isEmpty ? nil : [$0] } ?? [])).joined(separator: ", ")
  }

  static let teamNone = "For sending comments when you are away from the Mac."
  static func relayState(waiting: Bool) -> String { waiting ? "Waiting to be allowed" : "Joined" }
  static func storeState(refused: Bool) -> String { refused ? "Refused" : "Joined" }
  static let relayWaiting = "Tell the digits to whoever invited you. They allow this phone in the map."
  static let storeRefused = "The store no longer takes this phone's link. Ask your team for a new one."
  /// "Your digits, 4, 8, 2, 1": read one by one.
  static func digitsSpoken(_ digits: String) -> String { "Your digits, " + digits.map(String.init).joined(separator: ", ") }

  static func transcriptionFooter(phone: Bool) -> String {
    phone ? "Only the transcript goes to grndwrk. The sound stays on this phone until the meeting is sent or deleted."
      : "The sound goes to your Mac's Whisper when the phone is near it, and is deleted from the phone once the Mac has it."
  }
  /// Under each choice of Transcribe with.
  static func transcriberLine(phone: Bool) -> String {
    phone ? "You read it before it is sent." : "The sound goes to Whisper on your Mac."
  }

  static let hideFooter = "It comes back when the app is opened again."

  static let macRecords = "Your Mac is recording this meeting"

  /// A meeting transcribed on the phone, waiting to be read before it goes: "“Weekly check-in” is ready to read".
  static func toRead(_ title: String) -> String {
    let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
    return title.isEmpty ? "A meeting is ready to read" : "\u{201C}\(title)\u{201D} is ready to read"
  }

  static func picture(_ at: Date?) -> String {
    guard let at else { return "No picture yet" }
    return "Picture taken \(at.formatted(date: .omitted, time: .shortened))"
  }
}

/// A screen as the map has it, for the long-press menu's screen card.
struct ScreenAbout: Equatable {
  struct Persona: Equatable {
    var name: String
    var summary: String
    var jobs: [String]
  }
  var title: String
  var purpose: String
  var personas: [Persona]

  /// From `/api/feedback/screen`'s answer, or a screen from the team's status.
  init(_ found: [String: Any], name: String) {
    title = (found["title"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? name
    purpose = found["purpose"] as? String ?? ""
    personas = (found["personas"] as? [[String: Any]] ?? []).map {
      Persona(name: $0["name"] as? String ?? "", summary: $0["summary"] as? String ?? "", jobs: $0["jobs"] as? [String] ?? [])
    }.filter { !$0.name.isEmpty }
  }
}

// MARK: Pieces

/// Text that follows the person's text size: `size` at the default size.
@MainActor
func menuFont(_ size: CGFloat, _ weight: UIFont.Weight = .regular) -> UIFont {
  let style: UIFont.TextStyle = size >= 17 ? .body : size >= 15 ? .subheadline : size >= 13 ? .footnote : .caption1
  return UIFontMetrics(forTextStyle: style).scaledFont(for: .systemFont(ofSize: size, weight: weight))
}

@MainActor
private func menuLabel(_ size: CGFloat, _ weight: UIFont.Weight = .regular, color: UIColor = .label, lines: Int = 0) -> UILabel {
  let l = UILabel()
  l.font = menuFont(size, weight)
  l.adjustsFontForContentSizeCategory = true
  l.textColor = color
  l.numberOfLines = lines
  return l
}

@MainActor
private func chevron() -> UIImageView {
  let v = UIImageView(image: UIImage(systemName: "chevron.right", withConfiguration: UIImage.SymbolConfiguration(font: menuFont(13, .semibold))))
  v.tintColor = .tertiaryLabel
  v.setContentHuggingPriority(.required, for: .horizontal)
  v.setContentCompressionResistancePriority(.required, for: .horizontal)
  v.isAccessibilityElement = false
  return v
}

/// A rounded group on the sheet's background, in the card color.
@MainActor
private func group(_ content: UIView, color: UIColor = .secondarySystemGroupedBackground) -> UIView {
  let box = UIView()
  box.backgroundColor = color
  box.layer.cornerRadius = 12
  box.layer.cornerCurve = .continuous
  box.clipsToBounds = true
  content.translatesAutoresizingMaskIntoConstraints = false
  box.addSubview(content)
  NSLayoutConstraint.activate([
    content.topAnchor.constraint(equalTo: box.topAnchor),
    content.bottomAnchor.constraint(equalTo: box.bottomAnchor),
    content.leadingAnchor.constraint(equalTo: box.leadingAnchor),
    content.trailingAnchor.constraint(equalTo: box.trailingAnchor),
  ])
  return box
}

/// Something tapped that is not a UIButton: darker while pressed, read as one button.
@MainActor
class MenuControl: UIControl {
  var pressedColor = UIColor.systemFill
  private var restColor: UIColor?
  var action: (() -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = true
    accessibilityTraits = .button
    addAction(UIAction { [weak self] _ in self?.action?() }, for: .touchUpInside)
  }
  required init?(coder: NSCoder) { fatalError() }

  override var isHighlighted: Bool {
    didSet {
      guard isHighlighted != oldValue else { return }
      if isHighlighted { restColor = backgroundColor; backgroundColor = pressedColor } else { backgroundColor = restColor }
    }
  }
  override var isEnabled: Bool {
    didSet {
      alpha = isEnabled ? 1 : 0.4
      accessibilityTraits = isEnabled ? .button : [.button, .notEnabled]
    }
  }
}

/// A tile: an icon over a short label, 72 high, in the card color.
@MainActor
final class MenuTile: MenuControl {
  let icon = UIImageView()
  let label = menuLabel(13, .medium, lines: 2)

  init(id: String) {
    super.init(frame: .zero)
    accessibilityIdentifier = id
    backgroundColor = .secondarySystemGroupedBackground
    layer.cornerRadius = 12
    layer.cornerCurve = .continuous
    icon.contentMode = .scaleAspectFit
    icon.tintColor = .label
    icon.adjustsImageSizeForAccessibilityContentSizeCategory = true
    label.textAlignment = .center
    let stack = UIStackView(arrangedSubviews: [icon, label])
    stack.axis = .vertical
    stack.alignment = .center
    stack.spacing = 6
    stack.isUserInteractionEnabled = false
    stack.translatesAutoresizingMaskIntoConstraints = false
    addSubview(stack)
    NSLayoutConstraint.activate([
      heightAnchor.constraint(greaterThanOrEqualToConstant: 72),
      stack.centerYAnchor.constraint(equalTo: centerYAnchor),
      stack.topAnchor.constraint(greaterThanOrEqualTo: topAnchor, constant: 10),
      stack.leadingAnchor.constraint(greaterThanOrEqualTo: leadingAnchor, constant: 6),
      stack.centerXAnchor.constraint(equalTo: centerXAnchor),
    ])
  }
  required init?(coder: NSCoder) { fatalError() }

  func set(_ title: String, symbol: String, red: Bool = false, enabled: Bool = true) {
    label.text = title
    icon.image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(font: UIFontMetrics(forTextStyle: .title2).scaledFont(for: .systemFont(ofSize: 24))))
    let color: UIColor = red ? .systemRed : .label
    icon.tintColor = color
    label.textColor = color
    isEnabled = enabled
    accessibilityLabel = title
  }
}

/// A row in a list group: a title, a chevron, at least 48 high.
@MainActor
final class MenuRow: MenuControl {
  let title = menuLabel(15)

  init(_ text: String, id: String? = nil, action: @escaping () -> Void) {
    super.init(frame: .zero)
    accessibilityIdentifier = id
    self.action = action
    title.text = text
    accessibilityLabel = text
    let stack = UIStackView(arrangedSubviews: [title, chevron()])
    stack.alignment = .center
    stack.spacing = 8
    stack.isUserInteractionEnabled = false
    stack.translatesAutoresizingMaskIntoConstraints = false
    addSubview(stack)
    NSLayoutConstraint.activate([
      heightAnchor.constraint(greaterThanOrEqualToConstant: 48),
      stack.topAnchor.constraint(equalTo: topAnchor, constant: 12),
      stack.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -12),
      stack.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 16),
      stack.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -16),
    ])
  }
  required init?(coder: NSCoder) { fatalError() }
}

// MARK: The main page

/// The long press on the grndwrk button: where comments go, what needs doing, the three things people do,
/// what this screen is for in the map, and the comments. Settings are a page of their own (n_itzhv9).
@MainActor
final class MenuController: UIViewController {
  static let fit = UISheetPresentationController.Detent.Identifier("grndwrk.fit")

  private weak var overlay: OverlayController?
  private let screen: Inspector.Screen?
  private let scroll = UIScrollView()
  private let stack = UIStackView()

  // Status line
  private let statusLine = MenuControl()
  private let statusDot = UIView()
  private let statusText = menuLabel(15, lines: 0)
  private let gear = UIButton(type: .system)
  // Fix-it
  private let fixBox = UIStackView()
  private var fixGroup: UIView!
  // Meeting bar
  private let meetingText = menuLabel(13, .medium, lines: 0)
  private let meetingDot = UIView()
  private var markButton: UIButton!
  private var meetingGroup: UIView!
  private var meetingTimer: Timer?
  // Tiles
  private let tiles = UIStackView()
  private let commentTile = MenuTile(id: "grndwrk-menu-comment")
  private let testTile = MenuTile(id: "grndwrk-menu-test")
  private let meetingTile = MenuTile(id: "grndwrk-menu-meeting")
  // Screen card
  private var cardGroup: UIView!
  /// The caption, title and purpose: plain text, read as one element, never a button.
  private let cardTop = UIView()
  private let cardTitle = menuLabel(15, .semibold)
  private let cardPurpose = menuLabel(15, lines: 4)
  /// "Who it is for", the names as its value: the only thing that opens.
  private let whoRow = MenuControl()
  private let whoLine = UIView()
  private let whoValue = menuLabel(15, color: .secondaryLabel, lines: 1)
  /// The row's title and the names: side by side, or the names under it at the largest text sizes.
  private let whoTexts = UIStackView()
  private let cardChevron = UIImageView(image: UIImage(systemName: "chevron.down", withConfiguration: UIImage.SymbolConfiguration(font: menuFont(13, .semibold))))
  private let cardMore = UIStackView()
  private let pictureText = menuLabel(12, color: .secondaryLabel)
  private let pictureButton = UIButton(type: .system)
  private var about: ScreenAbout?
  private var loading = true
  /// "3 comments on this screen" and Show them here (n_ycyesy): only when there are some.
  private let hereRow = UIStackView()
  private let hereText = menuLabel(13, .medium, lines: 0)
  private var expanded = false
  // List
  private let listStack = UIStackView()

  init(overlay: OverlayController, screen: Inspector.Screen?) {
    self.overlay = overlay
    self.screen = screen
    super.init(nibName: nil, bundle: nil)
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemGroupedBackground
    // The sheet's own tint, not one the app or a partial detent gives it.
    view.tintColor = .systemBlue
    navigationItem.backButtonTitle = "Back"

    scroll.translatesAutoresizingMaskIntoConstraints = false
    scroll.alwaysBounceVertical = false
    view.addSubview(scroll)
    stack.axis = .vertical
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false
    scroll.addSubview(stack)
    NSLayoutConstraint.activate([
      scroll.topAnchor.constraint(equalTo: view.topAnchor),
      scroll.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      scroll.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      scroll.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      stack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 20),
      stack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor, constant: -16),
      stack.leadingAnchor.constraint(equalTo: scroll.frameLayoutGuide.leadingAnchor, constant: 16),
      stack.trailingAnchor.constraint(equalTo: scroll.frameLayoutGuide.trailingAnchor, constant: -16),
    ])

    buildStatus()
    buildFix()
    buildMeeting()
    buildTiles()
    buildCard()
    buildList()

    for name in [Connection.changed, Outbox.changed, Relay.changed, Store.changed, Meetings.changed, Snapshots.tookPicture] {
      NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.reload() }
      }
    }
    reload()
    loadAbout()
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    navigationController?.setNavigationBarHidden(true, animated: animated)
    reload()
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    fitSheet()
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    if navigationController?.topViewController !== self { navigationController?.setNavigationBarHidden(false, animated: animated) }
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    if presentingViewController == nil && navigationController?.presentingViewController == nil { meetingTimer?.invalidate() }
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    fitSheet()
  }

  override func traitCollectionDidChange(_ previous: UITraitCollection?) {
    super.traitCollectionDidChange(previous)
    layoutForTextSize()
  }

  /// The sheet as high as what it shows, up to the large one.
  private func fitSheet() {
    let width = view.bounds.width - 32
    guard width > 0 else { return }
    let height = stack.systemLayoutSizeFitting(CGSize(width: width, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel).height + 36
    guard abs(preferredContentSize.height - height) > 1 else { return }
    preferredContentSize = CGSize(width: view.bounds.width, height: height)
    if #available(iOS 16, *), let sheet = navigationController?.sheetPresentationController {
      sheet.animateChanges { sheet.invalidateDetents() }
    }
  }

  /// At the largest text sizes the tiles are rows across the whole width, one under the other.
  private func layoutForTextSize() {
    let big = traitCollection.preferredContentSizeCategory.isAccessibilityCategory
    tiles.axis = big ? .vertical : .horizontal
    fixBox.axis = big ? .vertical : .horizontal
    whoTexts.axis = big ? .vertical : .horizontal
    whoTexts.alignment = big ? .leading : .center
    whoValue.textAlignment = big ? .natural : .right
    whoValue.numberOfLines = big ? 0 : 1
  }

  // MARK: Building

  private func buildStatus() {
    statusDot.translatesAutoresizingMaskIntoConstraints = false
    statusDot.layer.cornerRadius = 4
    statusDot.isAccessibilityElement = false
    statusText.isAccessibilityElement = false
    let row = UIStackView(arrangedSubviews: [statusDot, statusText, chevron()])
    row.alignment = .center
    row.spacing = 8
    row.isUserInteractionEnabled = false
    row.translatesAutoresizingMaskIntoConstraints = false
    statusLine.addSubview(row)
    statusLine.layer.cornerRadius = 8
    statusLine.accessibilityIdentifier = "grndwrk-menu-status"
    statusLine.action = { [weak self] in self?.openSettings() }
    NSLayoutConstraint.activate([
      statusDot.widthAnchor.constraint(equalToConstant: 8),
      statusDot.heightAnchor.constraint(equalToConstant: 8),
      statusLine.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
      row.topAnchor.constraint(equalTo: statusLine.topAnchor, constant: 8),
      row.bottomAnchor.constraint(equalTo: statusLine.bottomAnchor, constant: -8),
      row.leadingAnchor.constraint(equalTo: statusLine.leadingAnchor, constant: 4),
      row.trailingAnchor.constraint(equalTo: statusLine.trailingAnchor, constant: -4),
    ])
    gear.setImage(UIImage(systemName: "gearshape", withConfiguration: UIImage.SymbolConfiguration(font: menuFont(17))), for: .normal)
    gear.tintColor = .secondaryLabel
    gear.accessibilityLabel = "Settings"
    gear.accessibilityIdentifier = "grndwrk-menu-settings"
    gear.addAction(UIAction { [weak self] _ in self?.openSettings() }, for: .touchUpInside)
    gear.translatesAutoresizingMaskIntoConstraints = false
    NSLayoutConstraint.activate([gear.widthAnchor.constraint(equalToConstant: 44), gear.heightAnchor.constraint(equalToConstant: 44)])
    let line = UIStackView(arrangedSubviews: [statusLine, gear])
    line.alignment = .center
    line.spacing = 4
    stack.addArrangedSubview(line)
  }

  private func buildFix() {
    fixBox.spacing = 8
    fixBox.distribution = .fillEqually
    fixBox.isLayoutMarginsRelativeArrangement = true
    fixBox.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12)
    fixGroup = group(fixBox)
    stack.addArrangedSubview(fixGroup)
  }

  private func buildMeeting() {
    let dot = meetingDot
    dot.backgroundColor = .systemRed
    dot.layer.cornerRadius = 4
    dot.translatesAutoresizingMaskIntoConstraints = false
    NSLayoutConstraint.activate([dot.widthAnchor.constraint(equalToConstant: 8), dot.heightAnchor.constraint(equalToConstant: 8)])
    var c = UIButton.Configuration.plain()
    c.title = "Mark this moment"
    c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = menuFont(15, .semibold); return a }
    let mark = UIButton(configuration: c)
    mark.accessibilityIdentifier = "grndwrk-menu-mark"
    mark.setContentHuggingPriority(.required, for: .horizontal)
    mark.setContentCompressionResistancePriority(.required, for: .horizontal)
    // While a meeting runs: Mark this moment. After the phone transcribed one: Read, before it goes to grndwrk.
    mark.addAction(UIAction { [weak self] _ in
      if Meetings.isOn {
        self?.close { overlay in
          Meetings.log("mark", title: overlay.appWindow().map { Inspector.screen(of: $0).name })
          overlay.flash("Marked")
        }
      } else if let m = Meetings.toRead {
        self?.close { $0.readTranscript(m.key) }
      }
    }, for: .touchUpInside)
    markButton = mark
    let row = UIStackView(arrangedSubviews: [dot, meetingText, mark])
    row.alignment = .center
    row.spacing = 8
    row.isLayoutMarginsRelativeArrangement = true
    row.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 4)
    row.heightAnchor.constraint(greaterThanOrEqualToConstant: 48).isActive = true
    meetingGroup = group(row)
    stack.addArrangedSubview(meetingGroup)
  }

  private func buildTiles() {
    tiles.spacing = 8
    tiles.distribution = .fillEqually
    commentTile.set("Comment", symbol: "text.bubble")
    commentTile.action = { [weak self] in self?.close { $0.startPicking() } }
    testTile.action = { [weak self] in self?.close { $0.showComments(.toTest) } }
    meetingTile.action = { [weak self] in
      if Meetings.isOn {
        self?.close { $0.flash(Meetings.stop()) }
      } else {
        self?.close { $0.startMeeting() }
      }
    }
    for t in [commentTile, testTile, meetingTile] { tiles.addArrangedSubview(t) }
    stack.addArrangedSubview(tiles)
    layoutForTextSize()
  }

  private func buildCard() {
    let caption = menuLabel(12, color: .secondaryLabel)
    caption.text = "This screen"
    // The purpose shows clearly when the menu opens: body text in the label color, up to four lines (n_itzhv9).
    let texts = UIStackView(arrangedSubviews: [caption, cardTitle, cardPurpose])
    texts.axis = .vertical
    texts.spacing = 2
    texts.setCustomSpacing(4, after: cardTitle)
    texts.isUserInteractionEnabled = false
    texts.translatesAutoresizingMaskIntoConstraints = false
    cardTop.addSubview(texts)
    cardTop.isAccessibilityElement = true
    cardTop.accessibilityTraits = .staticText
    cardTop.accessibilityIdentifier = "grndwrk-menu-screen"
    NSLayoutConstraint.activate([
      texts.topAnchor.constraint(equalTo: cardTop.topAnchor, constant: 12),
      texts.bottomAnchor.constraint(equalTo: cardTop.bottomAnchor, constant: -12),
      texts.leadingAnchor.constraint(equalTo: cardTop.leadingAnchor, constant: 16),
      texts.trailingAnchor.constraint(equalTo: cardTop.trailingAnchor, constant: -16),
    ])

    // Who it is for, and why: a row of its own that opens in place; the names are its value until it is open.
    let whoTitle = menuLabel(15)
    whoTitle.text = MenuText.whoTitle
    whoTitle.setContentHuggingPriority(.required, for: .horizontal)
    whoTitle.setContentCompressionResistancePriority(.required, for: .horizontal)
    whoValue.textAlignment = .right
    cardChevron.tintColor = .tertiaryLabel
    cardChevron.setContentHuggingPriority(.required, for: .horizontal)
    cardChevron.setContentCompressionResistancePriority(.required, for: .horizontal)
    cardChevron.contentMode = .center
    cardChevron.isAccessibilityElement = false
    cardChevron.translatesAutoresizingMaskIntoConstraints = false
    cardChevron.widthAnchor.constraint(equalToConstant: 20).isActive = true
    // The texts take the room the names leave when they are hidden, never the chevron.
    whoTexts.setContentHuggingPriority(.defaultLow, for: .horizontal)
    whoTexts.addArrangedSubview(whoTitle)
    whoTexts.addArrangedSubview(whoValue)
    whoTexts.spacing = 8
    let who = UIStackView(arrangedSubviews: [whoTexts, cardChevron])
    who.alignment = .center
    layoutForTextSize()
    who.spacing = 8
    who.isUserInteractionEnabled = false
    who.translatesAutoresizingMaskIntoConstraints = false
    whoRow.addSubview(who)
    whoRow.accessibilityIdentifier = "grndwrk-menu-who"
    whoRow.action = { [weak self] in self?.toggleCard() }
    NSLayoutConstraint.activate([
      whoRow.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
      who.topAnchor.constraint(equalTo: whoRow.topAnchor, constant: 11),
      who.bottomAnchor.constraint(equalTo: whoRow.bottomAnchor, constant: -11),
      who.leadingAnchor.constraint(equalTo: whoRow.leadingAnchor, constant: 16),
      who.trailingAnchor.constraint(equalTo: whoRow.trailingAnchor, constant: -16),
    ])
    let hair = UIView()
    hair.backgroundColor = .separator
    hair.translatesAutoresizingMaskIntoConstraints = false
    whoLine.addSubview(hair)
    NSLayoutConstraint.activate([
      whoLine.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale),
      hair.topAnchor.constraint(equalTo: whoLine.topAnchor), hair.bottomAnchor.constraint(equalTo: whoLine.bottomAnchor),
      hair.leadingAnchor.constraint(equalTo: whoLine.leadingAnchor, constant: 16), hair.trailingAnchor.constraint(equalTo: whoLine.trailingAnchor),
    ])
    // Each persona, opened under the row, each line read on its own by VoiceOver.
    cardMore.axis = .vertical
    cardMore.spacing = 14
    cardMore.isLayoutMarginsRelativeArrangement = true
    cardMore.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 16, bottom: 14, trailing: 16)

    let line = UIView()
    line.backgroundColor = .separator
    line.translatesAutoresizingMaskIntoConstraints = false
    line.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale).isActive = true
    var c = UIButton.Configuration.plain()
    c.title = "Take a picture"
    c.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 8, bottom: 10, trailing: 8)
    c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = menuFont(13, .semibold); return a }
    pictureButton.configuration = c
    pictureButton.accessibilityIdentifier = "grndwrk-menu-picture"
    pictureButton.setContentHuggingPriority(.required, for: .horizontal)
    pictureButton.addAction(UIAction { [weak self] _ in Snapshots.takeNow(window: self?.overlay?.appWindow()) }, for: .touchUpInside)
    let footer = UIStackView(arrangedSubviews: [pictureText, pictureButton])
    footer.alignment = .center
    footer.spacing = 8
    footer.isLayoutMarginsRelativeArrangement = true
    footer.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 8)
    footer.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
    // Without pictures of screens (turned off in the app) the footer is left out.
    line.isHidden = !Snapshots.enabled
    footer.isHidden = !Snapshots.enabled
    var show = UIButton.Configuration.plain()
    show.title = PlaceText.showThemHere
    show.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 8, bottom: 10, trailing: 8)
    show.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = menuFont(13, .semibold); return a }
    let showHere = UIButton(configuration: show, primaryAction: UIAction { [weak self] _ in self?.close { $0.here.start() } })
    showHere.accessibilityIdentifier = "grndwrk-menu-here"
    showHere.setContentHuggingPriority(.required, for: .horizontal)
    showHere.setContentCompressionResistancePriority(.required, for: .horizontal)
    hereText.accessibilityIdentifier = "grndwrk-menu-here-count"
    for v in [hereText, showHere] { hereRow.addArrangedSubview(v) }
    hereRow.alignment = .center
    hereRow.spacing = 8
    hereRow.isLayoutMarginsRelativeArrangement = true
    hereRow.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 8)
    hereRow.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
    hereRow.isHidden = true
    let card = UIStackView(arrangedSubviews: [cardTop, whoLine, whoRow, cardMore, hereRow, line, footer])
    card.axis = .vertical
    cardGroup = group(card)
    cardGroup.isHidden = screen == nil
    stack.addArrangedSubview(cardGroup)
  }

  private func buildList() {
    listStack.axis = .vertical
    stack.addArrangedSubview(group(listStack))
  }

  // MARK: Showing

  func reload() {
    guard isViewLoaded, let overlay else { return }
    let kind = overlay.statusKind()
    let project = Connection.project ?? {
      if case .needsCode(let p, _) = Connection.state { return p }
      return ""
    }()
    let waiting = Outbox.count
    statusText.text = MenuText.status(kind, project: project, waiting: waiting)
    statusDot.backgroundColor = Self.color(kind)
    statusLine.accessibilityLabel = MenuText.spoken(kind, project: project, waiting: waiting)

    // Fix-it
    for v in fixBox.arrangedSubviews { v.removeFromSuperview() }
    let fix = MenuText.fix(kind, storeRefused: Store.joined?.refused != nil, relayRefused: Store.joined == nil && Relay.joined?.refused != nil, joinedTeam: Relay.joined != nil || Store.joined != nil)
    switch fix {
    case .pair:
      fixBox.addArrangedSubview(fixButton("Pair with the Mac", filled: true) { $0.pair() })
      fixBox.addArrangedSubview(fixButton("Enter pairing code", filled: false) { $0.askForCode() })
    case .address: fixBox.addArrangedSubview(fixButton("Connect with the Mac's address", filled: true) { $0.askForAddress() })
    case .digits: fixBox.addArrangedSubview(fixButton("Show the digits to be allowed", filled: true) { $0.showDigits() })
    case .storeAgain: fixBox.addArrangedSubview(fixButton("Join again with a store link", filled: true) { $0.joinRelay() })
    case nil: break
    }
    fixGroup.isHidden = fix == nil
    fixGroup.backgroundColor = Self.color(kind).withAlphaComponent(0.14)

    // Meeting
    let toRead = Meetings.isOn ? nil : Meetings.toRead
    meetingGroup.isHidden = !Meetings.isOn && toRead == nil
    meetingDot.backgroundColor = toRead == nil ? .systemRed : .systemBlue
    markButton.configuration?.title = toRead == nil ? "Mark this moment" : "Read"
    markButton.accessibilityIdentifier = toRead == nil ? "grndwrk-menu-mark" : "grndwrk-menu-read"
    markButton.accessibilityLabel = toRead.map { "Read \(MenuText.toRead($0.title))" }
    updateMeetingText()
    if Meetings.recording != nil, meetingTimer == nil {
      meetingTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
        MainActor.assumeIsolated { self?.updateMeetingText() }
      }
    } else if Meetings.recording == nil {
      meetingTimer?.invalidate()
      meetingTimer = nil
    }

    // Tiles
    let fixes = Guide.all.count
    testTile.set(MenuText.test(fixes), symbol: "checkmark.seal", enabled: fixes > 0)
    if Meetings.joined != nil {
      meetingTile.set("Leave the meeting", symbol: "rectangle.portrait.and.arrow.right")
    } else if Meetings.recording != nil {
      meetingTile.set("Stop the meeting", symbol: "stop.circle", red: true)
    } else {
      meetingTile.set("Start a meeting", symbol: "mic")
    }

    // Card
    showCard()
    if let screen {
      let key = screen.component ?? screen.name
      pictureText.text = MenuText.picture(Snapshots.takenAt(key))
    }
    var connected = false
    if case .connected = Connection.state { connected = true }
    pictureButton.isHidden = !(connected && Snapshots.enabled)

    // List
    for v in listStack.arrangedSubviews { v.removeFromSuperview() }
    listStack.addArrangedSubview(MenuRow("Show comments", id: "grndwrk-menu-comments") { [weak self] in self?.close { $0.showComments() } })
    if waiting > 0 {
      listStack.addArrangedSubview(separator())
      listStack.addArrangedSubview(MenuRow(MenuText.share(waiting), id: "grndwrk-menu-share") { [weak self] in self?.close { $0.share() } })
    }
    view.setNeedsLayout()
  }

  private func updateMeetingText() {
    if let m = Meetings.recording {
      let seconds = Int(Date().timeIntervalSince1970 - Double(m.started) / 1000)
      meetingText.text = MenuText.recording(title: m.title, seconds: seconds)
    } else if Meetings.joined != nil {
      meetingText.text = MenuText.macRecords
    } else if let m = Meetings.toRead {
      meetingText.text = MenuText.toRead(m.title)
    }
  }

  private func showCard() {
    guard let screen else { return }
    cardTitle.text = about?.title ?? screen.name
    let names = about?.personas.map(\.name) ?? []
    let expandable = !loading && !names.isEmpty
    // Loading reserves a line the answer fills. No purpose says so, in grey.
    let hasPurpose = !(about?.purpose ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    cardPurpose.text = loading ? "Loading..." : MenuText.purposeOf(about?.purpose)
    cardPurpose.textColor = loading || !hasPurpose ? .secondaryLabel : .label
    // Four lines while closed; in full when open, or when there is nothing to open.
    cardPurpose.numberOfLines = expanded || !expandable ? 0 : 4
    // The map did not answer (or does not know the screen): only its name, never "No purpose written yet."
    cardPurpose.isHidden = !loading && about == nil
    cardTop.accessibilityLabel = !loading && about == nil ? "This screen, \(cardTitle.text ?? screen.name)."
      : MenuText.cardSpoken(title: cardTitle.text ?? screen.name, purpose: loading ? "Loading..." : about?.purpose)

    whoLine.isHidden = !expandable
    whoRow.isHidden = !expandable
    whoValue.text = MenuText.whoValue(names)
    whoValue.isHidden = expanded
    cardChevron.transform = expanded ? CGAffineTransform(rotationAngle: .pi) : .identity
    whoRow.accessibilityLabel = MenuText.whoSpoken(names)
    whoRow.accessibilityValue = expanded ? "Expanded" : "Collapsed"
    whoRow.accessibilityHint = expanded ? "Hides why" : "Shows why"

    for v in cardMore.arrangedSubviews { v.removeFromSuperview() }
    cardMore.isHidden = !expanded
    guard expanded, let about else { return }
    for p in about.personas {
      let one = UIStackView()
      one.axis = .vertical
      one.spacing = 2
      let name = menuLabel(15, .semibold)
      name.text = p.name
      name.accessibilityTraits = .header
      one.addArrangedSubview(name)
      if !p.summary.isEmpty {
        let s = menuLabel(15, color: .secondaryLabel)
        s.text = p.summary
        one.addArrangedSubview(s)
      }
      if !p.jobs.isEmpty {
        let c = menuLabel(12, color: .secondaryLabel)
        c.text = MenuText.jobsCaption
        one.addArrangedSubview(c)
        one.setCustomSpacing(6, after: one.arrangedSubviews[one.arrangedSubviews.count - 2])
        for job in p.jobs {
          let j = menuLabel(15)
          j.text = "\u{2022} \(job)"
          one.addArrangedSubview(j)
        }
      }
      cardMore.addArrangedSubview(one)
    }
  }

  private func loadAbout() {
    guard let screen else { return }
    Task { [weak self] in
      let found = await Outbox.screenAbout(screen)
      guard let self else { return }
      if let overlay = self.overlay {
        await overlay.here.load()
        let n = overlay.here.countHere()
        self.hereText.text = PlaceText.onThisScreen(n)
        self.hereRow.isHidden = n == 0
        self.hereRow.axis = self.traitCollection.preferredContentSizeCategory.isAccessibilityCategory ? .vertical : .horizontal
        self.hereRow.alignment = self.hereRow.axis == .vertical ? .leading : .center
      }
      self.about = found
      self.loading = false
      self.showCard()
      self.view.setNeedsLayout()
    }
  }

  private func toggleCard() {
    guard !(about?.personas.isEmpty ?? true) else { return }
    expanded.toggle()
    showCard()
    UIAccessibility.post(notification: .layoutChanged, argument: whoRow)
    if let sheet = navigationController?.sheetPresentationController {
      sheet.animateChanges {
        if #available(iOS 16, *) {
          sheet.selectedDetentIdentifier = expanded ? .large : Self.fit
        } else {
          sheet.selectedDetentIdentifier = expanded ? .large : .medium
        }
      }
    }
  }

  private func fixButton(_ title: String, filled: Bool, _ action: @escaping (OverlayController) -> Void) -> UIButton {
    var c: UIButton.Configuration = filled ? .filled() : .plain()
    c.title = title
    c.cornerStyle = .medium
    c.titleAlignment = .center
    c.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12)
    c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = menuFont(15, .semibold); return a }
    let b = UIButton(configuration: c)
    b.titleLabel?.numberOfLines = 0
    b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
    b.addAction(UIAction { [weak self] _ in self?.close(then: action) }, for: .touchUpInside)
    return b
  }

  private func separator() -> UIView {
    let wrap = UIView()
    let line = UIView()
    line.backgroundColor = .separator
    line.translatesAutoresizingMaskIntoConstraints = false
    wrap.addSubview(line)
    NSLayoutConstraint.activate([
      wrap.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale),
      line.topAnchor.constraint(equalTo: wrap.topAnchor), line.bottomAnchor.constraint(equalTo: wrap.bottomAnchor),
      line.leadingAnchor.constraint(equalTo: wrap.leadingAnchor, constant: 16), line.trailingAnchor.constraint(equalTo: wrap.trailingAnchor),
    ])
    return wrap
  }

  static func color(_ kind: MenuText.Kind) -> UIColor {
    switch kind {
    case .connected: return .systemGreen
    case .notPaired: return .systemOrange
    case .relay, .store: return .systemBlue
    case .offline, .unknown: return .systemGray
    }
  }

  private func openSettings() {
    navigationController?.pushViewController(MenuSettingsController(overlay: overlay), animated: true)
  }

  /// Close the sheet, then do it: what it opens, and the messages it shows, are over the app, not behind the sheet.
  private func close(then action: @escaping (OverlayController) -> Void) {
    guard let overlay else { return }
    meetingTimer?.invalidate()
    meetingTimer = nil
    overlay.dismiss(animated: true) { action(overlay) }
  }
}

// MARK: Settings

/// Settings, pushed from the status line or the gear: the connection, the team, meetings, and hiding the button.
@MainActor
final class MenuSettingsController: UITableViewController {
  /// What a row is: where things stand (read only, a dot and the state in words), a value to read,
  /// an action in the tint, a page of choices, or something that takes away (red, asked first).
  private enum Style { case status(UIColor), value, action, page, red }
  private struct Row {
    var title: String
    var value: String? = nil
    var detail: String? = nil
    var style: Style = .action
    var id: String? = nil
    var spoken: String? = nil
    var action: () -> Void = {}
    var tappable: Bool {
      switch style { case .status, .value: return false; default: return true }
    }
  }
  private struct Section {
    var header: String?
    var footer: String?
    var rows: [Row]
  }

  private weak var overlay: OverlayController?
  private var sections: [Section] = []

  init(overlay: OverlayController?) {
    self.overlay = overlay
    super.init(style: .insetGrouped)
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    title = "Settings"
    // Opaque, as the main page is: the page it was pushed from never shows through.
    tableView.backgroundColor = .systemGroupedBackground
    tableView.register(UITableViewCell.self, forCellReuseIdentifier: "s")
    for name in [Connection.changed, Outbox.changed, Relay.changed, Store.changed, Meetings.changed] {
      NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.reload() }
      }
    }
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    navigationController?.setNavigationBarHidden(false, animated: animated)
    reload()
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    let height = tableView.contentSize.height + (navigationController?.navigationBar.frame.height ?? 56) + 16
    guard abs(preferredContentSize.height - height) > 1 else { return }
    preferredContentSize = CGSize(width: view.bounds.width, height: height)
    if #available(iOS 16, *), let sheet = navigationController?.sheetPresentationController {
      sheet.animateChanges { sheet.invalidateDetents() }
    }
  }

  private func reload() {
    guard let overlay else { return }
    _ = overlay
    let h = MenuText.headings
    let team = Relay.joined != nil || Store.joined != nil
    var list: [Section] = []

    // Connection: where this phone stands with grndwrk on the Mac, then only what can be done from there.
    let mac: MenuText.Mac
    var project = Connection.project ?? ""
    var detail: String?
    switch Connection.state {
    case .connected(let p, let host): mac = .connected; project = p; detail = host
    case .needsCode(let p, let host): mac = .notPaired; project = p; detail = host
    case .offline(let why): mac = .offline; detail = why
    case .unknown: mac = .looking
    }
    let macColor: UIColor = mac == .connected ? .systemGreen : mac == .notPaired ? .systemOrange : .systemGray
    let macTitle = MenuText.macTitle(project)
    var connection = [Row(title: macTitle, value: MenuText.macState(mac), detail: detail, style: .status(macColor), id: "grndwrk-settings-mac",
      spoken: MenuText.statusSpoken(macTitle, MenuText.macState(mac), detail))]
    if mac == .notPaired {
      connection.append(Row(title: "Pair with the Mac") { [weak self] in self?.close { $0.pair() } })
      connection.append(Row(title: "Enter pairing code") { [weak self] in self?.close { $0.askForCode() } })
    } else {
      connection.append(Row(title: "Connect with the Mac's address") { [weak self] in self?.close { $0.askForAddress() } })
    }
    list.append(Section(header: h[0], footer: MenuText.connectionFooter(mac, team: team), rows: connection))

    // Your team: the relay or the store this phone joined, each with its state, or Join.
    var teamRows: [Row] = []
    var teamFooter: String?
    if let relay = Relay.joined {
      let waiting = relay.refused != nil
      let host = URL(string: relay.url)?.host ?? relay.url
      let state = MenuText.relayState(waiting: waiting)
      teamRows.append(Row(title: "Relay", value: state, detail: host, style: .status(waiting ? .systemOrange : .systemGreen), id: "grndwrk-settings-relay",
        spoken: MenuText.statusSpoken("Relay", state, host)))
      if waiting {
        teamRows.append(Row(title: "Your digits", value: relay.digits, style: .value, id: "grndwrk-settings-digits", spoken: MenuText.digitsSpoken(relay.digits)))
        teamFooter = MenuText.relayWaiting
      }
      teamRows.append(Row(title: "Leave the relay", style: .red) { [weak self] in self?.close { $0.leaveRelay() } })
    }
    if let store = Store.joined {
      let refused = store.refused != nil
      let state = MenuText.storeState(refused: refused)
      teamRows.append(Row(title: "Store", value: state, detail: Store.host, style: .status(refused ? .systemRed : .systemGreen), id: "grndwrk-settings-store",
        spoken: MenuText.statusSpoken("Store", state, Store.host)))
      if refused {
        teamRows.append(Row(title: "Join again with a store link") { [weak self] in self?.close { $0.joinRelay() } })
        teamFooter = MenuText.storeRefused
      }
      teamRows.append(Row(title: "Leave your team's store", style: .red) { [weak self] in self?.close { $0.leaveStore() } })
    }
    if !team {
      teamRows.append(Row(title: "Join with a store link or invite") { [weak self] in self?.close { $0.joinRelay() } })
      teamFooter = MenuText.teamNone
    }
    list.append(Section(header: h[1], footer: teamFooter, rows: teamRows))

    // Transcription: who turns a meeting this phone records into text, and in which language.
    let phone = Meetings.transcriber == "phone"
    var transcription = [Row(title: "Transcribe with", value: phone ? "This phone" : "My Mac's Whisper", style: .page) { [weak self] in
      self?.navigationController?.pushViewController(TranscriberController(), animated: true)
    }]
    if phone {
      transcription.append(Row(title: "Language", value: Meetings.languageChoice, style: .page) { [weak self] in
        self?.navigationController?.pushViewController(LanguageController(), animated: true)
      })
    }
    list.append(Section(header: h[2], footer: MenuText.transcriptionFooter(phone: phone), rows: transcription))

    list.append(Section(header: h[3], footer: MenuText.hideFooter, rows: [Row(title: "Hide the grndwrk button", style: .red) { [weak self] in self?.close { $0.confirmHide() } }]))
    sections = list
    tableView.reloadData()
  }

  private func close(then action: @escaping (OverlayController) -> Void) {
    guard let overlay else { return }
    overlay.dismiss(animated: true) { action(overlay) }
  }

  override func numberOfSections(in tableView: UITableView) -> Int { sections.count }
  override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { sections[section].rows.count }
  override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? { sections[section].header }
  override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? { sections[section].footer }

  override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let row = sections[indexPath.section].rows[indexPath.row]
    let cell = tableView.dequeueReusableCell(withIdentifier: "s", for: indexPath)
    let big = traitCollection.preferredContentSizeCategory.isAccessibilityCategory
    cell.accessoryView = nil
    cell.accessoryType = .none
    var content: UIListContentConfiguration
    switch row.style {
    case .status(let color):
      // The project or team on top, the address under it, the state in words on the right (under it all at the largest sizes).
      content = .subtitleCell()
      content.text = row.title
      content.secondaryText = big ? ([row.value, row.detail].compactMap { $0 }.joined(separator: "\n")) : row.detail
      content.secondaryTextProperties.color = .secondaryLabel
      content.secondaryTextProperties.font = menuFont(15)
      content.textProperties.font = menuFont(17, .semibold)
      if !big { cell.accessoryView = Self.state(row.value ?? "", color: color) }
      else { content.image = UIImage(systemName: "circle.fill"); content.imageProperties.tintColor = color; content.imageProperties.maximumSize = CGSize(width: 10, height: 10) }
    case .value:
      content = .valueCell()
      content.text = row.title
      content.secondaryText = row.value
      content.textProperties.font = menuFont(17)
      content.secondaryTextProperties.font = .monospacedDigitSystemFont(ofSize: UIFontMetrics(forTextStyle: .body).scaledValue(for: 17), weight: .semibold)
      content.secondaryTextProperties.color = .label
      if big { content.prefersSideBySideTextAndSecondaryText = false }
    default:
      content = .valueCell()
      content.text = row.title
      content.secondaryText = row.value
      content.textProperties.font = menuFont(17)
      content.secondaryTextProperties.font = menuFont(17)
      if big { content.prefersSideBySideTextAndSecondaryText = false }
    }
    content.textProperties.adjustsFontForContentSizeCategory = true
    content.secondaryTextProperties.adjustsFontForContentSizeCategory = true
    switch row.style {
    case .action: content.textProperties.color = .systemBlue
    case .red: content.textProperties.color = .systemRed
    default: content.textProperties.color = .label
    }
    cell.contentConfiguration = content
    if case .page = row.style { cell.accessoryType = .disclosureIndicator }
    cell.selectionStyle = row.tappable ? .default : .none
    cell.accessibilityIdentifier = row.id
    cell.accessibilityLabel = row.spoken
    cell.accessibilityTraits = row.tappable ? .button : .staticText
    return cell
  }

  /// "● Connected": the state in words with its dot, as a status row's accessory.
  private static func state(_ text: String, color: UIColor) -> UIView {
    let dot = UIView()
    dot.backgroundColor = color
    dot.layer.cornerRadius = 4
    dot.translatesAutoresizingMaskIntoConstraints = false
    NSLayoutConstraint.activate([dot.widthAnchor.constraint(equalToConstant: 8), dot.heightAnchor.constraint(equalToConstant: 8)])
    let label = UILabel()
    label.text = text
    label.font = menuFont(15)
    label.adjustsFontForContentSizeCategory = true
    label.textColor = .secondaryLabel
    let stack = UIStackView(arrangedSubviews: [dot, label])
    stack.alignment = .center
    stack.spacing = 6
    stack.frame.size = stack.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize)
    return stack
  }

  override func tableView(_ tableView: UITableView, willDisplayHeaderView view: UIView, forSection section: Int) {
    // Section headings read as headings by VoiceOver.
    view.accessibilityTraits.insert(.header)
  }

  override func tableView(_ tableView: UITableView, shouldHighlightRowAt indexPath: IndexPath) -> Bool {
    sections[indexPath.section].rows[indexPath.row].tappable
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    tableView.deselectRow(at: indexPath, animated: true)
    let row = sections[indexPath.section].rows[indexPath.row]
    if row.tappable { row.action() }
  }
}

/// Who transcribes a meeting the phone records: the phone, or the Whisper on the person's Mac.
@MainActor
final class TranscriberController: UITableViewController {
  private let choices = [("phone", "This phone"), ("mac", "My Mac's Whisper")]

  init() { super.init(style: .insetGrouped) }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    title = "Transcribe with"
    tableView.backgroundColor = .systemGroupedBackground
    tableView.register(UITableViewCell.self, forCellReuseIdentifier: "t")
  }

  override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { choices.count }

  override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
    MenuText.transcriptionFooter(phone: Meetings.transcriber == "phone")
  }

  override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let cell = tableView.dequeueReusableCell(withIdentifier: "t", for: indexPath)
    var content = UIListContentConfiguration.subtitleCell()
    content.text = choices[indexPath.row].1
    content.secondaryText = MenuText.transcriberLine(phone: choices[indexPath.row].0 == "phone")
    content.textProperties.font = menuFont(17)
    content.secondaryTextProperties.font = menuFont(15)
    content.secondaryTextProperties.color = .secondaryLabel
    cell.contentConfiguration = content
    cell.accessoryType = Meetings.transcriber == choices[indexPath.row].0 ? .checkmark : .none
    cell.accessibilityTraits = Meetings.transcriber == choices[indexPath.row].0 ? [.button, .selected] : .button
    return cell
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    Meetings.transcriber = choices[indexPath.row].0
    navigationController?.popViewController(animated: true)
  }
}
#endif
