package grndwrk.feedback

import android.app.Activity
import android.app.Dialog
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.LinearLayout
import android.widget.TextView
import kotlinx.coroutines.launch

/**
 * The words of the long-press menu, kept apart from the views so the tests can check
 * them: the iOS package (Menu.swift) says exactly the same (n_itzhv9).
 */
internal object MenuWords {
  /** How comments go now, for the status line. */
  enum class Kind { CONNECTED, NOT_PAIRED, RELAY, STORE, OFFLINE, UNKNOWN }

  private fun quoted(project: String) = if (project.isEmpty()) "grndwrk" else "“$project”"

  /** The status line, without the address: that is in Settings. */
  fun status(kind: Kind, project: String, waiting: Int): String {
    val words = when (kind) {
      Kind.CONNECTED -> "Connected to ${quoted(project)}"
      Kind.NOT_PAIRED -> "${quoted(project)} is not paired"
      Kind.RELAY -> "Through your team's relay"
      Kind.STORE -> "Through your team's store"
      Kind.OFFLINE -> "Not connected"
      Kind.UNKNOWN -> "Looking for grndwrk..."
    }
    return if (waiting > 0) "$words · $waiting waiting" else words
  }

  /** The status line as TalkBack reads it, one button: "Connected to Vet Clinic. 2 comments waiting. Opens settings." */
  fun statusSpoken(kind: Kind, project: String, waiting: Int): String {
    val words = status(kind, project, 0).replace("“", "").replace("”", "").removeSuffix("...")
    val wait = when (waiting) {
      0 -> ""
      1 -> " 1 comment waiting."
      else -> " $waiting comments waiting."
    }
    return "$words.$wait Opens settings."
  }

  fun testTile(fixes: Int): String = when (fixes) {
    0 -> "Nothing to test"
    1 -> "Test 1 fix"
    else -> "Test $fixes fixes"
  }

  fun share(count: Int): String = "Share $count ${if (count == 1) "comment" else "comments"} as a file"

  /** Time since the meeting started: 12:04, or 1:02:04 past an hour. */
  fun elapsed(ms: Long): String {
    val s = (ms / 1000).coerceAtLeast(0)
    val h = s / 3600
    val m = (s % 3600) / 60
    val sec = s % 60
    return if (h > 0) "%d:%02d:%02d".format(h, m, sec) else "%d:%02d".format(m, sec)
  }

  /** A meeting transcribed on the phone, waiting to be read before it goes: "“Weekly check-in” is ready to read". */
  fun toRead(title: String): String {
    val t = title.trim()
    return if (t.isEmpty()) "A meeting is ready to read" else "“$t” is ready to read"
  }

  /** The meeting bar: the phone records ("Recording · Weekly check-in · 12:04"), or it joined the Mac's. */
  fun meeting(onMac: Boolean, title: String?, elapsedMs: Long?): String {
    if (onMac) return "Your Mac is recording this meeting"
    val parts = mutableListOf("Recording")
    title?.trim()?.takeIf { it.isNotEmpty() }?.let { parts += it }
    elapsedMs?.let { parts += elapsed(it) }
    return parts.joinToString(" · ")
  }

  /** The one thing to do, when something is needed. */
  enum class Fix { PAIR, ADDRESS, DIGITS, STORE_AGAIN }

  /** The fix-it row: pairing first, then the team's store or relay refusing this phone, then typing the Mac's address. */
  fun fix(kind: Kind, storeRefused: Boolean, relayRefused: Boolean, joinedTeam: Boolean): Fix? = when {
    kind == Kind.NOT_PAIRED -> Fix.PAIR
    kind == Kind.CONNECTED || kind == Kind.UNKNOWN -> null
    storeRefused -> Fix.STORE_AGAIN
    relayRefused -> Fix.DIGITS
    kind == Kind.OFFLINE && !joinedTeam -> Fix.ADDRESS
    else -> null
  }

  fun forLine(personas: List<String>): String? = personas.takeIf { it.isNotEmpty() }?.let { "For " + it.joinToString(", ") }
}

/**
 * The long-press menu: a bottom sheet of grndwrk's own, two pages swapped in place.
 * The main page says how comments go, what needs fixing, the meeting running, three
 * tiles (Comment, Test, a meeting), this screen as the map has it, and the comments;
 * Settings has the connection, the team, meetings and Hide. No Cancel: tap outside,
 * swipe it away, or Back (which goes back from Settings first).
 */
internal class Menu(private val activity: Activity) {
  private val palette = Palette(activity)
  private val dialog = object : Dialog(activity) {
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
      if (onSettings) showMain() else @Suppress("DEPRECATION") super.onBackPressed()
    }
  }
  private val scroll = MaxHeightScroll(activity, (activity.resources.displayMetrics.heightPixels * 0.85).toInt())
  private var onSettings = false
  private var expanded = false
  private var about: Outbox.ScreenAbout? = null
  private var aboutLoaded = false
  private val screen = Inspector.screen(activity)
  /** How many comments were made on this screen (n_ycyesy), once read. */
  private var hereCount = 0
  /** At the largest text sizes the tiles stack into full-width rows. */
  private val stacked = activity.resources.configuration.fontScale >= 1.5f

  // What the tick refreshes while the sheet shows.
  private var statusText: TextView? = null
  private var statusDot: View? = null
  private var statusRow: View? = null
  private var meetingText: TextView? = null
  private val tick = object : Runnable {
    override fun run() {
      if (!dialog.isShowing) return
      refresh()
      Env.main.postDelayed(this, 1000)
    }
  }

  private fun dp(v: Number) = activity.dp(v)

  fun show() {
    if (activity.isFinishing || activity.isDestroyed) return
    dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
    scroll.background = rounded(palette.background, dp(20).toFloat())
    scroll.clipToOutline = true
    dialog.setContentView(scroll)
    dialog.setCanceledOnTouchOutside(true)
    dialog.window?.apply {
      setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
      setGravity(Gravity.BOTTOM)
      setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
      decorView.setPadding(dp(8), 0, dp(8), dp(8))
    }
    showMain()
    Overlay.track(dialog) { Env.main.removeCallbacks(tick) }
    dialog.show()
    Env.main.postDelayed(tick, 1000)
    // What this screen is for and who it is for, from the map, once grndwrk answers.
    Env.scope.launch {
      val found = Outbox.screenAbout(screen)
      about = found
      aboutLoaded = true
      if (dialog.isShowing && !onSettings) showMain()
    }
    // The comments made on this screen, for "3 comments on this screen".
    Env.scope.launch {
      Places.refresh()
      hereCount = try { Places.here(activity).onScreen } catch (_: Exception) { 0 }
      if (hereCount > 0 && dialog.isShowing && !onSettings) showMain()
    }
  }

  /** Close the sheet, then do what was tapped: alerts and messages show over the app, not under the sheet. */
  private fun then(run: () -> Unit): () -> Unit = {
    dialog.dismiss()
    run()
  }

  // Status

  private fun kind(): Pair<MenuWords.Kind, String> = Overlay.statusKind()

  private fun dotColor(kind: MenuWords.Kind) = when (kind) {
    MenuWords.Kind.CONNECTED -> Colors.green
    MenuWords.Kind.NOT_PAIRED -> Colors.orange
    MenuWords.Kind.RELAY, MenuWords.Kind.STORE -> Colors.blue
    MenuWords.Kind.OFFLINE, MenuWords.Kind.UNKNOWN -> Colors.gray
  }

  private fun refresh() {
    val (kind, project) = kind()
    val waiting = Outbox.count
    statusText?.text = MenuWords.status(kind, project, waiting)
    (statusDot?.background as? android.graphics.drawable.GradientDrawable)?.setColor(dotColor(kind))
    statusRow?.contentDescription = MenuWords.statusSpoken(kind, project, waiting)
    meetingText?.text = meetingWords()
  }

  private fun meetingWords(): String {
    val onMac = Meetings.mac != null
    val started = if (onMac) null else Meetings.startedAt
    return MenuWords.meeting(onMac, Meetings.recordingTitle, started?.let { System.currentTimeMillis() - it })
  }

  // Pages

  private fun page(vararg parts: View?): LinearLayout = LinearLayout(activity).apply {
    orientation = LinearLayout.VERTICAL
    setPadding(dp(16), dp(12), dp(16), dp(16))
    var first = true
    for (v in parts) {
      if (v == null) continue
      addView(v, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { if (!first) topMargin = dp(12) })
      first = false
    }
  }

  private fun swap(page: View) {
    scroll.removeAllViews()
    scroll.addView(page)
    scroll.scrollTo(0, 0)
  }

  private fun showMain() {
    onSettings = false
    swap(page(statusLine(), fixRow(), meetingBar(), tiles(), screenCard(), listGroup()))
  }

  private fun showSettings() {
    onSettings = true
    statusText = null
    statusDot = null
    statusRow = null
    meetingText = null
    val page = page(settingsHeader(), *settingsSections().toTypedArray(), hideGroup())
    swap(page)
    page.getChildAt(0)?.let { it.post { it.sendAccessibilityEvent(android.view.accessibility.AccessibilityEvent.TYPE_VIEW_FOCUSED) } }
  }

  // Main page

  private fun statusLine(): View {
    val (kind, project) = kind()
    val waiting = Outbox.count
    val dot = View(activity).apply {
      background = circle(dotColor(kind))
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    // One line; two at the largest text sizes, so the project's name is not cut.
    val text = activity.label(MenuWords.status(kind, project, waiting), 15f, palette.text, lines = if (stacked) 2 else 1).apply {
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    val chevron = View(activity).apply {
      background = Icon(Glyph.NEXT, palette.secondary, dp(16))
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    val line = LinearLayout(activity).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      minimumHeight = dp(44)
      addView(dot, LinearLayout.LayoutParams(dp(8), dp(8)).apply { marginEnd = dp(10) })
      addView(text, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      addView(chevron, LinearLayout.LayoutParams(dp(16), dp(16)).apply { marginStart = dp(4) })
      contentDescription = MenuWords.statusSpoken(kind, project, waiting)
      isClickable = true
      isFocusable = true
      accessibilityDelegate = asButton
      setOnClickListener { showSettings() }
    }
    val gear = View(activity).apply {
      background = Icon(Glyph.GEAR, palette.text, dp(22))
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    statusText = text
    statusDot = dot
    statusRow = line
    return LinearLayout(activity).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      addView(line, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(4) })
      // 44 by 44 to tap, the gear drawn at 22 inside it.
      addView(LinearLayout(activity).apply {
        gravity = Gravity.CENTER
        addView(gear, LinearLayout.LayoutParams(dp(22), dp(22)))
        contentDescription = "Settings"
        isClickable = true
        isFocusable = true
        accessibilityDelegate = asButton
        setOnClickListener { showSettings() }
      }, LinearLayout.LayoutParams(dp(44), dp(44)).apply { marginStart = dp(4) })
    }
  }

  /** One row, only when something is needed, in a group tinted the status dot's color. */
  private fun fixRow(): View? {
    val (kind, _) = kind()
    val a = activity
    val tint = dotColor(kind)
    val fix = MenuWords.fix(kind, Store.joined?.refused != null, Relay.joined?.refused != null, Relay.joined != null || Store.joined != null) ?: return null
    val buttons: List<View> = when (fix) {
      MenuWords.Fix.PAIR -> listOf(
        filled("Pair with the Mac", Colors.link, then { Overlay.pair() }),
        plain("Enter pairing code", then { Overlay.askForCode() }),
      )
      MenuWords.Fix.STORE_AGAIN -> listOf(filled("Join again with a store link", Colors.link, then { Join.present(a) { Overlay.updateBadge() } }))
      MenuWords.Fix.DIGITS -> listOf(filled("Show the digits to be allowed", Colors.link, then { Join.showDigits(a) }))
      MenuWords.Fix.ADDRESS -> listOf(filled("Connect with the Mac's address", Colors.link, then { Overlay.askForAddress() }))
    }
    return LinearLayout(a).apply {
      orientation = if (stacked) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(8), dp(8), dp(8), dp(8))
      background = rounded(Colors.alpha(tint, if (palette.night) 0.22f else 0.12f), dp(12).toFloat())
      buttons.forEachIndexed { i, b ->
        val lp = if (stacked) LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        else LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        if (i > 0) { if (stacked) lp.topMargin = dp(4) else lp.marginStart = dp(8) }
        addView(b, lp)
      }
    }
  }

  private fun filled(title: String, color: Int, run: () -> Unit) = activity.pill(title, null, color, Color.WHITE, onClick = run).apply {
    background = rounded(color, dp(10).toFloat())
    accessibilityDelegate = asButton
  }

  private fun plain(title: String, run: () -> Unit, color: Int = Colors.link) = activity.pill(title, null, Color.TRANSPARENT, color, onClick = run).apply {
    accessibilityDelegate = asButton
  }

  /** While a meeting runs: what records, and Mark this moment. After the phone transcribed one: Read, before it goes to grndwrk. */
  private fun meetingBar(): View? {
    val toRead = if (Meetings.running) null else Meetings.toRead
    if (!Meetings.running && toRead == null) return null
    val dot = View(activity).apply {
      background = circle(if (toRead == null) Colors.red else Colors.link)
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    val text = activity.label(if (toRead == null) meetingWords() else MenuWords.toRead(toRead.title), 15f, palette.text, lines = 2)
    if (toRead == null) meetingText = text
    val mark = if (toRead == null) plain("Mark this moment", then {
      Meetings.mark(Inspector.screen(activity).name)
      Overlay.flash("Marked")
    }) else plain("Read", then { Overlay.readTranscript(toRead.key) }).apply {
      contentDescription = "Read ${MenuWords.toRead(toRead.title)}"
      tag = "grndwrk-menu-read"
    }
    return LinearLayout(activity).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(16), dp(4), dp(4), dp(4))
      minimumHeight = dp(48)
      background = rounded(palette.card, dp(12).toFloat())
      addView(dot, LinearLayout.LayoutParams(dp(8), dp(8)).apply { marginEnd = dp(10) })
      addView(text, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      addView(mark, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }
  }

  private fun tiles(): View {
    val a = activity
    val fixes = Tests.count
    val comment = a.tile("Comment", Glyph.BUBBLE, palette, across = stacked, onClick = then { Overlay.startPicking() })
    val test = if (fixes > 0) a.tile(MenuWords.testTile(fixes), Glyph.TEST, palette, across = stacked, onClick = then { Overlay.showComments(CommentsList.Mode.TO_TEST) })
    else a.tile(MenuWords.testTile(0), Glyph.TEST, palette, enabled = false, description = "Nothing to test, dimmed", across = stacked) {}
    val meeting = when {
      Meetings.mac != null -> a.tile("Leave the meeting", Glyph.STOP, palette, across = stacked, onClick = then { Overlay.stopMeeting() })
      Meetings.running -> a.tile("Stop the meeting", Glyph.STOP, palette, color = Colors.red, across = stacked, onClick = then { Overlay.stopMeeting() })
      // Without the microphone in the manifest the label stays short; the tap says what to add.
      else -> a.tile("Start a meeting", Glyph.MIC, palette, across = stacked, onClick = then { Overlay.startMeeting() })
    }
    val row = LinearLayout(a).apply { orientation = if (stacked) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL }
    listOf(comment, test, meeting).forEachIndexed { i, t ->
      val lp = if (stacked) LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { if (i > 0) topMargin = dp(8) }
      else LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f).apply { if (i > 0) marginStart = dp(8) }
      row.addView(t, lp)
    }
    return row
  }

  /** This screen as the map has it: collapsed to its title, purpose and who it is for; a tap shows each persona's summary and jobs. */
  private fun screenCard(): View {
    val a = activity
    val found = about
    val caption = a.label("This screen", 12f, palette.secondary)
    val title = a.label(found?.title ?: screen.name, 15f, palette.text).apply { typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL) }
    val purpose = a.label(if (!aboutLoaded) "Loading..." else found?.purpose ?: "", 13f, palette.secondary, lines = 2)
    val names = found?.personas?.map { it.name } ?: emptyList()
    val forLine = a.label(MenuWords.forLine(names) ?: "", 13f, palette.secondary, lines = 1)
    val canExpand = found?.personas?.isNotEmpty() == true
    val texts = vertical(a, dp(2), caption, title, purpose, forLine)
    if (aboutLoaded) {
      if (found?.purpose == null) purpose.visibility = View.GONE
      if (names.isEmpty() || expanded) forLine.visibility = View.GONE
      // Open, the whole purpose shows.
      if (expanded) purpose.maxLines = Int.MAX_VALUE
    } else {
      // Keeps the room a purpose of two lines and the For line take, so nothing jumps when the map answers.
      purpose.minLines = 2
      forLine.text = " "
    }
    val head = LinearLayout(a).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(16), dp(12), dp(12), dp(12))
      minimumHeight = dp(48)
      addView(texts, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      for (i in 0 until texts.childCount) texts.getChildAt(i).importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    val spoken = listOfNotNull("This screen, ${title.text}.", found?.purpose, MenuWords.forLine(names)?.let { "$it." }).joinToString(" ")
    if (canExpand) {
      head.addView(View(a).apply {
        background = Icon(if (expanded) Glyph.UP else Glyph.DOWN, palette.secondary, dp(16))
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
      }, LinearLayout.LayoutParams(dp(16), dp(16)).apply { marginStart = dp(8) })
      head.contentDescription = spoken
      head.isClickable = true
      head.isFocusable = true
      if (Build.VERSION.SDK_INT >= 30) head.stateDescription = if (expanded) "Expanded" else "Collapsed"
      head.accessibilityDelegate = object : View.AccessibilityDelegate() {
        override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
          super.onInitializeAccessibilityNodeInfo(host, info)
          info.className = android.widget.Button::class.java.name
          info.addAction(if (expanded) AccessibilityNodeInfo.AccessibilityAction.ACTION_COLLAPSE else AccessibilityNodeInfo.AccessibilityAction.ACTION_EXPAND)
        }

        override fun performAccessibilityAction(host: View, action: Int, args: android.os.Bundle?): Boolean {
          if (action == AccessibilityNodeInfo.ACTION_EXPAND || action == AccessibilityNodeInfo.ACTION_COLLAPSE) {
            host.performClick()
            return true
          }
          return super.performAccessibilityAction(host, action, args)
        }
      }
      head.setOnClickListener {
        expanded = !expanded
        showMain()
        // Keep TalkBack on the card after it is drawn again.
        scroll.post { scroll.findViewWithTag<View>("grndwrk-screen-card")?.sendAccessibilityEvent(android.view.accessibility.AccessibilityEvent.TYPE_VIEW_FOCUSED) }
      }
      head.tag = "grndwrk-screen-card"
    } else {
      head.contentDescription = spoken
      head.isFocusable = true
    }
    val card = LinearLayout(a).apply {
      orientation = LinearLayout.VERTICAL
      background = rounded(palette.card, dp(12).toFloat())
      addView(head)
    }
    if (expanded && found != null) {
      val details = LinearLayout(a).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), 0, dp(16), dp(12))
      }
      found.personas.forEachIndexed { i, p ->
        val name = a.label("For ${p.name}", 15f, palette.text).apply { typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL) }
        details.addView(name, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { if (i > 0) topMargin = dp(12) })
        p.summary?.let { details.addView(a.label(it, 13f, palette.secondary)) }
        for (job in p.jobs) details.addView(a.label("• $job", 13f, palette.text), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(2) })
      }
      card.addView(details)
    }
    // Comments here (n_ycyesy): only when some were made on this screen.
    if (hereCount > 0) {
      card.addView(View(a).apply { setBackgroundColor(palette.line) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1).apply { marginStart = dp(16) })
      val words = a.label(PlaceWords.onThisScreen(hereCount), 13f, palette.text, lines = 2)
      val show = plain(PlaceWords.SHOW_THEM_HERE, then { PlaceMode.start() }).apply {
        textSize = 13f
        tag = "grndwrk-show-them-here"
        contentDescription = "${PlaceWords.SHOW_THEM_HERE}: ${PlaceWords.onThisScreen(hereCount)}"
      }
      card.addView(LinearLayout(a).apply {
        orientation = if (stacked) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
        gravity = if (stacked) Gravity.START else Gravity.CENTER_VERTICAL
        setPadding(dp(16), 0, dp(4), 0)
        minimumHeight = dp(48)
        addView(words, if (stacked) LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) } else LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        addView(show, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
      })
    }
    if (Snapshots.enabled) {
      card.addView(View(a).apply { setBackgroundColor(palette.line) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1).apply { marginStart = dp(16) })
      val footer = LinearLayout(a).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(16), 0, dp(4), 0)
        minimumHeight = dp(48)
        addView(a.label(Snapshots.short(a), 12f, palette.secondary), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        if (Connection.state is Connection.State.Connected) {
          addView(plain("Take a picture", then { Snapshots.takeNow(activity) }).apply { textSize = 13f })
        }
      }
      card.addView(footer)
    }
    return card
  }

  private fun listGroup(): View {
    val a = activity
    val rows = mutableListOf<View>(a.row("Show comments", null, true, palette, onClick = then { Overlay.showComments() }))
    val count = Outbox.count
    if (count > 0) rows += a.row(MenuWords.share(count), null, true, palette, onClick = then { Overlay.share() })
    return a.group(palette, rows)
  }

  // Settings

  private fun settingsHeader(): View {
    val back = View(activity).apply {
      background = Icon(Glyph.BACK, Colors.link, dp(22))
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    val backTap = LinearLayout(activity).apply {
      gravity = Gravity.CENTER
      addView(back, LinearLayout.LayoutParams(dp(22), dp(22)))
      contentDescription = "Back"
      isClickable = true
      isFocusable = true
      accessibilityDelegate = asButton
      setOnClickListener { showMain() }
    }
    val title = activity.label("Settings", 17f, palette.text, bold = true).apply {
      gravity = Gravity.CENTER
      accessibilityHeading()
    }
    return android.widget.FrameLayout(activity).apply {
      minimumHeight = dp(44)
      addView(title, android.widget.FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_VERTICAL))
      addView(backTap, android.widget.FrameLayout.LayoutParams(dp(48), dp(48), Gravity.START or Gravity.CENTER_VERTICAL))
    }
  }

  private fun TextView.accessibilityHeading() {
    if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
  }

  /** A section: a caption above, a group of rows, and a footnote under it. */
  private fun section(caption: String, rows: List<View>, footnote: String? = null): View {
    val a = activity
    val parts = mutableListOf<View>(a.label(caption, 13f, palette.secondary).apply {
      setPadding(dp(16), 0, dp(16), 0)
      accessibilityHeading()
    })
    if (rows.isNotEmpty()) parts += a.group(palette, rows)
    footnote?.takeIf { it.isNotEmpty() }?.let { parts += a.label(it, 12f, palette.secondary).apply { setPadding(dp(16), 0, dp(16), 0) } }
    return vertical(a, dp(6), *parts.toTypedArray())
  }

  private fun settingsSections(): List<View> {
    val a = activity
    val connection = section(
      "Connection",
      listOf(
        a.row("Pair with the Mac", null, false, palette, color = Colors.link, onClick = then { Overlay.pairFromSettings() }),
        a.row("Enter pairing code", null, false, palette, color = Colors.link, onClick = then { Overlay.codeFromSettings() }),
        a.row("Connect with the Mac's address", null, false, palette, color = Colors.link, onClick = then { Overlay.askForAddress() }),
      ),
      Overlay.status(),
    )
    val team = mutableListOf<View>()
    val store = Store.joined
    val relay = Relay.joined
    if (store == null && relay == null) team += a.row("Join with a store link or invite", null, false, palette, color = Colors.link, onClick = then { Join.present(a) { Overlay.updateBadge() } })
    if (store != null) {
      if (store.refused != null) team += a.row("Join again with a store link", null, false, palette, color = Colors.link, onClick = then { Join.present(a) { Overlay.updateBadge() } })
      team += a.row("Leave your team's store", null, false, palette, color = Colors.link, onClick = then { Join.leaveStore(a) })
    }
    if (relay != null) {
      if (relay.refused != null) team += a.row("Show the digits to be allowed", null, false, palette, color = Colors.link, onClick = then { Join.showDigits(a) })
      team += a.row("Leave the relay", null, false, palette, color = Colors.link, onClick = then { Join.leaveRelay(a) })
    }
    val teamNote = if (store != null) Store.status?.let { "$it." } else Relay.status?.let { "$it." }
    val meetings = mutableListOf<View>(
      a.row("Transcribe with", if (Meetings.way == Meetings.Way.PHONE) "This phone" else "My Mac's Whisper", true, palette, onClick = then { Overlay.pickWay() }),
    )
    if (Meetings.way == Meetings.Way.PHONE && Transcriber.possible(a)) {
      meetings += a.row("Transcribe in", Meetings.language.getDisplayName(java.util.Locale.getDefault()), true, palette, onClick = then { Overlay.pickMeetingLanguage() })
    }
    return listOf(connection, section("Your team", team, teamNote), section("Meetings", meetings))
  }

  private fun hideGroup(): View = activity.group(palette, listOf(
    activity.row("Hide the grndwrk button", null, false, palette, color = Colors.red, onClick = then { Overlay.confirmHide() }),
  ))
}
