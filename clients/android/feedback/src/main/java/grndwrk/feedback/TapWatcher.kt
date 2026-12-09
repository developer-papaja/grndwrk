package grndwrk.feedback

import android.view.MotionEvent
import android.view.Window
import kotlin.math.abs

/**
 * The activity window's own callback, passed everything as before; a tap (down and up
 * without moving) is told first, with where it was in the window, so what it was on is read
 * before the app acts on it (opens another screen, say).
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
}
