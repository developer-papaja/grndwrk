package grndwrk.feedback

import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Window
import kotlin.math.abs

/**
 * The activity window's own callback, passed everything as before; a tap (down and up
 * without moving) is told first, with where it was in the window, so what it was on is read
 * before the app acts on it (opens another screen, say). Back and Esc go first to Comments
 * here while it is on (PlaceMode.back), which ends it.
 */
internal class TapWatcher(val inner: Window.Callback, private val slop: Int, private val tap: (Int, Int) -> Unit) : Window.Callback by inner {
  private var downX = 0f
  private var downY = 0f

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
      }
      MotionEvent.ACTION_UP -> if (abs(event.x - downX) < slop && abs(event.y - downY) < slop) {
        val x = event.x.toInt()
        val y = event.y.toInt()
        try { tap(x, y) } catch (e: Exception) { gwLog.error("A tap could not be read: ${e.message}") }
      }
    }
    return inner.dispatchTouchEvent(event)
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    // From Android 13 Back comes through PlaceMode's OnBackInvokedCallback instead; Esc always comes here.
    val back = event.keyCode == KeyEvent.KEYCODE_BACK && android.os.Build.VERSION.SDK_INT < 33
    if ((back || event.keyCode == KeyEvent.KEYCODE_ESCAPE) && PlaceMode.on) {
      if (event.action == KeyEvent.ACTION_UP) PlaceMode.back()
      return true
    }
    return inner.dispatchKeyEvent(event)
  }
}
