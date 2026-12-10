package grndwrk.feedback

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.util.Base64
import org.json.JSONObject

/**
 * The comments to show in place (n_ycyesy), and how each fares on the screen in view.
 *
 * Near grndwrk (this Mac or its Wi-Fi), every open comment made in an app, and fixed ones for 30
 * days, from `api/feedback/places`, merged with this phone's own. Through the team's relay or
 * store, or without grndwrk, only this phone's own: grndwrk answers 404 there, and nobody else's
 * comments ever travel that way.
 */
internal object Places {
  /** What grndwrk near the phone said at the last ask. Empty away from it. */
  private var fetched: List<Place.Comment> = emptyList()
  /** The last ask failed while connected: "Could not get the comments. Try again." */
  var failed = false
    private set
  private var asking = false
  /** Fixed ones show only after Show fixed, in the list. */
  var showFixed = false
  /** Pictures from grndwrk, by id, kept while the app runs (a few only). */
  private val pictures = object : LinkedHashMap<String, Bitmap?>(16, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Bitmap?>?) = size > 12
  }

  /** This phone's own, and grndwrk's when near: the same id once. */
  val all: List<Place.Comment>
    get() {
      val own = Outbox.own().mapNotNull { (c, waiting) -> Place.own(c, waiting) }
      return Place.merge(own, if (Tests.isNear) fetched else emptyList())
    }

  /** What shows: fixed ones only after Show fixed. */
  val shown: List<Place.Comment> get() = all.filter { showFixed || it.state != "fixed" }

  /** A line on where the comments come from, when it is not grndwrk near the phone. */
  val note: String?
    get() = when {
      Tests.isNear && failed -> PlaceWords.COULD_NOT_GET
      !Tests.isNear && !Connection.viaRelay && !Connection.viaStore -> PlaceWords.NOT_ANSWERING
      else -> null
    }

  /** Ask grndwrk near the phone for the comments made in an app. Away from it, this phone's own only. */
  suspend fun refresh() {
    if (asking) return
    if (!Tests.isNear) {
      fetched = emptyList()
      failed = false
      return
    }
    val server = Locator.current ?: return
    asking = true
    try {
      val a = try { Pairing.post(server, "api/feedback/places", "{}".toByteArray(), 8000) } catch (e: Why) {
        gwLog.error("The comments to show in place were not fetched: ${e.words}")
        failed = true
        return
      }
      // An older grndwrk without it: this phone's own only, as through the relay.
      if (a.status == 404) {
        fetched = emptyList()
        failed = false
        return
      }
      if (a.status != 200) {
        failed = true
        return
      }
      fetched = Place.parse(a.json ?: return)
      failed = false
    } finally {
      asking = false
    }
  }

  /** The picture sent with a comment: this phone's own from the phone, others' from grndwrk near it. */
  suspend fun picture(c: Place.Comment): Bitmap? {
    if (c.own) Outbox.ownPicture(c.id)?.let { return it }
    val node = c.node ?: return null
    if (!c.picture || !Tests.isNear) return null
    if (pictures.containsKey(node)) return pictures[node]
    val server = Locator.current ?: return null
    val bmp = try {
      val a = Pairing.post(server, "api/feedback/picture", JSONObject().put("id", node).toString().toByteArray(), 10_000)
      val data = if (a.status == 200) a.json?.str("image") else null
      // Only a picture: a PNG or JPEG as a data URL.
      if (data != null && Regex("^data:image/(png|jpeg);base64,").containsMatchIn(data)) {
        val bytes = Base64.decode(data.substringAfter(','), Base64.DEFAULT)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
      } else null
    } catch (_: Exception) {
      null
    }
    pictures[node] = bmp
    return bmp
  }

  // On the screen in view

  /** One pin: one element, with every comment made on it. `at` in the activity window's pixels. */
  data class Pin(val at: Rect, val comments: List<Pair<Place.Comment, Place.Verdict>>, val first: Int)

  /** How the comments fare on the screen in view: pinned, not found here, and those made on other screens by screen. */
  data class Here(
    val pins: List<Pin>,
    val notFound: List<Pair<Place.Comment, Place.Verdict>>,
    val other: List<Pair<String, List<Place.Comment>>>,
    /** Some were not found, and the screen looks different from when they were made. */
    val looksDifferent: Boolean,
  ) {
    /** Pinned ones first, top to bottom, then the ones not found: the order the card pages through. */
    val ordered: List<Pair<Place.Comment, Place.Verdict>> get() = pins.flatMap { it.comments } + notFound
    val pinned: Int get() = pins.sumOf { it.comments.size }
    val otherCount: Int get() = other.sumOf { it.second.size }
    val onScreen: Int get() = pinned + notFound.size
    fun index(id: String): Int = ordered.indexOfFirst { it.first.id == id }
  }

  val nobody = Here(emptyList(), emptyList(), emptyList(), false)

  /** A screen with no name but its class: several screens of a Compose app share it, told apart by their look. */
  private fun generic(s: Inspector.Screen) = !s.named && (s.component == null || s.name == s.component || s.name == "App")

  /** Whether the screen in view goes by this name. */
  fun onScreenNow(activity: Activity, name: String): Boolean = name.isNotBlank() && Place.sameScreen(listOf(name), names(Inspector.screen(activity)))

  /** The names the screen in view goes by. */
  fun names(screen: Inspector.Screen): List<String> = listOfNotNull(screen.name, screen.component)

  /** Where each comment is on the screen in view, read now. */
  fun here(activity: Activity, comments: List<Place.Comment> = shown): Here {
    if (comments.isEmpty()) return nobody
    val screen = Inspector.screen(activity)
    val names = names(screen)
    val mine = comments.filter { Place.onScreen(it, names) }
    val elsewhere = comments.filter { !Place.onScreen(it, names) }.toMutableList()
    val pinned = mutableListOf<Pair<Place.Comment, Place.Verdict>>()
    val notFound = mutableListOf<Pair<Place.Comment, Place.Verdict>>()
    var different = false
    if (mine.isNotEmpty()) {
      val d = activity.resources.displayMetrics.density.toDouble()
      val decor = activity.window?.decorView
      val view = (decor?.width ?: 0) / d to (decor?.height ?: 0) / d
      val contents = Inspector.contents(activity)
      val things = Inspector.things(activity).map { Place.Thing(box(it.frame, d), it.label, it.identifier, it.role) }
      val look = Place.look(contents.first, contents.second)
      val now = Place.Now(things, look, view, dialogOpen = Windows.above(activity).isNotEmpty())
      for (c in mine) {
        // A screen known only by its class (MainActivity, MainActivity-2) holds several: it is this one only when half the look is shared.
        if (generic(screen) && !c.dialog && c.look.isNotEmpty() && !Place.alike(c.look, look)) {
          elsewhere += c
          continue
        }
        val v = Place.classify(c.then, now)
        when {
          v.at != null && (v.result == Place.Result.MATCHES || v.result == Place.Result.MOVED || v.result == Place.Result.CHANGED) -> pinned += c to v
          else -> {
            if (v.result == Place.Result.SCREEN_CHANGED) different = true
            notFound += c to v
          }
        }
      }
    }
    val d = activity.resources.displayMetrics.density.toDouble()
    // One pin per element: comments on the same box (within 3 dp) share it. Top to bottom, then left to right.
    val groups = mutableListOf<MutableList<Pair<Place.Comment, Place.Verdict>>>()
    for (p in pinned) {
      val g = groups.firstOrNull { same(it[0].second.at!!, p.second.at!!) }
      if (g != null) g += p else groups += mutableListOf(p)
    }
    groups.sortWith(compareBy({ it[0].second.at!!.y }, { it[0].second.at!!.x }))
    var n = 0
    val pins = groups.map { g -> Pin(rect(g[0].second.at!!, d), g, n).also { n += g.size } }
    val other = elsewhere.groupBy { it.screens.firstOrNull() ?: "" }.filterKeys { it.isNotEmpty() }.toList().sortedBy { it.first.lowercase() }
    return Here(pins, notFound, other, different)
  }

  private fun same(a: Place.Box, b: Place.Box) =
    kotlin.math.abs(a.x - b.x) < 3 && kotlin.math.abs(a.y - b.y) < 3 && kotlin.math.abs(a.w - b.w) < 3 && kotlin.math.abs(a.h - b.h) < 3

  fun box(r: Rect, d: Double) = Place.Box(r.left / d, r.top / d, r.width() / d, r.height() / d)

  fun rect(b: Place.Box, d: Double) = Rect((b.x * d).toInt(), (b.y * d).toInt(), (b.right * d).toInt(), (b.bottom * d).toInt())

  /** The `place` of a comment about to be made on `found`, as the screen is now. An area framed by hand is kept on the element it names. */
  fun record(activity: Activity, found: Inspector.Found, framed: Boolean): JSONObject {
    val d = activity.resources.displayMetrics.density.toDouble()
    val decor = activity.window?.decorView
    val view = (decor?.width ?: 0) / d to (decor?.height ?: 0) / d
    val contents = Inspector.contents(activity)
    val look = Place.look(contents.first, contents.second)
    val box = box(found.frame, d)
    // Made in a dialog or sheet over the screen: its look is the dialog's.
    val dialog = Windows.above(activity).isNotEmpty()
    if (!framed && found.role != "area") return Place.record(box, view, null, look, dialog)
    // A framed area, or a box picked around several elements, is kept on its anchor: the element with its identifier,
    // else the first element inside it with words. Found again by that, and drawn as the same fractions of it.
    val anchor = (found.identifier?.let { Inspector.find(activity, null, it) } ?: Inspector.anchor(activity, found.frame))?.let { box(it.frame, d) } ?: box
    return Place.record(anchor, view, Place.fractions(anchor, box), look, dialog)
  }
}
