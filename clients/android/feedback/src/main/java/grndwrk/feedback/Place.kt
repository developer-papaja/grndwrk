package grndwrk.feedback

import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs
import kotlin.math.hypot

/**
 * Where on the screen a comment was made (n_ycyesy), and whether the screen still looks as it
 * did then. The pure part, without views, so the unit tests check it: the look's hashes, the five
 * ways a comment can be found again (`classify`), and the comments as grndwrk and the phone keep
 * them. The iOS package (Place.swift) does exactly the same; the server's src/shared/place.ts is
 * the reference for the hashes.
 */
internal object Place {
  // The look

  /** Every run of white space, as JavaScript's `\s` reads it (the web button hashes the same texts). */
  private val spaces = Regex("[\\s\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]+")
  private val digits = Regex("[0-9]+")

  /** One text or id as the look keeps it: lowercase, spaces joined, digits as `#`. */
  fun lookText(s: String): String = s.lowercase(Locale.ROOT).replace(spaces, " ").trim().replace(digits, "#")

  /** The first 8 hex characters of SHA-256 of `lookText(s)` in UTF-8. Never the words themselves. */
  fun hash(s: String): String {
    val d = MessageDigest.getInstance("SHA-256").digest(lookText(s).toByteArray(Charsets.UTF_8))
    return d.take(4).joinToString("") { "%02x".format(it.toInt() and 0xff) }
  }

  /** The screen's look: the texts and ids `Snapshots.look` uses, in reading order, as up to 40 distinct hashes. */
  fun look(texts: List<String>, ids: List<String>): List<String> =
    (texts + ids).filter { lookText(it).isNotEmpty() }.map { hash(it) }.distinct().take(40)

  /** How much two looks share: what both hold over what either holds. */
  fun jaccard(a: Collection<String>, b: Collection<String>): Double {
    val x = a.toSet()
    val y = b.toSet()
    if (x.isEmpty() && y.isEmpty()) return 1.0
    return (x intersect y).size.toDouble() / (x union y).size
  }

  /** The same screen as then: at least half of the look shared, or no look kept. */
  fun alike(then: List<String>, now: List<String>): Boolean = then.isEmpty() || jaccard(then, now) >= 0.5

  // Boxes, in the window's dp

  data class Box(val x: Double, val y: Double, val w: Double, val h: Double) {
    val right: Double get() = x + w
    val bottom: Double get() = y + h
    fun toJson(): JSONArray = JSONArray().put(r(x)).put(r(y)).put(r(w)).put(r(h))
    private fun r(v: Double) = Math.round(v * 10) / 10.0
  }

  /** A framed area, kept as fractions of its anchor's box, drawn again on where the anchor is now. */
  fun within(anchor: Box, area: Box): Box = Box(anchor.x + area.x * anchor.w, anchor.y + area.y * anchor.h, area.w * anchor.w, area.h * anchor.h)

  /** The fractions of `area` relative to `anchor`, as `place.area` keeps them. */
  fun fractions(anchor: Box, area: Box): Box =
    if (anchor.w <= 0 || anchor.h <= 0) Box(0.0, 0.0, 1.0, 1.0)
    else Box((area.x - anchor.x) / anchor.w, (area.y - anchor.y) / anchor.h, area.w / anchor.w, area.h / anchor.h)

  /** The `place` of a new comment, for its body: `{ box, view, area?, look }`. */
  fun record(box: Box, view: Pair<Double, Double>, area: Box?, look: List<String>, dialog: Boolean = false): JSONObject {
    val o = JSONObject().put("box", box.toJson()).put("view", JSONArray().put(Math.round(view.first)).put(Math.round(view.second)))
    area?.let { a -> o.put("area", JSONArray().put(f(a.x)).put(f(a.y)).put(f(a.w)).put(f(a.h))) }
    if (look.isNotEmpty()) o.put("look", JSONArray(look))
    if (dialog) o.put("dialog", true)
    return o
  }

  private fun f(v: Double) = Math.round(v * 1000) / 1000.0

  // Has it changed since?

  /** Each comment is one of these, the first that holds (the same rules on the web, iOS and Android). */
  enum class Result {
    MATCHES, MOVED, CHANGED, NOT_IN_VIEW, SCREEN_CHANGED,
    /** Not found, made before grndwrk kept the place: shown with its picture only. */
    NO_PLACE,
  }

  /** What the comment says of where it was made. */
  data class Then(
    val label: String,
    val role: String?,
    val id: String?,
    val box: Box?,
    val view: Pair<Double, Double>?,
    /** A framed area's fractions of its anchor's box. */
    val area: Box?,
    val look: List<String>,
    /** Made on an iPhone: roles differ, so found by its identifier or words only, and its role is never a change. */
    val otherPlatform: Boolean = false,
    /** Made inside a dialog or sheet: its look is the dialog's, not the screen's. */
    val dialog: Boolean = false,
  )

  /** One thing on the screen now: an element TalkBack reads, or a box with the words inside it. */
  data class Thing(val box: Box, val label: String?, val id: String?, val role: String)

  data class Now(
    val things: List<Thing>,
    val look: List<String>,
    val view: Pair<Double, Double>,
    /** A dialog or sheet is open over the screen now. */
    val dialogOpen: Boolean = false,
  )

  /** A framed area, or a box picked around several elements: found by its anchor, never "changed". */
  private val Then.isArea: Boolean get() = role == "area"

  /** `at`: where to draw it (an area drawn on its anchor). `labelNow`: its words now, when they changed. `inDialog`: made in a dialog that is not open now. */
  data class Verdict(val result: Result, val at: Box? = null, val labelNow: String? = null, val inDialog: Boolean = false) {
    /** Moved or changed: the pin's dashed ring. */
    val differs: Boolean get() = result == Result.MOVED || result == Result.CHANGED
  }

  /**
   * The same thing seen twice (an element and the box around it, within 3 dp on every side) counts once,
   * the element kept: Compose gives a button's test tag to both.
   */
  private fun once(list: List<Thing>): List<Thing> {
    val out = mutableListOf<Thing>()
    for (t in list.sortedBy { if (it.role == "area") 1 else 0 }) {
      if (out.none { o -> abs(o.box.x - t.box.x) < 3 && abs(o.box.y - t.box.y) < 3 && abs(o.box.right - t.box.right) < 3 && abs(o.box.bottom - t.box.bottom) < 3 }) out += t
    }
    return out
  }

  /** Within 24 dp of where it was. */
  private fun near(a: Box, b: Box) = hypot(a.x - b.x, a.y - b.y) <= 24.0

  private fun sameWords(a: String?, b: String?) = a != null && b != null && lookText(a) == lookText(b)

  /**
   * Find the comment's element on the screen in view, and say how it fares:
   *
   * 1. Found by its identifier (strong), or by its words alone: exactly one with the same words and role,
   *    or of several the one within 24 dp of where it was, when the screen still looks alike. Never a guess.
   * 2. Found by its identifier but its words or role differ: CHANGED.
   * 3. Found, but a quarter bigger or smaller, or (on a window about as wide as then) more than 24 dp away: MOVED.
   * 4. Found: MATCHES.
   * 5. Not found, the screen still alike (half the look shared, or none kept): NOT_IN_VIEW.
   * 6. Not found and the screen looks different: SCREEN_CHANGED.
   *
   * Made before grndwrk kept the place: found only by its identifier or one exact label, never MOVED or SCREEN_CHANGED.
   */
  fun classify(then: Then, now: Now): Verdict {
    // Made in a dialog that is closed now: its look was the dialog's, so the screen's says nothing.
    val closed = then.dialog && !now.dialogOpen
    // A dialog or sheet over the screen now, and the comment was made on the screen: covered, not changed.
    val covered = !then.dialog && now.dialogOpen
    val alike = closed || covered || now.look.isEmpty() || alike(then.look, now.look)
    var found: Thing? = null
    var strong = false
    if (!then.id.isNullOrEmpty()) {
      // By its identifier; of several, the one nearest where it was. Not here: not found, never guessed from its words.
      val same = once(now.things.filter { it.id == then.id })
      found = if (same.size <= 1) same.firstOrNull() else then.box?.let { b -> same.minByOrNull { hypot(it.box.x - b.x, it.box.y - b.y) } } ?: same[0]
      strong = found != null
    } else {
      // An area's anchor is the first element inside it: the first of its words, any role.
      val words = lookText(if (then.isArea) then.label.split(" · ").first() else then.label)
      if (words.isNotEmpty()) {
        val anyRole = then.isArea || then.otherPlatform || then.role.isNullOrEmpty()
        val same = once(now.things.filter { lookText(it.label ?: "") == words && (anyRole || it.role.equals(then.role, ignoreCase = true)) })
        found = when {
          same.size == 1 -> same[0]
          same.size > 1 && alike && then.box != null -> same.filter { near(it.box, then.box) }.singleOrNull()
          else -> null
        }
      }
    }
    if (found == null) {
      if (then.box == null) return Verdict(Result.NO_PLACE)
      return Verdict(if (alike) Result.NOT_IN_VIEW else Result.SCREEN_CHANGED, inDialog = closed)
    }
    val at = if (then.isArea) then.area?.let { within(found.box, it) } ?: found.box else found.box
    if (strong && !then.isArea) {
      val words = then.label.isNotEmpty() && lookText(found.label ?: "") != lookText(then.label)
      val role = !then.otherPlatform && !then.role.isNullOrEmpty() && !found.role.equals(then.role, ignoreCase = true)
      if (words || role) return Verdict(Result.CHANGED, at, labelNow = found.label ?: "")
    }
    val b = then.box
    if (b != null) {
      val n = found.box
      val resized = abs(n.w - b.w) > b.w * 0.25 || abs(n.h - b.h) > b.h * 0.25
      val view = then.view
      val moved = view != null && abs(now.view.first - view.first) <= view.first * 0.1 && hypot(n.x - b.x, n.y - b.y) > 24.0
      if (resized || moved) return Verdict(Result.MOVED, at)
    }
    return Verdict(Result.MATCHES, at)
  }

  // Which screen

  /** A screen's name, lowercased, also without a trailing ViewController, Controller, View, Screen or Page (as iOS's `variants`). */
  fun variants(name: String): List<String> {
    val low = name.trim().lowercase(Locale.ROOT)
    if (low.isEmpty()) return emptyList()
    val out = mutableListOf(low)
    for (suffix in listOf("viewcontroller", "controller", "view", "screen", "page")) if (low.endsWith(suffix) && low.length > suffix.length) out += low.dropLast(suffix.length).trim()
    return out
  }

  /** Whether a comment made on a screen by these names is on the screen in view, by its name or class, each also without a trailing View and the like. */
  fun sameScreen(names: List<String>, shown: List<String>): Boolean {
    val now = shown.flatMap { variants(it) }.toSet()
    return names.flatMap { variants(it) }.any { it in now }
  }

  // The comments

  /** A comment that may show in place: from grndwrk near the Mac, or this phone's own, or both merged. */
  data class Comment(
    /** The card's id, or `key-<key>` for one of this phone's own that has none yet. */
    val id: String,
    val title: String,
    val text: String,
    /** incoming, proposed, ready or fixed. */
    val state: String,
    val written: String?,
    val fixed: String?,
    val label: String,
    val elementId: String?,
    val role: String?,
    val box: Box?,
    val view: Pair<Double, Double>?,
    val area: Box?,
    val look: List<String>,
    /** Made inside a dialog or sheet. */
    val dialog: Boolean,
    val fix: String?,
    val picture: Boolean,
    val suspicious: Boolean,
    /** The screen it was made on, by every name the app may know it by: its own first. */
    val screens: List<String>,
    /** ios or android. */
    val platform: String?,
    /** One of this phone's own comments. */
    val own: Boolean,
  ) {
    val node: String? get() = id.takeIf { Outbox.isNodeId(it) }
    val then: Then get() = Then(label, role, elementId, box, view, area, look, otherPlatform = platform == "ios", dialog = dialog)
    val hasPlace: Boolean get() = box != null
  }

  private fun nums(a: JSONArray?, n: Int): List<Double>? {
    if (a == null || a.length() != n) return null
    val out = (0 until n).map { a.optDouble(it, Double.NaN) }
    return if (out.any { it.isNaN() || it.isInfinite() }) null else out
  }

  /** The look as kept: a list, or one space-separated string on a card. Hex hashes only. */
  private fun hashes(v: Any?): List<String> {
    val all = when (v) {
      is JSONArray -> v.strings()
      is String -> v.split(' ')
      else -> emptyList()
    }
    return all.filter { Regex("^[0-9a-f]{8}$").matches(it) }.distinct().take(40)
  }

  private data class Where(val box: Box?, val view: Pair<Double, Double>?, val area: Box?, val look: List<String>, val dialog: Boolean = false)

  private fun where(p: JSONObject?): Where {
    if (p == null) return Where(null, null, null, emptyList())
    val box = nums(p.optJSONArray("box"), 4)?.let { Box(it[0], it[1], it[2], it[3]) }?.takeIf { it.w >= 0 && it.h >= 0 }
    val view = nums(p.optJSONArray("view"), 2)?.let { it[0] to it[1] }?.takeIf { it.first > 0 && it.second > 0 }
    val area = nums(p.optJSONArray("area"), 4)?.let { Box(it[0], it[1], it[2], it[3]) }
    return Where(box, view, area, hashes(if (p.has("look")) p.get("look") else null), p.optBoolean("dialog"))
  }

  private val states = setOf("incoming", "proposed", "ready", "fixed")

  /** The answer of `api/feedback/places`: `{ comments: [{ id, title, text, state, written, label, elementId?, role?, place?, fix?, picture, screen, platform? }] }`. */
  fun parse(json: JSONObject): List<Comment> = (json.optJSONArray("comments")?.objects() ?: emptyList()).mapNotNull { o ->
    val id = o.str("id")?.takeIf { Outbox.isNodeId(it) } ?: return@mapNotNull null
    val w = where(o.optJSONObject("place"))
    Comment(
      id = id,
      title = (o.str("title") ?: "").take(200),
      text = (o.str("text") ?: o.str("title") ?: "").take(1500),
      state = o.str("state")?.takeIf { it in states } ?: "incoming",
      written = o.str("written")?.take(40),
      fixed = o.str("fixed")?.take(40),
      label = (o.str("label") ?: "").take(200),
      elementId = o.str("elementId")?.take(200)?.ifEmpty { null },
      role = o.str("role")?.take(40)?.ifEmpty { null },
      box = w.box, view = w.view, area = w.area, look = w.look, dialog = w.dialog,
      fix = o.str("fix")?.take(1500)?.ifEmpty { null },
      picture = o.optBoolean("picture"),
      suspicious = o.optBoolean("suspicious"),
      screens = (o.optJSONArray("screen")?.strings() ?: emptyList()).filter { it.isNotBlank() }.take(6).map { it.take(120) },
      platform = o.str("platform")?.takeIf { it == "ios" || it == "android" },
      own = false,
    )
  }

  /**
   * One of this phone's own comments, from what it keeps (the body it sent, and the status grndwrk gave since).
   * One still waiting to be sent has no card yet: `w-<key>`. One left at the relay without its card id yet is left out.
   */
  fun own(c: JSONObject, waiting: Boolean = false): Comment? {
    val node = c.str("node")?.takeIf { Outbox.isNodeId(it) }
    val key = c.str("key")?.takeIf { Regex("^[A-Za-z0-9-]{16,64}$").matches(it) }
    val id = node ?: (if (waiting) key?.let { "w-$it" } else null) ?: return null
    val e = c.optJSONObject("element")
    val w = where(c.optJSONObject("place"))
    val text = c.str("text") ?: ""
    return Comment(
      id = id,
      title = c.str("title") ?: text.lineSequence().firstOrNull() ?: "",
      text = text,
      state = c.str("state")?.takeIf { it in states } ?: "incoming",
      written = c.str("written"),
      fixed = null,
      label = e?.str("label") ?: "",
      elementId = e?.str("id")?.ifEmpty { null },
      role = e?.str("role")?.ifEmpty { null },
      box = w.box, view = w.view, area = w.area, look = w.look, dialog = w.dialog,
      fix = c.str("fix")?.ifEmpty { null },
      picture = true,
      suspicious = false,
      screens = listOfNotNull(c.str("screen"), e?.str("component")).filter { it.isNotBlank() }.distinct(),
      platform = "android",
      own = true,
    )
  }

  /** This phone's own and grndwrk's, the same id once: grndwrk's says how it stands now, the phone's fills in what grndwrk leaves out. */
  fun merge(own: List<Comment>, fetched: List<Comment>): List<Comment> {
    val mine = own.associateBy { it.id }
    val merged = fetched.map { f ->
      val o = mine[f.id] ?: return@map f
      f.copy(
        label = f.label.ifEmpty { o.label },
        role = f.role ?: o.role,
        elementId = f.elementId ?: o.elementId,
        box = f.box ?: o.box, view = f.view ?: o.view, area = f.area ?: o.area, look = f.look.ifEmpty { o.look }, dialog = f.dialog || o.dialog,
        screens = (f.screens + o.screens).distinct(),
        text = f.text.ifEmpty { o.text },
        own = true,
      )
    }
    val ids = fetched.map { it.id }.toSet()
    return merged + own.filter { it.id !in ids }
  }

  /** Whether the comment was made on the screen in view, by any of its names. */
  fun onScreen(c: Comment, names: List<String>): Boolean = sameScreen(c.screens, names)

  /** "3 Dec", from an ISO date or time, in English as every word here is. */
  fun day(iso: String?): String? {
    val s = iso?.take(10) ?: return null
    return try {
      val d = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.parse(s) ?: return null
      SimpleDateFormat("d MMM", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(d)
    } catch (_: Exception) {
      null
    }
  }
}

/**
 * The words of Comments here, kept apart from the views so the tests can check them: the iOS
 * package says exactly the same. "Page" on the web is "screen" on a phone. Never a dash.
 */
internal object PlaceWords {
  fun count(n: Int, one: String, many: String) = "$n ${if (n == 1) one else many}"

  // Entry points
  fun onThisScreen(n: Int) = "${count(n, "comment", "comments")} on this screen"
  const val SHOW_THEM_HERE = "Show them here"
  const val SHOW_WHERE = "Show where"
  fun overviewRow(n: Int) = "On this screen · $n"
  const val BY_SCREEN = "By screen"

  // The capsule
  fun capsule(here: Int, notFound: Int, other: Int): String =
    listOfNotNull("$here here", if (notFound > 0) "$notFound not found" else null, if (other > 0) "$other on other screens" else null).joinToString(" · ")
  fun capsuleSpoken(here: Int, notFound: Int): String =
    "${count(here, "comment", "comments")} here" + (if (notFound > 0) ", $notFound not found" else "") + "."
  const val LIST = "List"
  const val DONE = "Done"

  // The card
  fun position(i: Int, total: Int) = "${i + 1} of $total"
  fun on(role: String?, label: String): String {
    val words = label.trim().take(60)
    if (role == "area") return if (words.isEmpty()) "Your area" else "Your area “$words”"
    val what = role?.lowercase(Locale.ROOT)?.ifEmpty { null } ?: "element"
    return if (words.isEmpty()) "On the $what" else "On the $what “$words”"
  }
  const val AS_IT_LOOKED = "As it looked then"
  fun asItLookedOn(day: String?) = if (day == null) AS_IT_LOOKED else "As it looked on $day"
  const val PROPOSES = "What your agent proposes"
  const val CHANGED_FIX = "What changed"
  const val TEST = "Test"
  const val SHOW_ON_MAC = "Show on my Mac"
  const val SUSPICIOUS = "Suspicious"

  fun status(state: String): String = when (state) {
    "proposed" -> "Fix proposed"
    "ready" -> "Ready to test"
    "fixed" -> "Fixed"
    else -> "Incoming"
  }

  private fun spokenStatus(state: String): String = when (state) {
    "proposed" -> "fix proposed"
    "ready" -> "fix ready to test"
    "fixed" -> "fixed"
    else -> "incoming"
  }

  // Results
  const val MOVED = "Moved or resized since the comment."
  fun changed(then: String, now: String?, ready: Boolean): String {
    val said = if (then.isNotBlank() && now != null) "Changed since the comment. It said “${then.trim()}”, now “${now.trim()}”." else "Changed since the comment."
    return if (ready) "$said That may be the fix." else said
  }
  const val NOT_HERE = "Not on this screen now. It may be further down, in a dialog or a tab, or gone."
  const val LOOKS_DIFFERENT = "This screen looks different from when these were made."
  const val BEFORE_PLACE = "Made before grndwrk kept the place. Here is the picture."
  const val IN_DIALOG = "It was in a dialog. Open it to see it."
  /** Only for a comment made on the other platform: an iPhone, here. */
  fun madeOn(platform: String?): String? = when (platform) {
    "ios" -> "Made on an iPhone."
    else -> null
  }

  /** The line under a comment in the card or the list, for how it fares on the screen now. Null when there is nothing to say. */
  fun result(v: Place.Verdict, label: String, state: String): String? = when (v.result) {
    Place.Result.MATCHES -> null
    Place.Result.MOVED -> MOVED
    Place.Result.CHANGED -> changed(label, v.labelNow, state == "ready")
    Place.Result.NOT_IN_VIEW -> if (v.inDialog) IN_DIALOG else NOT_HERE
    Place.Result.SCREEN_CHANGED -> LOOKS_DIFFERENT
    Place.Result.NO_PLACE -> BEFORE_PLACE
  }

  // The list
  const val THIS_SCREEN = "This screen"
  const val NOT_FOUND = "Not found on this screen"
  const val OTHER_SCREENS = "Other screens"
  const val GO_THERE = "Go there"
  const val SHOW_FIXED = "Show fixed"
  /** A row of Other screens: "Patients · 3". */
  fun screenCount(name: String, n: Int) = "$name · $n"

  // Going there
  fun openYourself(screen: String) = "Open $screen yourself. The pins show when you are there."
  fun lookingFor(n: Int, screen: String) = "Looking for ${count(n, "comment", "comments")} · $screen"

  // The connection
  const val NOT_ANSWERING = "grndwrk is not answering. Showing the comments this phone sent."
  const val COULD_NOT_GET = "Could not get the comments. Try again."

  // Spoken
  /** A pin, as TalkBack reads it: "Comment 1 of 3, on the button Book, fix ready to test." Then "Changed or moved since." and "And 2 more here." when they apply. */
  fun pinSpoken(i: Int, total: Int, on: String, state: String, differs: Boolean = false, more: Int = 0): String {
    val where = on.replace("“", "").replace("”", "").replaceFirstChar { it.lowercase(Locale.ROOT) }
    var s = "Comment ${i + 1} of $total, $where, ${spokenStatus(state)}."
    if (differs) s += " Changed or moved since."
    if (more > 0) s += " And $more more here."
    return s
  }
}
