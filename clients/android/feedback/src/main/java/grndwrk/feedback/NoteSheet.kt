package grndwrk.feedback

import android.Manifest
import android.app.Activity
import android.app.Dialog
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import java.util.Locale

/**
 * A step marked No while testing: what is wrong, typed or spoken as in the comment
 * sheet, and Add a picture of the screen, on by default, with the picture taken
 * the moment No was tapped (text fields drawn empty, as in comment pictures).
 */
internal class NoteSheet(
  private val activity: Activity,
  private val step: Int,
  private val start: String,
  private val picture: Bitmap?,
) {
  /** The note, and whether to keep the picture. */
  var onDone: (String, Boolean) -> Unit = { _, _ -> }

  private val palette = Palette(activity)
  private val dialog = Dialog(activity)
  private val field = EditText(activity)
  private val note = activity.label("", 13f, palette.secondary)
  private val dictation = Dictation(activity)
  private lateinit var mic: TextView
  private var spokenAfter = ""

  fun show() {
    val a = activity
    val pad = a.dp(16)
    val cancel = a.pill("Cancel", null, Color.TRANSPARENT, Colors.link, sp = 16f) { close() }
    cancel.setTypeface(null, android.graphics.Typeface.NORMAL)
    val done = a.pill("Done", null, Color.TRANSPARENT, Colors.link, sp = 16f) { done() }
    val title = a.label("Step ${step + 1} does not work", 17f, palette.text, bold = true).apply { gravity = Gravity.CENTER }
    val bar = horizontal(a, 0, cancel, title.fill(), done)

    field.apply {
      hint = "What is wrong?"
      setText(start)
      setSelection(text.length)
      textSize = 16f
      setTextColor(palette.text)
      setHintTextColor(palette.secondary)
      background = rounded(palette.field, a.dp(10).toFloat())
      setPadding(a.dp(12), a.dp(10), a.dp(12), a.dp(10))
      minHeight = a.dp(88)
      gravity = Gravity.TOP or Gravity.START
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
      contentDescription = "What is wrong"
    }
    mic = a.pill("Speak", Glyph.MIC, Colors.alpha(Colors.link, 0.15f), Colors.link) { toggleSpeaking() }

    val keep = CheckBox(a).apply {
      text = "Add a picture of the screen"
      setTextColor(palette.text)
      textSize = 15f
      isChecked = picture != null
      isEnabled = picture != null
      minHeight = a.dp(48)
    }
    val thumb = ImageView(a).apply {
      scaleType = ImageView.ScaleType.FIT_CENTER
      background = rounded(palette.field, a.dp(6).toFloat())
      clipToOutline = true
      contentDescription = "The picture of the screen"
      if (picture != null) setImageBitmap(picture) else visibility = View.GONE
    }
    keep.setOnCheckedChangeListener { _, on -> thumb.alpha = if (on) 1f else 0.3f }
    val pictureRow = LinearLayout(a).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      addView(keep, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
      addView(thumb, LinearLayout.LayoutParams(a.dp(40), a.dp(72)))
    }
    // No picture could be taken (a secure screen, or one that would not read): say so.
    if (picture == null) keep.text = "No picture of this screen can be taken"
    note.visibility = View.GONE
    val stack = vertical(a, a.dp(12), bar, field, horizontal(a, 0, mic, spacer(a)), pictureRow, note)
    stack.setPadding(pad, a.dp(4), pad, pad)
    stack.background = rounded(palette.card, a.dp(20).toFloat())
    this.keep = keep

    dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
    dialog.setContentView(stack)
    dialog.window?.apply {
      setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
      setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
      setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE or WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
    }
    dialog.keepAboveKeyboard(a, a.dp(8), a.dp(8))
    Overlay.track(dialog) { dictation.stop() }
    dialog.show()
    field.requestFocus()
  }

  private var keep: CheckBox? = null

  private fun say(text: String?) {
    note.text = text ?: ""
    note.visibility = if (text == null) View.GONE else View.VISIBLE
  }

  /** The same as Speak in the comment sheet. */
  private fun toggleSpeaking() {
    if (dictation.running) {
      dictation.stop()
      setSpeaking(false)
      return say(null)
    }
    if (!Dictation.available(activity)) return say("Speech recognition is not available on this phone. The keyboard's own mic works meanwhile.")
    if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      val asked = Env.prefs.getBoolean("askedMicrophone", false)
      if (asked && !activity.shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) {
        return say("The microphone is off for this app. Turn it on in Settings > Apps > ${Env.appName} > Permissions.")
      }
      Env.prefs.edit().putBoolean("askedMicrophone", true).apply()
      activity.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 0x6777)
      return say("Allow the microphone, then tap Speak again.")
    }
    val before = field.text.toString().trim()
    spokenAfter = if (before.isEmpty()) "" else "$before "
    setSpeaking(true)
    say("Listening in ${Dictation.language.getDisplayName(Locale.getDefault())}. Tap Stop when done.")
    dictation.start(heard = { text ->
      field.setText(spokenAfter + text)
      field.setSelection(field.text.length)
    }, ended = { reason ->
      setSpeaking(false)
      say(reason)
    }, online = {
      say("Listening online in ${Dictation.language.getDisplayName(Locale.getDefault())}: offline speech is not on this phone, so what you say goes to its speech service. Tap Stop when done.")
    })
  }

  private fun setSpeaking(on: Boolean) {
    mic.text = if (on) "Stop" else "Speak"
    mic.contentDescription = mic.text
    val icon = Icon(if (on) Glyph.STOP else Glyph.MIC, if (on) Colors.red else Colors.link, activity.dp(18)).apply { setBounds(0, 0, activity.dp(18), activity.dp(18)) }
    mic.setCompoundDrawables(icon, null, null, null)
    mic.recolor(Colors.alpha(if (on) Colors.red else Colors.link, 0.15f), if (on) Colors.red else Colors.link)
  }

  private fun done() {
    dictation.stop()
    val text = field.text.toString().trim()
    val withPicture = keep?.isChecked == true && picture != null
    dialog.dismiss()
    onDone(text, withPicture)
  }

  private fun close() {
    dictation.stop()
    dialog.dismiss()
  }
}
