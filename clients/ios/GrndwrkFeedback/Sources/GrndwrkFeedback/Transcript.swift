#if canImport(UIKit)
import UIKit

/// A meeting the phone transcribed, read before it goes to grndwrk (n_i7y898): each line with its time, what was
/// on screen between them, a tap on a line to fix its words, then Send to grndwrk or Delete. The sound is kept until
/// then, so Transcribe again can hear it once more in another language, or detect the language.
@MainActor
final class TranscriptController: UITableViewController {
  private let key: String
  private var meeting: Meetings.Meeting?
  private var rows: [MeetingCore.Row] = []
  private var sendItem: UIBarButtonItem?
  private var deleteItem: UIBarButtonItem?
  private var againItem: UIBarButtonItem?
  /// Said over the lines for a moment after transcribing again: "Transcribed again in Swedish (Sweden)."
  private var notice: String?
  private let spinner = UIActivityIndicatorView(style: .medium)
  private var busy: Bool { Meetings.again[key] != nil }
  /// Shown over the lines while the sound is transcribed again.
  private let working = UIStackView()
  private let workingText = UILabel()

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
    let again = UIBarButtonItem(image: UIImage(systemName: "arrow.triangle.2.circlepath"), primaryAction: UIAction { [weak self] _ in self?.chooseAgain() })
    again.accessibilityLabel = "Transcribe again"
    again.accessibilityHint = "Transcribes the kept sound again, in a language you pick"
    again.accessibilityIdentifier = "grndwrk-transcript-again"
    againItem = again
    navigationItem.rightBarButtonItem = again
    spinner.startAnimating()
    workingText.font = .preferredFont(forTextStyle: .subheadline)
    workingText.adjustsFontForContentSizeCategory = true
    workingText.textColor = .secondaryLabel
    workingText.numberOfLines = 0
    workingText.accessibilityIdentifier = "grndwrk-transcript-working"
    working.addArrangedSubview(spinner)
    working.addArrangedSubview(workingText)
    working.spacing = 8
    working.alignment = .center
    working.isLayoutMarginsRelativeArrangement = true
    working.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 12, leading: 20, bottom: 4, trailing: 20)
    let delete = UIBarButtonItem(title: "Delete", primaryAction: UIAction { [weak self] _ in self?.confirmDelete() })
    delete.tintColor = .systemRed
    delete.accessibilityIdentifier = "grndwrk-transcript-delete"
    deleteItem = delete
    sendItem = UIBarButtonItem(customView: sendButton)
    toolbarItems = [delete, UIBarButtonItem(systemItem: .flexibleSpace), sendItem!]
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
    if !(navigationController?.topViewController is LineEditController || navigationController?.topViewController is LanguageController) { navigationController?.setToolbarHidden(true, animated: animated) }
  }

  private func load() {
    meeting = Meetings.list.first { $0.key == key }
    // Sent, deleted, or no longer waiting to be read: nothing left to read here.
    guard let m = meeting, m.state == "review" else { return leave() }
    title = m.title
    rows = MeetingCore.rows(m.lines ?? [], events: m.events)
    // While transcribing again: what it does, the lines dimmed and not editable, Send and Transcribe again hidden;
    // Delete stays. Then, for a moment, that it is done.
    let words = Meetings.again[key] ?? notice
    let showing = tableView.tableHeaderView === working
    if let words, workingText.text != words || !showing { UIAccessibility.post(notification: .announcement, argument: words) }
    workingText.text = words
    spinner.isHidden = !busy
    if words != nil { sizeHeader() } else if showing { tableView.tableHeaderView = nil }
    navigationItem.rightBarButtonItem = busy ? nil : againItem
    againItem?.isEnabled = Meetings.canTranscribeAgain(key)
    let items = [deleteItem, UIBarButtonItem(systemItem: .flexibleSpace)] + (busy ? [] : [sendItem])
    setToolbarItems(items.compactMap { $0 }, animated: true)
    tableView.reloadData()
  }

  private func sizeHeader() {
    let size = working.systemLayoutSizeFitting(CGSize(width: tableView.bounds.width, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel)
    working.frame = CGRect(origin: .zero, size: CGSize(width: tableView.bounds.width, height: size.height))
    tableView.tableHeaderView = working
  }

  // MARK: Transcribe again

  /// The languages, Detect the language first; the pick is confirmed, since the person's fixes are replaced.
  private func chooseAgain() {
    navigationController?.pushViewController(LanguageController(again: { [weak self] language in self?.confirmAgain(language) }), animated: true)
  }

  private func confirmAgain(_ language: String) {
    let title = language == MeetingCore.detect ? "Transcribe again and detect the language?" : "Transcribe again in \(Meetings.name(Locale(identifier: language)))?"
    let alert = UIAlertController(title: title, message: "Your fixes to the lines will be replaced.", preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: "Transcribe again", style: .default) { [weak self] _ in
      guard let self else { return }
      self.navigationController?.popToViewController(self, animated: true)
      self.runAgain(language)
    })
    alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
    (navigationController?.topViewController ?? self).present(alert, animated: true)
  }

  private func runAgain(_ language: String) {
    let key = self.key
    Task { [weak self] in
      let result = await Meetings.transcribeAgain(key, language: language)
      guard let self else { return }
      switch result {
      case .done:
        self.notice = "Transcribed again in \(Meetings.name(Locale(identifier: self.meeting?.language ?? language)))."
        self.load()
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self] in
          self?.notice = nil
          self?.load()
        }
      case .asks(let found):
        let what = found == MeetingCore.detect ? "detect the language" : "transcribe \(Meetings.name(Locale(identifier: found)))"
        let alert = UIAlertController(title: "Transcribe online?", message: "This phone cannot \(what) by itself. To transcribe it here, the sound goes to Apple's speech service.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Use Apple's speech", style: .default) { [weak self] _ in
          Meetings.allowOnline()
          self?.runAgain(found)
        })
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        self.present(alert, animated: true)
      case .failed(let why):
        let alert = UIAlertController(title: nil, message: "Not transcribed again: \(why) The lines are as they were.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .cancel))
        self.present(alert, animated: true)
      }
    }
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
    let alert = UIAlertController(title: "Delete this meeting?", message: "The transcript and the sound are deleted from this phone and never go to grndwrk.", preferredStyle: .alert)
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
    let language = Meetings.name(Locale(identifier: m.language))
    return [Date(timeIntervalSince1970: Double(m.started) / 1000).formatted(date: .abbreviated, time: .shortened), m.detected == true ? "Detected: \(Meetings.languageName(m.language))" : language].joined(separator: " \u{00B7} ")
  }

  override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
    "Only this phone has it until you press Send. The sound is kept until then, so it can be transcribed again."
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
      content.secondaryTextProperties.color = busy ? .tertiaryLabel : .label
      content.textToSecondaryTextVerticalPadding = 2
      cell.selectionStyle = busy ? .none : .default
      cell.accessibilityLabel = "\(MenuText.elapsed(Int(t / 1000))). \(text)"
      cell.accessibilityHint = busy ? nil : "Fixes the words"
      cell.accessibilityTraits = busy ? .staticText : .button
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
    // Being transcribed again: the lines are about to be replaced.
    if Meetings.again[key] != nil { return false }
    if case .said = rows[indexPath.row] { return true }
    return false
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    tableView.deselectRow(at: indexPath, animated: true)
    guard Meetings.again[key] == nil, case .said(let t, let text, let index) = rows[indexPath.row] else { return }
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
