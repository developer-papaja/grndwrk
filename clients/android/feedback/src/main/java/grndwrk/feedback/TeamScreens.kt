package grndwrk.feedback

import org.json.JSONArray
import org.json.JSONObject

/**
 * The map's screens as the team's relay or store last sent them with the status
 * (`screens: [{ match: [names], screen: { title, purpose, personas } }]`, from
 * screensForPhone in src/shared/screen-context.ts): what the long-press menu says
 * of the screen in view when this phone is not near grndwrk. Kept on the phone
 * until the next status.
 */
internal object TeamScreens {
  private const val KEY = "teamScreens"

  /** Keep what came with a status. A status without `screens` (an older grndwrk) leaves the last ones. */
  fun keep(screens: JSONArray?) {
    if (screens == null) return
    // Only what is used, and capped: the store's or relay's words are a teammate's to write.
    val clean = JSONArray()
    for (o in screens.objects().take(500)) {
      val match = o.optJSONArray("match")?.strings()?.map { it.lowercase().take(120) }?.take(20) ?: continue
      val screen = o.optJSONObject("screen") ?: continue
      clean.put(JSONObject().put("match", JSONArray(match)).put("screen", screen))
    }
    val text = clean.toString()
    if (text.length > 400_000) return
    Env.prefs.edit().putString(KEY, text).apply()
  }

  private val saved: JSONArray
    get() = try { JSONArray(Env.prefs.getString(KEY, null) ?: "[]") } catch (_: Exception) { JSONArray() }

  fun find(name: String, component: String?): JSONObject? = find(saved, name, component)

  /**
   * The app's name for the screen and its component, lowercased, also each without a trailing
   * View, Screen, Controller, Page or ViewController: the names grndwrk lists in `match`.
   */
  fun names(name: String, component: String?): List<String> {
    val out = mutableListOf<String>()
    for (raw in listOfNotNull(name, component)) {
      val n = raw.trim().lowercase()
      if (n.isEmpty()) continue
      out += n
      for (suffix in listOf("viewcontroller", "controller", "screen", "view", "page")) {
        if (n.endsWith(suffix) && n.length > suffix.length) {
          out += n.removeSuffix(suffix).trim()
          break
        }
      }
    }
    return out.distinct()
  }

  /** The first entry whose `match` holds any of the names. */
  fun find(list: JSONArray, name: String, component: String?): JSONObject? {
    val wanted = names(name, component).toSet()
    if (wanted.isEmpty()) return null
    return list.objects().firstOrNull { o -> o.optJSONArray("match")?.strings()?.any { it.lowercase() in wanted } == true }?.optJSONObject("screen")
  }
}
