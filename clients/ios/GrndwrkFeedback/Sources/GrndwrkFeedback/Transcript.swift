#if canImport(UIKit)
import UIKit

/// A meeting the phone transcribed, read before it goes to grndwrk (n_i7y898): each line with its time, what was
/// on screen between them, a tap on a line to fix its words, then Send to grndwrk or Delete.
@MainActor
final class TranscriptController: UITableViewController {
  private let key: String
  private var meeting: Meetings.Meeting?
  private var rows: [MeetingCore.Row] = []

  init(key: String) {
    self.key = key
    super.init(style: .insetGrouped)
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    tableView.register(UITableViewCell.self, forCellReuseIdentifier: "r")
    tableView.accessibilityIdentifier = "grndwrk-transcript"
    // Presented on its own (from the menu's Read) it has Done; pushed from the comments list, Back.
    if navigationController?.viewControllers.first === self {
      navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) })
    }
    var send = UIButton.Configuration.filled()
    send.title = "Send to grndwrk"
    send.cornerStyle = .capsule
    let sendButton = UIButton(configuration: send, primaryAction: UIAction { [weak self] _ in self?.sendIt() })
    sendButton.accessibilityIdentifier = "grndwrk-transcript-send"
    let delete = UIBarButtonItem(title: "Delete", primaryAction: UIAction { [weak self] _ in self?.confirmDelete() })
    delete.tintColor = .systemRed
    delete.accessibilityIdentifier = "grndwrk-transcript-delete"
    toolbarItems = [delete, UIBarButtonItem(systemItem: .flexibleSpace), UIBarButtonItem(customView: sendButton)]
    NotificationCenter.default.addObserver(forName: Meetings.changed, object: nil, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { self?.load() }
    }
    load()
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    navigationController?.setToolbarHidden(false, animated: animated)
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    if !(navigationController?.topViewController is LineEditController) { navigationController?.setToolbarHidden(true, animated: animated) }
  }

  private func load() {
    meeting = Meetings.list.first { $0.key == key }
    // Sent, deleted, or no longer waiting to be read: nothing left to read here.
    guard let m = meeting, m.state == "review" else { return leave() }
    title = m.title
    rows = MeetingCore.rows(m.lines ?? [], events: m.events)
    tableView.reloadData()
  }

  private func leave() {
    if navigationController?.viewControllers.first === self { dismiss(animated: true) }
    else if navigationController?.topViewController === self { navigationController?.popViewController(animated: true) }
  }

  private func sendIt() {
    Meetings.send(key)
    leave()
  }

  private func confirmDelete() {
    let alert = UIAlertController(title: "Delete this meeting?", message: "The transcript is deleted from this phone and never goes to grndwrk.", preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: "Delete", style: .destructive) { [weak self] _ in
      guard let self else { return }
      Meetings.remove(self.key)
    })
    alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
    present(alert, animated: true)
  }

  override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { rows.count }

  override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
    guard let m = meeting else { return nil }
    return [Date(timeIntervalSince1970: Double(m.started) / 1000).formatted(date: .abbreviated, time: .shortened), Meetings.name(Locale(identifier: m.language))].joined(separator: " \u{00B7} ")
  }

  override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
    "Only this phone has it until you press Send. Tap a line to fix a word."
  }

  override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let cell = tableView.dequeueReusableCell(withIdentifier: "r", for: indexPath)
    var content = UIListContentConfiguration.subtitleCell()
    switch rows[indexPath.row] {
    case .said(let t, let text, _):
      content.text = MenuText.elapsed(Int(t / 1000))
      content.textProperties.font = .monospacedDigitSystemFont(ofSize: UIFont.preferredFont(forTextStyle: .caption1).pointSize, weight: .regular)
      content.textProperties.color = .secondaryLabel
      content.secondaryText = text
      content.secondaryTextProperties.font = .preferredFont(forTextStyle: .body)
      content.secondaryTextProperties.color = .label
      content.textToSecondaryTextVerticalPadding = 2
      cell.selectionStyle = .default
      cell.accessibilityLabel = "\(MenuText.elapsed(Int(t / 1000))). \(text)"
      cell.accessibilityHint = "Fixes the words"
      cell.accessibilityTraits = .button
    case .screen(let t, let title): onScreen(&content, cell, t: t, symbol: "rectangle.on.rectangle", words: "On \(title)")
    case .tap(let t, let text): onScreen(&content, cell, t: t, symbol: "hand.tap", words: "Tapped \u{201C}\(text)\u{201D}")
    case .mark(let t): onScreen(&content, cell, t: t, symbol: "bookmark", words: "Marked this moment")
    }
    cell.contentConfiguration = content
    return cell
  }

  /// What was on screen: small and grey, between what was said.
  private func onScreen(_ content: inout UIListContentConfiguration, _ cell: UITableViewCell, t: Int64, symbol: String, words: String) {
    content = UIListContentConfiguration.cell()
    content.image = UIImage(systemName: symbol)
    content.imageProperties.tintColor = .secondaryLabel
    content.imageProperties.preferredSymbolConfiguration = UIImage.SymbolConfiguration(textStyle: .footnote)
    content.text = "\(words) \u{00B7} \(MenuText.elapsed(Int(t / 1000)))"
    content.textProperties.font = .preferredFont(forTextStyle: .footnote)
    content.textProperties.color = .secondaryLabel
    cell.selectionStyle = .none
    cell.accessibilityLabel = content.text
    cell.accessibilityHint = nil
    cell.accessibilityTraits = .staticText
  }

  override func tableView(_ tableView: UITableView, shouldHighlightRowAt indexPath: IndexPath) -> Bool {
    if case .said = rows[indexPath.row] { return true }
    return false
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    tableView.deselectRow(at: indexPath, animated: true)
    guard case .said(let t, let text, let index) = rows[indexPath.row] else { return }
    let key = self.key
    navigationController?.pushViewController(LineEditController(time: MenuText.elapsed(Int(t / 1000)), text: text) { Meetings.fix(key, line: index, to: $0) }, animated: true)
  }
}

/// Fix the words of one line of a transcript.
@MainActor
final class LineEditController: UIViewController {
  private let text: String
  private let saved: (String) -> Void
  private let field = UITextView()

  init(time: String, text: String, saved: @escaping (String) -> Void) {
    self.text = text
    self.saved = saved
    super.init(nibName: nil, bundle: nil)
    title = "Fix the words at \(time)"
  }
  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemGroupedBackground
    navigationController?.setToolbarHidden(true, animated: false)
    field.text = text
    field.font = .preferredFont(forTextStyle: .body)
    field.adjustsFontForContentSizeCategory = true
    field.backgroundColor = .secondarySystemGroupedBackground
    field.layer.cornerRadius = 10
    field.textContainerInset = UIEdgeInsets(top: 12, left: 8, bottom: 12, right: 8)
    field.accessibilityIdentifier = "grndwrk-transcript-line"
    field.accessibilityLabel = "The words said"
    field.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(field)
    NSLayoutConstraint.activate([
      field.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 16),
      field.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
      field.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
      field.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor, constant: -16),
    ])
    let save = UIBarButtonItem(systemItem: .save, primaryAction: UIAction { [weak self] _ in
      guard let self else { return }
      self.saved(self.field.text ?? "")
      self.navigationController?.popViewController(animated: true)
    })
    save.accessibilityIdentifier = "grndwrk-transcript-save"
    navigationItem.rightBarButtonItem = save
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    field.becomeFirstResponder()
  }
}
#endif
