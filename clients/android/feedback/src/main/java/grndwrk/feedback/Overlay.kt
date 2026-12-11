package grndwrk.feedback

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.view.Gravity
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.WindowInsets
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import kotlinx.coroutines.launch
import java.io.File
import java.lang.ref.WeakReference
import java.util.UUID
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * The grndwrk button over the app, and everything it opens: picking what to
 * comment on, the comment sheet, the long-press menu, the list of comments,
 * and the card for testing a fix. Each part is a small window of its own
 * above the activity's (a panel on the activity's token), so a picture of the
 * app never shows any of it, and touches elsewhere go to the app.
 */
@SuppressLint("StaticFieldLeak")
internal object Overlay {
  private var ref: WeakReference<Activity>? = null
  internal val activity: Activity? get() = ref?.get()
  private var wm: WindowManager? = null
  internal var attached = false
    private set
  private var subs = listOf<() -> Unit>()
  private var focusListener: ViewTreeObserver.OnWindowFocusChangeListener? = null
  private var layoutListener: ViewTreeObserver.OnGlobalLayoutListener? = null

  // The button: a capsule reading grndwrk, with the test part on its right when fixes are ready.
  internal var buttonRoot: DragFrame? = null
    private set
  internal var buttonParams: WindowManager.LayoutParams? = null
    private set
  private lateinit var main: TextView
  private lateinit var divider: View
  private lateinit var testPart: TextView
  private lateinit var dot: View
  private lateinit var camera: View
  /** Red while a meeting runs: on the button, and on its tab when tucked away. */
  private lateinit var recDot: View
  /** Where the button's right edge and top sit in the activity's window, kept from one screen to the next. */
  private var right = -1
  private var top = -1

  // Tucked away at a side.
  enum class Side { LEFT, RIGHT }
  /** The side the button is tucked into, or null when it is out. */
  internal var stashed: Side? = null
    private set
  private var tab: DragFrame? = null
  private var tabParams: WindowManager.LayoutParams? = null

  // Picking.
  var picking = false
    private set
  private var layer: PickLayer? = null
  private var layerParams: WindowManager.LayoutParams? = null
  private var candidates: List<Inspector.Found> = emptyList()
  private var chosen = 0
  /** An area the person framed with the handles: wins over the candidates until smaller or bigger is used. */
  private var custom: Inspector.Found? = null
  private val picked: Inspector.Found? get() = custom ?: candidates.getOrNull(chosen)
  /** The comment sheet is open: no pictures of the screen meanwhile. */
  private var composing = false

  // Testing, one step at a time.
  var testing: Tests.Item? = null
    private set
  private var testRun: Tests.Run? = null
  /** Every step was gone through, or End tapped: Approve or Send. */
  private var ending = false
  /** Where the step happens, when it is not here: "This step happens on the Mac", "Could not find ...". */
  private var placeNote: String? = null
  /** Looking for the step's element while the screen draws; a newer look replaces it. */
  private var seeking: Any? = null
  private var card: DragFrame? = null
  private var cardParams: WindowManager.LayoutParams? = null
  private var cardOffset = -1
  private var cardOpen = true
  /** The outline of the step's element, a panel that takes no touches. */
  private var mark: PickLayer? = null
  private var markParams: WindowManager.LayoutParams? = null

  // Messages and the keyboard.
  private var toast: TextView? = null
  private var toastText: String? = null
  /** Where the app's keyboard begins, in the activity's window, while one is up. */
  private var keyboardTop: Int? = null
  /** Where the button stood before a keyboard pushed it up, to go back to when it closes. */
  private var beforeKeyboard: Int? = null
  private var dialogs = 0
  private var pairing = false
  private val ticker = object : Runnable {
    override fun run() {
      val a = activity ?: return
      if (!attached) return
      // A dialog or sheet over the screen is not the screen: no picture of it as one.
      Snapshots.tick(a, busy = picking || composing || dialogs > 0 || Windows.above(a).isNotEmpty())
      follow()
      checkKeyboard()
      // Comments here: the pins checked again once the screen settled, so scrolling brings them in.
      if (dialogs == 0) PlaceMode.tick(a)
      // While a meeting runs, the screen in view is logged when it changes.
      if (Meetings.running && dialogs == 0) Meetings.sawScreen(Inspector.screen(a).name)
      Env.main.postDelayed(this, 1000)
    }
  }

  // Windows

  fun attach(activity: Activity) {
    if (attached && this.activity === activity) return
    this.activity?.let { if (it !== activity) detach(it) }
    ref = WeakReference(activity)
    val decor = activity.window?.decorView ?: return
    if (decor.isAttachedToWindow && decor.windowToken != null) {
      addWindows(activity)
    } else {
      decor.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(v: View) {
          v.removeOnAttachStateChangeListener(this)
          // Still the one in front: float over it now that it has a window.
          v.post { if (this@Overlay.activity === activity && !attached && !activity.isFinishing) addWindows(activity) }
        }
        override fun onViewDetachedFromWindow(v: View) {}
      })
    }
  }

  fun detach(activity: Activity) {
    if (this.activity !== activity) return
    if (picking) setPicking(false)
    removeWindows()
    ref = null
  }

  internal fun params(a: Activity, type: Int, w: Int, h: Int, flags: Int) = WindowManager.LayoutParams(w, h, type, flags, PixelFormat.TRANSLUCENT).apply {
    token = a.window.decorView.windowToken
    gravity = Gravity.TOP or Gravity.START
    title = "grndwrk"
    if (Build.VERSION.SDK_INT >= 28) layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
  }

  internal val floating = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS

  private fun addWindows(a: Activity) {
    wm = a.windowManager
    attached = true
    anchor = a.window.decorView
    buildButton(a)
    val root = buttonRoot!!
    root.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED)
    val (w, h) = size()
    val safe = safe()
    if (right < 0 || right > w + root.measuredWidth || top > h) {
      right = w - a.dp(16) + a.dp(8)
      top = h - safe.bottom - root.measuredHeight - a.dp(24) + a.dp(8)
    }
    val p = params(a, WindowManager.LayoutParams.TYPE_APPLICATION_SUB_PANEL, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, floating)
    p.x = right - root.measuredWidth
    p.y = top
    buttonParams = p
    // Tucked on the screen before: placed at the side before the window is added (a move before it is attached is lost),
    // so a new screen of the app shows the tab only, never the button out with the tab beside it.
    if (stashed != null) stash(stashed!!, animate = false)
    add(root, p)
    // Grow or shrink to the left (the test part comes and goes), keeping the button where the person put it.
    // Only on its first layout, or when its width changed: moving the window lays it out again too,
    // and snapping back then kept the button from being dragged sideways or tucked into a side.
    root.addOnLayoutChangeListener { v, l, _, r, _, oldL, _, oldR, _ ->
      val bp = buttonParams ?: return@addOnLayoutChangeListener
      if (stashed == null && r - l != 0 && r - l != oldR - oldL && bp.x + (r - l) != right) {
        bp.x = right - (r - l)
        update(v, bp)
      }
    }
    subscribe()
    val decor = a.window.decorView
    layoutListener = ViewTreeObserver.OnGlobalLayoutListener { checkKeyboard() }
    decor.viewTreeObserver.addOnGlobalLayoutListener(layoutListener)
    // A dialog or sheet takes the focus when it opens and gives it back when it closes: follow it then, once it is laid out.
    focusListener = ViewTreeObserver.OnWindowFocusChangeListener { Env.main.postDelayed({ follow() }, 150) }
    decor.viewTreeObserver.addOnWindowFocusChangeListener(focusListener)
    watchTaps(a)
    Meetings.askOnline = { answer -> askOnline(answer) }
    updateBadge()
    if (testing != null) {
      buildCard()
      // A new screen (the step opened it): look for the step's element there.
      if (!ending) testRun?.let { r -> goToStepAgain(r.step) }
    }
    Env.main.removeCallbacks(ticker)
    Env.main.postDelayed(ticker, 1000)
    // Comments here, on a new screen: its windows again, and the pins once it settles.
    PlaceMode.attached()
  }

  private fun removeWindows() {
    activity?.let { unwatchTaps(it) }
    attached = false
    anchor = null
    Env.main.removeCallbacks(ticker)
    subs.forEach { it() }
    subs = emptyList()
    activity?.window?.decorView?.viewTreeObserver?.let { o ->
      layoutListener?.let { if (o.isAlive) o.removeOnGlobalLayoutListener(it) }
      focusListener?.let { if (o.isAlive) o.removeOnWindowFocusChangeListener(it) }
    }
    layoutListener = null
    focusListener = null
    PlaceMode.detached()
    for (v in listOf<View?>(buttonRoot, tab, card, toast, layer, mark)) remove(v)
    mark = null
    markParams = null
    seeking = null
    buttonRoot = null
    tab = null
    card = null
    toast = null
    layer = null
  }

  internal fun add(v: View, p: WindowManager.LayoutParams) {
    try { wm?.addView(v, placed(p)) } catch (e: Exception) { gwLog.error("Could not show the grndwrk button: ${e.message}") }
  }

  internal fun update(v: View?, p: WindowManager.LayoutParams?) {
    if (v == null || p == null || !v.isAttachedToWindow) return
    try { wm?.updateViewLayout(v, placed(p)) } catch (_: Exception) {}
  }

  // The window in front

  /** The window grndwrk's own panels sit on: the activity's, or a dialog or bottom sheet in front of it (Windows.kt). */
  private var anchor: View? = null

  /**
   * Every position here is in the activity's window. On a dialog in front, a panel is a
   * panel of the dialog's window instead, so it stays above it: the same place on the
   * screen, moved into the dialog's own coordinates, and full size where it was.
   */
  private fun placed(p: WindowManager.LayoutParams): WindowManager.LayoutParams {
    val a = activity ?: return p
    val on = anchor ?: return p
    val decor = a.window?.decorView ?: return p
    if (on === decor || on.windowToken == null) return p
    val at = Windows.offset(a, on)
    return WindowManager.LayoutParams().apply {
      copyFrom(p)
      token = on.windowToken
      if (p.gravity and Gravity.HORIZONTAL_GRAVITY_MASK == Gravity.START || p.gravity and Gravity.HORIZONTAL_GRAVITY_MASK == Gravity.LEFT) x = p.x - at.x
      if (p.gravity and Gravity.VERTICAL_GRAVITY_MASK == Gravity.TOP) y = p.y - at.y
      if (p.width == ViewGroup.LayoutParams.MATCH_PARENT) width = decor.width
      if (p.height == ViewGroup.LayoutParams.MATCH_PARENT) height = decor.height
    }
  }

  /**
   * A dialog or sheet of the app opened or closed: grndwrk's panels move onto the window in
   * front, removed and added again there, so they stay above it, as on iOS. A dialog's own
   * panels go with it when it closes; they come back here on the activity's window.
   */
  private fun follow() {
    val a = activity ?: return
    // grndwrk's own sheet or menu is up: everything stays where it is under it.
    if (!attached || dialogs > 0) return
    val front = Windows.front(a) ?: return
    val ours = listOf(buttonRoot to buttonParams, tab to tabParams, mark to markParams, card to cardParams, layer to layerParams) + PlaceMode.windows()
    if (front === anchor && ours.all { (v, p) -> v == null || p == null || v.isAttachedToWindow }) return
    anchor = front
    gwLog.info(if (front === a.window?.decorView) "The button is back on the screen" else "The button moved above a dialog or sheet in front")
    for ((v, p) in ours) {
      if (v == null || p == null) continue
      remove(v)
      add(v, p)
    }
  }

  internal fun remove(v: View?) {
    // Added a moment ago, not attached yet: it has a window already (its parent), and must go too, or it stays for good.
    if (v == null || (!v.isAttachedToWindow && v.parent == null)) return
    try { wm?.removeViewImmediate(v) } catch (_: Exception) {}
  }

  /** The activity's window size. */
  internal fun size(): Pair<Int, Int> {
    val d = activity?.window?.decorView ?: return 0 to 0
    return d.width to d.height
  }

  /** Room the system bars and cutouts take, in the activity's window. */
  internal fun safe(): Rect {
    val i = activity?.window?.decorView?.rootWindowInsets ?: return Rect()
    return if (Build.VERSION.SDK_INT >= 30) {
      val t = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
      Rect(t.left, t.top, t.right, t.bottom)
    } else {
      @Suppress("DEPRECATION")
      Rect(i.stableInsetLeft, i.stableInsetTop, i.stableInsetRight, i.stableInsetBottom)
    }
  }

  /** The top of the keyboard in the activity's window, or null while none is up. */
  private fun imeTop(): Int? {
    val decor = activity?.window?.decorView ?: return null
    val i = decor.rootWindowInsets ?: return null
    val bottom = if (Build.VERSION.SDK_INT >= 30) i.getInsets(WindowInsets.Type.ime()).bottom
    else @Suppress("DEPRECATION") (i.systemWindowInsetBottom - i.stableInsetBottom).takeIf { it > decor.context.dp(80) }?.plus(i.stableInsetBottom) ?: 0
    return if (bottom > 0) decor.height - bottom else null
  }

  /** The lowest point anything of grndwrk's may reach: above the system bars, or the top of the keyboard. */
  internal fun floorY(): Int {
    val (_, h) = size()
    return min(h - safe().bottom, keyboardTop ?: Int.MAX_VALUE)
  }

  private fun subscribe() {
    subs = listOf(
      Bus.on(Bus.CONNECTION) { info -> connectionChanged(info["before"] as? Connection.State) },
      Bus.on(Bus.OUTBOX) { updateBadge() },
      Bus.on(Bus.RELAY) { updateBadge() },
      Bus.on(Bus.STORE) { updateBadge() },
      Bus.on(Bus.NEW_FIXES) { info ->
        val count = info["count"] as? Int ?: 0
        flash(if (count == 1) "A fix is ready to test" else "$count fixes are ready to test")
        updateBadge()
      },
      Bus.on(Bus.TOOK_PICTURE) { blinkCamera() },
      Bus.on(Bus.TESTS) { updateBadge() },
      Bus.on(Bus.MEETING) { info -> meetingChanged(info) },
    )
  }

  /** A dialog of grndwrk's is up: the app is busy, so no picture of the screen is taken meanwhile. */
  fun track(dialog: Dialog, onDismiss: (() -> Unit)? = null) {
    dialogs++
    // grndwrk's own: never taken for a dialog of the app's (Windows.kt).
    dialog.window?.let { w -> w.attributes = w.attributes.apply { title = Windows.OWN } }
    dialog.setOnDismissListener {
      dialogs = max(0, dialogs - 1)
      onDismiss?.invoke()
    }
  }

  // The button

  private fun buildButton(a: Activity) {
    val root = DragFrame(a, vertical = false)
    root.setPadding(a.dp(8), a.dp(8), a.dp(8), a.dp(8))
    root.clipToPadding = false
    root.clipChildren = false
    val capsule = LinearLayout(a).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = rounded(Colors.dark, a.dp(24).toFloat())
      elevation = a.dp(6).toFloat()
    }
    main = a.pill("grndwrk", Glyph.BUBBLE, Color.TRANSPARENT, Colors.light) { togglePicking() }
    main.background = null
    main.setOnLongClickListener {
      menu()
      true
    }
    main.tag = "grndwrk-comment"
    divider = View(a).apply { setBackgroundColor(0x40FFFFFF) }
    // The right part of the same capsule: the test icon and how many.
    testPart = a.pill("0", Glyph.TEST, Color.TRANSPARENT, Colors.light) {
      // One fix: straight to testing it. More: the list to choose from.
      val ready = Tests.all
      if (ready.size == 1) startTesting(ready[0]) else showComments(CommentsList.Mode.TO_TEST)
    }
    testPart.background = null
    testPart.setPadding(a.dp(12), a.dp(10), a.dp(16), a.dp(10))
    recDot = View(a).apply {
      background = circle(Colors.red)
      visibility = View.GONE
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    capsule.addView(recDot, LinearLayout.LayoutParams(a.dp(9), a.dp(9)).apply { marginStart = a.dp(14); marginEnd = -a.dp(8) })
    capsule.addView(main)
    capsule.addView(divider, LinearLayout.LayoutParams(a.dp(1), a.dp(22)))
    capsule.addView(testPart)
    root.addView(capsule, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    // Green when grndwrk answers, orange when comments wait on the phone.
    dot = View(a).apply {
      background = circle(Colors.gray).apply { setStroke(a.dp(1.5f), Colors.dark) }
      elevation = a.dp(7).toFloat()
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    root.addView(dot, FrameLayout.LayoutParams(a.dp(10), a.dp(10), Gravity.TOP or Gravity.END).apply { topMargin = a.dp(1); marginEnd = a.dp(2) })
    // Shown on the button for a moment when a picture of the screen was taken.
    camera = View(a).apply {
      background = circle(Colors.blue)
      foreground = Icon(Glyph.CAMERA, 0xFFFFFFFF.toInt(), a.dp(12)).also { it.setBounds(a.dp(3), a.dp(3), a.dp(15), a.dp(15)) }
      alpha = 0f
      elevation = a.dp(7).toFloat()
      contentDescription = "Picture taken"
    }
    root.addView(camera, FrameLayout.LayoutParams(a.dp(18), a.dp(18), Gravity.TOP or Gravity.START).apply { topMargin = -a.dp(6) + a.dp(8) - a.dp(8); marginStart = -a.dp(4) })
    root.onDrag = { dx, dy -> moveButton(dx, dy) }
    root.onDragEnd = { vx, _ -> dragEnded(vx) }
    buttonRoot = root
  }

  private fun moveButton(dx: Float, dy: Float) {
    val p = buttonParams ?: return
    p.x += dx.toInt()
    p.y += dy.toInt()
    update(buttonRoot, p)
  }

  private fun dragEnded(speed: Float) {
    val root = buttonRoot ?: return
    val p = buttonParams ?: return
    val a = activity ?: return
    val (w, _) = size()
    val pad = a.dp(8)
    val bw = root.width - 2 * pad
    val left = p.x + pad
    val rightEdge = left + bw
    val mid = left + bw / 2
    // Flicked or pushed against a side: tuck it away there, like a video in picture in picture.
    if (rightEdge > w + bw * 0.25 || (speed > a.dp(900) && mid > w / 2)) return stash(Side.RIGHT)
    if (left < -bw * 0.25 || (speed < -a.dp(900) && mid < w / 2)) return stash(Side.LEFT)
    // Back fully on the screen.
    val safe = safe()
    val x = max(a.dp(8), min(left, w - bw - a.dp(8))) - pad
    val y = max(safe.top + a.dp(8), min(p.y + pad, floorY() - (root.height - 2 * pad) - a.dp(8))) - pad
    // Put there by the person: where it stays when the keyboard closes.
    beforeKeyboard = null
    animate(p.x, p.y, x, y) {
      right = x + root.width
      top = y
    }
  }

  private fun animate(fromX: Int, fromY: Int, toX: Int, toY: Int, then: () -> Unit = {}) {
    val p = buttonParams ?: return
    ValueAnimator.ofFloat(0f, 1f).apply {
      duration = 200
      interpolator = DecelerateInterpolator()
      addUpdateListener {
        val f = it.animatedValue as Float
        p.x = (fromX + (toX - fromX) * f).toInt()
        p.y = (fromY + (toY - fromY) * f).toInt()
        update(buttonRoot, p)
      }
      addListener(object : android.animation.AnimatorListenerAdapter() {
        override fun onAnimationEnd(animation: android.animation.Animator) { then() }
      })
      start()
    }
  }

  // Tucked away at a side

  private fun stash(side: Side, animate: Boolean = true) {
    val a = activity ?: return
    val root = buttonRoot ?: return
    val p = buttonParams ?: return
    val (w, _) = size()
    val pad = a.dp(8)
    val bh = (if (root.height > 0) root.height else root.measuredHeight)
    val bw = (if (root.width > 0) root.width else root.measuredWidth)
    if (stashed == null) {
      right = p.x + bw
      top = p.y
    }
    stashed = side
    if (right - bw + pad < a.dp(8) || right - pad > w - a.dp(8)) {
      // Thrown from off the screen: come back fully on it, on that side.
      right = if (side == Side.RIGHT) w - a.dp(16) + pad else a.dp(16) - pad + bw
    }
    top = min(max(p.y, safe().top + a.dp(8) - pad), floorY() - bh + pad - a.dp(8))
    updateBadge()
    // A tab half off the edge, wide enough to grab.
    showTab(side, top + bh / 2)
    val toX = if (side == Side.RIGHT) w + a.dp(12) else -bw - a.dp(12)
    if (animate) animate(p.x, p.y, toX, top) else {
      p.x = toX
      p.y = top
      update(root, p)
    }
  }

  private fun showTab(side: Side, centerY: Int) {
    val a = activity ?: return
    remove(tab)
    val t = DragFrame(a, vertical = false)
    t.background = rounded(Colors.dark, a.dp(10).toFloat())
    t.elevation = a.dp(4).toFloat()
    t.contentDescription = "grndwrk. Brings the grndwrk button back"
    t.isClickable = true
    t.isFocusable = true
    val line = View(a).apply { background = rounded(0x99FFFFFF.toInt(), a.dp(2).toFloat()) }
    t.addView(line, FrameLayout.LayoutParams(a.dp(4), a.dp(28), Gravity.CENTER_VERTICAL or (if (side == Side.RIGHT) Gravity.START else Gravity.END)).apply {
      if (side == Side.RIGHT) marginStart = a.dp(7) else marginEnd = a.dp(7)
    })
    if (Meetings.running) t.addView(View(a).apply { background = circle(Colors.red) }, FrameLayout.LayoutParams(a.dp(8), a.dp(8), Gravity.TOP or (if (side == Side.RIGHT) Gravity.START else Gravity.END)).apply {
      topMargin = a.dp(6)
      if (side == Side.RIGHT) marginStart = a.dp(5) else marginEnd = a.dp(5)
      t.contentDescription = "grndwrk, recording a meeting. Brings the grndwrk button back"
    })
    t.setOnClickListener { unstash() }
    // Pulling the tab away from the edge brings the button out.
    var pulled = 0f
    t.onDrag = { dx, _ ->
      pulled += if (side == Side.RIGHT) -dx else dx
      if (pulled > a.dp(24)) {
        pulled = -10000f
        unstash()
      }
    }
    t.onDragEnd = { _, _ -> if (pulled >= 0) unstash() }
    val (w, _) = size()
    val p = params(a, WindowManager.LayoutParams.TYPE_APPLICATION_SUB_PANEL, a.dp(28), a.dp(64), floating)
    p.x = if (side == Side.RIGHT) w - a.dp(18) else -a.dp(10)
    p.y = centerY - a.dp(32)
    // A swipe in from the screen's edge is Android's Back: over the tab, the swipe is the tab's, so pulling it out never goes back in the app.
    if (Build.VERSION.SDK_INT >= 29) {
      t.addOnLayoutChangeListener { v, l, tp, r, b, _, _, _, _ -> v.systemGestureExclusionRects = listOf(Rect(0, 0, r - l, b - tp)) }
    }
    tab = t
    tabParams = p
    add(t, p)
  }

  private fun unstash() {
    if (stashed == null) return
    stashed = null
    remove(tab)
    tab = null
    val root = buttonRoot ?: return
    val p = buttonParams ?: return
    animate(p.x, p.y, right - root.width, top) { updateBadge() }
  }

  // The keyboard

  /** A keyboard opened, moved or closed. The button, its tab and the test card go above it, and the button back down after. */
  private fun checkKeyboard() {
    val now = imeTop()
    if (now == keyboardTop) return
    keyboardTop = now
    val a = activity ?: return
    val root = buttonRoot ?: return
    val p = buttonParams ?: return
    val bh = root.height
    if (now != null) {
      val lowest = now - bh - a.dp(8) + a.dp(8)
      if (top > lowest) {
        if (beforeKeyboard == null) beforeKeyboard = top
        top = lowest
      }
    } else {
      beforeKeyboard?.let { top = it }
      beforeKeyboard = null
    }
    p.y = top
    update(root, p)
    if (stashed != null) tabParams?.let { tp -> tp.y = top + bh / 2 - a.dp(32); update(tab, tp) }
    placeCard()
    PlaceMode.place()
    toast?.let { t -> (t.layoutParams as? WindowManager.LayoutParams)?.let { tp -> tp.y = toastY(t); update(t, tp) } }
  }

  // Connection

  private fun connectionChanged(before: Connection.State?) {
    updateBadge()
    when (val state = Connection.state) {
      is Connection.State.Connected -> {
        if (before is Connection.State.Connected) return
        flash(if (state.project.isEmpty()) "Connected to grndwrk" else "Connected to grndwrk “${state.project}”")
      }
      is Connection.State.Offline -> {
        // Only say it when it was there a moment ago. The dot says the rest.
        if (before is Connection.State.Connected) {
          flash(
            if (Store.usable) "Away from grndwrk's Wi-Fi. Comments go to your team's store."
            else if (Relay.usable) "Away from grndwrk's Wi-Fi. Comments go through your team's relay."
            else "Lost grndwrk. Comments wait on the phone.",
          )
        }
      }
      is Connection.State.NeedsCode -> {
        // Ask once when it starts wanting to pair, not every time it checks.
        if (before is Connection.State.NeedsCode) return
        // Joined the team's store or relay: comments already go there. Ask which way, rather than asking to be allowed twice.
        if (Relay.joined != null || Store.joined != null) {
          if (!Relay.keepsRelay(state.project)) askWifiOrRelay(state.project)
          return
        }
        pair()
      }
      Connection.State.Unknown -> {}
    }
  }

  /** grndwrk turned up on this Wi-Fi, not paired, while the phone sends through the team's relay: which way from now on? */
  private fun askWifiOrRelay(project: String) {
    val a = activity ?: return
    alert(
      a, "grndwrk is on this Wi-Fi",
      "Comments go to ${Connection.teamWay} now. Pair with grndwrk${if (project.isEmpty()) "" else " “$project”"} on this Wi-Fi instead? It is quicker. Either way, nothing waits.",
      positive = Choice("Pair on the Wi-Fi") {
        Relay.setKeepsRelay(project, false)
        pair()
      },
      negative = null,
      neutral = Choice(if (Store.joined != null) "Keep using the store" else "Keep using the relay") {
        Relay.setKeepsRelay(project, true)
        flash("Comments go to ${Connection.teamWay}. Long press, Settings, Pair with the Mac, to change it.")
      },
    )
  }

  /** Ask the person at the Mac to allow this phone. Without the map open on the Mac, or without an answer, ask for the code from the terminal instead. */
  fun pair() {
    val state = Connection.state as? Connection.State.NeedsCode ?: return
    if (pairing) return
    pairing = true
    flash("Asking grndwrk on your Mac")
    Env.scope.launch {
      val asked = Pairing.ask { digits -> flash("Click Allow on your Mac, next to $digits") }
      pairing = false
      when (asked) {
        is Pairing.Asked.Allowed -> confirmPairing(state.project, asked.key, asked.digits)
        Pairing.Asked.Denied -> flash("Not allowed on the Mac. Long press the grndwrk button to ask again.")
        Pairing.Asked.NoBrowser -> askForCode("Open grndwrk in the browser on the Mac to allow this phone, or enter the code it shows in the terminal.")
        Pairing.Asked.Unanswered -> askForCode("Nobody answered on the Mac. Enter the code grndwrk shows in the terminal, or ask again.")
      }
    }
  }

  /** Something on the Wi-Fi could answer as grndwrk and allow at once. Only the person knows whether they clicked Allow on their own Mac. */
  private fun confirmPairing(project: String, key: String, digits: String) {
    val a = activity ?: return
    alert(
      a, "Did you allow it on your Mac?",
      "grndwrk on your Mac showed this phone with the digits $digits. Pair only if you clicked Allow there yourself.",
      positive = Choice("Yes, I allowed $digits") {
        Pairing.save(key, project)
        Env.scope.launch { Connection.check() }
      },
      negative = "No",
      onCancel = {
        gwLog.error("Pairing answered without the person allowing it on their Mac; the key was dropped")
        flash("Not paired. Something else on this Wi-Fi may be posing as grndwrk.")
      },
    )
  }

  /** Ask for the pairing code `grndwrk --lan` prints in the terminal. */
  fun askForCode(message: String? = null, from: Activity? = null) {
    val state = Connection.state as? Connection.State.NeedsCode ?: return
    val a = from ?: activity ?: return
    val project = state.project
    alert(
      a, "Pairing code",
      message ?: "Enter the code grndwrk${if (project.isEmpty()) "" else " “$project”"} shows in the terminal on the Mac. You only need it once.",
      positive = Choice("Pair") { code ->
        Env.scope.launch {
          // The code is sent once, for a key of this phone's own; wrong codes lock out for a while.
          Pairing.pair(code.trim())?.let { Pairing.save(it, project) }
          Connection.check()
          if (Connection.state is Connection.State.NeedsCode) flash("That code did not work. Long press the grndwrk button to try again.")
        }
      },
      neutral = Choice("Ask the Mac") { pair() },
      negative = "Not now",
      field = "ABC234" to "",
      code = true,
    )
  }

  /**
   * The search found no grndwrk (a Wi-Fi that keeps devices from seeing each other, or one
   * that drops the search's multicast): the person types the address `grndwrk --lan` prints.
   * Once grndwrk answers there, pairing goes on as after a search.
   */
  fun askForAddress(from: Activity? = null) {
    val a = from ?: activity ?: return
    val typed = Locator.typed?.removePrefix("http://")
    alert(
      a, "The Mac's address",
      "Type the address grndwrk shows in the terminal on the Mac, after “Phones on this network can send comments”, such as 192.168.1.20:7779. The phone must be on the same Wi-Fi as the Mac.",
      positive = Choice("Connect") { text ->
        val url = Locator.typedAddress(text)
        if (url == null) {
          flash("That is not an address like 192.168.1.20:7779. Long press the grndwrk button to try again.")
          return@Choice
        }
        Locator.setTyped(url)
        flash("Looking for grndwrk at ${url.removePrefix("http://")}")
        Env.scope.launch {
          Connection.check()
          (Connection.state as? Connection.State.Offline)?.let { flash(it.why) }
        }
      },
      neutral = typed?.let { Choice("Forget $it") { _ ->
        Locator.setTyped(null)
        Env.scope.launch { Connection.check() }
      } },
      negative = "Not now",
      field = "192.168.1.20:7779" to (typed ?: ""),
      address = true,
    )
  }

  // Menu

  /** Long press: the menu (Menu.kt), a sheet of its own with Settings behind it. */
  private fun menu() {
    val a = activity ?: return
    Menu(a).show()
  }

  /** Comment, from the menu: start picking, as tapping the button does. */
  fun startPicking() {
    if (stashed != null) unstash()
    if (!picking) setPicking(true)
  }

  /** Pair with the Mac, from Settings: when there is nothing to pair with, say how it stands. */
  fun pairFromSettings() {
    if (Connection.state is Connection.State.NeedsCode) pair() else flash(status())
  }

  /** Enter pairing code, from Settings: likewise. */
  fun codeFromSettings() {
    if (Connection.state is Connection.State.NeedsCode) askForCode() else flash(status())
  }

  // Meetings

  /** The line to tell the others, by how the meeting is transcribed. */
  private fun meetingLine(way: Meetings.Way) = if (way == Meetings.Way.PHONE) "This is recorded and transcribed on my phone." else "This is recorded and transcribed on my Mac."

  /**
   * How a meeting recorded now is transcribed: on the phone only from Android 13 with speech recognition.
   * The sound never goes through the team's store, so when only the store is reachable the phone transcribes it.
   */
  private fun wayNow(): Meetings.Way = when {
    !Transcriber.possible(Env.app) -> Meetings.Way.MAC
    Meetings.way == Meetings.Way.PHONE || Meetings.onlyStore -> Meetings.Way.PHONE
    else -> Meetings.Way.MAC
  }

  /** Start a meeting: join the Mac's when it records one, else record on the phone. */
  /** Start a meeting: a title, the line to tell the others and, when the phone transcribes, the language it is
   *  transcribed in, the last choice ready (n_izim2g). `typed` keeps the title across Change language. */
  fun startMeeting(typed: String = "") {
    val a = activity ?: return
    if (!Meetings.microphoneDeclared) return flash("This app's manifest does not ask for the microphone: add android.permission.RECORD_AUDIO to it.")
    Env.scope.launch {
      val onMac = Meetings.current()
      if (onMac != null) {
        alert(
          a, "Start a meeting", "Your Mac is recording this meeting; this phone adds what it shows." + (if (onMac.title.isEmpty()) "" else "\n\n“${onMac.title}”"),
          positive = Choice("Start") { _ ->
            Meetings.join(onMac, activity?.let { Inspector.screen(it).name })
            flash("Your Mac is recording this meeting; this phone adds what it shows.")
          },
        )
        return@launch
      }
      if (!Meetings.microphoneAllowed) {
        val asked = Env.prefs.getBoolean("askedMicrophone", false)
        if (asked && !a.shouldShowRequestPermissionRationale(android.Manifest.permission.RECORD_AUDIO)) {
          return@launch flash("The microphone is off for this app. Turn it on in Settings > Apps > ${Env.appName} > Permissions.")
        }
        Env.prefs.edit().putBoolean("askedMicrophone", true).apply()
        a.requestPermissions(arrayOf(android.Manifest.permission.RECORD_AUDIO), 0x6778)
        return@launch flash("Allow the microphone, then start the meeting again.")
      }
      val way = wayNow()
      val cannot = !Transcriber.possible(Env.app)
      val older = if ((Meetings.way == Meetings.Way.PHONE || Meetings.onlyStore) && cannot) "\n\nThis phone cannot transcribe a recording (that needs Android 13 or later), so your Mac's Whisper will." else ""
      // The sound never goes through the team's store (n_i7y898): the phone transcribes, or, when it cannot, the meeting waits.
      val store = if (!Meetings.onlyStore) ""
        else if (cannot) "\n\nIts sound never goes through your team's store, so the meeting waits on this phone until it is near your Mac."
        else "\n\nThrough your team's store, this phone transcribes it itself."
      val onPhone = way == Meetings.Way.PHONE
      val language = if (!onPhone) ""
        else if (Meetings.detect) "\n\nTranscribed on this phone, in the language it detects. You read it before it goes to grndwrk."
        else "\n\nTranscribed in ${Meetings.languageWords} on this phone. You read it before it goes to grndwrk."
      alert(
        a, "Start a meeting", "Tell the others: “${meetingLine(way)}”$older$store$language",
        positive = Choice("Start") { title ->
          Env.scope.launch {
            val problem = Meetings.record(title, way)
            flash(problem ?: "Recording. Long press the grndwrk button to mark a moment or stop.")
          }
        },
        neutral = if (onPhone) Choice("Change language") { title -> pickMeetingLanguage { startMeeting(title) } } else null,
        field = "What is it about?" to typed,
      )
    }
  }

  fun stopMeeting() {
    val joined = Meetings.mac != null
    Meetings.stop()
    if (joined) flash("This phone stopped adding to the meeting. Your Mac still records it.")
  }

  /** Transcribe with: This phone, or My Mac's Whisper. Kept on the phone. */
  fun pickWay() {
    val a = activity ?: return
    val sheet = Choices(a, "Transcribe with", MenuWords.transcriptionFooter(Meetings.way == Meetings.Way.PHONE))
    sheet.add((if (Meetings.way == Meetings.Way.PHONE) "✓ " else "") + "This phone", detail = MenuWords.transcriberLine(true)) {
      Meetings.way = Meetings.Way.PHONE
      if (!Transcriber.possible(Env.app)) flash("This phone cannot transcribe a recording (that needs Android 13 or later), so your Mac's Whisper will.")
    }
    sheet.add((if (Meetings.way == Meetings.Way.MAC) "✓ " else "") + "My Mac's Whisper", detail = MenuWords.transcriberLine(false)) { Meetings.way = Meetings.Way.MAC }
    sheet.show()
  }

  /** The language to transcribe in on the phone: the phone's own, or one the recognizer offers. */
  fun pickMeetingLanguage(title: String = "Transcribe in", then: (() -> Unit)? = null) {
    val a = activity ?: return
    Transcriber.languages(a) { list ->
      val now = if (Meetings.detect) null else Meetings.language.toLanguageTag()
      // From Settings, under Transcription, the row and the sheet say Language; on its own, Transcribe in.
      val sheet = Choices(a, title,"What the meeting is transcribed in, on this phone.")
      sheet.add((if (now == null) "✓ " else "") + "Detect by itself") {
        Meetings.detect = true
        then?.invoke()
      }
      for (l in list) sheet.add((if (l.toLanguageTag() == now) "✓ " else "") + l.getDisplayName(java.util.Locale.getDefault())) {
        Meetings.language = l
        then?.invoke()
      }
      sheet.show()
    }
  }

  /** Read a meeting the phone transcribed, before it goes to grndwrk. */
  fun readTranscript(key: String) {
    val a = activity ?: GrndwrkFeedback.activity ?: return
    CommentsList(a, CommentsList.Mode.MEETINGS, read = key).show()
  }

  /** No recognizer on the phone itself, or not in this language yet: ask once whether the sound may go to Google's speech. */
  private fun askOnline(answer: (Meetings.Online) -> Unit) {
    val a = activity ?: return answer(Meetings.Online.NOT_NOW)
    alert(
      a, "Transcribe online?",
      "This phone cannot transcribe the meeting by itself right now (no speech recognition of its own, or not in this language yet), so transcribing it here sends the sound to Google's speech service. Or send it to your Mac's Whisper, which keeps it on your Mac.",
      positive = Choice("Use Google's speech") { answer(Meetings.Online.YES) },
      neutral = Choice("Send to my Mac's Whisper") { answer(Meetings.Online.MAC) },
      negative = "Not now",
      onCancel = { answer(Meetings.Online.NOT_NOW) },
    )
  }

  private fun meetingChanged(info: Map<String, Any?>) {
    updateBadge()
    if (stashed != null) showTab(stashed!!, top + (buttonRoot?.height ?: 0) / 2)
    when (info["ended"]) {
      "mac" -> flash("Your Mac stopped recording the meeting.")
      "phone" -> flash(if (wayNow() == Meetings.Way.PHONE) "Stopped. Transcribing on this phone…" else "Recorded. It goes to your Mac's Whisper once the phone is near it.")
      "empty" -> flash("Stopped. Nothing was recorded.")
    }
    (info["sent"] as? String)?.let { flash("The meeting went to grndwrk. It is in the Inbox on the Mac.") }
    (info["toRead"] as? String)?.let { flash("Transcribed. Read it before it goes to grndwrk: long press the grndwrk button, then Read.") }
    (info["again"] as? String)?.let { flash("Transcribed again in $it.") }
    (info["againFailed"] as? String)?.let { flash("Not transcribed again: $it The lines are as they were.") }
  }

  // Taps, logged while a meeting runs

  private var tapWatcher: TapWatcher? = null

  /** Wraps the activity window's callback to see taps on the app (grndwrk's own windows are not in it), passing everything on. */
  private fun watchTaps(a: Activity) {
    val w = a.window ?: return
    val now = w.callback
    if (now is TapWatcher) return
    val watcher = TapWatcher(now, ViewConfiguration.get(a).scaledTouchSlop) { x, y ->
      if (!Meetings.running || picking) return@TapWatcher
      val act = activity ?: return@TapWatcher
      // Before the app acts on the tap: what was under the finger, as TalkBack reads it. Never what a field holds.
      val found = Inspector.candidates(act, x, y).firstOrNull { it.role != "area" && it.role != "spot" } ?: return@TapWatcher
      val label = found.label ?: return@TapWatcher
      Meetings.tapped(label, Inspector.screen(act).name)
    }
    w.callback = watcher
    tapWatcher = watcher
  }

  private fun unwatchTaps(a: Activity) {
    val w = a.window ?: return
    val now = w.callback
    if (now is TapWatcher && now === tapWatcher) w.callback = now.inner
    tapWatcher = null
  }

  /** How comments go now, for the menu's status line: the kind and the project's name. */
  fun statusKind(): Pair<MenuWords.Kind, String> = when (val s = Connection.state) {
    is Connection.State.Connected -> MenuWords.Kind.CONNECTED to s.project
    else -> when {
      Connection.viaStore -> MenuWords.Kind.STORE to ""
      Connection.viaRelay -> MenuWords.Kind.RELAY to ""
      s is Connection.State.NeedsCode -> MenuWords.Kind.NOT_PAIRED to s.project
      s is Connection.State.Offline -> MenuWords.Kind.OFFLINE to ""
      else -> MenuWords.Kind.UNKNOWN to ""
    }
  }

  /** The menu's status line, without the address. */
  fun statusShort(): String = statusKind().let { (kind, project) -> MenuWords.status(kind, project, Outbox.count) }

  /** The connection in words, with the address: the footnote in Settings. */
  fun status(): String = when (val s = Connection.state) {
    is Connection.State.Connected -> "Connected to ${if (s.project.isEmpty()) "grndwrk" else "“${s.project}”"} at ${s.host}."
    is Connection.State.NeedsCode -> {
      val name = if (s.project.isEmpty()) "grndwrk" else "“${s.project}”"
      if (Relay.joined != null || Store.joined != null) "$name at ${s.host} is on this Wi-Fi but not paired. Comments go to ${Connection.teamWay} meanwhile."
      else "$name at ${s.host} needs the pairing code. Comments wait on the phone."
    }
    is Connection.State.Offline -> {
      val relayHost = Relay.joined?.let { try { java.net.URL(it.url).host } catch (_: Exception) { null } }
      when {
        Connection.viaStore -> "Straight to your team's store at ${Store.host}. No grndwrk on this Wi-Fi, so comments go to the store and reach the map when someone on the team runs grndwrk."
        Connection.viaRelay && relayHost != null -> "Through your team's relay at $relayHost. No grndwrk on this Wi-Fi, so comments go to the relay and reach grndwrk when someone on the team runs it."
        else -> "Not connected. ${s.why} Comments wait on the phone."
      }
    }
    Connection.State.Unknown -> "Looking for grndwrk..."
  }

  fun showComments() = showComments(CommentsList.Mode.OVERVIEW)

  fun showComments(list: CommentsList.Mode) {
    val a = activity ?: GrndwrkFeedback.activity ?: return
    CommentsList(a, list).show()
  }

  /** Hiding is until the app is opened again: say so before it is gone. */
  fun confirmHide() {
    val a = activity ?: return
    alert(
      a, "Hide the grndwrk button?",
      "It stays hidden until the app is opened again: close it in the recent apps and open it, and the button is back. Comments that wait stay on the phone, and no pictures are taken while it is hidden.",
      positive = Choice("Hide") { GrndwrkFeedback.stop() },
    )
  }

  /** A picture of the screen went to grndwrk: the camera on the button shows for a moment. */
  private fun blinkCamera() {
    if (!::camera.isInitialized) return
    camera.animate().alpha(1f).setDuration(150).withEndAction {
      camera.animate().alpha(0f).setStartDelay(1400).setDuration(400).start()
    }.start()
  }

  /**
   * One file with every waiting comment, pictures included. The person who
   * runs grndwrk adds it with `grndwrk import-feedback <file>`.
   */
  fun share(from: Activity? = null, done: (String) -> Unit = { flash(it) }) {
    val a = from ?: activity ?: return
    val (file, sent) = Outbox.export() ?: return
    val uri = shareable(a, file)
    val send = Intent(Intent.ACTION_SEND).apply {
      type = "application/json"
      putExtra(Intent.EXTRA_SUBJECT, file.name)
      if (uri != null) {
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      } else {
        putExtra(Intent.EXTRA_TEXT, file.readText())
      }
    }
    if (uri == null && file.length() > 400_000) {
      return done("Too large to share without a file on this phone. They stay here until grndwrk answers.")
    }
    // Shared: they are on their way, so they do not wait here any more. Told when a target was picked.
    val action = "${a.packageName}.grndwrk.shared.${UUID.randomUUID()}"
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        try { context.unregisterReceiver(this) } catch (_: Exception) {}
        Outbox.remove(sent)
        done("Shared. They will show up in grndwrk once imported.")
      }
    }
    val app = a.applicationContext
    if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(receiver, IntentFilter(action), Context.RECEIVER_NOT_EXPORTED)
    else @Suppress("UnspecifiedRegisterReceiverFlag") app.registerReceiver(receiver, IntentFilter(action))
    val flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) android.app.PendingIntent.FLAG_MUTABLE else 0)
    val pending = android.app.PendingIntent.getBroadcast(app, 0, Intent(action).setPackage(a.packageName), flags)
    a.startActivity(Intent.createChooser(send, "Share comments", pending.intentSender))
  }

  /**
   * A content address another app can read the file at: through the package's
   * own provider when the app has it, else a copy in Downloads (Android 10 and later).
   */
  private fun shareable(a: Activity, file: File): Uri? {
    val authority = "${a.packageName}.grndwrk.share"
    // Only this app's own provider: another app claiming the name would hand out its own content.
    if (a.packageManager.resolveContentProvider(authority, 0)?.packageName == a.packageName) return Uri.parse("content://$authority/${file.name}")
    if (Build.VERSION.SDK_INT < 29) return null
    return try {
      val values = ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, file.name)
        put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
      }
      val uri = a.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
      a.contentResolver.openOutputStream(uri)?.use { out -> file.inputStream().use { it.copyTo(out) } }
      uri
    } catch (_: Exception) {
      null
    }
  }

  // Picking

  private fun togglePicking() {
    if (stashed != null) return unstash()
    setPicking(!picking)
  }

  private fun setPicking(on: Boolean) {
    picking = on
    val a = activity
    // Picking to comment: Comments here ends, so its pins never sit over what is picked.
    if (on) PlaceMode.stop()
    if (on && a != null) {
      remove(layer)
      val l = PickLayer(a, pickEvents)
      val safe = safe()
      l.inset(safe.top, safe.bottom)
      val p = params(a, WindowManager.LayoutParams.TYPE_APPLICATION_PANEL, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN)
      layer = l
      layerParams = p
      add(l, p)
      l.announceForAccessibility("Tap what you want to comment on")
    } else if (!on) {
      buttonRoot?.visibility = View.VISIBLE
      if (!composing) {
        remove(layer)
        layer = null
      }
      candidates = emptyList()
      custom = null
    }
    updateBadge()
  }

  private val pickEvents = object : PickLayer.Events {
    override fun tapped(x: Float, y: Float) {
      val (wx, wy) = toWindow(x, y)
      select(wx, wy)
    }
    override fun framed(box: RectF, done: Boolean) {
      if (!done) return
      val a = activity ?: return
      // What the area holds, read once the finger lets go.
      val frame = toWindow(box)
      frame.inset(3, 3)
      custom = Inspector.area(a, frame)
      showChosen()
    }
    override fun step(by: Int) { this@Overlay.step(by) }
    override fun close() { setPicking(false) }
    override fun comment() { compose() }
  }

  /** The layer's offset in the activity's window. */
  private fun layerOffset(): Pair<Int, Int> {
    val l = layer ?: return 0 to 0
    val d = activity?.window?.decorView ?: return 0 to 0
    val a = IntArray(2).also { l.getLocationOnScreen(it) }
    val b = IntArray(2).also { d.getLocationOnScreen(it) }
    return (a[0] - b[0]) to (a[1] - b[1])
  }

  private fun toWindow(x: Float, y: Float): Pair<Int, Int> {
    val (ox, oy) = layerOffset()
    return (x + ox).toInt() to (y + oy).toInt()
  }

  private fun toWindow(r: RectF): Rect {
    val (ox, oy) = layerOffset()
    return Rect((r.left + ox).toInt(), (r.top + oy).toInt(), (r.right + ox).toInt(), (r.bottom + oy).toInt())
  }

  private fun toLayer(r: Rect): RectF {
    val (ox, oy) = layerOffset()
    return RectF((r.left - ox).toFloat(), (r.top - oy).toFloat(), (r.right - ox).toFloat(), (r.bottom - oy).toFloat())
  }

  /** Everything under the point, with the smallest element chosen. Point in the activity's window. */
  private fun select(x: Int, y: Int) {
    val a = activity ?: return
    if (!picking) setPicking(true)
    candidates = Inspector.candidates(a, x, y)
    chosen = Inspector.preferred(candidates)
    custom = null
    showChosen()
  }

  private fun step(by: Int) {
    // From a framed area, the arrows go back to the picks under the finger.
    if (custom != null) custom = null else chosen = max(0, min(candidates.size - 1, chosen + by))
    showChosen(stepping = true)
  }

  private fun showChosen(stepping: Boolean = false) {
    val found = picked ?: return
    val l = layer ?: return
    // Two lines to show it: cut at a word, never in the middle of a " · ".
    val words = found.label?.take(90)?.replace(Regex("\\s*·\\s*$"), "")
    val text = if (custom != null) "Your area" + (words?.let { " “$it”" } ?: "") else found.describe()
    l.show(toLayer(found.frame), text, custom != null || chosen > 0, custom != null || chosen < candidates.size - 1, stepping)
    // The bar has its own way out and its own Comment: the button would only cover them.
    buttonRoot?.visibility = View.INVISIBLE
  }

  /** Ask for the comment on what is picked. */
  private fun compose() {
    val found = picked ?: return
    val a = activity ?: return
    val screen = Inspector.screen(a)
    // Where on the screen, read now, as the person sees it (n_ycyesy).
    val place = try { Places.record(a, found, framed = custom != null) } catch (e: Exception) { gwLog.error("The place of the comment was not kept: ${e.message}"); null }
    composing = true
    Env.scope.launch {
      // The picture first. The box is in its own window, never in it.
      val image = Inspector.crop(a, found.frame)
      setPicking(false)
      custom = null
      // The box stays while the comment is written, without taking touches.
      layer?.let { l ->
        l.marking = true
        l.show(toLayer(found.frame), "", false, false)
        layerParams?.let { p ->
          p.flags = p.flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
          update(l, p)
        }
      }
      val sheet = ComposeSheet(a, found, screen, image)
      sheet.onSend = { text -> Env.scope.launch { send(Outbox.comment(text, found, screen, image, place = place)) } }
      sheet.onMac = onMac@{
        val data = Outbox.comment("", found, screen, image, onMac = true, place = place)
        when (val r = Outbox.post(data)) {
          is Outbox.Result.Sent -> {
            Outbox.remember(data, r.id, r.project)
            flash("Opened on your Mac. Write it there.")
            null
          }
          Outbox.Result.Relayed -> {
            Outbox.remember(data, "", null, relayed = true)
            flash("Sent to ${Connection.teamWay}. Write it in the map when you are at your Mac.")
            null
          }
          is Outbox.Result.Rejected -> "grndwrk did not take it (${r.status})."
          Outbox.Result.Unreachable -> "grndwrk is not reachable. Write it here instead, and it goes once it is."
          Outbox.Result.NeedsCode -> "grndwrk needs the pairing code first. Write it here instead, and it goes once paired."
        }
      }
      sheet.onClose = {
        composing = false
        if (!picking) {
          remove(layer)
          layer = null
        }
      }
      sheet.show()
    }
  }

  /** Pick the element at a point in the window and send a comment on it, without asking. For the self test. */
  fun comment(x: Int, y: Int, text: String) {
    val a = activity ?: return
    val found = Inspector.element(a, x, y)
    val place = Places.record(a, found, framed = false)
    Env.scope.launch {
      val image = Inspector.crop(a, found.frame)
      send(Outbox.comment(text, found, Inspector.screen(a), image, place = place))
    }
  }

  private suspend fun send(data: ByteArray) {
    when (val r = Outbox.post(data)) {
      is Outbox.Result.Sent -> {
        Outbox.remember(data, r.id, r.project)
        flash("Sent to grndwrk")
        Outbox.flush()
      }
      Outbox.Result.Relayed -> {
        Outbox.remember(data, "", null, relayed = true)
        flash("Sent through the relay. It reaches grndwrk when one on your team runs")
        Outbox.flush()
      }
      is Outbox.Result.Rejected -> flash("grndwrk did not take it (${r.status})")
      Outbox.Result.Unreachable -> {
        Outbox.save(data)
        flash("Saved on the phone. It goes to grndwrk once connected (${Outbox.count} waiting)")
      }
      Outbox.Result.NeedsCode -> {
        Outbox.save(data)
        flash("Saved on the phone. It goes once you enter the pairing code (${Outbox.count} waiting)")
      }
    }
    updateBadge()
  }

  // Badge and messages

  /**
   * "grndwrk · 2" while comments wait to be sent, "Offline · 2" while grndwrk
   * cannot be reached, and the dot: green when connected, orange when not.
   */
  fun updateBadge() {
    if (!attached || buttonRoot == null) return
    val a = activity ?: return
    // Offline, the button says so in words, so nobody wonders where comments went.
    // Through the relay it is not offline: comments still go, only another way.
    val relay = Connection.viaRelay || Connection.viaStore
    val offline = Connection.state is Connection.State.Offline && !relay
    val name = if (offline) "Offline" else "grndwrk"
    val count = Outbox.count
    main.text = if (count > 0) "$name · $count" else name
    val icon = Icon(if (offline) Glyph.OFFLINE else if (relay) Glyph.GLOBE else Glyph.BUBBLE, if (picking) 0xFFFFFFFF.toInt() else Colors.light, a.dp(18))
    icon.setBounds(0, 0, a.dp(18), a.dp(18))
    main.setCompoundDrawables(icon, null, null, null)
    main.setTextColor(if (picking) 0xFFFFFFFF.toInt() else Colors.light)
    ((main.parent as? View)?.background as? android.graphics.drawable.GradientDrawable)?.setColor(if (picking) Colors.blue else Colors.dark)
    (dot.background as? android.graphics.drawable.GradientDrawable)?.setColor(
      when (Connection.state) {
        is Connection.State.Connected -> Colors.green
        is Connection.State.NeedsCode -> Colors.yellow
        is Connection.State.Offline -> if (relay) Colors.link else Colors.orange
        Connection.State.Unknown -> Colors.gray
      },
    )
    recDot.visibility = if (Meetings.running) View.VISIBLE else View.GONE
    main.contentDescription = (if (Meetings.running) "Recording a meeting. " else "") + "${main.text}. ${status()}"
    // The test part: how many fixes are ready to test.
    val fixes = Tests.count
    testPart.text = "$fixes"
    testPart.contentDescription = if (fixes == 1) "1 fix to test" else "$fixes fixes to test"
    val showTest = fixes > 0 && testing == null && !picking && stashed == null
    testPart.visibility = if (showTest) View.VISIBLE else View.GONE
    divider.visibility = testPart.visibility
  }

  fun flash(text: String) {
    val a = activity ?: return
    if (!attached) return
    remove(toast)
    val t = a.label(text, 13f, Colors.light, bold = true).apply {
      background = rounded(Colors.dark, a.dp(8).toFloat())
      setPadding(a.dp(12), a.dp(6), a.dp(12), a.dp(6))
      maxWidth = size().first - a.dp(32)
      gravity = Gravity.CENTER
    }
    val p = params(a, WindowManager.LayoutParams.TYPE_APPLICATION_SUB_PANEL, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
      floating or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)
    p.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
    t.measure(View.MeasureSpec.makeMeasureSpec(size().first - a.dp(32), View.MeasureSpec.AT_MOST), View.MeasureSpec.UNSPECIFIED)
    p.y = toastY(t)
    toast = t
    toastText = text
    add(t, p)
    t.announceForAccessibility(text)
    Env.main.postDelayed({
      if (toastText == text) {
        remove(toast)
        toast = null
        toastText = null
      }
    }, 2800)
  }

  private fun toastY(t: View): Int {
    val a = activity ?: return 0
    val h = if (t.height > 0) t.height else t.measuredHeight
    val (_, wh) = size()
    return keyboardTop?.let { it - h - a.dp(12) } ?: (wh - safe().bottom - h - a.dp(80))
  }

  // Testing, one step at a time

  /**
   * Test one thing: the card goes through the steps one at a time ("Step 2 of 4"), going to
   * the screen a step names and outlining its element, with Works, No and Skip, dots to go
   * back, and End. The run is kept on the phone, so Test again carries on where it was.
   */
  fun startTesting(item: Tests.Item) {
    PlaceMode.stop()
    val run = Tests.run(item)
    testing = item
    testRun = run
    cardOpen = true
    ending = run.step >= item.steps.size && item.steps.isNotEmpty()
    run.step = run.step.coerceIn(0, maxOf(0, item.steps.size - 1))
    updateBadge()
    if (ending) buildCard() else goToStep(run.step)
  }

  /** The same, for one of this phone's own comments from the list. */
  fun startTesting(item: Outbox.Item) {
    val found = Tests.all.firstOrNull { it.id == item.node } ?: return flash("Nothing to test there right now.")
    startTesting(found)
  }

  private fun stopTesting() {
    testing = null
    testRun = null
    ending = false
    placeNote = null
    clearMark()
    remove(card)
    card = null
    updateBadge()
  }

  /** Go to a step: its screen first when it names one, then its element, outlined. */
  /** On a new screen while a step is in view: look for its element there, without opening anything again. */
  private fun goToStepAgain(i: Int) = goToStep(i, navigate = false)

  private fun goToStep(i: Int, navigate: Boolean = true) {
    val item = testing ?: return
    val run = testRun ?: return
    run.step = i
    ending = false
    Tests.save(run)
    clearMark()
    placeNote = null
    val place = item.places.getOrNull(i)
    when (place?.kind) {
      "web" -> placeNote = "This step happens in the browser"
      "terminal", "map" -> placeNote = "This step happens on the Mac"
    }
    buildCard()
    if (place?.kind == "web" || place?.kind == "terminal" || place?.kind == "map") return
    // The screen: the step's own, or for step 1 without a place, the screen the test is about.
    val screens = when {
      place?.kind == "screen" && place.screen != null -> listOf(place.screen)
      i == 0 && place == null -> item.screens
      else -> emptyList()
    }
    val moved = if (navigate) goToScreen(screens) else null
    if (moved == false) placeNote = "Go to ${screens.first()} in the app."
    val wanted = place?.text ?: place?.id?.let { "#$it" }
    if (place == null || (place.text == null && place.id == null)) {
      if (moved == false) buildCard()
      return
    }
    // Find the element while the screen draws: three seconds at most.
    val token = Any()
    seeking = token
    val started = System.currentTimeMillis()
    fun look() {
      if (seeking !== token || testing !== item || testRun?.step != i) return
      val a = activity
      val found = if (a != null && attached) Inspector.find(a, place.text, place.id) else null
      if (found != null) {
        showMark(found)
        if (placeNote != null && moved != false) { placeNote = null; buildCard() }
        return
      }
      if (System.currentTimeMillis() - started < 3000) {
        Env.main.postDelayed({ look() }, 250)
        return
      }
      placeNote = "Could not find \"${wanted ?: ""}\" on this screen"
      buildCard()
    }
    Env.main.postDelayed({ look() }, if (moved == true) 600 else 50)
  }

  /** True when the app was asked to open one of the screens, null when it shows one already or none is named, false when it cannot. */
  private fun goToScreen(names: List<String>): Boolean? {
    if (names.isEmpty()) return null
    val a = activity ?: return false
    val here = Inspector.screen(a)
    val now = listOfNotNull(here.name, here.component).map { it.lowercase() }
    if (names.any { it.lowercase() in now }) return null
    val open = GrndwrkFeedback.openScreen ?: return false
    for (name in names) {
      val ok = try { open(name) } catch (_: Exception) { false }
      if (ok) return true
    }
    return false
  }

  private fun showMark(found: Inspector.Found) {
    val a = activity ?: return
    if (!attached) return
    val l = mark ?: PickLayer(a, object : PickLayer.Events {
      override fun tapped(x: Float, y: Float) {}
      override fun framed(box: RectF, done: Boolean) {}
      override fun step(by: Int) {}
      override fun close() {}
      override fun comment() {}
    }).also { l ->
      l.marking = true
      val p = params(a, WindowManager.LayoutParams.TYPE_APPLICATION_PANEL, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN)
      mark = l
      markParams = p
      add(l, p)
      // The card above it: panels added later sit on top.
      card?.let { c -> cardParams?.let { cp -> remove(c); add(c, cp) } }
    }
    l.post {
      val at = IntArray(2).also { l.getLocationOnScreen(it) }
      val d = IntArray(2).also { a.window.decorView.getLocationOnScreen(it) }
      val f = found.frame
      l.show(RectF((f.left - at[0] + d[0]).toFloat(), (f.top - at[1] + d[1]).toFloat(), (f.right - at[0] + d[0]).toFloat(), (f.bottom - at[1] + d[1]).toFloat()), "", false, false)
      l.announceForAccessibility("Outlined: ${found.describe()}")
    }
    // The card moves to the half of the screen away from the element.
    // Once the card is laid out: on a screen just opened it may not be yet.
    card?.post {
      val c = card ?: return@post
      val (_, h) = size()
      // Low on the screen, but above the grndwrk button, which would cover End and Approve.
      val buttonTop = buttonParams?.takeIf { stashed == null }?.let { it.y + a.dp(8) } ?: floorY()
      val room = min(floorY(), buttonTop) - safe().top - c.height - a.dp(8)
      cardOffset = if (found.frame.centerY() < h / 2) room else a.dp(8)
      placeCard()
    }
  }

  private fun clearMark() {
    seeking = null
    remove(mark)
    mark = null
    markParams = null
  }

  /** Works, No or Skip on the step in view. No asks what is wrong, with a picture of the screen as it is now. */
  private fun markStep(value: Tests.Mark) {
    val item = testing ?: return
    val run = testRun ?: return
    val i = run.step
    if (value != Tests.Mark.NO) {
      run.marks[i] = value
      run.notes.remove(i)
      run.pictures.remove(i)?.let { File(it).delete() }
      return next(item, run)
    }
    val a = activity ?: return
    Env.scope.launch {
      // The picture first: the card, the outline and the sheet are windows of their own, never in it.
      val decor = a.window?.decorView
      val shot = if (decor == null) null else Inspector.capture(a, Rect(0, 0, decor.width, decor.height))
      val sheet = NoteSheet(a, i, run.notes[i] ?: "", shot)
      sheet.onDone = { text, withPicture ->
        run.marks[i] = Tests.Mark.NO
        if (text.isEmpty()) run.notes.remove(i) else run.notes[i] = text
        run.pictures.remove(i)?.let { File(it).delete() }
        if (withPicture && shot != null) {
          val f = Tests.pictureFile(run, i)
          try {
            f.outputStream().use { jpeg(shot).let { bytes -> it.write(bytes) } }
            run.pictures[i] = f.path
          } catch (e: Exception) {
            gwLog.error("The picture of step ${i + 1} could not be kept: ${e.message}")
          }
        }
        next(item, run)
      }
      sheet.show()
    }
  }

  /** A picture of the screen as a JPEG for grndwrk: at most 1600 pixels high, about 1.5 MB at the very most. */
  private fun jpeg(bitmap: android.graphics.Bitmap): ByteArray {
    val scale = minOf(1f, 1600f / bitmap.height)
    val b = if (scale < 1f) android.graphics.Bitmap.createScaledBitmap(bitmap, maxOf(1, (bitmap.width * scale).toInt()), maxOf(1, (bitmap.height * scale).toInt()), true) else bitmap
    var quality = 75
    while (true) {
      val out = java.io.ByteArrayOutputStream().use {
        b.compress(android.graphics.Bitmap.CompressFormat.JPEG, quality, it)
        it.toByteArray()
      }
      if (out.size <= 1_500_000 || quality <= 30) return out
      quality -= 15
    }
  }

  /** The next step not marked yet, or the end once every step is. */
  private fun next(item: Tests.Item, run: Tests.Run) {
    val after = (run.step + 1 until item.steps.size).firstOrNull { it !in run.marks }
      ?: (0 until item.steps.size).firstOrNull { it !in run.marks }
    if (after == null) {
      run.step = item.steps.size
      Tests.save(run)
      ending = true
      clearMark()
      placeNote = null
      return buildCard()
    }
    goToStep(after)
  }

  private fun buildCard() {
    val item = testing ?: return
    val run = testRun ?: return
    val a = activity ?: return
    if (!attached) return
    val stack = LinearLayout(a).apply { orientation = LinearLayout.VERTICAL }
    fun add(v: View, gap: Int = 8) = stack.addView(v, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { if (stack.childCount > 0) topMargin = a.dp(gap) })
    fun small(glyph: Glyph, label: String, run: () -> Unit) = a.pill(null, glyph, 0, Colors.light, label, onClick = run)
    val total = item.steps.size

    val title = a.label("Testing: ${item.title}", 15f, Colors.light, bold = true, lines = 2)
    val fold = small(if (cardOpen) Glyph.UP else Glyph.DOWN, if (cardOpen) "Show less" else "Show the steps") {
      cardOpen = !cardOpen
      buildCard()
    }
    val close = small(Glyph.CLOSE, "Stop testing") { stopTesting() }
    // Only this phone's own comments can be opened on the Mac by their key; not through a store.
    val mac = if (item.own && !Connection.throughStore) small(Glyph.MAC, "Show on my Mac") {
      Env.scope.launch {
        val ok = Outbox.showOnMac(item.id)
        flash(if (ok) "Open on your Mac" else "grndwrk is not reachable. Try again when connected.")
      }
    } else null
    add(horizontal(a, 0, *listOfNotNull(title.fill(), mac, fold, close).toTypedArray()))

    if (ending) {
      add(a.label(Tests.summary(run, total), 11f, Colors.alpha(Colors.light, 0.55f), bold = true))
      if (cardOpen) item.steps.forEachIndexed { i, s -> add(endRow(a, i, s, run.marks[i]), 6) }
      add(dots(a, item, run), 12)
      val failing = !Tests.works(run)
      val send = if (failing) a.pill("Send", Glyph.SEND, Colors.red, 0xFFFFFFFF.toInt(), "Send: what is still wrong") { sendRun(item, run) }
      else a.pill("Approve", Glyph.CHECK, Colors.green, 0xFFFFFFFF.toInt()) { sendRun(item, run) }
      // Nothing tried: nothing to approve or send yet.
      if (failing || run.marks.values.any { it == Tests.Mark.WORKS }) add(horizontal(a, a.dp(8), spacer(a), send), 12)
    } else {
      val i = run.step
      add(a.label("Step ${i + 1} of $total", 11f, Colors.alpha(Colors.light, 0.55f), bold = true))
      if (cardOpen && i == 0 && !item.fix.isNullOrEmpty() && run.marks.isEmpty()) {
        add(a.label("What changed", 11f, Colors.alpha(Colors.light, 0.55f), bold = true))
        add(a.label(item.fix, 13f, Colors.alpha(Colors.light, 0.85f), lines = 4), 2)
      }
      add(a.label(item.steps.getOrNull(i) ?: "", 16f, Colors.light), 6)
      // How far the agent checked this step itself, as on the checklist before: the icon and its note.
      item.checks.getOrNull(i)?.let { c ->
        add(horizontal(a, a.dp(6), ImageView(a).apply {
          setImageDrawable(Icon(c.glyph, c.color, a.dp(15)))
          importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, a.label(c.words, 12f, c.color, lines = 3).fill()), 4)
      }
      placeNote?.let { add(a.label(it, 13f, Colors.yellow, bold = true), 6) }
      if (run.marks[i] == Tests.Mark.NO) {
        add(a.label(if (run.pictures.containsKey(i)) "Marked No. With a picture of the screen." else "Marked No.", 12f, Colors.red, bold = true), 4)
      }
      run.notes[i]?.let { add(a.label("Your note: $it", 12f, Colors.alpha(Colors.light, 0.7f), lines = 3), 4) }
      val mark = run.marks[i]
      fun choice(words: String, value: Tests.Mark, color: Int): TextView {
        val on = mark == value
        return a.pill(words, null, if (on) color else 0x26FFFFFF, if (on) 0xFFFFFFFF.toInt() else Colors.light, "Step ${i + 1}: $words", sp = 14f) { markStep(value) }.apply {
          setPadding(a.dp(14), a.dp(8), a.dp(14), a.dp(8))
        }
      }
      add(horizontal(a, a.dp(8), choice("Works", Tests.Mark.WORKS, Colors.green), choice("No", Tests.Mark.NO, Colors.red), choice("Skip", Tests.Mark.SKIP, Colors.gray)), 12)
      add(dots(a, item, run), 10)
    }

    val (w, h) = size()
    val scroll = MaxHeightScroll(a, (h * 0.6).toInt() - a.dp(40))
    scroll.addView(stack)
    val frame = card ?: DragFrame(a, vertical = true).also { f ->
      f.background = rounded(Colors.dark, a.dp(20).toFloat())
      f.elevation = a.dp(8).toFloat()
      f.contentDescription = "Testing. Drag to move it up or down"
      f.onDrag = { _, dy ->
        cardOffset += dy.toInt()
        placeCard(clampOnly = true)
      }
    }
    frame.removeAllViews()
    val grabber = View(a).apply { background = rounded(0x4DFFFFFF, a.dp(2.5f).toFloat()) }
    frame.addView(grabber, FrameLayout.LayoutParams(a.dp(36), a.dp(5), Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply { topMargin = a.dp(6) })
    frame.addView(scroll, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
      setMargins(a.dp(16), a.dp(16), a.dp(10), a.dp(12))
    })
    if (card == null) {
      val p = params(a, WindowManager.LayoutParams.TYPE_APPLICATION_SUB_PANEL, w - 2 * a.dp(12), ViewGroup.LayoutParams.WRAP_CONTENT, floating)
      p.x = a.dp(12)
      if (cardOffset < 0) cardOffset = a.dp(8)
      p.y = safe().top + cardOffset
      card = frame
      cardParams = p
      add(frame, p)
    }
    frame.post { placeCard() }
  }

  /** A dot per step, in its mark's color, to go back to it; then End. */
  private fun dots(a: Activity, item: Tests.Item, run: Tests.Run): View {
    val row = LinearLayout(a).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
    item.steps.indices.forEach { i ->
      val color = when (run.marks[i]) { Tests.Mark.WORKS -> Colors.green; Tests.Mark.NO -> Colors.red; Tests.Mark.SKIP -> Colors.gray; null -> 0x40FFFFFF }
      val here = !ending && run.step == i
      val dot = FrameLayout(a).apply {
        val size = if (here) a.dp(14) else a.dp(10)
        addView(View(a).apply { background = circle(color).apply { if (here) setStroke(a.dp(2), Colors.light) } }, FrameLayout.LayoutParams(size, size, Gravity.CENTER))
        contentDescription = "Step ${i + 1}" + when (run.marks[i]) { Tests.Mark.WORKS -> ", works"; Tests.Mark.NO -> ", does not work"; Tests.Mark.SKIP -> ", skipped"; null -> "" }
        isClickable = true
        isFocusable = true
        setOnClickListener { goToStep(i) }
      }
      row.addView(dot, LinearLayout.LayoutParams(a.dp(28), a.dp(40)))
    }
    row.addView(spacer(a))
    if (!ending) row.addView(a.pill("End", null, 0x26FFFFFF, Colors.light, "End: see what to send", sp = 13f) {
      ending = true
      run.step = item.steps.size
      Tests.save(run)
      clearMark()
      placeNote = null
      buildCard()
    }.apply { setPadding(a.dp(14), a.dp(6), a.dp(14), a.dp(6)) })
    return row
  }

  private fun endRow(a: Activity, i: Int, step: String, mark: Tests.Mark?): View {
    val (sign, color) = when (mark) {
      Tests.Mark.WORKS -> "✓" to Colors.green
      Tests.Mark.NO -> "✕" to Colors.red
      Tests.Mark.SKIP -> "–" to Colors.gray
      null -> "${i + 1}" to Colors.alpha(Colors.light, 0.7f)
    }
    val badge = a.label(sign, 12f, color, bold = true).apply {
      gravity = Gravity.CENTER
      background = circle(Colors.alpha(color, 0.18f))
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    val words = a.label(step, 13f, Colors.light, lines = 2)
    val row = LinearLayout(a).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.TOP }
    row.addView(badge, LinearLayout.LayoutParams(a.dp(22), a.dp(22)))
    row.addView(words, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = a.dp(8) })
    row.isClickable = true
    row.setOnClickListener { goToStep(i) }
    return row
  }

  private fun placeCard(clampOnly: Boolean = false) {
    val a = activity ?: return
    val c = card ?: return
    val p = cardParams ?: return
    val room = floorY() - safe().top - c.height - a.dp(8)
    cardOffset = max(a.dp(8), min(cardOffset, room))
    p.y = safe().top + cardOffset
    update(c, p)
    if (clampOnly) return
  }

  private fun sendRun(item: Tests.Item, run: Tests.Run) {
    Env.scope.launch {
      when (Tests.send(item, run)) {
        Tests.Sent.FIXED -> {
          stopTesting()
          flash("Approved. It is done in grndwrk.")
        }
        Tests.Sent.BACK -> {
          stopTesting()
          flash("Sent back to grndwrk with your notes.")
        }
        Tests.Sent.OTHER_ROUND -> {
          stopTesting()
          flash("Changed since; try again")
        }
        Tests.Sent.UNREACHABLE -> flash("grndwrk is not reachable. Try again when connected.")
      }
    }
  }
}

/**
 * A frame that can be dragged: a move past the touch slop is a drag, which
 * cancels the tap or long press of what is inside. `vertical` drags only up
 * and down.
 */
@SuppressLint("ViewConstructor")
internal class DragFrame(context: Context, private val vertical: Boolean) : FrameLayout(context) {
  var onDrag: (Float, Float) -> Unit = { _, _ -> }
  var onDragEnd: (Float, Float) -> Unit = { _, _ -> }
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private var downX = 0f
  private var downY = 0f
  private var lastX = 0f
  private var lastY = 0f
  private var dragging = false
  private var velocity: VelocityTracker? = null

  override fun onInterceptTouchEvent(e: MotionEvent): Boolean {
    when (e.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = e.rawX
        downY = e.rawY
        lastX = e.rawX
        lastY = e.rawY
        dragging = false
        velocity?.recycle()
        velocity = VelocityTracker.obtain().also { it.addMovement(e) }
      }
      MotionEvent.ACTION_MOVE -> {
        velocity?.addMovement(e)
        val dx = e.rawX - downX
        val dy = e.rawY - downY
        if (if (vertical) abs(dy) > slop else abs(dx) > slop || abs(dy) > slop) {
          dragging = true
          return true
        }
      }
    }
    return false
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(e: MotionEvent): Boolean {
    velocity?.addMovement(e)
    when (e.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = e.rawX
        downY = e.rawY
        lastX = e.rawX
        lastY = e.rawY
        dragging = false
        if (velocity == null) velocity = VelocityTracker.obtain().also { it.addMovement(e) }
        return true
      }
      MotionEvent.ACTION_MOVE -> {
        if (!dragging && (abs(e.rawX - downX) > slop || abs(e.rawY - downY) > slop)) dragging = true
        if (dragging) {
          onDrag(if (vertical) 0f else e.rawX - lastX, e.rawY - lastY)
          lastX = e.rawX
          lastY = e.rawY
        }
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        if (dragging) {
          velocity?.computeCurrentVelocity(1000)
          onDragEnd(velocity?.xVelocity ?: 0f, velocity?.yVelocity ?: 0f)
        } else if (e.actionMasked == MotionEvent.ACTION_UP && isClickable) {
          performClick()
        }
        dragging = false
        velocity?.recycle()
        velocity = null
      }
    }
    return true
  }

  override fun performClick(): Boolean = super.performClick()
}
