#if canImport(UIKit)
import UIKit

/// The comments on the phone. First an overview: the connection, and how
/// many fixes wait to be tested, how many comments wait to be sent, and how
/// many were sent. Each opens its own list, and each comment its own page.
/// Pull down to check again.
@MainActor
final class CommentsController: UITableViewController {
  enum Mode: Equatable { case overview, toTest, waiting, sent, meetings, here, byScreen }

  private weak var overlay: OverlayController?
  private let mode: Mode
  private var items: [Outbox.Item] = []
  private let dates: DateFormatter = {
    let f = DateFormatter()
    f.dateStyle = .short
    f.timeStyle = .short
    return f
  }()

  init(overlay: OverlayController, mode: Mode) {
    self.overlay = overlay
    self.mode = mode
    super.init(style: .insetGrouped)
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    title = ["Comments", "Ready to test", "Waiting to be sent", "Sent to grndwrk", "Meetings", "Comments", "Comments"][[Mode.overview, .toTest, .waiting, .sent, .meetings, .here, .byScreen].firstIndex(of: mode)!]
    tableView.register(UITableViewCell.self, forCellReuseIdentifier: "c")
    if mode == .overview {
      navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) })
    }
    refreshControl = UIRefreshControl()
    refreshControl?.addAction(UIAction { [weak self] _ in self?.refresh() }, for: .valueChanged)
    for name in [Connection.changed, Outbox.changed, Relay.changed, Meetings.changed] {
      NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.reload() }
      }
    }
    reload()
    if mode == .overview { refresh() }
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    reload()
  }

  /// Check the connection, send what waits, and ask what became of the sent ones.
  private func refresh() {
    Task {
      await Connection.check()
      await Outbox.flush()
      await Outbox.sync()
      await Guide.refresh()
      await Meetings.work()
      if mode == .overview { await overlay?.here.load() }
      reload()
      refreshControl?.endRefreshing()
    }
  }

  /// A short message above the title. The grndwrk button's messages would sit behind this sheet.
  func say(_ text: String) {
    navigationItem.prompt = text
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
      if self?.navigationItem.prompt == text { self?.navigationItem.prompt = nil }
    }
  }

  func reload() {
    switch mode {
    case .overview: items = []
    case .toTest: items = Guide.all
    case .waiting: items = Outbox.waiting
    case .sent: items = Outbox.sent.filter { $0.state != "ready" }
    case .meetings, .here, .byScreen: items = []
    }
    hereCount = mode == .overview ? overlay?.here.countHere() ?? 0 : 0
    meetings = Meetings.list
    var actions: [UIMenuElement] = []
    if mode == .overview || mode == .waiting, Outbox.count > 0 {
      actions.append(UIAction(title: "Send now", image: UIImage(systemName: "paperplane")) { [weak self] _ in
        Task {
          await Outbox.flush()
          self?.reload()
          if Outbox.count > 0 { self?.say("grndwrk is not reachable yet") }
        }
      })
      actions.append(UIAction(title: "Share as a file", image: UIImage(systemName: "square.and.arrow.up")) { [weak self] _ in
        self?.overlay?.share(from: self)
      })
    }
    navigationItem.rightBarButtonItem = actions.isEmpty ? nil : UIBarButtonItem(image: UIImage(systemName: "ellipsis.circle"), menu: UIMenu(children: actions))
    tableView.reloadData()
  }

  // MARK: Meetings

  private var meetings: [Meetings.Meeting] = []
  enum MeetingRow { case joined(String), meeting(Meetings.Meeting) }
  private var meetingRows: [MeetingRow] {
    (Meetings.joined.map { [MeetingRow.joined($0.title)] } ?? []) + meetings.map { .meeting($0) }
  }

  /// A meeting's state in words.
  static func words(_ m: Meetings.Meeting) -> String {
    switch m.state {
    case "recording": return "Recording"
    case "transcribing": return "Transcribing on this phone\u{2026}"
    case "asks": return "Not transcribed yet: this phone cannot do it by itself right now. Tap to choose."
    case "review": return Meetings.again[m.key] != nil ? "Transcribing again\u{2026}" : "Transcribed. Read it, then send it to grndwrk."
    case "waiting": return m.transcriber == "mac" ? "Waiting to send to your Mac's Whisper" : "Waiting to send"
    case "sent": return "Sent" + (m.sentAt.map { " " + Date(timeIntervalSince1970: Double($0) / 1000).formatted(date: .omitted, time: .shortened) } ?? "")
    default: return m.why ?? "Could not be sent. Tap to try again."
    }
  }

  private func meetingCell(_ cell: UITableViewCell, _ row: MeetingRow) -> UITableViewCell {
    var content = UIListContentConfiguration.subtitleCell()
    content.secondaryTextProperties.color = .secondaryLabel
    content.secondaryTextProperties.numberOfLines = 3
    content.image = UIImage(systemName: "waveform")
    switch row {
    case .joined(let title):
      content.text = title.isEmpty ? "Your Mac's meeting" : title
      content.secondaryText = "Your Mac is recording this meeting; this phone adds what it shows."
      content.imageProperties.tintColor = .systemRed
    case .meeting(let m):
      content.text = m.title
      content.secondaryText = [Date(timeIntervalSince1970: Double(m.started) / 1000).formatted(date: .abbreviated, time: .shortened), Self.words(m)].joined(separator: " \u{00B7} ")
      content.imageProperties.tintColor = m.state == "recording" ? .systemRed : m.state == "failed" ? .systemOrange : m.state == "sent" ? .systemGray : .systemBlue
    }
    if case .meeting(let m) = row, m.state == "review" { cell.accessoryType = .disclosureIndicator } else { cell.accessoryType = .none }
    cell.accessoryView = nil
    cell.contentConfiguration = content
    return cell
  }

  private func meetingTapped(_ row: MeetingRow) {
    guard case .meeting(let m) = row else { return }
    switch m.state {
    case "asks": overlay?.askOnline(m.key)
    case "review": navigationController?.pushViewController(TranscriptController(key: m.key), animated: true)
    case "waiting":
      Task {
        await Meetings.work()
        if Meetings.list.first(where: { $0.key == m.key })?.state == "waiting" {
          say(m.transcriber == "mac" ? "It goes once the phone is near your Mac" : "grndwrk is not reachable yet")
        }
      }
    case "failed":
      let alert = UIAlertController(title: m.title, message: m.why, preferredStyle: .alert)
      alert.addAction(UIAlertAction(title: "Try again", style: .default) { _ in Meetings.retry(m.key) })
      if m.transcriber == "phone", FileManager.default.fileExists(atPath: Meetings.sound(m.key).path) {
        alert.addAction(UIAlertAction(title: "Send to my Mac's Whisper", style: .default) { _ in Meetings.toMac(m.key) })
      }
      alert.addAction(UIAlertAction(title: "Delete", style: .destructive) { _ in Meetings.remove(m.key) })
      alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
      present(alert, animated: true)
    default: break
    }
  }

  // MARK: Overview

  /// The overview's rows: the connection, then one row per list.
  /// The comments made on the screen in view (n_ycyesy), as the overview last counted them.
  private var hereCount = 0

  private var lists: [(mode: Mode, title: String, count: Int, icon: String, color: UIColor)] {
    (hereCount > 0 ? [(Mode.here, PlaceText.overviewRow(hereCount), hereCount, "mappin.and.ellipse", UIColor.systemBlue)] : []) + [
      (.toTest, "Ready to test", Guide.all.count, "checkmark.seal", .systemBlue),
      (.waiting, "Waiting to be sent", Outbox.count, "tray.and.arrow.up", .systemOrange),
      (.sent, "Sent to grndwrk", Outbox.sent.filter { $0.state != "ready" }.count, "paperplane", .systemGray),
      (.meetings, "Meetings", Meetings.list.count + (Meetings.joined == nil ? 0 : 1), "waveform", .systemRed),
      (.byScreen, PlaceText.byScreen, 0, "rectangle.stack", .systemBlue),
    ]
  }

  override func numberOfSections(in tableView: UITableView) -> Int { mode == .overview ? 2 : 1 }

  override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
    mode == .overview ? (section == 0 ? 1 : lists.count) : mode == .meetings ? meetingRows.count : items.count
  }

  override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
    switch mode {
    case .overview:
      if section == 0, case .needsCode = Connection.state {
        return "Tap to pair: allow this phone in grndwrk on the Mac, or enter the code it shows in the terminal. Comments are kept on the phone until then."
      }
      if section == 0, case .offline(let why) = Connection.state {
        if Connection.viaStore { return "\(why)\n\nComments go straight to your team's store instead, and reach grndwrk when someone on the team runs it. What became of them comes back the same way." }
        if let store = Store.status { return "\(why)\n\n\(store)." }
        if Connection.viaRelay { return "\(why)\n\nComments go through your team's relay instead, and reach grndwrk when someone on the team runs it. What became of them comes back the same way." }
        if let relay = Relay.status { return "\(why)\n\n\(relay)." }
        return "\(why)\n\nComments are kept on the phone until grndwrk answers. Pull down to check again, or tap Not connected to type the Mac's address. Away from this Wi-Fi? Join your team's store with a store link, or its relay with an invite: long press the grndwrk button."
      }
      if section == 0, let store = Store.status { return "Also joined: \(store.prefix(1).lowercased() + store.dropFirst())." }
      if section == 0, let relay = Relay.status { return "Also joined: \(relay.prefix(1).lowercased() + relay.dropFirst())." }
      return section == 1 ? "Ready to test: what your agent built, in the map and for your comments. Tap Test on one: it goes through the steps one at a time, over the app." : nil
    case .toTest: return items.isEmpty ? "Nothing to test right now. A fix shows up here once it is built." : "Test opens the app where it can be tested, with one step at a time on top. Tap a row to read more first."
    case .meetings: return meetingRows.isEmpty ? "No meetings on this phone. Long press the grndwrk button, Start a meeting." : "Only the transcript goes to grndwrk. The sound stays on this phone until the meeting is sent or deleted, and the transcript until it reached grndwrk. Sent ones leave this list after a day. Swipe a row to the left to delete it."
    case .waiting: return items.isEmpty ? "Nothing waits." : "They go by themselves once grndwrk is reachable. Or share them as a file."
    case .sent: return items.isEmpty ? "Nothing sent yet." : "In grndwrk they are on the Feedback page, in a topic per screen. Deleting one here deletes it there too."
    case .here, .byScreen: return nil
    }
  }

  override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let cell = tableView.dequeueReusableCell(withIdentifier: "c", for: indexPath)
    var content = UIListContentConfiguration.subtitleCell()
    content.secondaryTextProperties.color = .secondaryLabel
    cell.accessoryType = .none
    cell.selectionStyle = .default
    if mode == .overview, indexPath.section == 0 {
      let (color, text): (UIColor, String) = {
        switch Connection.state {
        case .connected: return (.systemGreen, "Connected")
        case .needsCode: return (.systemYellow, "Needs the pairing code")
        case .offline: return Connection.viaStore ? (.systemBlue, "To your team's store") : Connection.viaRelay ? (.systemBlue, "Through the relay") : (.systemOrange, "Not connected")
        case .unknown: return (.systemGray, "Looking for grndwrk")
        }
      }()
      content.image = UIImage(systemName: "circle.fill")
      content.imageProperties.tintColor = color
      content.imageProperties.maximumSize = CGSize(width: 12, height: 12)
      content.text = text
      switch Connection.state {
      case .connected(let project, let host), .needsCode(let project, let host): content.secondaryText = "\(project.isEmpty ? "grndwrk" : "\u{201C}\(project)\u{201D}") at \(host)"
      case .offline: content.secondaryText = Connection.viaStore ? Store.host : Connection.viaRelay ? Relay.joined.flatMap { URL(string: $0.url)?.host } : "Comments wait on the phone"
      case .unknown: content.secondaryText = nil
      }
      switch Connection.state {
      case .needsCode: break
      case .offline where !Connection.viaStore && !Connection.viaRelay: break
      default: cell.selectionStyle = .none
      }
      cell.contentConfiguration = content
      return cell
    }
    if mode == .overview {
      let list = lists[indexPath.row]
      content = UIListContentConfiguration.valueCell()
      content.image = UIImage(systemName: list.icon)
      content.imageProperties.tintColor = list.color
      content.text = list.title
      // On this screen · 3 and By screen carry no count of their own on the right.
      content.secondaryText = list.mode == .here || list.mode == .byScreen ? nil : "\(list.count)"
      if list.mode == .toTest, list.count > 0 {
        content.textProperties.font = .preferredFont(forTextStyle: .headline)
        content.secondaryTextProperties.color = .systemBlue
      }
      cell.accessoryType = .disclosureIndicator
      cell.contentConfiguration = content
      return cell
    }
    if mode == .meetings { return meetingCell(cell, meetingRows[indexPath.row]) }
    let item = items[indexPath.row]
    content.text = item.text
    if mode == .toTest {
      // What it is and how many steps, then what changed.
      let what = item.own ? "Your comment" : item.kind == "comment" ? "A comment from the app" : "Built by your agent"
      let steps = Guide.steps(item).count
      content.secondaryText = ["\(what) \u{00B7} \(steps) \(steps == 1 ? "step" : "steps")", item.fix.flatMap { $0.isEmpty ? nil : $0 }].compactMap { $0 }.joined(separator: "\n")
      content.secondaryTextProperties.numberOfLines = 3
    } else {
      content.secondaryText = [item.detail, item.written.map { dates.string(from: $0) }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }
    if let image = item.node.flatMap(Outbox.picture(node:)) ?? item.file.flatMap(Outbox.picture(file:)) {
      content.image = image
      content.imageProperties.maximumSize = CGSize(width: 44, height: 44)
      content.imageProperties.cornerRadius = 6
    }
    cell.accessoryType = .disclosureIndicator
    cell.accessoryView = nil
    if mode == .toTest {
      var c = UIButton.Configuration.filled()
      c.title = "Test"
      c.cornerStyle = .capsule
      c.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 16, bottom: 12, trailing: 16)
      let test = UIButton(configuration: c, primaryAction: UIAction { [weak self] _ in self?.overlay?.startTesting(item) })
      test.sizeToFit()
      test.frame.size.height = max(44, test.frame.height)
      cell.accessoryView = test
    }
    cell.contentConfiguration = content
    return cell
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    tableView.deselectRow(at: indexPath, animated: true)
    guard let overlay else { return }
    if mode == .overview {
      if indexPath.section == 0 {
        if case .needsCode = Connection.state { overlay.pair() }
        if case .offline = Connection.state, !Connection.viaStore, !Connection.viaRelay { overlay.askForAddress(from: self) }
        return
      }
      switch lists[indexPath.row].mode {
      case .here: overlay.dismiss(animated: true) { overlay.here.start() }
      case .byScreen: navigationController?.pushViewController(ByScreenController(here: overlay.here, overlay: overlay), animated: true)
      default: navigationController?.pushViewController(CommentsController(overlay: overlay, mode: lists[indexPath.row].mode), animated: true)
      }
      return
    }
    if mode == .meetings { return meetingTapped(meetingRows[indexPath.row]) }
    navigationController?.pushViewController(CommentController(item: items[indexPath.row], overlay: overlay), animated: true)
  }

  override func tableView(_ tableView: UITableView, leadingSwipeActionsConfigurationForRowAt indexPath: IndexPath) -> UISwipeActionsConfiguration? {
    guard mode == .toTest, items[indexPath.row].node != nil, let run = Guide.run(for: items[indexPath.row]) else { return nil }
    let item = items[indexPath.row]
    let fixed = UIContextualAction(style: .normal, title: "Approve") { [weak self] _, _, done in
      Task {
        let sent = await Guide.send(item, run: run, works: true)
        let ok: Bool = { if case .done = sent { return true } else { return false } }()
        self?.say(ok ? "Approved, fixed in grndwrk" : "grndwrk is not reachable. Try again when connected.")
        self?.reload()
        done(ok)
      }
    }
    fixed.backgroundColor = .systemGreen
    return UISwipeActionsConfiguration(actions: [fixed])
  }

  override func tableView(_ tableView: UITableView, trailingSwipeActionsConfigurationForRowAt indexPath: IndexPath) -> UISwipeActionsConfiguration? {
    if mode == .meetings {
      guard case .meeting(let m) = meetingRows[indexPath.row], m.state != "recording" else { return nil }
      return UISwipeActionsConfiguration(actions: [UIContextualAction(style: .destructive, title: "Delete") { _, _, done in
        Meetings.remove(m.key)
        done(true)
      }])
    }
    guard mode == .waiting || mode == .sent else { return nil }
    let item = items[indexPath.row]
    return UISwipeActionsConfiguration(actions: [UIContextualAction(style: .destructive, title: "Delete") { [weak self] _, _, done in
      Task {
        let words = await CommentController.delete(item)
        if let words { self?.say(words) }
        self?.reload()
        done(true)
      }
    }])
  }
}

/// One comment: its picture, where it was made, what Claude changed, and
/// what can be done with it here.
@MainActor
final class CommentController: UIViewController {
  private var item: Outbox.Item
  private weak var overlay: OverlayController?
  private let stack = UIStackView()

  init(item: Outbox.Item, overlay: OverlayController) {
    self.item = item
    self.overlay = overlay
    super.init(nibName: nil, bundle: nil)
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemGroupedBackground
    title = item.state == "ready" ? "Ready to test" : "Comment"
    let scroll = UIScrollView()
    scroll.translatesAutoresizingMaskIntoConstraints = false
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
      stack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 16),
      stack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor, constant: -24),
      stack.leadingAnchor.constraint(equalTo: scroll.frameLayoutGuide.leadingAnchor, constant: 20),
      stack.trailingAnchor.constraint(equalTo: scroll.frameLayoutGuide.trailingAnchor, constant: -20),
    ])
    build()
  }

  private func build() {
    stack.arrangedSubviews.forEach { $0.removeFromSuperview() }
    if let image = item.node.flatMap(Outbox.picture(node:)) ?? item.file.flatMap(Outbox.picture(file:)) {
      let picture = UIImageView(image: image)
      picture.contentMode = .scaleAspectFit
      picture.layer.cornerRadius = 10
      picture.clipsToBounds = true
      picture.heightAnchor.constraint(lessThanOrEqualToConstant: 260).isActive = true
      picture.heightAnchor.constraint(equalTo: picture.widthAnchor, multiplier: min(1.2, image.size.height / max(image.size.width, 1))).isActive = true
      stack.addArrangedSubview(picture)
    }
    stack.addArrangedSubview(label(item.text, .title3, .label))
    // The detail starts with the screen: "Desks · text “Desk 1” · fix proposed · n_1m3f".
    stack.addArrangedSubview(label(item.detail.isEmpty ? "" : "Made on \(item.detail)", .footnote, .secondaryLabel))

    if let fix = item.fix, !fix.isEmpty, item.state != "incoming" {
      stack.addArrangedSubview(box(item.state == "proposed" ? "Proposed, not built yet" : "What changed", fix))
    }
    if let test = item.test, !test.isEmpty, item.state == "ready" {
      stack.addArrangedSubview(box("How to test it", test))
    }
    if item.node != nil {
      if item.state == "ready", !item.own, let overlay {
        // From the map, not this phone's: tested step by step, with what does not work sent from the card.
        stack.addArrangedSubview(button("Test it in the app", "play.circle.fill", .systemBlue, filled: true) { overlay.startTesting(self.item) })
      } else if item.state == "ready", let overlay {
        stack.addArrangedSubview(button("Test it in the app", "play.circle.fill", .systemBlue, filled: true) { overlay.startTesting(self.item) })
        stack.addArrangedSubview(button("Approve: it works", "checkmark.circle", .systemGreen) { [weak self] in self?.tested(works: true) })
        stack.addArrangedSubview(button("Reject", "xmark.circle", .systemRed) { [weak self] in self?.reject() })
      } else if item.state == "fixed" {
        stack.addArrangedSubview(button("Reopen: it is not fixed", "arrow.uturn.backward.circle", .systemRed) { [weak self] in self?.reject() })
      }
      // Where it was made, on the live screen (n_ycyesy).
      if let overlay, let node = item.node {
        let show = button(PlaceText.showWhere, "mappin.and.ellipse", .systemBlue) { overlay.dismiss(animated: true) { overlay.here.showWhere(node) } }
        show.accessibilityIdentifier = "grndwrk-show-where"
        stack.addArrangedSubview(show)
      }
      // Through the store nobody's map is asked to open anything.
      if !Connection.throughStore, item.own {
        stack.addArrangedSubview(button("Show on my Mac", "desktopcomputer", .systemBlue) { [weak self] in
          guard let self, let node = self.item.node else { return }
          Task {
            let ok = await Outbox.showOnMac(node: node)
            self.say(ok ? "Open on your Mac, with what changed in its thread" : "grndwrk is not reachable. Try again when connected.")
          }
        })
      }
    }
    if item.own { stack.addArrangedSubview(button("Delete", "trash", .systemRed) { [weak self] in
      guard let self else { return }
      Task {
        if let words = await CommentController.delete(self.item) { (self.navigationController?.viewControllers.dropLast().last as? CommentsController)?.say(words) }
        self.navigationController?.popViewController(animated: true)
      }
    }) }
  }

  private func say(_ text: String) {
    navigationItem.prompt = text
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
      if self?.navigationItem.prompt == text { self?.navigationItem.prompt = nil }
    }
  }

  private func label(_ text: String, _ style: UIFont.TextStyle, _ color: UIColor) -> UILabel {
    let l = UILabel()
    l.text = text
    l.font = .preferredFont(forTextStyle: style)
    l.textColor = color
    l.numberOfLines = 0
    return l
  }

  private func button(_ title: String, _ icon: String, _ color: UIColor, filled: Bool = false, action: @escaping () -> Void) -> UIButton {
    var c: UIButton.Configuration = filled ? .filled() : .tinted()
    c.title = title
    c.image = UIImage(systemName: icon)
    c.imagePadding = 8
    c.baseBackgroundColor = color
    c.baseForegroundColor = filled ? .white : color
    c.cornerStyle = .large
    c.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 14, bottom: 12, trailing: 14)
    let b = UIButton(configuration: c, primaryAction: UIAction { _ in action() })
    b.contentHorizontalAlignment = .leading
    return b
  }

  private func box(_ title: String, _ text: String) -> UIView {
    let box = UIStackView(arrangedSubviews: [label(title, .caption1, .secondaryLabel), label(text, .body, .label)])
    box.axis = .vertical
    box.spacing = 4
    box.isLayoutMarginsRelativeArrangement = true
    box.layoutMargins = UIEdgeInsets(top: 12, left: 14, bottom: 12, right: 14)
    box.backgroundColor = .secondarySystemGroupedBackground
    box.layer.cornerRadius = 10
    return box
  }

  private func reject() {
    let alert = UIAlertController(title: "Reject", message: "What is still wrong? It goes back to grndwrk with the comment, for the next /feedback.", preferredStyle: .alert)
    alert.addTextField { $0.placeholder = "Optional" }
    alert.addAction(UIAlertAction(title: "Send", style: .default) { [weak self] _ in
      self?.tested(works: false, note: alert.textFields?.first?.text ?? "")
    })
    // Rejects it now, and opens it in the map on the Mac to write what is still wrong there. Not through a store.
    if !Connection.throughStore {
      alert.addAction(UIAlertAction(title: "Send and write on the Mac", style: .default) { [weak self] _ in
        self?.tested(works: false, note: alert.textFields?.first?.text ?? "", onMac: true)
      })
    }
    alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
    present(alert, animated: true)
  }

  private func tested(works: Bool, note: String = "", onMac: Bool = false) {
    guard let node = item.node else { return }
    Task {
      let ok = await Outbox.tested(node: node, works: works, note: note, onMac: onMac)
      guard ok else { return say("grndwrk is not reachable. Try again when connected.") }
      if let updated = Outbox.sent.first(where: { $0.node == node }) { item = updated }
      say(works ? "Approved, fixed in grndwrk" : onMac ? "Rejected. Write what is still wrong on your Mac" : "Rejected, back in grndwrk")
      build()
    }
  }

  /// Delete a waiting or sent comment. Returns what happened, in words, or nil.
  static func delete(_ item: Outbox.Item) async -> String? {
    if let file = item.file {
      Outbox.remove([file])
      return nil
    }
    guard let node = item.node, !node.isEmpty else { return nil }
    switch await Outbox.deleteSent(node: node) {
    case .everywhere: return "Deleted here and in grndwrk"
    case .later: return "Deleted here. grndwrk deletes it once connected."
    case .onlyHere: return "Sent before deleting was possible. Delete \(node) in grndwrk."
    }
  }
}

/// The language a meeting is transcribed in on the phone: Detect by itself, the person's own, then every one the
/// recognizer offers. For Transcribe again, the same list for one meeting, with Detect the language first.
@MainActor
final class LanguageController: UITableViewController {
  private let languages = Meetings.languages
  private let then: (() -> Void)?
  /// Transcribe again: the language picked (an identifier, or `detect`) goes here instead of the setting.
  private let picked: ((String) -> Void)?

  init(then: (() -> Void)? = nil) {
    self.then = then
    self.picked = nil
    super.init(style: .insetGrouped)
  }

  /// The list for Transcribe again.
  init(again picked: @escaping (String) -> Void) {
    self.then = nil
    self.picked = picked
    super.init(style: .insetGrouped)
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    // From Settings, under Transcription, the row and the page say Language; on its own, Transcribe in.
    let fromSettings = navigationController?.viewControllers.first is MenuController
    title = picked != nil ? "Transcribe again" : fromSettings ? "Language" : "Transcribe in"
    tableView.register(UITableViewCell.self, forCellReuseIdentifier: "l")
    tableView.accessibilityIdentifier = picked == nil ? "grndwrk-languages" : "grndwrk-transcript-languages"
    // Pushed from the menu's Settings it has Back; presented on its own, Done.
    if navigationController?.viewControllers.first === self {
      navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self] _ in
        self?.dismiss(animated: true) { [then = self?.then] in then?() }
      })
    }
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    if picked != nil { navigationController?.setToolbarHidden(true, animated: animated) }
  }

  override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { languages.count + 1 }

  override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
    picked == nil ? nil : "Which language is spoken in the meeting?"
  }

  override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
    picked == nil
      ? "Meetings recorded on this phone are transcribed in this language, on the phone when it can. Detect by itself listens to the start in your languages and picks one."
      : nil
  }

  override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let cell = tableView.dequeueReusableCell(withIdentifier: "l", for: indexPath)
    var content = cell.defaultContentConfiguration()
    let chosen: Bool
    if indexPath.row == 0 {
      content.text = picked == nil ? "Detect by itself" : "Detect the language"
      chosen = picked == nil && Meetings.detects
    } else {
      content.text = Meetings.name(languages[indexPath.row - 1])
      chosen = picked == nil && !Meetings.detects && languages[indexPath.row - 1].identifier == Meetings.language.identifier
    }
    cell.contentConfiguration = content
    cell.accessoryType = chosen ? .checkmark : picked == nil ? .none : .disclosureIndicator
    cell.accessibilityTraits = chosen ? [.button, .selected] : .button
    return cell
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    let id = indexPath.row == 0 ? MeetingCore.detect : languages[indexPath.row - 1].identifier
    if let picked {
      tableView.deselectRow(at: indexPath, animated: true)
      return picked(id)
    }
    if id == MeetingCore.detect { Meetings.detects = true } else { Meetings.language = languages[indexPath.row - 1] }
    if navigationController?.viewControllers.first === self { dismiss(animated: true) { [then] in then?() } } else { navigationController?.popViewController(animated: true) }
  }
}
#endif
