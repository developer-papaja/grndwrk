package grndwrk.sample

import android.app.Activity
import android.os.Bundle
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView

/**
 * A Views screen: the clinic's patients. Screens.open leaves it out on purpose, so Comments here's
 * Go there shows what happens when the app cannot open a screen itself: "Open Patients yourself".
 */
class PatientsActivity : Activity() {
  override fun onResume() {
    super.onResume()
    Screens.current = this
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    title = "Patients"
    val pad = (16 * resources.displayMetrics.density).toInt()
    val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad, pad, pad) }
    for (pet in listOf("Luna, 3 years", "Bella, 5 years", "Max, 2 years", "Milo, 8 years", "Charlie, 1 year")) {
      root.addView(Button(this).apply { text = pet; isAllCaps = false })
    }
    root.addView(Button(this).apply { text = "Add a patient"; isAllCaps = false })
    // Clear of the action bar and the system bars, which an app targeting 35 or later draws under.
    setContentView(ScrollView(this).apply { fitsSystemWindows = true; addView(root) }, LinearLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
  }
}
