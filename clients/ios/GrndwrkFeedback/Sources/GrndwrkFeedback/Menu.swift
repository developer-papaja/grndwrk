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

  /// What VoiceOver reads for the screen card, as TalkBack does: "This screen, Appointments. See the day. For Vet."
  static func cardSpoken(title: String, purpose: String?, personas: [String]) -> String {
    var parts = ["This screen, \(title)."]
    if let purpose, !purpose.isEmpty { parts.append(purpose) }
    if let names = forLine(personas) { parts.append(names + ".") }
    return parts.joined(separator: " ")
  }

  static let macRecords = "Your Mac is recording this meeting"

  /// A meeting transcribed on the phone, waiting to be read before it goes: "“Weekly check-in” is ready to read".
  static func toRead(_ title: String) -> String {
    let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
    return title.isEmpty ? "A meeting is ready to read" : "\u{201C}\(title)\u{201D} is ready to read"
  }

  /// "For Clinic coordinator, Vet", or nothing without personas.
  static func forLine(_ names: [String]) -> String? {
    let names = names.filter { !$0.isEmpty }
    return names.isEmpty ? nil : "For " + names.joined(separator: ", ")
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
  private let cardTop = MenuControl()
  private let cardTitle = menuLabel(15, .semibold)
  private let cardPurpose = menuLabel(13, color: .secondaryLabel, lines: 2)
  private let cardFor = menuLabel(13, color: .secondaryLabel, lines: 1)
  private let cardChevron = chevron()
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
    let texts = UIStackView(arrangedSubviews: [caption, cardTitle, cardPurpose, cardFor])
    texts.axis = .vertical
    texts.spacing = 2
    texts.setCustomSpacing(4, after: cardTitle)
    // Who it is for, opened under the card's button, each line read on its own by VoiceOver.
    cardMore.axis = .vertical
    cardMore.spacing = 10
    cardMore.isLayoutMarginsRelativeArrangement = true
    cardMore.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 16, bottom: 12, trailing: 16)
    let top = UIStackView(arrangedSubviews: [texts, cardChevron])
    top.alignment = .center
    top.spacing = 8
    top.isUserInteractionEnabled = false
    top.translatesAutoresizingMaskIntoConstraints = false
    cardTop.addSubview(top)
    cardTop.accessibilityIdentifier = "grndwrk-menu-screen"
    cardTop.action = { [weak self] in self?.toggleCard() }
    NSLayoutConstraint.activate([
      top.topAnchor.constraint(equalTo: cardTop.topAnchor, constant: 12),
      top.bottomAnchor.constraint(equalTo: cardTop.bottomAnchor, constant: -12),
      top.leadingAnchor.constraint(equalTo: cardTop.leadingAnchor, constant: 16),
      top.trailingAnchor.constraint(equalTo: cardTop.trailingAnchor, constant: -16),
    ])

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
    let card = UIStackView(arrangedSubviews: [cardTop, cardMore, hereRow, line, footer])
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
    if loading {
      // Reserves the lines the answer fills, so the sheet does not jump when it arrives.
      cardPurpose.text = "Loading..."
      cardPurpose.isHidden = false
      cardFor.text = " "
      cardFor.isHidden = false
    } else {
      let purpose = about?.purpose ?? ""
      cardPurpose.text = purpose
      cardPurpose.isHidden = purpose.isEmpty
      let names = MenuText.forLine(about?.personas.map(\.name) ?? [])
      cardFor.text = names
      cardFor.isHidden = names == nil
    }
    let expandable = !(about?.personas.isEmpty ?? true)
    cardChevron.isHidden = !expandable
    cardChevron.transform = expanded ? CGAffineTransform(rotationAngle: .pi / 2) : .identity
    cardTop.isEnabled = true
    cardTop.alpha = 1
    cardTop.accessibilityTraits = expandable ? .button : .staticText
    cardTop.accessibilityLabel = MenuText.cardSpoken(title: cardTitle.text ?? screen.name, purpose: loading ? "Loading..." : about?.purpose, personas: about?.personas.map(\.name) ?? [])
    cardTop.accessibilityValue = expandable ? (expanded ? "Expanded" : "Collapsed") : nil
    cardTop.accessibilityHint = expandable ? (expanded ? "Hides who it is for" : "Shows who it is for and what they do here") : nil

    cardPurpose.numberOfLines = expanded ? 0 : 2
    cardFor.isHidden = cardFor.isHidden || expanded
    for v in cardMore.arrangedSubviews { v.removeFromSuperview() }
    cardMore.isHidden = !expanded
    guard expanded, let about else { return }
    for p in about.personas {
      let one = UIStackView()
      one.axis = .vertical
      one.spacing = 2
      let name = menuLabel(15, .semibold)
      name.text = "For \(p.name)"
      one.addArrangedSubview(name)
      if !p.summary.isEmpty {
        let s = menuLabel(13, color: .secondaryLabel)
        s.text = p.summary
        one.addArrangedSubview(s)
      }
      for job in p.jobs {
        let j = menuLabel(13)
        j.text = "\u{2022} \(job)"
        one.addArrangedSubview(j)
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
    UIAccessibility.post(notification: .layoutChanged, argument: cardTop)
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
  private struct Row {
    var title: String
    var value: String? = nil
    var chevron = false
    var enabled = true
    var red = false
    var action: () -> Void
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
    var needsCode = false
    if case .needsCode = Connection.state { needsCode = true }
    // Nothing to pair: the tap says where things stand, with the address, as Android's does.
    let sayStatus: (OverlayController) -> Void = { $0.flash($0.status()) }
    var list: [Section] = []
    list.append(Section(header: "Connection", footer: overlay.status(), rows: [
      Row(title: "Pair with the Mac") { [weak self] in self?.close(then: needsCode ? { $0.pair() } : sayStatus) },
      Row(title: "Enter pairing code") { [weak self] in self?.close(then: needsCode ? { $0.askForCode() } : sayStatus) },
      Row(title: "Connect with the Mac's address") { [weak self] in self?.close { $0.askForAddress() } },
    ]))

    var team: [Row] = []
    if let store = Store.joined {
      if store.refused != nil { team.append(Row(title: "Join again with a store link") { [weak self] in self?.close { $0.joinRelay() } }) }
      team.append(Row(title: "Leave your team's store") { [weak self] in self?.close { $0.leaveStore() } })
    }
    if Relay.joined == nil {
      if Store.joined == nil { team.append(Row(title: "Join with a store link or invite") { [weak self] in self?.close { $0.joinRelay() } }) }
    } else {
      if Relay.joined?.refused != nil { team.append(Row(title: "Show the digits to be allowed") { [weak self] in self?.close { $0.showDigits() } }) }
      team.append(Row(title: "Leave the relay") { [weak self] in self?.close { $0.leaveRelay() } })
    }
    let teamStatus = (Store.joined != nil ? Store.status : Relay.status).map { "\($0)." }
    list.append(Section(header: "Your team", footer: teamStatus, rows: team))

    var meetings = [Row(title: "Transcribe with", value: Meetings.transcriber == "phone" ? "This phone" : "My Mac's Whisper", chevron: true) { [weak self] in
      self?.navigationController?.pushViewController(TranscriberController(), animated: true)
    }]
    if Meetings.transcriber == "phone" {
      meetings.append(Row(title: "Transcribe in", value: Meetings.name(Meetings.language), chevron: true) { [weak self] in
        self?.navigationController?.pushViewController(LanguageController(), animated: true)
      })
    }
    list.append(Section(header: "Meetings", footer: nil, rows: meetings))
    list.append(Section(header: nil, footer: nil, rows: [Row(title: "Hide the grndwrk button", red: true) { [weak self] in self?.close { $0.confirmHide() } }]))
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
    var content = UIListContentConfiguration.valueCell()
    content.text = row.title
    content.secondaryText = row.value
    content.textProperties.color = row.red ? .systemRed : row.enabled ? .label : .tertiaryLabel
    content.textProperties.font = menuFont(17)
    content.textProperties.adjustsFontForContentSizeCategory = true
    content.secondaryTextProperties.font = menuFont(17)
    if traitCollection.preferredContentSizeCategory.isAccessibilityCategory { content.prefersSideBySideTextAndSecondaryText = false }
    cell.contentConfiguration = content
    cell.accessoryType = row.chevron ? .disclosureIndicator : .none
    cell.selectionStyle = row.enabled ? .default : .none
    cell.accessibilityTraits = row.enabled ? .button : [.button, .notEnabled]
    return cell
  }

  override func tableView(_ tableView: UITableView, shouldHighlightRowAt indexPath: IndexPath) -> Bool {
    sections[indexPath.section].rows[indexPath.row].enabled
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    tableView.deselectRow(at: indexPath, animated: true)
    let row = sections[indexPath.section].rows[indexPath.row]
    if row.enabled { row.action() }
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
    "Only the transcript is kept, in grndwrk. My Mac's Whisper takes the sound once the phone is near the Mac again."
  }

  override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let cell = tableView.dequeueReusableCell(withIdentifier: "t", for: indexPath)
    var content = cell.defaultContentConfiguration()
    content.text = choices[indexPath.row].1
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
