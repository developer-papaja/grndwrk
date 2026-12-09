package grndwrk.feedback


import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Everything ready to test, gone through one step at a time (n_exhy0w, on the phones).
 *
 * Near grndwrk (on this Mac or its Wi-Fi), `api/feedback/tests` names everything
 * ready to test in the map: thoughts the agent built and fixes of comments made in
 * an app, not only this phone's own. Away from it (the team's relay or store), only
 * this phone's own comments whose fix is built, from their status. Both are merged,
 * the same id once.
 *
 * The run (each step's mark, its note and the picture taken with a No) is kept on
 * the phone per test and round, so leaving the app, a screen change or Test again
 * carries on. It is dropped once sent, or when the round changes.
 */
internal object Tests {
  /** Where a step happens (`stepPlace` in src/shared/feedback.ts): a screen of the app by its name, an element by its words or test tag. */
  data class Place(val kind: String, val path: String? = null, val screen: String? = null, val text: String? = null, val id: String? = null)

  data class Item(
    val id: String,
    /** thought or comment. */
    val kind: String,
    /** Which round of fixing this is, as grndwrk said: a result for another round settles nothing. */
    val round: String?,
    val title: String,
    val fix: String?,
    val test: String?,
    val steps: List<String>,
    val checks: List<Outbox.Check?>,
    val places: List<Place?>,
    /** The screen the thought is about, by the names the app knows it by, to go there first. */
    val screens: List<String>,
    /** One of this phone's own comments: it can be shown on the Mac, and tested away from grndwrk too. */
    val own: Boolean,
  )

  /** What grndwrk near the phone said is ready to test, at the last ask. Empty away from it. */
  private var near: List<Item> = emptyList()
  private var asking = false

  /** Everything to test now: the map's, when near, and this phone's own comments either way. */
  val all: List<Item>
    get() {
      val own = Outbox.toTest.mapNotNull { fromOwn(it) }
      val ids = own.map { it.id }.toSet()
      // The map's list says more (thoughts, places); this phone's own stay marked as its own.
      val fromMap = (if (isNear) near else emptyList()).map { if (it.id in ids) it.copy(own = true) else it }
      return fromMap + own.filter { o -> fromMap.none { it.id == o.id } }
    }

  val count: Int get() = all.size

  /** Near grndwrk: requests go straight to it, and it answers at once. Not through the relay or a store. */
  val isNear: Boolean get() = Connection.state is Connection.State.Connected

  /** Ask grndwrk near the phone what is ready to test. Away from it, the list is this phone's own only. */
  suspend fun refresh() {
    if (asking) return
    if (!isNear) {
      if (near.isNotEmpty()) {
        near = emptyList()
        Bus.post(Bus.TESTS)
      }
      return
    }
    val server = Locator.current ?: return
    asking = true
    try {
      val a = try { Pairing.post(server, "api/feedback/tests", "{}".toByteArray(), 8000) } catch (_: Why) { return }
      // An older grndwrk without it: this phone's own comments only, as before.
      if (a.status == 404) return setNear(emptyList())
      if (a.status != 200) return
      setNear(parse(a.json ?: return))
    } finally {
      asking = false
    }
  }

  private fun setNear(list: List<Item>) {
    val before = near.map { it.id to it.round }.toSet()
    near = list
    if (before != list.map { it.id to it.round }.toSet()) Bus.post(Bus.TESTS)
  }

  /** The answer of `api/feedback/tests`: `{ tests: [{ id, kind, round, title, fix?, test, steps, checks?, places?, screen? }] }`. */
  fun parse(json: JSONObject): List<Item> = (json.optJSONArray("tests")?.objects() ?: emptyList()).mapNotNull { o ->
    val id = o.str("id")?.takeIf { Outbox.isNodeId(it) } ?: return@mapNotNull null
    Item(
      id = id,
      kind = if (o.str("kind") == "comment") "comment" else "thought",
      round = o.str("round")?.takeIf { isRound(it) },
      title = (o.str("title") ?: "").take(200),
      fix = o.str("fix")?.take(1500)?.ifEmpty { null },
      test = o.str("test")?.take(1500)?.ifEmpty { null },
      steps = o.optJSONArray("steps")?.strings()?.take(20)?.map { it.take(400) } ?: emptyList(),
      checks = checks(o.optJSONArray("checks")),
      places = places(o.optJSONArray("places")),
      screens = o.optJSONArray("screen")?.strings()?.take(6)?.map { it.take(120) } ?: emptyList(),
      own = false,
    )
  }

  fun checks(a: JSONArray?): List<Outbox.Check?> = a?.let {
    (0 until it.length()).map { i ->
      it.optJSONObject(i)?.let { o -> o.str("kind")?.takeIf { k -> k in setOf("automated", "agent", "outdated") }?.let { k -> Outbox.Check(k, (o.str("note") ?: "").take(200)) } }
    }
  } ?: emptyList()

  fun places(a: JSONArray?): List<Place?> = a?.let {
    (0 until minOf(it.length(), 20)).map { i ->
      it.optJSONObject(i)?.let { o ->
        val kind = o.str("kind")?.takeIf { k -> k in setOf("web", "screen", "terminal", "map", "here") } ?: return@let null
        Place(kind, o.str("path")?.take(200), o.str("screen")?.take(80), o.str("text")?.take(80), o.str("id")?.take(80))
      }
    }
  } ?: emptyList()

  private fun fromOwn(c: Outbox.Item): Item? {
    val node = c.node?.takeIf { Outbox.isNodeId(it) } ?: return null
    // An old status without steps: the whole "To test" as one step.
    val steps = c.steps.ifEmpty { listOfNotNull(c.test?.takeIf { it.isNotBlank() } ?: "Try what the comment was about, and see whether it is right now.") }
    return Item(node, "comment", c.round?.takeIf { isRound(it) }, c.text, c.fix, c.test, steps, c.checks, c.places, listOfNotNull(c.screen), own = true)
  }

  fun isRound(s: String) = Regex("^[0-9a-f]{16}$").matches(s)

  // The run, kept on the phone

  /** How a step went: works, no, or skipped. Not there: not looked at yet. */
  enum class Mark { WORKS, NO, SKIP }

  data class Run(
    val id: String,
    val round: String,
    var step: Int = 0,
    val marks: MutableMap<Int, Mark> = mutableMapOf(),
    val notes: MutableMap<Int, String> = mutableMapOf(),
    /** The picture of the screen taken with a No, by step: a JPEG on the phone. */
    val pictures: MutableMap<Int, String> = mutableMapOf(),
  ) {
    fun toJson(): JSONObject {
      val m = JSONObject()
      marks.forEach { (k, v) -> m.put("$k", v.name.lowercase()) }
      val n = JSONObject()
      notes.forEach { (k, v) -> n.put("$k", v) }
      val p = JSONObject()
      pictures.forEach { (k, v) -> p.put("$k", v) }
      return JSONObject().put("id", id).put("round", round).put("step", step).put("marks", m).put("notes", n).put("pictures", p)
    }

    companion object {
      fun fromJson(o: JSONObject): Run? {
        val id = o.str("id") ?: return null
        val round = o.str("round") ?: return null
        val run = Run(id, round, o.optInt("step", 0))
        o.optJSONObject("marks")?.let { m -> m.keys().forEach { k -> k.toIntOrNull()?.let { i -> Mark.entries.firstOrNull { it.name.lowercase() == m.optString(k) }?.let { run.marks[i] = it } } } }
        o.optJSONObject("notes")?.let { n -> n.keys().forEach { k -> k.toIntOrNull()?.let { run.notes[it] = n.optString(k).take(1000) } } }
        o.optJSONObject("pictures")?.let { p -> p.keys().forEach { k -> k.toIntOrNull()?.let { run.pictures[it] = p.optString(k) } } }
        return run
      }
    }
  }

  private val dir: File get() = File(Env.app.filesDir, "GrndwrkFeedback/runs").also { it.mkdirs() }

  /** A round without a fingerprint (an old status) is kept under "none". */
  private fun roundOf(item: Item) = item.round ?: "none"

  private fun file(id: String, round: String) = File(dir, "$id-$round.json")

  /** The run of this test and round, carried on, or a new one. Runs of other rounds of the same test are dropped. */
  fun run(item: Item): Run {
    val round = roundOf(item)
    for (f in dir.listFiles() ?: emptyArray()) {
      if (f.name.startsWith("${item.id}-") && !f.name.startsWith("${item.id}-$round")) f.delete()
    }
    val saved = try { Run.fromJson(JSONObject(file(item.id, round).readText())) } catch (_: Exception) { null }
    // Pictures whose file is gone are left out.
    saved?.pictures?.entries?.removeIf { !File(it.value).exists() }
    return saved ?: Run(item.id, round)
  }

  fun save(run: Run) {
    try { file(run.id, run.round).writeText(run.toJson().toString()) } catch (e: Exception) { gwLog.error("The test run could not be kept: ${e.message}") }
  }

  /** Where the picture of a step marked No is kept. */
  fun pictureFile(run: Run, step: Int) = File(dir, "${run.id}-${run.round}-step${step + 1}.jpg")

  /** Sent, or another round came: the run and its pictures go. */
  fun drop(id: String) {
    for (f in dir.listFiles() ?: emptyArray()) if (f.name.startsWith("$id-")) f.delete()
  }

  // Sending the result

  /** The end of a run in words: "2 work, 1 does not, 1 not tried." (skipped and unmarked are not tried). */
  fun summary(run: Run, total: Int): String {
    val works = (0 until total).count { run.marks[it] == Mark.WORKS }
    val no = (0 until total).count { run.marks[it] == Mark.NO }
    return "$works work, $no does not, ${total - works - no} not tried."
  }

  /** No step marked No (skipped ones are left out): the fix works. */
  fun works(run: Run) = run.marks.values.none { it == Mark.NO }

  /**
   * The body of `api/feedback/tested-steps`: `{ id, round, works, steps: [{ n, works, note?, image? }], platform }`.
   * Skipped steps are left out. Pictures are JPEG data URLs, at most six, and the whole body stays under
   * `limit` bytes (grndwrk's --lan listener takes at most 12 MB on this path): pictures that do not fit are left out, last first.
   */
  fun stepsBody(run: Run, images: Map<Int, ByteArray>, limit: Int = 11_500_000): JSONObject {
    val ordered = run.marks.keys.sorted().filter { run.marks[it] != Mark.SKIP }
    var withPictures = ordered.filter { run.marks[it] == Mark.NO && images[it] != null }.take(6)
    while (true) {
      val steps = JSONArray()
      for (i in ordered) {
        val s = JSONObject().put("n", i + 1).put("works", run.marks[i] == Mark.WORKS)
        if (run.marks[i] == Mark.NO) {
          run.notes[i]?.trim()?.takeIf { it.isNotEmpty() }?.let { s.put("note", it.take(1000)) }
          if (i in withPictures) s.put("image", "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(images[i]))
        }
        steps.put(s)
      }
      val body = JSONObject().put("id", run.id).put("round", run.round).put("works", works(run)).put("steps", steps).put("platform", "android")
      if (withPictures.isEmpty() || body.toString().length <= limit) return body
      gwLog.info("The pictures of the steps are too large to send together: left out the one of step ${withPictures.last() + 1}")
      withPictures = withPictures.dropLast(1)
    }
  }

  /**
   * Away from grndwrk the result goes as `api/feedback/tested`, without pictures: each step marked No
   * folded into the note, as grndwrk writes it ("Step 2 does not work: ..."), with what the person said.
   */
  fun foldedNote(run: Run, steps: List<String>): String {
    val lines = mutableListOf<String>()
    val worked = mutableListOf<Int>()
    for (i in run.marks.keys.sorted()) {
      when (run.marks[i]) {
        Mark.WORKS -> worked += i + 1
        Mark.NO -> {
          lines += "Step ${i + 1} does not work: ${steps.getOrNull(i) ?: ""}".trimEnd()
          run.notes[i]?.trim()?.takeIf { it.isNotEmpty() }?.let { lines += it }
          lines += ""
        }
        else -> {}
      }
    }
    if (worked.isNotEmpty() && !works(run)) lines += "Steps that work: ${worked.joinToString(", ")}."
    return lines.joinToString("\n").trim()
  }

  enum class Sent { FIXED, BACK, OTHER_ROUND, UNREACHABLE }

  /** Send the result of a run: near, step by step with pictures; away, as this phone's own comment's result. */
  suspend fun send(item: Item, run: Run): Sent {
    val result = if (isNear) sendNear(item, run) else sendAway(item, run)
    if (result != Sent.UNREACHABLE) {
      drop(item.id)
      refresh()
      Outbox.sync()
      Bus.post(Bus.TESTS)
    }
    return result
  }

  private suspend fun sendNear(item: Item, run: Run): Sent {
    val server = Locator.current ?: return Sent.UNREACHABLE
    if (item.round == null) return if (item.own) sendAway(item, run) else Sent.OTHER_ROUND
    val images = run.pictures.mapNotNull { (i, path) -> try { i to File(path).readBytes() } catch (_: Exception) { null } }.toMap()
    val body = stepsBody(run, images)
    val a = try { Pairing.post(server, "api/feedback/tested-steps", body.toString().toByteArray(), 30_000) } catch (e: Why) {
      gwLog.error("The test result was not sent: ${e.words}")
      return Sent.UNREACHABLE
    }
    if (a.status == 401) {
      Connection.codeRefused()
      return Sent.UNREACHABLE
    }
    if (a.status != 200) {
      gwLog.error("grndwrk answered ${a.status} to a test result")
      return Sent.UNREACHABLE
    }
    return when (a.json?.str("state")) {
      "fixed" -> Sent.FIXED
      "incoming" -> Sent.BACK
      else -> Sent.OTHER_ROUND
    }
  }

  private suspend fun sendAway(item: Item, run: Run): Sent {
    if (!item.own) return Sent.UNREACHABLE
    val works = works(run)
    val ok = Outbox.tested(item.id, works, if (works) "" else foldedNote(run, item.steps))
    return if (!ok) Sent.UNREACHABLE else if (works) Sent.FIXED else Sent.BACK
  }
}
