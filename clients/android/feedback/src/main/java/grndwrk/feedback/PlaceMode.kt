package grndwrk.feedback

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.min

/**
 * Comments here (n_ycyesy): the comments made on the screen in view, shown where they were made,
 * read only, until Done. A pin per element at the top right corner of its box (several on one: one
 * pin with the count), its shape saying how it stands: a number when incoming, a number and a dot
 * when a fix is proposed, a check mark when ready to test, a dashed ring when moved or changed since,
 * dimmed when fixed. A capsule above the grndwrk button says how many are here, not found and on
 * other screens, with List and Done. Tapping a pin outlines the element and opens a card at the
 * bottom, dragged by its handle, as the test card is.
 *
 * Every part is a panel window of grndwrk's own on the window in front (Overlay.placed), as the pick
 * layer is, so no picture of the app shows it and touches elsewhere go to the app. The pins are
 * checked again on the screen's tick, about once a second, so scrolling brings them in.
 */
@SuppressLint("StaticFieldLeak")
internal object PlaceMode {
  var on = false
    private set
  private var here: Places.Here = Places.nobody
  /** The pins drawn now, to draw them again only when they change. */
  private var drawn = ""
  private val pins = mutableListOf<Pair<View, WindowManager.LayoutParams>>()
  private var capsule: LinearLayout? = null
  private var capsuleParams: WindowManager.LayoutParams? = null
  private var capsuleText: TextView? = null
  private var outline: Outline? = null
  private var outlineParams: WindowManager.LayoutParams? = null
  private var card: DragFrame? = null
  private var cardParams: WindowManager.LayoutParams? = null
  /** How far the person dragged the card up from the bottom. */
  private var cardLift = 0
  /** The comment in the card, and what was said of it when the card was drawn. */
  private var openId: String? = null
  private var openSaid = ""
  /** The pin outlined: the one opened, focused or hovered. */
  private var focus: String? = null
  /** Going to another screen the app could not open: "Looking for 1 comment · Patients". */
  private var looking: Pair<String, Int>? = null
  private var chip: TextView? = null
  private var chipParams: WindowManager.LayoutParams? = null
  /** A comment to open once it is on the screen in view (Show where, Go there). */
  private var pendingOpen: String? = null
  private var fetchedAt = 0L

  private val a: Activity? get() = Overlay.activity

  /**
   * Back while the mode is on: the card closes, then the mode ends, and the app never sees it.
   * From Android 13 an app may take Back through OnBackInvokedDispatcher (from target SDK 36 it
   * does by default), where no key event comes: a callback above the app's own, while on.
   */
  private var backCallback: Any? = null
  private var backOn: java.lang.ref.WeakReference<Activity>? = null

  private fun watchBack(act: Activity) {
    if (android.os.Build.VERSION.SDK_INT < 33 || backCallback != null) return
    val cb = android.window.OnBackInvokedCallback { back() }
    try {
      act.onBackInvokedDispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_OVERLAY, cb)
      backCallback = cb
      backOn = java.lang.ref.WeakReference(act)
    } catch (e: Exception) {
      gwLog.error("Back could not be watched: ${e.message}")
    }
  }

  private fun unwatchBack() {
    if (android.os.Build.VERSION.SDK_INT < 33) return
    val cb = backCallback as? android.window.OnBackInvokedCallback ?: return
    try { backOn?.get()?.onBackInvokedDispatcher?.unregisterOnBackInvokedCallback(cb) } catch (_: Exception) {}
    backCallback = null
    backOn = null
  }

  /** Every window of the mode, for Overlay.follow to move onto a dialog in front. */
  fun windows(): List<Pair<View?, WindowManager.LayoutParams?>> =
    listOf<Pair<View?, WindowManager.LayoutParams?>>(outline to outlineParams) + pins.map { it.first to it.second } +
      listOf(chip to chipParams, capsule to capsuleParams, card to cardParams)

  // On and off

  /** Show the comments made on this screen where they were made. `open`: a comment to open once it shows. */
  fun start(open: String? = null) {
    val act = a ?: return
    if (!Overlay.attached) return
    on = true
    pendingOpen = open ?: pendingOpen
    watchBack(act)
    buildCapsule(act)
    update(force = true)
    Env.scope.launch {
      Places.refresh()
      fetchedAt = System.currentTimeMillis()
      if (!on) return@launch
      update(force = true)
      Places.note?.let { Overlay.flash(it) }
      capsule?.announceForAccessibility(capsuleText?.contentDescription ?: "")
    }
  }

  /** Done, Esc or Back: everything of the mode goes. */
  fun stop() {
    if (!on) return
    on = false
    unwatchBack()
    removeAll()
    here = Places.nobody
    drawn = ""
    openId = null
    focus = null
    looking = null
    pendingOpen = null
  }

  /** Back or Esc: the card closes first, then the mode ends. */
  fun back() {
    if (openId != null) closeCard() else stop()
  }

  /** The app showed a new screen (another activity): the mode's windows again there. */
  fun attached() {
    if (!on) return
    val act = a ?: return
    drawn = ""
    watchBack(act)
    buildCapsule(act)
    if (looking != null) showChip(act)
    Env.main.postDelayed({ if (on) update(force = true) }, 600)
  }

  /** The activity went: its windows went with it. The mode stays on for the next one. */
  fun detached() {
    if (!on) return
    unwatchBack()
    removeAll()
    drawn = ""
  }

  private fun removeAll() {
    pins.forEach { Overlay.remove(it.first) }
    pins.clear()
    for (v in listOf<View?>(capsule, card, outline, chip)) Overlay.remove(v)
    capsule = null
    capsuleParams = null
    capsuleText = null
    card = null
    cardParams = null
    outline = null
    outlineParams = null
    chip = null
    chipParams = null
  }

  /** Once a second, from the button's tick: read the screen again. */
  fun tick(activity: Activity) {
    if (!on || activity !== a) return
    // What grndwrk holds, now and then: a comment made meanwhile on another phone shows too.
    if (System.currentTimeMillis() - fetchedAt > 15_000) {
      fetchedAt = System.currentTimeMillis()
      Env.scope.launch { Places.refresh() }
    }
    update()
  }

  /** Read where each comment is now; draw the pins again when they changed. */
  fun update(force: Boolean = false) {
    val act = a ?: return
    if (!on || !Overlay.attached) return
    here = try { Places.here(act) } catch (e: Exception) {
      gwLog.error("Could not read where the comments are: ${e.message}")
      return
    }
    val sign = here.pins.joinToString("|") { p -> p.at.flattenToString() + ":" + p.comments.joinToString(",") { "${it.first.id}/${it.second.result}/${it.first.state}" } } + "#" + here.ordered.size
    if (force || sign != drawn) {
      drawn = sign
      drawPins(act)
    }
    // Arrived on the screen it was looking for.
    looking?.let { (screen, _) ->
      if (Places.onScreenNow(act, screen)) {
        looking = null
        Overlay.remove(chip)
        chip = null
        chipParams = null
      }
    }
    pendingOpen?.let { id -> if (here.index(id) >= 0) { pendingOpen = null; open(id) } }
    refreshCapsule()
    // The card's comment: its words again when how it fares changed, closed when it is no longer here.
    openId?.let { id ->
      val i = here.index(id)
      if (i < 0) closeCard() else if (said(here.ordered[i]) != openSaid) buildCard(act)
    }
    drawOutline()
  }

  private fun said(p: Pair<Place.Comment, Place.Verdict>) = "${p.first.state}/${p.second.result}/${p.second.labelNow}/${here.ordered.size}"

  // Pins

  private fun drawPins(act: Activity) {
    pins.forEach { Overlay.remove(it.first) }
    pins.clear()
    val total = here.ordered.size
    val size = act.dp(44)
    val (w, _) = Overlay.size()
    val top = Overlay.safe().top
    val floor = Overlay.floorY()
    for (pin in here.pins) {
      val (c, v) = pin.comments[0]
      val view = PinView(act, pin.first + 1, pin.comments.size, c.state, v.result, Palette(act).night)
      val on = PlaceWords.on(c.role, c.label)
      view.contentDescription = PlaceWords.pinSpoken(pin.first, total, on, c.state, v.differs, pin.comments.size - 1)
      view.tag = "grndwrk-pin-${pin.first + 1}"
      view.isClickable = true
      view.isFocusable = true
      view.setOnClickListener { open(c.id) }
      view.setOnFocusChangeListener { _, has -> if (has) { focus = c.id; drawOutline() } }
      view.accessibilityDelegate = object : View.AccessibilityDelegate() {
        override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
          super.onInitializeAccessibilityNodeInfo(host, info)
          info.className = android.widget.Button::class.java.name
        }
        override fun performAccessibilityAction(host: View, action: Int, args: Bundle?): Boolean {
          // TalkBack on a pin outlines its element, as hovering it would.
          if (action == AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS) {
            focus = c.id
            drawOutline()
          }
          return super.performAccessibilityAction(host, action, args)
        }
      }
      val p = Overlay.params(act, WindowManager.LayoutParams.TYPE_APPLICATION_SUB_PANEL, size, size, Overlay.floating)
      // On the top right corner of the element's box.
      p.x = max(0, min(w - size, pin.at.right - size / 2))
      p.y = max(top, min(floor - size, pin.at.top - size / 2))
      pins += view to p
      Overlay.add(view, p)
    }
    place()
    // The capsule, the chip and the card above the pins: windows added later sit on top.
    for ((v, p) in listOf(chip to chipParams, capsule to capsuleParams, card to cardParams)) {
      if (v != null && p != null) {
        Overlay.remove(v)
        Overlay.add(v, p)
      }
    }
  }

  private fun drawOutline() {
    val act = a ?: return
    val id = focus ?: openId
    val at = id?.let { i -> here.ordered.firstOrNull { it.first.id == i }?.second?.at }
    if (at == null) {
      outline?.box = null
      outline?.invalidate()
      return
    }
    val d = act.resources.displayMetrics.density.toDouble()
    val l = outline ?: Outline(act, Palette(act).night).also { o ->
      val p = Overlay.params(act, WindowManager.LayoutParams.TYPE_APPLICATION_PANEL, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN)
      outline = o
      outlineParams = p
      Overlay.add(o, p)
    }
    l.post {
      // The outline's window may sit lower than the activity's: positions are moved into it.
      val there = IntArray(2).also { l.getLocationOnScreen(it) }
      val decor = IntArray(2).also { act.window.decorView.getLocationOnScreen(it) }
      val r = Places.rect(at, d)
      l.box = RectF((r.left - there[0] + decor[0]).toFloat(), (r.top - there[1] + decor[1]).toFloat(), (r.right - there[0] + decor[0]).toFloat(), (r.bottom - there[1] + decor[1]).toFloat())
      l.invalidate()
    }
  }

  // The capsule above the grndwrk button

  private fun buildCapsule(act: Activity) {
    Overlay.remove(capsule)
    val stacked = act.resources.configuration.fontScale >= 1.5f
    val text = act.label("", 13f, Colors.light, bold = true, lines = 2).apply { setPadding(act.dp(14), 0, act.dp(6), 0) }
    val list = act.pill(PlaceWords.LIST, null, 0x26FFFFFF, Colors.light, sp = 13f) { showList() }.apply { setPadding(act.dp(12), act.dp(6), act.dp(12), act.dp(6)) }
    val done = act.pill(PlaceWords.DONE, null, Colors.blue, Color.WHITE, sp = 13f) { stop() }.apply { setPadding(act.dp(14), act.dp(6), act.dp(14), act.dp(6)) }
    val row = LinearLayout(act).apply {
      orientation = if (stacked) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = rounded(Colors.dark, act.dp(24).toFloat())
      elevation = act.dp(6).toFloat()
      setPadding(act.dp(4), act.dp(4), act.dp(4), act.dp(4))
      // The words take what the buttons leave, two lines at most, so List and Done never wrap.
      addView(text, if (stacked) LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT) else LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      val buttons = horizontal(act, act.dp(4), list, done)
      addView(buttons, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { if (stacked) topMargin = act.dp(4) else marginStart = act.dp(4) })
      tag = "grndwrk-places"
    }
    list.maxLines = 1
    done.maxLines = 1
    val p = Overlay.params(act, WindowManager.LayoutParams.TYPE_APPLICATION_SUB_PANEL, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Overlay.floating)
    capsule = row
    capsuleParams = p
    capsuleText = text
    refreshCapsule()
    Overlay.add(row, p)
    row.addOnLayoutChangeListener { _, l, _, r, _, ol, _, or, _ -> if (r - l != or - ol) place() }
  }

  private fun refreshCapsule() {
    val t = capsuleText ?: return
    t.text = PlaceWords.capsule(here.pinned, here.notFound.size, here.otherCount)
    t.contentDescription = PlaceWords.capsuleSpoken(here.pinned, here.notFound.size)
    capsule?.visibility = if (openId != null) View.GONE else View.VISIBLE
    place()
  }

  /** Above the grndwrk button, its right edge on the button's (above the keyboard when one is up, as the button is); low on the right when the button is tucked away. */
  fun place() {
    val act = a ?: return
    val (w, _) = Overlay.size()
    val floor = Overlay.floorY()
    capsule?.let { c ->
      val p = capsuleParams ?: return@let
      // As wide as it needs, never wider than the screen: measured here, so it sits right whatever it says now.
      val words = capsuleText
      val lp = words?.layoutParams as? LinearLayout.LayoutParams
      val natural = if (words != null && lp != null && lp.weight > 0) {
        words.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
        var rest = c.paddingLeft + c.paddingRight
        for (i in 1 until c.childCount) c.getChildAt(i).let { v ->
          v.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
          rest += v.measuredWidth + ((v.layoutParams as? LinearLayout.LayoutParams)?.let { it.marginStart + it.marginEnd } ?: 0)
        }
        words.measuredWidth + rest
      } else w
      val cw = min(natural, w - act.dp(16))
      p.width = cw
      c.measure(View.MeasureSpec.makeMeasureSpec(cw, View.MeasureSpec.EXACTLY), View.MeasureSpec.UNSPECIFIED)
      val ch = c.measuredHeight
      val button = Overlay.buttonRoot?.takeIf { Overlay.stashed == null && it.visibility == View.VISIBLE }
      val bp = Overlay.buttonParams
      val pad = act.dp(8)
      if (button != null && bp != null && button.width > 0) {
        p.x = max(act.dp(8), min(w - cw - act.dp(8), bp.x + button.width - pad - cw))
        p.y = bp.y + pad - ch - act.dp(8)
        // No room above the button: under it.
        if (p.y < Overlay.safe().top + act.dp(8)) p.y = bp.y + button.height - pad + act.dp(8)
      } else {
        p.x = max(act.dp(8), w - cw - act.dp(16))
        p.y = floor - ch - act.dp(16)
      }
      // Over a pin it would hide: at the top instead.
      val over = Rect(p.x, p.y, p.x + cw, p.y + ch)
      if (pins.any { (_, pp) -> Rect.intersects(over, Rect(pp.x, pp.y, pp.x + pp.width, pp.y + pp.height)) }) p.y = Overlay.safe().top + act.dp(8)
      Overlay.update(c, p)
    }
    // The chip at the top, under the capsule when that is at the top too.
    chip?.let { t ->
      val p = chipParams ?: return@let
      val cp = capsuleParams
      val capsuleTop = capsule?.visibility == View.VISIBLE && cp != null && cp.y < Overlay.size().second / 2
      p.y = if (capsuleTop) cp!!.y + (capsule?.measuredHeight ?: 0) + act.dp(8) else Overlay.safe().top + act.dp(8)
      Overlay.update(t, p)
    }
    placeCard()
  }

  // Going to another screen

  /** The chip that says what it waits for, at the top, while the app cannot open the screen itself. */
  private fun showChip(act: Activity) {
    val (screen, n) = looking ?: return
    Overlay.remove(chip)
    val t = act.label(PlaceWords.lookingFor(n, screen), 13f, Colors.light, bold = true).apply {
      background = rounded(Colors.dark, act.dp(16).toFloat(), act.dp(1), Colors.alpha(Colors.light, 0.3f))
      setPadding(act.dp(14), act.dp(8), act.dp(14), act.dp(8))
      elevation = act.dp(4).toFloat()
      tag = "grndwrk-looking"
    }
    val p = Overlay.params(act, WindowManager.LayoutParams.TYPE_APPLICATION_SUB_PANEL, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
      Overlay.floating or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)
    p.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
    chip = t
    chipParams = p
    Overlay.add(t, p)
    place()
  }

  /** Go to the screen a comment was made on: the app opens it (openScreen), or the person does, told how. */
  fun goThere(names: List<String>, title: String, count: Int, open: String? = null) {
    val act = a ?: return
    if (!on) start()
    if (!on) return
    pendingOpen = open
    if (Places.onScreenNow(act, title) || names.any { Places.onScreenNow(act, it) }) return update(force = true)
    val opener = GrndwrkFeedback.openScreen
    val opened = opener != null && names.any { name -> try { opener(name) } catch (_: Exception) { false } }
    if (!opened) {
      looking = title to count
      showChip(act)
      Overlay.flash(PlaceWords.openYourself(title))
    }
  }

  /** Show where, from a comment's page: go to its screen and open its pin. */
  fun showWhere(id: String) {
    val c = Places.all.firstOrNull { it.id == id } ?: return
    if (c.state == "fixed") Places.showFixed = true
    val names = c.screens
    goThere(names, names.firstOrNull() ?: "", 1, open = id)
  }

  // The list

  private fun showList() {
    val act = a ?: return
    CommentsList(act, CommentsList.Mode.PLACES).show()
  }

  // The card

  /** Open a comment's card, its element outlined. */
  fun open(id: String) {
    val act = a ?: return
    if (!on) start(open = id)
    if (here.index(id) < 0) {
      pendingOpen = id
      return
    }
    // The card goes to the half of the screen away from the element, as the test card does.
    val at = here.ordered[here.index(id)].second.at
    if (openId == null || card == null) {
      val d = act.resources.displayMetrics.density.toDouble()
      cardLift = if (at != null && Places.rect(at, d).centerY() > Overlay.size().second / 2) Int.MAX_VALUE / 2 else 0
    }
    openId = id
    focus = id
    buildCard(act)
    refreshCapsule()
    drawOutline()
  }

  private fun closeCard() {
    openId = null
    focus = null
    Overlay.remove(card)
    card = null
    cardParams = null
    refreshCapsule()
    drawOutline()
  }

  private fun buildCard(act: Activity) {
    val id = openId ?: return
    val i = here.index(id)
    if (i < 0) return closeCard()
    val (c, v) = here.ordered[i]
    openSaid = said(here.ordered[i])
    val total = here.ordered.size
    val stacked = act.resources.configuration.fontScale >= 1.5f
    val stack = LinearLayout(act).apply { orientation = LinearLayout.VERTICAL }
    fun add(view: View, gap: Int = 8) = stack.addView(view, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { if (stack.childCount > 0) topMargin = act.dp(gap) })
    val muted = Colors.alpha(Colors.light, 0.6f)

    val on = PlaceWords.on(c.role, c.label)
    val head = act.label("${PlaceWords.position(i, total)} · $on", 13f, muted, bold = true, lines = 3)
    val close = act.pill(null, Glyph.CLOSE, 0, Colors.light, "Close") { closeCard() }
    add(horizontal(act, 0, head.fill(), close))
    if (c.suspicious) add(act.label(PlaceWords.SUSPICIOUS, 12f, Colors.yellow, bold = true), 2)
    // What they wrote: plain text, never read as anything else.
    add(act.label(c.text.ifEmpty { c.title }, 16f, Colors.light, lines = 8), 4)
    add(act.label(listOfNotNull(Place.day(c.written), PlaceWords.status(c.state)).joinToString(" · "), 12f, muted), 4)
    PlaceWords.result(v, c.label, c.state)?.let { add(act.label(it, 13f, Colors.yellow, bold = true), 6) }
    PlaceWords.madeOn(c.platform)?.let { add(act.label(it, 12f, muted), 4) }

    // The picture small, as it looked then; a tap opens it large.
    val thumb = ImageView(act).apply {
      scaleType = ImageView.ScaleType.CENTER_CROP
      background = rounded(0x33FFFFFF, act.dp(8).toFloat())
      clipToOutline = true
      contentDescription = PlaceWords.asItLookedOn(Place.day(c.written))
      visibility = View.GONE
    }
    val caption = act.label(PlaceWords.asItLookedOn(Place.day(c.written)), 12f, muted).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO; visibility = View.GONE }
    val pictureRow = LinearLayout(act).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      addView(thumb, LinearLayout.LayoutParams(act.dp(96), act.dp(72)))
      addView(caption, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = act.dp(10) })
    }
    add(pictureRow, 10)
    Env.scope.launch {
      val bmp = Places.picture(c) ?: return@launch
      if (openId != c.id) return@launch
      thumb.setImageBitmap(bmp)
      thumb.visibility = View.VISIBLE
      caption.visibility = View.VISIBLE
      thumb.isClickable = true
      thumb.isFocusable = true
      thumb.setOnClickListener { large(act, bmp, PlaceWords.asItLookedOn(Place.day(c.written))) }
    }

    if (!c.fix.isNullOrEmpty() && (c.state == "proposed" || c.state == "ready")) {
      add(act.label(if (c.state == "proposed") PlaceWords.PROPOSES else PlaceWords.CHANGED_FIX, 12f, muted, bold = true), 10)
      add(act.label(c.fix, 14f, Colors.alpha(Colors.light, 0.9f), lines = 6), 2)
    }

    val buttons = mutableListOf<View>()
    val test = if (c.state == "ready") Tests.all.firstOrNull { it.id == c.node } else null
    if (test != null) buttons += act.pill(PlaceWords.TEST, Glyph.TEST, Colors.blue, Color.WHITE, sp = 14f) {
      stop()
      Overlay.startTesting(test)
    }
    // This phone's own, near the Mac: open it there. Not through the team's store.
    if (c.own && c.node != null && Connection.state is Connection.State.Connected && !Connection.throughStore) {
      buttons += act.pill(PlaceWords.SHOW_ON_MAC, Glyph.MAC, 0x26FFFFFF, Colors.light, sp = 14f) {
        val node = c.node!!
        Env.scope.launch { Overlay.flash(if (Outbox.showOnMac(node)) "Open on your Mac" else "grndwrk is not reachable. Try again when connected.") }
      }
    }
    val prev = act.pill(null, Glyph.BACK, 0x26FFFFFF, Colors.light, "Previous comment") { step(-1) }.apply { isEnabled = total > 1; alpha = if (total > 1) 1f else 0.4f }
    val next = act.pill(null, Glyph.NEXT, 0x26FFFFFF, Colors.light, "Next comment") { step(1) }.apply { isEnabled = total > 1; alpha = if (total > 1) 1f else 0.4f }
    if (stacked) {
      // The largest text: the buttons stack.
      buttons.forEach { add(it, 6) }
      add(horizontal(act, act.dp(8), spacer(act), prev, next), 6)
    } else if (buttons.size > 1) {
      // Two buttons leave no room for the arrows: they go on a row of their own.
      add(horizontal(act, act.dp(8), *buttons.toTypedArray()), 12)
      add(horizontal(act, act.dp(8), spacer(act), prev, next), 6)
    } else {
      add(horizontal(act, act.dp(8), *(buttons + listOf(spacer(act), prev, next)).toTypedArray()), 12)
    }

    val (w, h) = Overlay.size()
    val scroll = MaxHeightScroll(act, (h * 0.55).toInt())
    scroll.addView(stack)
    val frame = card ?: DragFrame(act, vertical = true).also { f ->
      f.background = rounded(Colors.dark, act.dp(20).toFloat())
      f.elevation = act.dp(8).toFloat()
      f.tag = "grndwrk-place-card"
      f.onDrag = { _, dy ->
        cardLift -= dy.toInt()
        placeCard()
      }
    }
    frame.contentDescription = "Comment ${i + 1} of $total. Drag to move it up or down"
    frame.removeAllViews()
    val grabber = View(act).apply { background = rounded(0x4DFFFFFF, act.dp(2.5f).toFloat()) }
    frame.addView(grabber, FrameLayout.LayoutParams(act.dp(36), act.dp(5), Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply { topMargin = act.dp(6) })
    frame.addView(scroll, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { setMargins(act.dp(16), act.dp(16), act.dp(10), act.dp(12)) })
    if (card == null) {
      val p = Overlay.params(act, WindowManager.LayoutParams.TYPE_APPLICATION_SUB_PANEL, w - 2 * act.dp(12), ViewGroup.LayoutParams.WRAP_CONTENT, Overlay.floating)
      p.x = act.dp(12)
      p.y = h
      card = frame
      cardParams = p
      Overlay.add(frame, p)
    }
    frame.post { placeCard() }
    frame.announceForAccessibility(listOf(PlaceWords.position(i, total), on, c.text).joinToString(". "))
  }

  /** At the bottom, above the system bars or the keyboard, as high as the person dragged it. */
  private fun placeCard() {
    val act = a ?: return
    val c = card ?: return
    val p = cardParams ?: return
    val floor = Overlay.floorY()
    val top = Overlay.safe().top + act.dp(8)
    val bottom = floor - c.height - act.dp(12)
    cardLift = max(0, min(cardLift, bottom - top))
    p.y = max(top, bottom - cardLift)
    Overlay.update(c, p)
  }

  private fun step(by: Int) {
    val id = openId ?: return
    val total = here.ordered.size
    if (total == 0) return
    val i = (here.index(id) + by + total) % total
    open(here.ordered[i].first.id)
  }

  /** The picture large, over everything; a tap or Back closes it. */
  private fun large(act: Activity, bmp: Bitmap, title: String) {
    val d = Dialog(act, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
    d.requestWindowFeature(Window.FEATURE_NO_TITLE)
    val img = ImageView(act).apply {
      setImageBitmap(bmp)
      scaleType = ImageView.ScaleType.FIT_CENTER
      contentDescription = title
    }
    val words = act.label(title, 15f, Color.WHITE, bold = true).apply { setPadding(act.dp(16), act.dp(48), act.dp(16), act.dp(8)) }
    val root = LinearLayout(act).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(Color.BLACK)
      addView(words)
      addView(img, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
      setOnClickListener { d.dismiss() }
    }
    d.setContentView(root)
    d.window?.setBackgroundDrawable(ColorDrawable(Color.BLACK))
    Overlay.track(d)
    d.show()
  }
}

/** One pin: a numbered circle, its shape saying how the comment stands (never by color alone). */
@SuppressLint("ViewConstructor")
internal class PinView(context: Context, private val number: Int, private val count: Int, private val state: String, private val result: Place.Result, night: Boolean) : View(context) {
  private val d = context.resources.displayMetrics.density
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = if (state == "ready") Colors.green else Colors.blue }
  private val edge = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2 * d; color = Color.WHITE }
  // Dark dashes on a white halo, so the ring reads on a light or dark app alike.
  private val halo = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 4 * d; color = if (night) 0xCCFFFFFF.toInt() else Color.WHITE }
  private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeWidth = 2 * d
    color = Colors.dark
    pathEffect = DashPathEffect(floatArrayOf(4 * d, 3 * d), 0f)
  }
  private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.WHITE
    textSize = 12 * d
    textAlign = Paint.Align.CENTER
    typeface = android.graphics.Typeface.DEFAULT_BOLD
  }
  private val mark = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2.2f * d; color = Color.WHITE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
  private val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x40000000 }
  private val badge = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Colors.dark }
  private val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Colors.yellow }
  private val dotEdge = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Colors.dark }

  init {
    if (state == "fixed") alpha = 0.5f
  }

  override fun onDraw(c: Canvas) {
    val cx = width / 2f
    val cy = height / 2f
    val r = 12 * d
    c.drawCircle(cx, cy + d, r + d, shadow)
    c.drawCircle(cx, cy, r, fill)
    c.drawCircle(cx, cy, r, edge)
    // Moved or changed since: a dashed ring around it.
    if (result == Place.Result.MOVED || result == Place.Result.CHANGED) {
      c.drawCircle(cx, cy, r + 4 * d, halo)
      c.drawCircle(cx, cy, r + 4 * d, ring)
    }
    if (state == "ready") {
      // Ready to test: a check mark instead of the number.
      val p = Path().apply {
        moveTo(cx - 5 * d, cy)
        lineTo(cx - 1.5f * d, cy + 3.5f * d)
        lineTo(cx + 5 * d, cy - 3.5f * d)
      }
      c.drawPath(p, mark)
    } else {
      c.drawText("$number", cx, cy - (text.descent() + text.ascent()) / 2, text)
    }
    // A fix proposed: a small dot on its top right.
    if (state == "proposed") {
      c.drawCircle(cx + r * 0.75f, cy - r * 0.75f, 5 * d, dotEdge)
      c.drawCircle(cx + r * 0.75f, cy - r * 0.75f, 4 * d, dot)
    }
    // Several on one element: how many, on its bottom right.
    if (count > 1) {
      val bx = cx + r * 0.8f
      val by = cy + r * 0.8f
      c.drawCircle(bx, by, 7 * d, badge)
      val small = Paint(text).apply { textSize = 9 * d }
      c.drawText("$count", bx, by - (small.descent() + small.ascent()) / 2, small)
    }
  }
}

/** The blue outline of the element whose pin is opened or focused; in dark mode with a thin light edge around it. */
@SuppressLint("ViewConstructor")
internal class Outline(context: Context, private val night: Boolean) : View(context) {
  var box: RectF? = null
  private val d = context.resources.displayMetrics.density
  private val blue = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2 * d; color = Colors.blue }
  private val light = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1 * d; color = 0xCCFFFFFF.toInt() }
  private val tint = Paint().apply { color = Colors.alpha(Colors.blue, 0.08f) }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  override fun onDraw(c: Canvas) {
    val b = box ?: return
    val r = 4 * d
    val outer = RectF(b.left - 3, b.top - 3, b.right + 3, b.bottom + 3)
    c.drawRoundRect(outer, r, r, tint)
    if (night) c.drawRoundRect(RectF(outer.left - 2 * d, outer.top - 2 * d, outer.right + 2 * d, outer.bottom + 2 * d), r + 2 * d, r + 2 * d, light)
    c.drawRoundRect(outer, r, r, blue)
  }
}
