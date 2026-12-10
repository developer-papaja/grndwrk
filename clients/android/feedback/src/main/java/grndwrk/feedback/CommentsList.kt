package grndwrk.feedback

import android.app.Activity
import android.app.Dialog
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.text.format.DateFormat
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ScrollView
import android.widget.TextView
import kotlinx.coroutines.launch

/**
 * The comments on the phone. First an overview: the connection, and how
 * many fixes wait to be tested, how many comments wait to be sent, and how
 * many were sent. Each opens its own list, and each comment its own page.
 * The refresh button checks again.
 */
internal class CommentsList(private val activity: Activity, private val start: Mode, private val read: String? = null) {
  /** PLACES: Comments here's list (n_ycyesy), this screen, not found, other screens. SCREENS: the comments by screen. */
  enum class Mode { OVERVIEW, TO_TEST, WAITING, SENT, MEETINGS, PLACES, SCREENS }

  private sealed class Page {
    data class List(val mode: Mode) : Page()
    data class One(var item: Outbox.Item) : Page()
    /** Something ready to test that is not this phone's own comment: a thought, or another app's comment. */
    data class Test(val item: Tests.Item) : Page()
    /** A meeting the phone transcribed, read before it goes to grndwrk (n_i7y898). */
    data class Transcript(val key: String) : Page()
  }

  private val a = activity
  private val palette = Palette(activity)
  private val dialog = Dialog(activity, android.R.style.Theme_DeviceDefault_NoActionBar)
  private val stack = mutableListOf<Page>()
  private val title = a.label("", 17f, palette.text, bold = true).apply { gravity = Gravity.CENTER }
  private val prompt = a.label("", 13f, palette.secondary).apply { gravity = Gravity.CENTER; visibility = View.GONE }
  private val headLeft = FrameLayout(a)
  private val headRight = LinearLayout(a).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.END or Gravity.CENTER_VERTICAL }
  private val body = LinearLayout(a).apply { orientation = LinearLayout.VERTICAL }
  private val scroll = ScrollView(a)
  private var subs = listOf<() -> Unit>()
  private val dates = DateFormat.getDateFormat(a) to DateFormat.getTimeFormat(a)

  fun show() {
    if (a.isFinishing || a.isDestroyed) return
    val head = LinearLayout(a).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(a.dp(4), a.dp(4), a.dp(4), a.dp(4))
      addView(headLeft, LinearLayout.LayoutParams(a.dp(132), ViewGroup.LayoutParams.WRAP_CONTENT))
      addView(title, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      addView(headRight, LinearLayout.LayoutParams(a.dp(132), ViewGroup.LayoutParams.WRAP_CONTENT))
    }
    body.setPadding(a.dp(16), a.dp(8), a.dp(16), a.dp(32))
    scroll.addView(body)
    val root = LinearLayout(a).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(palette.background)
      fitsSystemWindows = true
      addView(head)
      addView(prompt, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = a.dp(4) })
      addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
    }
    dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
    dialog.setContentView(root)
    dialog.window?.apply {
      setBackgroundDrawable(ColorDrawable(palette.background))
      setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    }
    dialog.setOnKeyListener { _, code, e ->
      if (code == android.view.KeyEvent.KEYCODE_BACK && e.action == android.view.KeyEvent.ACTION_UP && stack.size > 1) {
        pop()
        true
      } else false
    }
    stack += Page.List(Mode.OVERVIEW)
    if (start != Mode.OVERVIEW) stack += Page.List(start)
    if (read != null) stack += Page.Transcript(read)
    subs = listOf(Bus.CONNECTION, Bus.OUTBOX, Bus.RELAY, Bus.STORE, Bus.TESTS, Bus.MEETING).map { name ->
      Bus.on(name) { if (stack.lastOrNull() is Page.List || (name == Bus.MEETING && stack.lastOrNull() is Page.Transcript)) build() }
    }
    Overlay.track(dialog) {
      subs.forEach { it() }
      subs = emptyList()
    }
    build()
    dialog.show()
    if (start == Mode.OVERVIEW) refresh()
    // Comments here: the comments grndwrk holds, read again for the list.
    if (start == Mode.PLACES) Env.scope.launch { Places.refresh(); build() }
  }

  private fun close() = dialog.dismiss()

  private fun push(page: Page) {
    stack += page
    build()
    scroll.scrollTo(0, 0)
  }

  private fun pop() {
    if (stack.size > 1) stack.removeAt(stack.size - 1)
    build()
  }

  /** Check the connection, send what waits, and ask what became of the sent ones. */
  private fun refresh() {
    Env.scope.launch {
      Connection.check()
      Outbox.flush()
      Outbox.sync()
      Tests.refresh()
      Meetings.flush()
      Places.refresh()
      build()
    }
  }

  /** A short message above the list. The grndwrk button's messages would sit behind this sheet. */
  fun say(text: String) {
    prompt.text = text
    prompt.visibility = View.VISIBLE
    prompt.announceForAccessibility(text)
    Env.main.postDelayed({ if (prompt.text == text) prompt.visibility = View.GONE }, 3000)
  }

  private fun build() {
    if (!dialog.isShowing && stack.isEmpty()) return
    val page = stack.lastOrNull() ?: return
    body.removeAllViews()
    headLeft.removeAllViews()
    headRight.removeAllViews()
    // Done on the first page, back on the others.
    val back = if (stack.size == 1) a.pill("Done", null, Color.TRANSPARENT, Colors.link, sp = 16f) { close() }
    else a.pill(if (stack.size == 2) "Comments" else "Back", Glyph.BACK, Color.TRANSPARENT, Colors.link, description = "Back", sp = 16f) { pop() }
    back.setTypeface(null, android.graphics.Typeface.NORMAL)
    back.maxLines = 1
    back.setPadding(a.dp(8), back.paddingTop, a.dp(8), back.paddingBottom)
    headLeft.addView(back, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.START or Gravity.CENTER_VERTICAL))
    when (page) {
      is Page.List -> list(page.mode)
      is Page.One -> one(page)
      is Page.Test -> test(page.item)
      is Page.Transcript -> transcript(page.key)
    }
  }

  // Lists

  private fun list(mode: Mode) {
    title.text = when (mode) {
      Mode.OVERVIEW -> "Comments"
      Mode.TO_TEST -> "Ready to test"
      Mode.WAITING -> "Waiting to be sent"
      Mode.SENT -> "Sent to grndwrk"
      Mode.MEETINGS -> "Meetings"
      Mode.PLACES -> "Comments here"
      Mode.SCREENS -> PlaceWords.BY_SCREEN
    }
    if (mode == Mode.OVERVIEW) headRight.addView(a.pill(null, Glyph.REFRESH, Color.TRANSPARENT, Colors.link, "Check again") { refresh() })
    if (mode != Mode.SENT && mode != Mode.TO_TEST && Outbox.count > 0) {
      lateinit var more: TextView
      more = a.pill(null, Glyph.MORE, Color.TRANSPARENT, Colors.link, "More") {
        val menu = PopupMenu(a, more)
        menu.menu.add(0, 1, 0, "Send now")
        menu.menu.add(0, 2, 1, "Share as a file")
        menu.setOnMenuItemClickListener { m ->
          if (m.itemId == 1) {
            Env.scope.launch {
              Outbox.flush()
              build()
              if (Outbox.count > 0) say("grndwrk is not reachable yet")
            }
          } else {
            Overlay.share(a) { say(it) }
          }
          true
        }
        menu.show()
      }
      headRight.addView(more)
    }
    if (mode == Mode.OVERVIEW) return overview()
    if (mode == Mode.TO_TEST) return toTest()
    if (mode == Mode.MEETINGS) return meetings()
    if (mode == Mode.PLACES) return places()
    if (mode == Mode.SCREENS) return byScreen()
    val items = when (mode) {
      Mode.WAITING -> Outbox.waiting
      Mode.SENT -> Outbox.sent.filter { it.state != "ready" }
      else -> emptyList()
    }
    if (items.isNotEmpty()) {
      val group = group()
      items.forEach { item -> row(group, item, mode) }
      body.addView(group)
    }
    footer(
      when (mode) {
        Mode.WAITING -> if (items.isEmpty()) "Nothing waits." else "They go by themselves once grndwrk is reachable. Or share them as a file. Hold a row to delete it."
        Mode.SENT -> if (items.isEmpty()) "Nothing sent yet." else "In grndwrk they are on the Feedback page, in a topic per screen. Deleting one here deletes it there too. Hold a row to delete it."
        else -> ""
      },
    )
  }

  private fun overview() {
    // The connection.
    val state = Connection.state
    val (color, text) = when (state) {
      is Connection.State.Connected -> Colors.green to "Connected"
      is Connection.State.NeedsCode -> Colors.yellow to "Needs the pairing code"
      is Connection.State.Offline -> if (Connection.viaStore) Colors.link to "To your team's store" else if (Connection.viaRelay) Colors.link to "Through the relay" else Colors.orange to "Not connected"
      Connection.State.Unknown -> Colors.gray to "Looking for grndwrk"
    }
    val secondary = when (state) {
      is Connection.State.Connected -> "${if (state.project.isEmpty()) "grndwrk" else "“${state.project}”"} at ${state.host}"
      is Connection.State.NeedsCode -> "${if (state.project.isEmpty()) "grndwrk" else "“${state.project}”"} at ${state.host}"
      is Connection.State.Offline -> if (Connection.viaStore) Store.host else if (Connection.viaRelay) Relay.joined?.let { try { java.net.URL(it.url).host } catch (_: Exception) { null } } else "Comments wait on the phone"
      Connection.State.Unknown -> null
    }
    val connection = group()
    val dot = View(a).apply { background = circle(color) }
    connection.addView(line(dot, a.dp(12), text, secondary, null, when {
      state is Connection.State.NeedsCode -> ({ Overlay.pair() })
      state is Connection.State.Offline && !Connection.viaStore && !Connection.viaRelay -> ({ Overlay.askForAddress(a) })
      else -> null
    }))
    body.addView(connection)
    footer(
      when {
        state is Connection.State.NeedsCode -> "Tap to pair: allow this phone in grndwrk on the Mac, or enter the code it shows in the terminal. Comments are kept on the phone until then."
        state is Connection.State.Offline -> when {
          Connection.viaStore -> "${state.why}\n\nComments go straight to your team's store instead, and reach grndwrk when someone on the team runs it. What became of them comes back the same way."
          Store.status != null -> "${state.why}\n\n${Store.status}."
          Connection.viaRelay -> "${state.why}\n\nComments go through your team's relay instead, and reach grndwrk when someone on the team runs it. What became of them comes back the same way."
          Relay.status != null -> "${state.why}\n\n${Relay.status}."
          else -> "${state.why}\n\nComments are kept on the phone until grndwrk answers. Tap the refresh button to check again, or tap Not connected to type the Mac's address. Away from this Wi-Fi? Join your team's store with a store link, or its relay with an invite: long press the grndwrk button."
        }
        Store.status != null -> "Also joined: ${Store.status!!.replaceFirstChar { it.lowercase() }}."
        Relay.status != null -> "Also joined: ${Relay.status!!.replaceFirstChar { it.lowercase() }}."
        else -> ""
      },
    )

    // One row per list.
    val lists = listOf(
      Triple(Mode.TO_TEST, "Ready to test", Tests.count) to (Glyph.TEST to Colors.link),
      Triple(Mode.WAITING, "Waiting to be sent", Outbox.count) to (Glyph.TRAY to Colors.orange),
      Triple(Mode.SENT, "Sent to grndwrk", Outbox.sent.count { it.state != "ready" }) to (Glyph.SEND to Colors.gray),
      Triple(Mode.MEETINGS, "Meetings", Meetings.kept.size + (if (Meetings.mac != null) 1 else 0)) to (Glyph.MIC to Colors.red),
    )
    val group = group()
    // Comments here (n_ycyesy): the ones made on the screen behind this list, shown where they were made, and every screen's.
    if (Places.shown.isNotEmpty()) {
      val onScreen = Places.here(a).onScreen
      val pin = View(a).apply { background = Icon(Glyph.BUBBLE, Colors.blue, a.dp(22)) }
      group.addView(line(pin, a.dp(22), PlaceWords.overviewRow(onScreen), null, null, {
        close()
        PlaceMode.start()
      }).apply { tag = "grndwrk-on-this-screen" })
      group.addView(divider())
      val screens = View(a).apply { background = Icon(Glyph.TRAY, Colors.gray, a.dp(22)) }
      group.addView(line(screens, a.dp(22), PlaceWords.BY_SCREEN, null, null, { push(Page.List(Mode.SCREENS)) }))
      group.addView(divider())
    }
    for ((info, look) in lists) {
      val (mode, name, count) = info
      val icon = View(a).apply { background = Icon(look.first, look.second, a.dp(22)) }
      val strong = mode == Mode.TO_TEST && count > 0
      val r = line(icon, a.dp(22), name, null, "$count", { push(Page.List(mode)) }, bold = strong, valueColor = if (strong) Colors.link else palette.secondary)
      if (group.childCount > 0 && group.getChildAt(group.childCount - 1).layoutParams?.height != 1) group.addView(divider())
      group.addView(r)
    }
    body.addView(group, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = a.dp(20) })
    footer("Ready to test: what your agent has built, from the map when the phone is near grndwrk, and the fixes of your own comments. Tap Test on one: it goes through the steps one at a time, over the app.")
  }

  private fun group(): LinearLayout = LinearLayout(a).apply {
    orientation = LinearLayout.VERTICAL
    background = rounded(palette.card, a.dp(12).toFloat())
    clipToOutline = true
  }

  private fun divider(): View = View(a).apply {
    setBackgroundColor(palette.line)
    layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1).apply { marginStart = a.dp(16) }
  }

  private fun footer(text: String) {
    if (text.isEmpty()) return
    body.addView(a.label(text, 13f, palette.secondary).apply { setPadding(a.dp(16), a.dp(6), a.dp(16), 0) })
  }

  /** A row: a small picture or icon, its words, a value or a chevron. */
  private fun line(
    icon: View?,
    iconSize: Int,
    text: String,
    secondary: String?,
    value: String?,
    onTap: (() -> Unit)?,
    bold: Boolean = false,
    valueColor: Int = palette.secondary,
    lines: Int = 2,
    accessory: View? = null,
  ): LinearLayout {
    val row = LinearLayout(a).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      minimumHeight = a.dp(52)
      setPadding(a.dp(16), a.dp(10), a.dp(12), a.dp(10))
    }
    if (icon != null) row.addView(icon, LinearLayout.LayoutParams(iconSize, iconSize).apply { marginEnd = a.dp(12) })
    val words = vertical(a, a.dp(2), a.label(text, 16f, palette.text, bold = bold, lines = 3))
    if (!secondary.isNullOrEmpty()) words.addView(a.label(secondary, 13f, palette.secondary, lines = lines))
    row.addView(words, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    if (value != null) row.addView(a.label(value, 16f, valueColor, bold = bold).apply { setPadding(a.dp(8), 0, a.dp(4), 0) })
    if (accessory != null) row.addView(accessory)
    if (onTap != null) {
      if (accessory == null) row.addView(View(a).apply { background = Icon(Glyph.NEXT, palette.secondary, a.dp(16)) }, LinearLayout.LayoutParams(a.dp(16), a.dp(16)))
      row.isClickable = true
      row.isFocusable = true
      row.background = android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(palette.line), null, ColorDrawable(Color.WHITE))
      row.setOnClickListener { onTap() }
    }
    row.contentDescription = listOfNotNull(text, secondary, value).joinToString(". ")
    return row
  }

  private fun row(group: LinearLayout, item: Outbox.Item, mode: Mode) {
    val picture = item.node?.let { Outbox.picture(it) } ?: item.file?.let { Outbox.picture(it) }
    val thumb = picture?.let { bmp ->
      ImageView(a).apply {
        setImageBitmap(bmp)
        scaleType = ImageView.ScaleType.CENTER_CROP
        background = rounded(palette.field, a.dp(6).toFloat())
        clipToOutline = true
      }
    }
    val secondary = if (mode == Mode.TO_TEST && !item.fix.isNullOrEmpty()) {
      listOfNotNull(item.screen?.let { "On $it" }, item.fix).joinToString("\n")
    } else {
      listOfNotNull(item.detail, item.written?.let { "${dates.first.format(it)} ${dates.second.format(it)}" }).filter { it.isNotEmpty() }.joinToString(" · ")
    }
    val test = if (mode == Mode.TO_TEST) a.pill("Test", null, Colors.link, 0xFFFFFFFF.toInt(), "Test $item.text") {
      close()
      Overlay.startTesting(item)
    } else null
    val r = line(thumb, a.dp(44), item.text, secondary, null, { push(Page.One(item)) }, lines = 3, accessory = test)
    // Hold a row: approve a fix ready to test, or delete a comment, as a swipe does on iOS.
    r.setOnLongClickListener {
      val node = item.node
      if (mode == Mode.TO_TEST && node != null) {
        Choices(a, item.text, "").add("Approve: it works") {
          Env.scope.launch {
            val ok = Outbox.tested(node, works = true)
            say(if (ok) "Approved, fixed in grndwrk" else "grndwrk is not reachable. Try again when connected.")
            build()
          }
        }.show()
      } else if (mode == Mode.WAITING || mode == Mode.SENT) {
        Choices(a, item.text, "").add("Delete", destructive = true) {
          Env.scope.launch {
            delete(item)?.let { say(it) }
            build()
          }
        }.show()
      }
      true
    }
    if (group.childCount > 0) group.addView(divider())
    group.addView(r)
  }

  // Comments here (n_ycyesy)

  /** A heading over a group. */
  private fun heading(text: String) = a.label(text, 13f, palette.secondary).apply {
    setPadding(a.dp(16), a.dp(18), a.dp(16), a.dp(6))
    if (android.os.Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
  }

  /** A picture to load: the comment's, small, filled in once it came. */
  private fun thumb(c: Place.Comment): ImageView = ImageView(a).apply {
    scaleType = ImageView.ScaleType.CENTER_CROP
    background = rounded(palette.field, a.dp(6).toFloat())
    clipToOutline = true
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    Env.scope.launch { Places.picture(c)?.let { setImageBitmap(it) } }
  }

  /** The list of Comments here: this screen, not found on it, and other screens, with Show fixed at the bottom. */
  private fun places() {
    val here = Places.here(a)
    Places.note?.let { body.addView(a.label(it, 13f, palette.secondary).apply { setPadding(a.dp(16), a.dp(4), a.dp(16), a.dp(4)) }) }
    if (here.looksDifferent) body.addView(a.label(PlaceWords.LOOKS_DIFFERENT, 15f, palette.text, bold = true).apply { setPadding(a.dp(16), a.dp(8), a.dp(16), a.dp(4)) })
    val total = here.ordered.size
    if (here.pins.isNotEmpty()) {
      body.addView(heading(PlaceWords.THIS_SCREEN))
      val g = group()
      for (pin in here.pins) pin.comments.forEachIndexed { k, (c, v) ->
        val n = pin.first + k + 1
        val number = a.label("$n", 13f, Color.WHITE, bold = true).apply {
          gravity = Gravity.CENTER
          background = circle(if (c.state == "ready") Colors.green else Colors.blue)
          importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        val secondary = listOfNotNull(PlaceWords.status(c.state), PlaceWords.result(v, c.label, c.state)).joinToString(" · ")
        val r = line(number, a.dp(26), c.title.ifEmpty { c.text }, secondary, null, {
          close()
          PlaceMode.open(c.id)
        }, lines = 6)
        r.contentDescription = "${PlaceWords.position(n - 1, total)}. ${c.title}. $secondary"
        if (g.childCount > 0) g.addView(divider())
        g.addView(r)
      }
      body.addView(g)
    }
    if (here.notFound.isNotEmpty()) {
      body.addView(heading(PlaceWords.NOT_FOUND))
      val g = group()
      for ((c, v) in here.notFound) {
        val secondary = listOfNotNull(PlaceWords.status(c.state), PlaceWords.result(v, c.label, c.state), PlaceWords.madeOn(c.platform)).joinToString("\n")
        val r = line(thumb(c), a.dp(44), c.title.ifEmpty { c.text }, secondary, null, {
          close()
          PlaceMode.open(c.id)
        }, lines = 4)
        if (g.childCount > 0) g.addView(divider())
        g.addView(r)
      }
      body.addView(g)
    }
    if (here.other.isNotEmpty()) {
      body.addView(heading(PlaceWords.OTHER_SCREENS))
      body.addView(screensGroup(here.other))
    }
    if (here.onScreen == 0 && here.other.isEmpty()) footer(if (Places.showFixed) "No comments to show." else "No open comments to show.")
    body.addView(showFixed(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = a.dp(20) })
  }

  /** A row per screen with how many comments were made there, and Go there. */
  private fun screensGroup(list: List<Pair<String, List<Place.Comment>>>): LinearLayout {
    val g = group()
    for ((screen, comments) in list) {
      val go = a.pill(PlaceWords.GO_THERE, null, Colors.link, Color.WHITE, "${PlaceWords.GO_THERE}: $screen", sp = 14f) {
        close()
        PlaceMode.goThere(comments.flatMap { it.screens }.distinct(), screen, comments.size)
      }
      val r = line(null, 0, PlaceWords.screenCount(screen, comments.size), null, null, null, accessory = go)
      r.contentDescription = "$screen, ${PlaceWords.count(comments.size, "comment", "comments")}"
      if (g.childCount > 0) g.addView(divider())
      g.addView(r)
    }
    return g
  }

  /** Every screen with comments, this one too. */
  private fun byScreen() {
    val all = Places.shown.groupBy { it.screens.firstOrNull() ?: "" }.filterKeys { it.isNotEmpty() }.toList().sortedBy { it.first.lowercase() }
    if (all.isNotEmpty()) body.addView(screensGroup(all))
    Places.note?.let { footer(it) }
    if (all.isEmpty()) footer("No open comments made in the app.")
    body.addView(showFixed(), LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = a.dp(20) })
  }

  /** Show fixed: the ones fixed in the last 30 days, dimmed. */
  private fun showFixed(): View {
    val toggle = android.widget.Switch(a).apply {
      isChecked = Places.showFixed
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
      isClickable = false
      isFocusable = false
    }
    val row = line(null, 0, PlaceWords.SHOW_FIXED, null, null, null, accessory = toggle)
    row.isClickable = true
    row.isFocusable = true
    row.tag = "grndwrk-show-fixed"
    row.contentDescription = PlaceWords.SHOW_FIXED
    row.accessibilityDelegate = object : View.AccessibilityDelegate() {
      override fun onInitializeAccessibilityNodeInfo(host: View, info: android.view.accessibility.AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        info.className = android.widget.Switch::class.java.name
        info.isCheckable = true
        info.isChecked = Places.showFixed
      }
    }
    row.setOnClickListener {
      Places.showFixed = !Places.showFixed
      PlaceMode.update(force = true)
      build()
    }
    return group().apply { addView(row) }
  }

  // Ready to test: everything, one step at a time

  private fun toTest() {
    val items = Tests.all
    if (items.isNotEmpty()) {
      val group = group()
      for (item in items) {
        val own = if (item.own) Outbox.sent.firstOrNull { it.node == item.id } else null
        val picture = own?.node?.let { Outbox.picture(it) }
        val thumb = picture?.let { bmp ->
          ImageView(a).apply {
            setImageBitmap(bmp)
            scaleType = ImageView.ScaleType.CENTER_CROP
            background = rounded(palette.field, a.dp(6).toFloat())
            clipToOutline = true
          }
        }
        val what = if (item.kind == "thought") "Built by your agent" else if (item.own) "Your comment" else "A comment from the app"
        val secondary = listOfNotNull("$what · ${item.steps.size} ${if (item.steps.size == 1) "step" else "steps"}", item.fix?.take(140)).joinToString("\n")
        val test = a.pill("Test", null, Colors.link, 0xFFFFFFFF.toInt(), "Test ${item.title}") {
          close()
          Overlay.startTesting(item)
        }
        val r = line(thumb, a.dp(44), item.title, secondary, null, { push(if (own != null) Page.One(own) else Page.Test(item)) }, lines = 3, accessory = test)
        if (group.childCount > 0) group.addView(divider())
        group.addView(r)
      }
      body.addView(group)
    }
    footer(
      if (items.isEmpty()) "Nothing to test right now. A fix shows up here once it is built."
      else if (Tests.isNear) "Test goes through the steps one at a time, over the app: it opens the screen a step names, outlines what to try, and asks Works, No or Skip."
      else "Away from grndwrk, only the fixes of your own comments. Near it, everything your agent built shows here too.",
    )
  }

  private fun test(item: Tests.Item) {
    title.text = "Ready to test"
    fun add(v: View, gap: Int = 12) = body.addView(v, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { if (body.childCount > 0) topMargin = a.dp(gap) })
    add(a.label(item.title, 20f, palette.text, bold = true))
    add(a.label(listOf(if (item.kind == "thought") "Built by your agent" else "A comment from the app", item.id).joinToString(" · "), 13f, palette.secondary), 4)
    if (!item.fix.isNullOrEmpty()) add(box("What changed", item.fix))
    if (item.steps.isNotEmpty()) add(box("How to test it", item.steps.mapIndexed { i, s -> "${i + 1}. $s" }.joinToString("\n")))
    add(button("Test it in the app", Glyph.PLAY, Colors.link, filled = true) {
      close()
      Overlay.startTesting(item)
    })
  }

  // Meetings on this phone

  private fun meetings() {
    val group = group()
    Meetings.mac?.let { m ->
      val icon = View(a).apply { background = circle(Colors.red) }
      group.addView(line(icon, a.dp(12), m.title.ifEmpty { "A meeting" }, "Your Mac is recording this meeting; this phone adds what it shows.", null, null, lines = 3))
    }
    val kept = Meetings.kept
    for (k in kept) {
      val color = when (k.state) { "recording" -> Colors.red; "sent" -> Colors.green; "failed" -> Colors.orange; else -> Colors.link }
      val icon = View(a).apply { background = circle(color) }
      val started = java.util.Date(k.started)
      val secondary = "${dates.first.format(started)} ${dates.second.format(started)} · ${k.words}"
      val tap: (() -> Unit)? = when (k.state) {
        "failed" -> ({ failedMeeting(k) })
        "review" -> ({ push(Page.Transcript(k.key)) })
        else -> null
      }
      val r = line(icon, a.dp(12), k.title.ifEmpty { "A meeting" }, secondary, null, tap, lines = 4)
      if (k.state != "recording") r.setOnLongClickListener {
        Choices(a, k.title.ifEmpty { "A meeting" }, "").add("Delete", destructive = true) { Meetings.delete(k.key) }.show()
        true
      }
      if (group.childCount > 0) group.addView(divider())
      group.addView(r)
    }
    if (group.childCount > 0) body.addView(group)
    footer(
      if (group.childCount == 0) "No meetings on this phone. Long press the grndwrk button, Start a meeting."
      else "Only the transcript goes to grndwrk. The sound stays on this phone until the meeting is sent or deleted, and the transcript until it reached grndwrk. Sent ones leave this list after a day. Hold a row to delete it.",
    )
  }

  /** Read it, fix a word on a tap, transcribe it again in another language, then Send to grndwrk or Delete. Nothing goes before Send. */
  private fun transcript(key: String) {
    val m = Meetings.toRead(key)
    // Sent, deleted, or no longer waiting to be read: back to the list.
    if (m == null) {
      stack.removeAll { it is Page.Transcript }
      return build()
    }
    title.text = m.title.ifEmpty { "A meeting" }
    val started = java.util.Date(m.started)
    body.addView(a.label("${dates.first.format(started)} ${dates.second.format(started)} · ${m.languageWords}", 13f, palette.secondary).apply {
      setPadding(a.dp(16), a.dp(4), a.dp(16), a.dp(8))
    })
    // Transcribed again now: the lines stay as they are until it worked.
    m.againWords?.let { words ->
      body.addView(a.label(words, 15f, Colors.link, bold = true).apply {
        setPadding(a.dp(16), a.dp(4), a.dp(16), a.dp(12))
        tag = "grndwrk-transcript-again-busy"
        accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
      })
    }
    val group = group()
    for (r in Transcript.rows(m.lines, m.events)) {
      if (group.childCount > 0 && r is Transcript.Row.Said) group.addView(divider())
      group.addView(
        when (r) {
          is Transcript.Row.Said -> said(key, r, busy = m.again != null)
          is Transcript.Row.Screen -> onScreen("On ${r.title}", r.t)
          is Transcript.Row.Tap -> onScreen("Tapped “${r.text}”", r.t)
          is Transcript.Row.Mark -> onScreen("Marked this moment", r.t)
        },
      )
    }
    body.addView(group)
    footer("Only this phone has it until you press Send. The sound is kept until then, so it can be transcribed again.")
    // Nothing to press while it is transcribed again, but Delete.
    if (m.again == null) {
      val send = button("Send to grndwrk", Glyph.SEND, Colors.link, filled = true) {
        Meetings.send(key)
        pop()
      }
      send.contentDescription = "Send to grndwrk"
      body.addView(send, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = a.dp(16) })
      if (m.sound) {
        val again = button("Transcribe again", Glyph.REFRESH, Colors.link) { transcribeAgain(key) }
        again.contentDescription = "Transcribe again"
        again.tag = "grndwrk-transcript-again"
        body.addView(again, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = a.dp(8) })
      }
    }
    val delete = button("Delete", Glyph.TRASH, Colors.red) {
      alert(a, "Delete this meeting?", "The transcript and the sound are deleted from this phone and never go to grndwrk.", positive = Choice("Delete") { _ -> Meetings.delete(key) })
    }
    body.addView(delete, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = a.dp(8) })
  }

  /**
   * Transcribe again: Detect the language first, then the languages the phone can transcribe in; the kept
   * sound is transcribed anew, replacing the lines, after the person agreed their fixes go.
   */
  private fun transcribeAgain(key: String) {
    Transcriber.languages(a) { list ->
      val sheet = Choices(a, "Transcribe again", "Which language is spoken in the meeting?")
      fun pick(tag: String, name: String?) {
        alert(
          a, if (name == null) "Transcribe again and detect the language?" else "Transcribe again in $name?", "Your fixes to the lines will be replaced.",
          positive = Choice("Transcribe again") { _ -> Meetings.again(key, tag) },
        )
      }
      sheet.add("Detect the language") { pick(LanguagePick.DETECT, null) }
      for (l in list) {
        val name = l.getDisplayName(java.util.Locale.getDefault())
        sheet.add(name) { pick(l.toLanguageTag(), name) }
      }
      sheet.show()
    }
  }

  /** A line said: its time small above it, the words large; a tap fixes the words (not while it is transcribed again). */
  private fun said(key: String, r: Transcript.Row.Said, busy: Boolean = false): View {
    val time = MenuWords.elapsed(r.t)
    val row = vertical(a, a.dp(2), a.label(time, 12f, palette.secondary), a.label(r.text, 16f, palette.text, lines = 50)).apply {
      setPadding(a.dp(16), a.dp(10), a.dp(16), a.dp(10))
      isClickable = true
      isFocusable = true
      background = android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(palette.line), null, ColorDrawable(Color.WHITE))
      contentDescription = "$time. ${r.text}"
      tag = "grndwrk-transcript-line"
      isEnabled = !busy
      alpha = if (busy) 0.5f else 1f
      setOnClickListener {
        alert(a, "Fix the words at $time", null, positive = Choice("Save") { text -> Meetings.fix(key, r.index, text) }, field = "The words said" to r.text)
      }
    }
    return row
  }

  /** What was on screen: small and grey, between what was said. */
  private fun onScreen(words: String, t: Long): View =
    a.label("$words · ${MenuWords.elapsed(t)}", 13f, palette.secondary).apply { setPadding(a.dp(16), a.dp(6), a.dp(16), a.dp(6)) }

  private fun failedMeeting(k: Meetings.Kept) {
    val sheet = Choices(a, k.title.ifEmpty { "A meeting" }, k.why ?: "")
    sheet.add("Try again") { Meetings.retry(k.key, Meetings.Way.PHONE) }
    sheet.add("Send to my Mac's Whisper") { Meetings.retry(k.key, Meetings.Way.MAC) }
    sheet.add("Delete", destructive = true) { Meetings.delete(k.key) }
    sheet.show()
  }

  // One comment: its picture, where it was made, what Claude changed, and what can be done with it here.

  private fun one(page: Page.One) {
    val item = page.item
    title.text = if (item.state == "ready") "Ready to test" else "Comment"
    fun add(v: View, gap: Int = 12) = body.addView(v, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { if (body.childCount > 0) topMargin = a.dp(gap) })
    val picture = item.node?.let { Outbox.picture(it) } ?: item.file?.let { Outbox.picture(it) }
    if (picture != null) {
      add(ImageView(a).apply {
        setImageBitmap(picture)
        adjustViewBounds = true
        maxHeight = a.dp(260)
        scaleType = ImageView.ScaleType.FIT_CENTER
        background = rounded(palette.field, a.dp(10).toFloat())
        clipToOutline = true
        contentDescription = "The picture sent with the comment"
      })
    }
    add(a.label(item.text, 20f, palette.text, bold = true))
    // The detail starts with the screen: "Desks · text “Desk 1” · fix proposed · n_1m3f".
    add(a.label(if (item.detail.isEmpty()) "" else "Made on ${item.detail}", 13f, palette.secondary), 4)

    if (!item.fix.isNullOrEmpty() && item.state != "incoming") add(box(if (item.state == "proposed") "Proposed, not built yet" else "What changed", item.fix))
    if (!item.test.isNullOrEmpty() && item.state == "ready") add(box("How to test it", item.test))
    if (item.node != null) {
      if (item.state == "ready") {
        add(button("Test it in the app", Glyph.PLAY, Colors.link, filled = true) {
          close()
          Overlay.startTesting(item)
        })
        add(button("Approve: it works", Glyph.CHECK, Colors.green) { tested(page, works = true) })
        add(button("Reject", Glyph.CLOSE, Colors.red) { reject(page) })
      } else if (item.state == "fixed") {
        add(button("Reopen: it is not fixed", Glyph.BACK, Colors.red) { reject(page) })
      }
      // Where it was made: its screen, with its pin opened (n_ycyesy).
      add(button(PlaceWords.SHOW_WHERE, Glyph.BUBBLE, Colors.link) {
        val node = item.node
        close()
        PlaceMode.showWhere(node)
      })
      // Through the store nobody's map is asked to open anything.
      if (!Connection.throughStore) {
        add(button("Show on my Mac", Glyph.MAC, Colors.link) {
          val node = item.node
          Env.scope.launch {
            val ok = Outbox.showOnMac(node)
            say(if (ok) "Open on your Mac, with what changed in its thread" else "grndwrk is not reachable. Try again when connected.")
          }
        })
      }
    }
    add(button("Delete", Glyph.TRASH, Colors.red) {
      Env.scope.launch {
        val words = delete(item)
        pop()
        words?.let { say(it) }
      }
    })
  }

  private fun box(title: String, text: String): View = vertical(a, a.dp(4), a.label(title, 12f, palette.secondary), a.label(text, 16f, palette.text)).apply {
    setPadding(a.dp(14), a.dp(12), a.dp(14), a.dp(12))
    background = rounded(palette.card, a.dp(10).toFloat())
  }

  private fun button(title: String, glyph: Glyph, color: Int, filled: Boolean = false, run: () -> Unit): TextView =
    a.pill(title, glyph, if (filled) color else Colors.alpha(color, 0.15f), if (filled) 0xFFFFFFFF.toInt() else color, onClick = run).apply {
      gravity = Gravity.START or Gravity.CENTER_VERTICAL
      background = rounded(if (filled) color else Colors.alpha(color, 0.15f), a.dp(12).toFloat())
      setPadding(a.dp(14), a.dp(12), a.dp(14), a.dp(12))
    }

  private fun reject(page: Page.One) {
    alert(
      a, "Reject", "What is still wrong? It goes back to grndwrk with the comment, for the next /feedback.",
      positive = Choice("Send") { note -> tested(page, works = false, note = note) },
      // Rejects it now, and opens it in the map on the Mac to write what is still wrong there. Not through a store.
      neutral = if (Connection.throughStore) null else Choice("Send and write on the Mac") { note -> tested(page, works = false, note = note, onMac = true) },
      field = "Optional" to "",
    )
  }

  private fun tested(page: Page.One, works: Boolean, note: String = "", onMac: Boolean = false) {
    val node = page.item.node ?: return
    Env.scope.launch {
      val ok = Outbox.tested(node, works, note, onMac)
      if (!ok) return@launch say("grndwrk is not reachable. Try again when connected.")
      Outbox.sent.firstOrNull { it.node == node }?.let { page.item = it }
      say(if (works) "Approved, fixed in grndwrk" else if (onMac) "Rejected. Write what is still wrong on your Mac" else "Rejected, back in grndwrk")
      build()
    }
  }

  /** Delete a waiting or sent comment. Returns what happened, in words, or null. */
  private suspend fun delete(item: Outbox.Item): String? {
    item.file?.let {
      Outbox.remove(listOf(it))
      return null
    }
    val node = item.node?.takeIf { it.isNotEmpty() } ?: return null
    return when (Outbox.deleteSent(node)) {
      Outbox.Deleted.EVERYWHERE -> "Deleted here and in grndwrk"
      Outbox.Deleted.LATER -> "Deleted here. grndwrk deletes it once connected."
      Outbox.Deleted.ONLY_HERE -> "Sent before deleting was possible. Delete $node in grndwrk."
    }
  }
}
