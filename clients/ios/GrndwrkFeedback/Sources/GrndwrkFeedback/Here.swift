#if canImport(UIKit)
import UIKit

/// "Comments here" (n_ycyesy): the comments made on the screen in view, pinned where they were made, read only.
///
/// This phone's own comments always (also offline, or through the relay or a store); near grndwrk (this Mac or
/// its Wi-Fi) also everyone's made in an app (`POST /api/feedback/places`, with pictures from
/// `/api/feedback/picture`). Each is found again by `Place.classify`: pinned when found (a dashed ring when it
/// moved or changed since), listed with its picture when not. Fixed ones only after Show fixed. Checked again
/// on every snapshot tick, about once a second, so scrolling brings pins in. Done ends it.
@MainActor
final class Here: NSObject {
  private unowned let overlay: OverlayController
  private(set) var on = false
  var showFixed = false
  private var fetched: [PlacedComment] = []
  /// What grndwrk near the phone said: nil while not near (only this phone's own), false when asking failed.
  private(set) var answered: Bool?
  private(set) var all: [PlacedComment] = []
  /// The comments on the screen in view: the pinned ones in pin order (top to bottom), then the ones not found.
  private(set) var placed: [(comment: PlacedComment, outcome: Place.Outcome)] = []
  /// The comments made on other screens.
  private(set) var elsewhere: [PlacedComment] = []
  private(set) var screen: Inspector.Screen?
  private var pictures: [String: UIImage] = [:]
  /// Go there: the screen's names, until the app shows it.
  private var looking: [String]?
  private var lookingCount = 0
  /// Show where: the comment to open once it is on screen.
  private var pendingOpen: String?
  /// The comment the card shows, by its place in `placed`.
  private var openId: String?

  private var built = false
  private var pins: [PinButton] = []
  private let outline = UIView()
  private let capsule = EscapeView()
  private let capsuleLabel = UILabel()
  private let capsuleStack = UIStackView()
  private let chip = PaddedLabel()
  private let card = EscapeView()
  private let cardScroll = UIScrollView()
  private let cardStack = UIStackView()
  private var cardBottom: NSLayoutConstraint?
  /// How far the card sits above the lowest point, dragged by its handle.
  private var cardLift: CGFloat = 8

  init(overlay: OverlayController) {
    self.overlay = overlay
    super.init()
  }

  private var view: UIView { overlay.view }
  private var light: UIColor { UIColor(white: 0.91, alpha: 1) }

  // MARK: The comments

  /// This phone's own, and near grndwrk everyone's made in an app, once each by id.
  func load() async {
    if Outbox.isNear {
      if let (status, answer) = await Outbox.near("api/feedback/places", [:]), status == 200, let list = answer?["comments"] as? [[String: Any]] {
        fetched = list.prefix(500).compactMap { PlacedComment(server: $0) }
        answered = true
      } else {
        answered = false
      }
    } else {
      // Away from the Mac only this phone's own: others' are never kept from before.
      fetched = []
      answered = nil
    }
    merge()
  }

  /// A comment of this phone's in grndwrk's list keeps what only the phone knows: its words, element and place.
  private func merge() {
    let own = Outbox.placed
    var out: [PlacedComment] = []
    var ids = Set<String>()
    for var c in fetched {
      if let mine = own.first(where: { $0.id == c.id }) {
        c.own = true
        if c.label.isEmpty { c.label = mine.label }
        if c.elementId == nil { c.elementId = mine.elementId }
        if c.role == nil { c.role = mine.role }
        if c.place == nil { c.place = mine.place }
        c.screens += mine.screens.filter { !c.screens.contains($0) }
      }
      if ids.insert(c.id).inserted { out.append(c) }
    }
    out += own.filter { ids.insert($0.id).inserted }
    all = out
  }

  private func visible(_ c: PlacedComment) -> Bool { showFixed || c.state != "fixed" }

  private func onScreen(_ c: PlacedComment, _ screen: Inspector.Screen, look: [String]) -> Bool {
    guard Place.sameScreen(c.screens, [screen.name, screen.component].compactMap { $0 }) else { return false }
    // Screens without a name of their own (App, App-2) are told apart by their look.
    if !screen.named, let then = c.place?.look, !then.isEmpty, !look.isEmpty { return Place.shared(then, look) >= 0.5 }
    return true
  }

  /// Find each comment again on the screen in view.
  private func compute() {
    guard let window = overlay.appWindow() else { return }
    let screen = Inspector.screen(of: window)
    let look = Inspector.look(of: window)
    let elements = Inspector.elements(in: window)
    var here: [(comment: PlacedComment, outcome: Place.Outcome)] = []
    var other: [PlacedComment] = []
    for c in all where visible(c) {
      if onScreen(c, screen, look: look) {
        here.append((c, Place.classify(c.mark, elements: elements, look: look, view: window.bounds.size)))
      } else {
        other.append(c)
      }
    }
    let pinned = here.filter { $0.outcome.pinned }.sorted { a, b in
      let fa = a.outcome.frame!, fb = b.outcome.frame!
      return abs(fa.minY - fb.minY) > 4 ? fa.minY < fb.minY : fa.minX < fb.minX
    }
    self.screen = screen
    placed = pinned + here.filter { !$0.outcome.pinned }
    elsewhere = other
  }

  /// How many open comments were made on the screen in view, for the menu and the list's overview.
  func countHere() -> Int {
    compute()
    return placed.filter { $0.comment.state != "fixed" }.count
  }

  /// The other screens with comments: by the name the app gave each, with how many.
  var screens: [(name: String, names: [String], count: Int)] {
    var out: [(name: String, names: [String], count: Int)] = []
    for c in elsewhere {
      let name = c.screens.first ?? "App"
      if let i = out.firstIndex(where: { $0.name == name }) { out[i].count += 1 } else { out.append((name, c.screens, 1)) }
    }
    return out
  }

  var connectionLine: String? {
    if !Outbox.isNear { return PlaceText.notAnswering }
    return answered == false ? PlaceText.couldNotGet : nil
  }

  // MARK: On and off

  /// Show the comments here. `open`: a comment to open once it is on screen.
  func start(open: String? = nil) {
    setUp()
    overlay.stopTesting()
    on = true
    pendingOpen = open
    tick()
    Task {
      await load()
      guard on else { return }
      tick()
      if let line = connectionLine { overlay.flash(line) }
    }
  }

  func stop() {
    guard on else { return }
    on = false
    looking = nil
    pendingOpen = nil
    openId = nil
    pins.forEach { $0.removeFromSuperview() }
    pins = []
    drawn = ""
    outline.isHidden = true
    capsule.isHidden = true
    chip.isHidden = true
    card.isHidden = true
  }

  /// Show where (a comment's page in the list): to its screen, and its card once it is there.
  func showWhere(_ id: String) {
    Task {
      if all.isEmpty { await load() }
      guard let c = all.first(where: { $0.id == id }) ?? Outbox.placed.first(where: { $0.id == id }) else { return }
      if c.state == "fixed" { showFixed = true }
      start(open: id)
      if !placed.contains(where: { $0.comment.id == id }) { goThere(c.screens, count: 1) }
    }
  }

  /// Go there: the app opens the screen when it can (`openScreen`); else the person does, and the pins show once they are there.
  func goThere(_ names: [String], count: Int) {
    guard !names.isEmpty else { return }
    if !on { start(open: pendingOpen) }
    looking = names
    lookingCount = count
    let opened = names.contains { GrndwrkFeedback.openScreen?($0) ?? false }
    if !opened { overlay.flash(PlaceText.openYourself(names[0])) }
    tick()
  }

  // MARK: Drawing

  /// Find them again and draw the pins: on start, on each snapshot tick, and after Show fixed.
  func tick() {
    guard on else { return }
    compute()
    if let names = looking, let screen, Place.sameScreen(names, [screen.name, screen.component].compactMap { $0 }) { looking = nil }
    drawPins()
    if let id = pendingOpen, placed.contains(where: { $0.comment.id == id }) {
      pendingOpen = nil
      openCard(id)
    } else if let id = openId {
      // The card stays on its comment; its outline follows the element.
      if placed.contains(where: { $0.comment.id == id }) { showOutline(id) } else { closeCard() }
    }
    layout()
  }

  private var pinned: [(comment: PlacedComment, outcome: Place.Outcome)] { placed.filter { $0.outcome.pinned } }

  /// What the pins showed last: they are drawn again only when it changed, so a tap never lands on a pin being replaced.
  private var drawn = ""

  private func drawPins() {
    guard let window = overlay.appWindow() else { return }
    let key = placed.map { p in "\(p.comment.id) \(p.comment.state) \(p.outcome.differs) \(p.outcome.frame.map { NSCoder.string(for: view.convert($0, from: window).integral) } ?? "-")" }.joined(separator: "|")
    if key == drawn, pins.allSatisfy({ $0.superview != nil }) { return }
    drawn = key
    pins.forEach { $0.removeFromSuperview() }
    pins = []
    // Several on one element: one pin, the card pages through them.
    var groups: [(frame: CGRect, first: Int, count: Int)] = []
    for (i, p) in pinned.enumerated() {
      let f = p.outcome.frame!
      if let g = groups.firstIndex(where: { abs($0.frame.minX - f.minX) < 3 && abs($0.frame.minY - f.minY) < 3 && abs($0.frame.maxX - f.maxX) < 3 && abs($0.frame.maxY - f.maxY) < 3 }) {
        groups[g].count += 1
      } else {
        groups.append((f, i, 1))
      }
    }
    let total = placed.count
    for g in groups {
      let p = pinned[g.first]
      let box = view.convert(g.frame, from: window)
      let pin = PinButton(number: g.first + 1, state: p.comment.state, differs: p.outcome.differs, more: g.count - 1, blue: overlay.blue)
      // At the top right corner of the element's box, kept on the screen.
      let corner = CGPoint(x: min(max(box.maxX, 22), view.bounds.width - 22), y: min(max(box.minY, view.safeAreaInsets.top + 22), overlay.floorY - 22))
      pin.center = corner
      pin.accessibilityLabel = PlaceText.pinSpoken(g.first + 1, of: total, role: p.comment.role, label: p.comment.label, state: p.comment.state, differs: p.outcome.differs, more: g.count - 1)
      pin.accessibilityIdentifier = "grndwrk-pin-\(g.first + 1)"
      let id = p.comment.id
      pin.addAction(UIAction { [weak self] _ in self?.openCard(id) }, for: .touchUpInside)
      pin.addAction(UIAction { [weak self] _ in self?.showOutline(id) }, for: .touchDown)
      pin.addAction(UIAction { [weak self] _ in if self?.openId != id { self?.outline.isHidden = true } }, for: [.touchUpOutside, .touchCancel])
      pin.onFocus = { [weak self] focused in
        if focused { self?.showOutline(id) } else if self?.openId != id { self?.outline.isHidden = true }
      }
      view.insertSubview(pin, belowSubview: card)
      pins.append(pin)
    }
  }

  private func showOutline(_ id: String) {
    guard let window = overlay.appWindow(), let frame = placed.first(where: { $0.comment.id == id })?.outcome.frame else {
      outline.isHidden = true
      return
    }
    outline.frame = view.convert(frame, from: window).insetBy(dx: -3, dy: -3)
    outline.isHidden = false
    view.insertSubview(outline, belowSubview: pins.first ?? card)
  }

  /// The capsule above the grndwrk button, the chip above it; both move with the button and above the keyboard.
  func layout() {
    guard built else { return }
    let notFound = placed.filter { !$0.outcome.pinned }.count
    capsuleLabel.text = PlaceText.capsule(here: pinned.count, notFound: notFound, elsewhere: elsewhere.count)
    capsuleLabel.accessibilityLabel = PlaceText.capsuleSpoken(here: pinned.count, notFound: notFound)
    capsule.isHidden = !on || !card.isHidden
    chip.isHidden = !on || looking == nil || !card.isHidden
    if let looking { chip.text = PlaceText.lookingFor(lookingCount, looking[0]) }
    guard on else { return }
    let big = overlay.traitCollection.preferredContentSizeCategory.isAccessibilityCategory
    capsuleStack.axis = big ? .vertical : .horizontal
    capsuleStack.alignment = big ? .leading : .center
    let maxWidth = view.bounds.width - 24
    if !card.isHidden { view.bringSubviewToFront(card) }
    // As wide as its words and buttons on one line, at most the screen's width, then as high as that needs.
    let words = ceil(((capsuleLabel.text ?? "") as NSString).size(withAttributes: [.font: capsuleLabel.font as Any]).width)
    let parts = capsuleStack.arrangedSubviews.map { $0 === capsuleLabel ? words : $0.intrinsicContentSize.width }
    let natural = big ? (parts.max() ?? 0) + 22 : parts.reduce(0, +) + capsuleStack.spacing * CGFloat(max(0, parts.count - 1)) + 22
    let width = min(maxWidth, ceil(natural))
    let size = CGSize(width: width, height: capsule.systemLayoutSizeFitting(CGSize(width: width, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel).height)
    let anchor = overlay.stashed != nil ? overlay.edgeTab.frame : overlay.button.frame
    let x = min(max(anchor.maxX - size.width, 12), view.bounds.width - size.width - 12)
    var y = anchor.minY - size.height - 8
    if y < view.safeAreaInsets.top + 8 { y = anchor.maxY + 8 }
    y = min(y, overlay.floorY - size.height - 8)
    capsule.frame = CGRect(x: x, y: y, width: size.width, height: size.height)
    capsule.layer.cornerRadius = min(22, size.height / 2)
    view.bringSubviewToFront(capsule)
    if !card.isHidden { view.bringSubviewToFront(card) }
    if !chip.isHidden {
      let w = min(chip.intrinsicContentSize.width, maxWidth)
      let h = chip.sizeThatFits(CGSize(width: w - 24, height: .greatestFiniteMagnitude)).height + 12
      chip.frame = CGRect(x: min(max(capsule.frame.maxX - w, 12), view.bounds.width - w - 12), y: capsule.frame.minY - h - 6, width: w, height: h)
      view.bringSubviewToFront(chip)
    }
  }

  // MARK: Building

  private func setUp() {
    guard !built else { return }
    built = true
    outline.layer.borderColor = overlay.blue.cgColor
    outline.layer.borderWidth = 2.5
    outline.layer.cornerRadius = 5
    outline.backgroundColor = overlay.blue.withAlphaComponent(0.08)
    // A thin light edge, so the outline shows on dark screens too.
    let edge = CALayer()
    edge.borderColor = UIColor.white.withAlphaComponent(0.85).cgColor
    edge.borderWidth = 1
    edge.cornerRadius = 6
    edge.name = "edge"
    outline.layer.addSublayer(edge)
    outline.isUserInteractionEnabled = false
    outline.isHidden = true
    outline.isAccessibilityElement = false
    view.addSubview(outline)

    // VoiceOver's escape gesture: the card closes, else the mode ends, as Done.
    capsule.escape = { [weak self] in self?.stop() }
    card.escape = { [weak self] in self?.closeCard() }
    capsule.backgroundColor = overlay.dark
    capsule.layer.shadowOpacity = 0.3
    capsule.layer.shadowRadius = 8
    capsule.layer.shadowOffset = CGSize(width: 0, height: 3)
    capsule.isHidden = true
    capsule.accessibilityIdentifier = "grndwrk-here"
    capsuleLabel.font = menuFont(15, .semibold)
    capsuleLabel.adjustsFontForContentSizeCategory = true
    capsuleLabel.textColor = light
    capsuleLabel.numberOfLines = 0
    capsuleLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    capsuleLabel.isAccessibilityElement = true
    capsuleLabel.accessibilityIdentifier = "grndwrk-here-counts"
    let list = capsuleButton(PlaceText.list, id: "grndwrk-here-list") { [weak self] in self?.showList() }
    let done = capsuleButton(PlaceText.done, id: "grndwrk-here-done") { [weak self] in self?.stop() }
    // List and Done stay side by side; at the largest text sizes they go under the words.
    let buttons = UIStackView(arrangedSubviews: [list, done])
    buttons.spacing = 4
    buttons.alignment = .center
    for v in [capsuleLabel, buttons] { capsuleStack.addArrangedSubview(v) }
    capsuleStack.spacing = 4
    capsuleStack.alignment = .center
    capsuleStack.translatesAutoresizingMaskIntoConstraints = false
    capsule.addSubview(capsuleStack)
    NSLayoutConstraint.activate([
      capsuleStack.leadingAnchor.constraint(equalTo: capsule.leadingAnchor, constant: 16),
      capsuleStack.trailingAnchor.constraint(equalTo: capsule.trailingAnchor, constant: -6),
      capsuleStack.topAnchor.constraint(equalTo: capsule.topAnchor, constant: 2),
      capsuleStack.bottomAnchor.constraint(equalTo: capsule.bottomAnchor, constant: -2),
    ])
    view.addSubview(capsule)

    chip.font = menuFont(13, .semibold)
    chip.textColor = .systemYellow
    chip.backgroundColor = overlay.dark
    chip.layer.cornerRadius = 8
    chip.layer.masksToBounds = true
    chip.numberOfLines = 0
    chip.isHidden = true
    chip.accessibilityIdentifier = "grndwrk-here-looking"
    view.addSubview(chip)

    // The card at the bottom, as the test card is at the top: dragged up or down by its handle.
    card.backgroundColor = overlay.dark
    card.layer.cornerRadius = 20
    card.layer.shadowOpacity = 0.3
    card.layer.shadowRadius = 10
    card.layer.shadowOffset = CGSize(width: 0, height: -2)
    card.isHidden = true
    card.accessibilityIdentifier = "grndwrk-here-card"
    card.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(card)
    let grabber = UIView()
    grabber.backgroundColor = UIColor(white: 1, alpha: 0.3)
    grabber.layer.cornerRadius = 2.5
    grabber.isUserInteractionEnabled = false
    grabber.translatesAutoresizingMaskIntoConstraints = false
    card.addSubview(grabber)
    card.addGestureRecognizer(UIPanGestureRecognizer(target: self, action: #selector(moveCard(_:))))
    card.accessibilityHint = "Drag to move it up or down"
    cardScroll.translatesAutoresizingMaskIntoConstraints = false
    cardScroll.alwaysBounceVertical = false
    card.addSubview(cardScroll)
    cardStack.axis = .vertical
    cardStack.spacing = 8
    cardStack.translatesAutoresizingMaskIntoConstraints = false
    cardScroll.addSubview(cardStack)
    let bottom = card.bottomAnchor.constraint(equalTo: view.topAnchor, constant: 600)
    cardBottom = bottom
    let fit = cardScroll.heightAnchor.constraint(equalTo: cardStack.heightAnchor)
    fit.priority = .defaultHigh
    NSLayoutConstraint.activate([
      bottom,
      card.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
      card.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
      card.heightAnchor.constraint(lessThanOrEqualTo: view.heightAnchor, multiplier: 0.6),
      grabber.topAnchor.constraint(equalTo: card.topAnchor, constant: 6),
      grabber.centerXAnchor.constraint(equalTo: card.centerXAnchor),
      grabber.widthAnchor.constraint(equalToConstant: 36),
      grabber.heightAnchor.constraint(equalToConstant: 5),
      cardScroll.topAnchor.constraint(equalTo: card.topAnchor, constant: 16),
      cardScroll.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -12),
      cardScroll.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 16),
      cardScroll.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -10),
      fit,
      cardStack.topAnchor.constraint(equalTo: cardScroll.contentLayoutGuide.topAnchor),
      cardStack.bottomAnchor.constraint(equalTo: cardScroll.contentLayoutGuide.bottomAnchor),
      cardStack.leadingAnchor.constraint(equalTo: cardScroll.frameLayoutGuide.leadingAnchor),
      cardStack.trailingAnchor.constraint(equalTo: cardScroll.frameLayoutGuide.trailingAnchor),
    ])
  }

  private func capsuleButton(_ title: String, id: String, _ action: @escaping () -> Void) -> UIButton {
    var c = UIButton.Configuration.plain()
    c.title = title
    c.baseForegroundColor = UIColor(red: 0.45, green: 0.75, blue: 1, alpha: 1)
    c.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 10, bottom: 10, trailing: 10)
    c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = menuFont(15, .semibold); return a }
    let b = UIButton(configuration: c, primaryAction: UIAction { _ in action() })
    b.accessibilityIdentifier = id
    b.setContentCompressionResistancePriority(.required, for: .horizontal)
    b.setContentHuggingPriority(.required, for: .horizontal)
    b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
    return b
  }

  @objc private func moveCard(_ pan: UIPanGestureRecognizer) {
    let move = pan.translation(in: view).y
    pan.setTranslation(.zero, in: view)
    let room = overlay.floorY - view.safeAreaInsets.top - card.bounds.height - 8
    cardLift = max(8, min(cardLift - move, room))
    cardBottom?.constant = overlay.floorY - cardLift
  }

  // MARK: The card

  /// Tap a pin, or a comment in the list: the outline stays, and a card opens at the bottom.
  func openCard(_ id: String) {
    guard placed.contains(where: { $0.comment.id == id }) else { return }
    openId = id
    buildCard()
    showOutline(id)
    UIAccessibility.post(notification: .screenChanged, argument: cardStack.arrangedSubviews.first)
  }

  func closeCard() {
    openId = nil
    card.isHidden = true
    outline.isHidden = true
    layout()
  }

  private func step(_ by: Int) {
    guard let id = openId, let i = placed.firstIndex(where: { $0.comment.id == id }), !placed.isEmpty else { return }
    openCard(placed[(i + by + placed.count) % placed.count].comment.id)
  }

  private func buildCard() {
    guard let id = openId, let i = placed.firstIndex(where: { $0.comment.id == id }) else { return }
    let (c, outcome) = placed[i]
    cardStack.arrangedSubviews.forEach { $0.removeFromSuperview() }
    let big = overlay.traitCollection.preferredContentSizeCategory.isAccessibilityCategory
    func text(_ t: String, _ size: CGFloat, _ weight: UIFont.Weight, _ color: UIColor) -> UILabel {
      let l = UILabel()
      l.text = t
      l.font = menuFont(size, weight)
      l.adjustsFontForContentSizeCategory = true
      l.textColor = color
      l.numberOfLines = 0
      return l
    }
    func small(_ icon: String, _ label: String, _ action: @escaping () -> Void) -> UIButton {
      var cfg = UIButton.Configuration.plain()
      cfg.image = UIImage(systemName: icon, withConfiguration: UIImage.SymbolConfiguration(pointSize: 14, weight: .semibold))
      cfg.baseForegroundColor = light
      let b = UIButton(configuration: cfg, primaryAction: UIAction { _ in action() })
      b.accessibilityLabel = label
      b.widthAnchor.constraint(equalToConstant: 44).isActive = true
      b.heightAnchor.constraint(equalToConstant: 44).isActive = true
      return b
    }
    func action(_ title: String, _ icon: String, filled: Bool, _ run: @escaping () -> Void) -> UIButton {
      var cfg: UIButton.Configuration = filled ? .filled() : .tinted()
      cfg.title = title
      cfg.image = UIImage(systemName: icon)
      cfg.imagePadding = 6
      cfg.cornerStyle = .capsule
      cfg.baseBackgroundColor = overlay.blue
      cfg.baseForegroundColor = filled ? .white : UIColor(red: 0.45, green: 0.75, blue: 1, alpha: 1)
      cfg.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 14, bottom: 10, trailing: 14)
      cfg.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = menuFont(15, .semibold); return a }
      let b = UIButton(configuration: cfg, primaryAction: UIAction { _ in run() })
      b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
      return b
    }

    // 1 of 3, previous, next, close.
    let position = text(PlaceText.position(i + 1, of: placed.count), 13, .semibold, light.withAlphaComponent(0.7))
    position.accessibilityIdentifier = "grndwrk-here-position"
    var head: [UIView] = [position, UIView()]
    if placed.count > 1 {
      head.append(small("chevron.left", "Previous comment") { [weak self] in self?.step(-1) })
      head.append(small("chevron.right", "Next comment") { [weak self] in self?.step(1) })
    }
    head.append(small("xmark", "Close") { [weak self] in self?.closeCard() })
    let headRow = UIStackView(arrangedSubviews: head)
    headRow.alignment = .center
    cardStack.addArrangedSubview(headRow)

    cardStack.addArrangedSubview(text(PlaceText.on(role: c.role, label: c.label.isEmpty && c.role != "area" ? (outcome.frame != nil ? nowLabel(c) : "") : c.label), 15, .semibold, light))
    if c.suspicious { cardStack.addArrangedSubview(text(PlaceText.suspicious, 13, .bold, .systemOrange)) }
    // The words as sent: plain text only.
    cardStack.addArrangedSubview(text(c.text, 16, .regular, light))
    let meta = [PlaceText.day(c.written), PlaceText.state(c.state)].compactMap { $0 }.joined(separator: " \u{00B7} ")
    cardStack.addArrangedSubview(text(meta, 13, .medium, light.withAlphaComponent(0.7)))
    var notes: [String] = []
    if let line = PlaceText.result(outcome, state: c.state) { notes.append(line) }
    if c.platform != "ios" { notes.append(PlaceText.madeOn(c.platform)) }
    if !notes.isEmpty { cardStack.addArrangedSubview(text(notes.joined(separator: " "), 13, .semibold, .systemYellow)) }

    // The picture, small, as it looked then: a tap opens it large.
    let thumb = UIImageView()
    thumb.contentMode = .scaleAspectFit
    thumb.layer.cornerRadius = 6
    thumb.clipsToBounds = true
    thumb.isUserInteractionEnabled = true
    thumb.isAccessibilityElement = true
    thumb.accessibilityTraits = .button
    let caption = PlaceText.asItLooked(PlaceText.day(c.written))
    thumb.accessibilityLabel = caption
    thumb.accessibilityHint = "Opens the picture large"
    thumb.heightAnchor.constraint(equalToConstant: 96).isActive = true
    thumb.widthAnchor.constraint(equalToConstant: 96).isActive = true
    thumb.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(pictureTapped(_:))))
    let captionLabel = text(caption, 12, .regular, light.withAlphaComponent(0.7))
    captionLabel.isAccessibilityElement = false
    let pictureRow = UIStackView(arrangedSubviews: [thumb, captionLabel])
    pictureRow.spacing = 10
    pictureRow.alignment = .center
    pictureRow.isHidden = true
    cardStack.addArrangedSubview(pictureRow)
    Task {
      if let image = await picture(c), openId == c.id {
        thumb.image = image
        pictureRow.isHidden = false
      }
    }

    if let fix = c.fix, !fix.isEmpty, c.state == "proposed" || c.state == "ready" || c.state == "fixed" {
      cardStack.addArrangedSubview(text(c.state == "proposed" ? PlaceText.proposes : PlaceText.whatChanged, 12, .semibold, light.withAlphaComponent(0.6)))
      cardStack.addArrangedSubview(text(fix, 14, .regular, light.withAlphaComponent(0.9)))
    }

    var actions: [UIView] = []
    if c.state == "ready" {
      let test = action(PlaceText.test, "checkmark.seal", filled: true) { [weak self] in self?.test(c) }
      test.accessibilityIdentifier = "grndwrk-here-test"
      actions.append(test)
    }
    if c.own, Outbox.isNear, !Connection.throughStore {
      actions.append(action(PlaceText.showOnMac, "desktopcomputer", filled: false) { [weak self] in
        Task {
          let ok = await Outbox.showOnMac(node: c.id)
          self?.overlay.flash(ok ? "Open on your Mac" : "grndwrk is not reachable. Try again when connected.")
        }
      })
    }
    if !actions.isEmpty {
      let row = UIStackView(arrangedSubviews: big ? actions : actions + [UIView()])
      row.axis = big ? .vertical : .horizontal
      row.alignment = big ? .fill : .center
      row.spacing = 8
      if let last = cardStack.arrangedSubviews.last { cardStack.setCustomSpacing(12, after: last) }
      cardStack.addArrangedSubview(row)
    }

    card.isHidden = false
    view.bringSubviewToFront(card)
    view.layoutIfNeeded()
    let room = overlay.floorY - view.safeAreaInsets.top - card.bounds.height - 8
    cardLift = max(8, min(cardLift, room))
    cardBottom?.constant = overlay.floorY - cardLift
    layout()
  }

  /// The words the element shows now, for a comment found by its identifier whose words grndwrk did not keep.
  private func nowLabel(_ c: PlacedComment) -> String {
    guard let window = overlay.appWindow(), let id = c.elementId else { return "" }
    return Inspector.elements(in: window).first { $0.id == id }?.label ?? ""
  }

  @objc private func pictureTapped(_ tap: UITapGestureRecognizer) {
    guard let image = (tap.view as? UIImageView)?.image else { return }
    let large = PictureController(image: image, title: PlaceText.asItLooked(openId.flatMap { id in placed.first { $0.comment.id == id } }.flatMap { PlaceText.day($0.comment.written) }))
    overlay.present(UINavigationController(rootViewController: large), animated: true)
  }

  /// The picture taken with the comment: this phone's own from the phone, others' from grndwrk near it.
  func picture(_ c: PlacedComment) async -> UIImage? {
    if let image = pictures[c.id] { return image }
    var image = c.file.flatMap(Outbox.picture(file:)) ?? (c.own ? Outbox.picture(node: c.id) : nil)
    if image == nil, c.picture, Outbox.isNear, let (status, answer) = await Outbox.near("api/feedback/picture", ["id": c.id]), status == 200,
      let url = answer?["image"] as? String, url.hasPrefix("data:image/"), let comma = url.firstIndex(of: ","),
      let data = Data(base64Encoded: String(url[url.index(after: comma)...])) {
      image = UIImage(data: data)
    }
    if let image { pictures[c.id] = image }
    return image
  }

  /// Test from the card: the test card for that fix, as from the list.
  private func test(_ c: PlacedComment) {
    let item = Guide.all.first { $0.node == c.id } ?? Outbox.Item(file: nil, node: c.id, text: c.title, detail: "", written: c.written, state: "ready", fix: c.fix,
      screen: c.screens.first, test: c.test, steps: c.steps, round: c.round, fromMap: !c.own, kind: "comment", screens: c.screens, own: c.own)
    stop()
    overlay.startTesting(item)
  }

  // MARK: The list

  func showList() {
    let nav = UINavigationController(rootViewController: HereListController(here: self, overlay: overlay))
    if let sheet = nav.sheetPresentationController {
      sheet.detents = [.medium(), .large()]
      sheet.prefersGrabberVisible = true
    }
    overlay.present(nav, animated: true)
  }

  /// From the list: open a comment of this screen.
  func open(_ id: String) {
    overlay.dismiss(animated: true) { [weak self] in
      self?.tick()
      self?.openCard(id)
    }
  }

  func setShowFixed(_ on: Bool) {
    showFixed = on
    tick()
  }
}

/// A pin: a small numbered circle at the top right of the element, in a 44 point target. A dot when a fix is
/// proposed, a check mark when one is ready to test, a dashed ring when it moved or changed since, dimmed when fixed.
final class PinButton: UIButton {
  var onFocus: ((Bool) -> Void)?

  init(number: Int, state: String, differs: Bool, more: Int, blue: UIColor) {
    super.init(frame: CGRect(x: 0, y: 0, width: 44, height: 44))
    let dot = UILabel(frame: CGRect(x: 8, y: 8, width: 28, height: 28))
    dot.text = "\(number)"
    dot.font = .systemFont(ofSize: number > 9 ? 11 : 13, weight: .bold)
    dot.textAlignment = .center
    dot.textColor = .white
    dot.backgroundColor = blue
    dot.layer.cornerRadius = 14
    dot.layer.masksToBounds = true
    // A thin light edge, so the pin shows on dark screens and on blue.
    dot.layer.borderColor = UIColor.white.cgColor
    dot.layer.borderWidth = 1.5
    dot.isUserInteractionEnabled = false
    layer.shadowOpacity = 0.3
    layer.shadowRadius = 3
    layer.shadowOffset = CGSize(width: 0, height: 1)
    addSubview(dot)
    if differs {
      let ring = CAShapeLayer()
      ring.path = UIBezierPath(ovalIn: CGRect(x: 4, y: 4, width: 36, height: 36)).cgPath
      ring.fillColor = UIColor.clear.cgColor
      ring.strokeColor = blue.cgColor
      ring.lineWidth = 2
      ring.lineDashPattern = [4, 3]
      layer.addSublayer(ring)
      let edge = CAShapeLayer()
      edge.path = UIBezierPath(ovalIn: CGRect(x: 2.5, y: 2.5, width: 39, height: 39)).cgPath
      edge.fillColor = UIColor.clear.cgColor
      edge.strokeColor = UIColor.white.withAlphaComponent(0.7).cgColor
      edge.lineWidth = 1
      edge.lineDashPattern = [4, 3]
      layer.addSublayer(edge)
    }
    if state == "proposed" {
      let small = UIView(frame: CGRect(x: 29, y: 29, width: 9, height: 9))
      small.backgroundColor = .white
      small.layer.cornerRadius = 4.5
      small.layer.borderColor = blue.cgColor
      small.layer.borderWidth = 2
      small.isUserInteractionEnabled = false
      addSubview(small)
    } else if state == "ready" {
      let check = UIImageView(image: UIImage(systemName: "checkmark.circle.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: 12, weight: .bold)))
      check.tintColor = .systemGreen
      check.backgroundColor = .white
      check.layer.cornerRadius = 7
      check.frame = CGRect(x: 27, y: 27, width: 14, height: 14)
      check.isUserInteractionEnabled = false
      addSubview(check)
    }
    if more > 0 {
      let count = PaddedLabel()
      count.text = "+\(more)"
      count.font = .systemFont(ofSize: 10, weight: .bold)
      count.textColor = .white
      count.backgroundColor = UIColor(white: 0.17, alpha: 1)
      count.layer.cornerRadius = 7
      count.layer.masksToBounds = true
      count.frame = CGRect(x: 26, y: 0, width: 30, height: 15)
      count.textAlignment = .center
      count.isUserInteractionEnabled = false
      addSubview(count)
    }
    if state == "fixed" { alpha = 0.45 }
    isAccessibilityElement = true
    accessibilityTraits = .button
  }
  required init?(coder: NSCoder) { fatalError() }

  override func accessibilityElementDidBecomeFocused() { onFocus?(true) }
  override func accessibilityElementDidLoseFocus() { onFocus?(false) }
}

/// A view that does something on VoiceOver's escape gesture.
final class EscapeView: UIView {
  var escape: (() -> Void)?
  override func accessibilityPerformEscape() -> Bool {
    guard let escape else { return false }
    escape()
    return true
  }
}

/// The picture of a comment, large.
@MainActor
final class PictureController: UIViewController {
  private let image: UIImage
  init(image: UIImage, title: String) {
    self.image = image
    super.init(nibName: nil, bundle: nil)
    self.title = title
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) })
    let v = UIImageView(image: image)
    v.contentMode = .scaleAspectFit
    v.translatesAutoresizingMaskIntoConstraints = false
    v.isAccessibilityElement = true
    v.accessibilityLabel = title
    view.addSubview(v)
    NSLayoutConstraint.activate([
      v.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
      v.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
      v.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      v.trailingAnchor.constraint(equalTo: view.trailingAnchor),
    ])
  }
}

/// List: this screen's comments, the ones not found here (each with its picture and why), the other screens
/// with Go there, and Show fixed.
@MainActor
final class HereListController: UITableViewController {
  private unowned let here: Here
  private weak var overlay: OverlayController?
  private enum Section { case pinned, notFound, other, fixed }
  private var sections: [Section] = []
  private var pinned: [(comment: PlacedComment, outcome: Place.Outcome)] { here.placed.filter { $0.outcome.pinned } }
  private var notFound: [(comment: PlacedComment, outcome: Place.Outcome)] { here.placed.filter { !$0.outcome.pinned } }

  init(here: Here, overlay: OverlayController) {
    self.here = here
    self.overlay = overlay
    super.init(style: .insetGrouped)
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    title = here.screen?.name ?? "Comments here"
    tableView.register(UITableViewCell.self, forCellReuseIdentifier: "h")
    navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) })
    refreshControl = UIRefreshControl()
    refreshControl?.addAction(UIAction { [weak self] _ in
      Task {
        await self?.here.load()
        self?.here.tick()
        self?.reload()
        self?.refreshControl?.endRefreshing()
      }
    }, for: .valueChanged)
    reload()
  }

  private func reload() {
    sections = [.pinned] + (notFound.isEmpty ? [] : [.notFound]) + (here.screens.isEmpty ? [] : [.other]) + [.fixed]
    // At the top: why only this phone's own show, and when the screen looks different from then.
    let lines = [here.connectionLine, notFound.contains { $0.outcome == .screenChanged } ? PlaceText.screenChanged : nil].compactMap { $0 }
    if lines.isEmpty {
      tableView.tableHeaderView = nil
    } else {
      let l = UILabel()
      l.text = lines.joined(separator: "\n\n")
      l.font = .preferredFont(forTextStyle: .subheadline)
      l.adjustsFontForContentSizeCategory = true
      l.textColor = .secondaryLabel
      l.numberOfLines = 0
      let wrap = UIView()
      l.translatesAutoresizingMaskIntoConstraints = false
      wrap.addSubview(l)
      NSLayoutConstraint.activate([
        l.topAnchor.constraint(equalTo: wrap.topAnchor, constant: 12), l.bottomAnchor.constraint(equalTo: wrap.bottomAnchor, constant: -4),
        l.leadingAnchor.constraint(equalTo: wrap.layoutMarginsGuide.leadingAnchor, constant: 4), l.trailingAnchor.constraint(equalTo: wrap.layoutMarginsGuide.trailingAnchor),
      ])
      let width = tableView.bounds.width > 0 ? tableView.bounds.width : view.bounds.width
      wrap.frame.size = wrap.systemLayoutSizeFitting(CGSize(width: width, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel)
      tableView.tableHeaderView = wrap
    }
    tableView.reloadData()
  }

  override func numberOfSections(in tableView: UITableView) -> Int { sections.count }

  override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
    switch sections[section] {
    case .pinned: return pinned.count
    case .notFound: return notFound.count
    case .other: return here.screens.count
    case .fixed: return 1
    }
  }

  override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
    switch sections[section] {
    case .pinned: return PlaceText.thisScreen
    case .notFound: return PlaceText.notFoundHere
    case .other: return PlaceText.otherScreens
    case .fixed: return nil
    }
  }

  override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
    sections[section] == .pinned && pinned.isEmpty ? "No comment is pinned on this screen." : nil
  }

  override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let cell = tableView.dequeueReusableCell(withIdentifier: "h", for: indexPath)
    var content = UIListContentConfiguration.subtitleCell()
    content.secondaryTextProperties.color = .secondaryLabel
    content.secondaryTextProperties.numberOfLines = 3
    cell.accessoryView = nil
    cell.accessoryType = .none
    cell.selectionStyle = .default
    switch sections[indexPath.section] {
    case .pinned:
      let p = pinned[indexPath.row]
      content.image = UIImage(systemName: "\(min(indexPath.row + 1, 50)).circle.fill")
      content.imageProperties.tintColor = .systemBlue
      content.text = p.comment.title
      content.secondaryText = [PlaceText.state(p.comment.state), PlaceText.result(p.outcome, state: p.comment.state)].compactMap { $0 }.joined(separator: " \u{00B7} ")
      cell.accessoryType = .disclosureIndicator
    case .notFound:
      let p = notFound[indexPath.row]
      content.text = p.comment.title
      content.secondaryText = [PlaceText.state(p.comment.state), PlaceText.result(p.outcome, state: p.comment.state)].compactMap { $0 }.joined(separator: " \u{00B7} ")
      content.image = UIImage(systemName: "photo")
      content.imageProperties.maximumSize = CGSize(width: 44, height: 44)
      content.imageProperties.cornerRadius = 6
      let row = indexPath
      Task {
        if let image = await here.picture(p.comment), let cell = tableView.cellForRow(at: row), var c = cell.contentConfiguration as? UIListContentConfiguration, c.text == p.comment.title {
          c.image = image
          cell.contentConfiguration = c
        }
      }
      cell.accessoryType = .disclosureIndicator
    case .other:
      let s = here.screens[indexPath.row]
      content = UIListContentConfiguration.valueCell()
      content.text = PlaceText.screenCount(s.name, s.count)
      var c = UIButton.Configuration.tinted()
      c.title = PlaceText.goThere
      c.cornerStyle = .capsule
      let go = UIButton(configuration: c, primaryAction: UIAction { [weak self] _ in self?.goThere(s.names, s.count) })
      go.accessibilityLabel = "\(PlaceText.goThere), \(s.name)"
      go.sizeToFit()
      go.frame.size.height = max(44, go.frame.height)
      cell.accessoryView = go
    case .fixed:
      content = UIListContentConfiguration.cell()
      content.text = PlaceText.showFixed
      let toggle = UISwitch()
      toggle.isOn = here.showFixed
      toggle.accessibilityLabel = PlaceText.showFixed
      toggle.accessibilityIdentifier = "grndwrk-here-fixed"
      toggle.addAction(UIAction { [weak self, weak toggle] _ in
        self?.here.setShowFixed(toggle?.isOn ?? false)
        self?.reload()
      }, for: .valueChanged)
      cell.accessoryView = toggle
      cell.selectionStyle = .none
    }
    content.textProperties.font = .preferredFont(forTextStyle: .body)
    cell.contentConfiguration = content
    return cell
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    tableView.deselectRow(at: indexPath, animated: true)
    switch sections[indexPath.section] {
    case .pinned: here.open(pinned[indexPath.row].comment.id)
    case .notFound: here.open(notFound[indexPath.row].comment.id)
    case .other:
      let s = here.screens[indexPath.row]
      goThere(s.names, s.count)
    case .fixed: break
    }
  }

  private func goThere(_ names: [String], _ count: Int) {
    let here = self.here
    dismiss(animated: true) { here.goThere(names, count: count) }
  }
}

/// By screen: every screen with comments and how many, this one first. A tap shows them there.
@MainActor
final class ByScreenController: UITableViewController {
  private unowned let here: Here
  private weak var overlay: OverlayController?
  private var rows: [(name: String, names: [String], count: Int, current: Bool)] = []

  init(here: Here, overlay: OverlayController) {
    self.here = here
    self.overlay = overlay
    super.init(style: .insetGrouped)
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    title = PlaceText.byScreen
    tableView.register(UITableViewCell.self, forCellReuseIdentifier: "s")
    let n = here.countHere()
    rows = (n > 0 ? [(here.screen?.name ?? "This screen", [], n, true)] : []) + here.screens.map { ($0.name, $0.names, $0.count, false) }
  }

  override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { rows.count }

  override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
    rows.isEmpty ? "No comments made in this app yet." : here.connectionLine
  }

  override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let cell = tableView.dequeueReusableCell(withIdentifier: "s", for: indexPath)
    var content = UIListContentConfiguration.valueCell()
    let r = rows[indexPath.row]
    content.text = r.name
    content.secondaryText = "\(r.count)"
    if r.current { content.textProperties.font = .preferredFont(forTextStyle: .headline) }
    cell.contentConfiguration = content
    cell.accessoryType = .disclosureIndicator
    cell.accessibilityLabel = r.current ? "\(r.name), this screen, \(r.count)" : "\(r.name), \(r.count), \(PlaceText.goThere)"
    return cell
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    let r = rows[indexPath.row]
    guard let overlay else { return }
    let here = self.here
    overlay.dismiss(animated: true) {
      if r.current { here.start() } else { here.goThere(r.names, count: r.count) }
    }
  }
}
#endif
