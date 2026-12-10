package grndwrk.feedback

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Build

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.util.Locale
import java.util.UUID

/**
 * Meetings on the phone (step 4 of n_izim2g). "It could be me standing by the
 * coffee machine with only my phone, or me and my coworker by my computer."
 *
 * - When the Mac records a meeting (near, `api/feedback/meeting/current`), the
 *   phone does not record: it joins it and logs what it shows (each screen, each
 *   tap on a control, each Mark), sent every 2 seconds to `meeting/log`.
 * - Otherwise the phone records itself (AAC, mono, 16 kHz, 32 kbps), logs the
 *   same with ms from the start, and after Stop either transcribes on the phone
 *   (Transcriber) and sends the transcript (`api/feedback/meeting`, near or
 *   through the team's store or relay, kept until it goes), or sends the sound in
 *   pieces to the Mac's Whisper (`meeting/audio`, near only, never through a
 *   relay or a store). A transcript made on the phone waits for the person to
 *   read it, and its sound is kept until then, so it can be transcribed again;
 *   on Send or Delete the sound goes. Only the transcript reaches grndwrk, and it
 *   leaves the phone once sent.
 *
 * Each meeting the phone recorded is a folder of its own under
 * GrndwrkFeedback/meetings/<key>, with meeting.json and, until it is not needed,
 * audio.m4a.
 */
internal object Meetings {
  enum class Way { PHONE, MAC }

  /** How meetings recorded on this phone are transcribed, kept on the device. */
  var way: Way
    get() = if (Env.prefs.getString("meeting.way", null) == "mac") Way.MAC else Way.PHONE
    set(value) { Env.prefs.edit().putString("meeting.way", if (value == Way.MAC) "mac" else "phone").apply() }

  /** The language to transcribe in on the phone: the phone's own unless picked. */
  var language: Locale
    get() = Env.prefs.getString("meeting.language", null)?.takeIf { it != LanguagePick.DETECT }?.let { Locale.forLanguageTag(it) } ?: Dictation.fallback
    set(value) { Env.prefs.edit().putString("meeting.language", value.toLanguageTag()).apply() }

  /** Detect by itself: the language is found on the phone, among the phone's languages and the last one used. Kept like a language. */
  var detect: Boolean
    get() = Env.prefs.getString("meeting.language", null) == LanguagePick.DETECT
    set(value) { Env.prefs.edit().putString("meeting.language", if (value) LanguagePick.DETECT else language.toLanguageTag()).apply() }

  /** The choice in words: "Detect by itself", or the language's name. */
  val languageWords: String get() = if (detect) "Detect by itself" else language.getDisplayName(Locale.getDefault())

  /** The language the last meeting was transcribed in, which detecting tries first. */
  private var lastUsed: String?
    get() = Env.prefs.getString("meeting.lastUsed", null)
    set(value) { Env.prefs.edit().putString("meeting.lastUsed", value).apply() }

  /** What detecting picks from: the last one used, then the phone's own languages, each as the recognizer offers it. */
  private val candidates: List<Locale>
    get() {
      val offered = Dictation.offered
      val own = Dictation.languages.map { Dictation.preferred(it, offered).toLanguageTag() }
      return LanguagePick.candidates(own, lastUsed).map { Locale.forLanguageTag(it) }
    }

  /** No grndwrk on the Wi-Fi to take the sound, and the team's store takes what this phone sends: the phone transcribes itself. */
  val onlyStore: Boolean
    get() = Connection.state !is Connection.State.Connected && Store.joined.let { it != null && it.refused == null }

  /** The person agreed once that the sound may go to the phone's speech service when there is no on-device recognizer. */
  var onlineAllowed: Boolean
    get() = Env.prefs.getBoolean("meeting.online", false)
    set(value) { Env.prefs.edit().putBoolean("meeting.online", value).apply() }

  /** Whether the app's manifest asks for the microphone (the package's manifest adds RECORD_AUDIO unless the app removed it). */
  val microphoneDeclared: Boolean
    get() = try {
      val info = Env.app.packageManager.getPackageInfo(Env.app.packageName, PackageManager.GET_PERMISSIONS)
      info.requestedPermissions?.contains(Manifest.permission.RECORD_AUDIO) == true
    } catch (_: Exception) {
      false
    }

  val microphoneAllowed: Boolean get() = Env.app.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

  // The Mac's meeting, joined

  data class MacMeeting(val id: String, val title: String, val started: Long)

  var mac: MacMeeting? = null
    private set
  private val queue = mutableListOf<JSONObject>()
  private var macLoop: Job? = null

  // The phone's own

  private class Recording(val key: String, val dir: File, val recorder: MediaRecorder, val started: Long)

  private var recording: Recording? = null
  private var stopLater: Runnable? = null

  val running: Boolean get() = mac != null || recording != null
  val recordingTitle: String? get() = recording?.let { read(it.dir)?.str("title") }
  val startedAt: Long? get() = recording?.started ?: mac?.started

  /** The meeting this Mac records now, when near: the phone then joins it instead of recording. */
  suspend fun current(): MacMeeting? {
    if (Connection.state !is Connection.State.Connected) return null
    val server = Locator.current ?: return null
    return try {
      val a = Pairing.post(server, "api/feedback/meeting/current", "{}".toByteArray(), 5000)
      if (a.status != 200) return null
      val m = a.json?.optJSONObject("meeting") ?: return null
      MacMeeting(m.str("id") ?: return null, m.str("title") ?: "", m.optLong("started", System.currentTimeMillis()))
    } catch (_: Why) {
      null
    }
  }

  /** Join the Mac's meeting: log what the phone shows into it, until the Mac stops. */
  fun join(m: MacMeeting, screen: String?) {
    mac = m
    queue.clear()
    screen?.let { log("screen", it, null) }
    lastScreen = screen
    macLoop?.cancel()
    macLoop = Env.scope.launch {
      var ticks = 0
      while (isActive && mac == m) {
        delay(2000)
        sendLog()
        if (++ticks % 5 == 0) {
          // Still recording on the Mac? When it stopped, so does the phone.
          val now = current()
          if (now?.id != m.id && Connection.state is Connection.State.Connected) {
            sendLog()
            mac = null
            Bus.post(Bus.MEETING, mapOf("ended" to "mac"))
          }
        }
      }
    }
    Bus.post(Bus.MEETING)
  }

  private suspend fun sendLog() {
    val m = mac ?: return
    if (queue.isEmpty()) return
    val server = Locator.current ?: return
    if (Connection.state !is Connection.State.Connected) return
    val batch = queue.take(200)
    // `sent`: the phone's clock now, so grndwrk moves every `at` onto its own clock (a phone a few seconds off).
    val body = logBody(m.id, batch, System.currentTimeMillis())
    try {
      val a = Pairing.post(server, "api/feedback/meeting/log", body.toString().toByteArray(), 5000)
      if (a.status == 200) queue.subList(0, batch.size).clear()
    } catch (_: Why) {}
    // Never more than a few hundred waiting: what the phone showed long ago says little.
    if (queue.size > 500) queue.subList(0, queue.size - 500).clear()
  }

  /** The body of `api/feedback/meeting/log`: `{ id, events: [{ at, kind, title?, text? }], sent }`, times on the phone's clock. */
  fun logBody(id: String, events: List<JSONObject>, sent: Long): JSONObject =
    JSONObject().put("id", id).put("events", JSONArray(events)).put("sent", sent)

  /** Record on the phone. Returns why not, or null once recording. The microphone starts off the main thread. */
  suspend fun record(title: String, wayNow: Way): String? {
    if (!microphoneAllowed) return "The microphone is off for this app."
    if (running) return null
    val key = UUID.randomUUID().toString().replace("-", "")
    val dir = File(base, key).also { it.mkdirs() }
    val audio = File(dir, "audio.m4a")
    val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(Env.app) else @Suppress("DEPRECATION") MediaRecorder()
    val problem = withContext(Dispatchers.IO) {
      try {
        r.setAudioSource(MediaRecorder.AudioSource.MIC)
        r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
        r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
        r.setAudioChannels(1)
        r.setAudioSamplingRate(16_000)
        r.setAudioEncodingBitRate(32_000)
        r.setOutputFile(audio.path)
        r.prepare()
        r.start()
        null
      } catch (e: Exception) {
        gwLog.error("The microphone could not start: ${e.message}")
        try { r.release() } catch (_: Exception) {}
        "The microphone could not start."
      }
    }
    if (problem != null) {
      dir.deleteRecursively()
      return problem
    }
    val started = System.currentTimeMillis()
    write(dir, JSONObject().put("key", key).put("title", title.trim().take(80)).put("started", started).put("way", if (wayNow == Way.MAC) "mac" else "phone")
      .put("language", if (detect) LanguagePick.DETECT else language.toLanguageTag()).put("state", "recording").put("events", JSONArray()))
    recording = Recording(key, dir, r, started)
    lastScreen = null
    Bus.post(Bus.MEETING)
    return null
  }

  // What the phone shows

  private var lastScreen: String? = null

  /** The screen in view, every second while a meeting runs: logged when it changes. */
  fun sawScreen(name: String) {
    if (!running || name == lastScreen) return
    lastScreen = name
    log("screen", name, null)
  }

  /** A tap on a control: its words as TalkBack reads them, never what a field holds. */
  fun tapped(text: String, screen: String) {
    if (running) log("tap", screen, text)
  }

  fun mark(screen: String?) {
    if (running) log("mark", screen, null)
  }

  private fun log(kind: String, title: String?, text: String?) {
    val e = JSONObject().put("kind", kind)
    title?.takeIf { it.isNotEmpty() }?.let { e.put("title", it.take(200)) }
    text?.takeIf { it.isNotEmpty() }?.let { e.put("text", it.take(200)) }
    if (mac != null) {
      queue += e.put("at", System.currentTimeMillis())
    }
    val r = recording ?: return
    val m = read(r.dir) ?: return
    val events = m.optJSONArray("events") ?: JSONArray()
    if (events.length() >= 5000) return
    events.put(JSONObject(e.toString()).apply { remove("at") }.put("t", System.currentTimeMillis() - r.started))
    write(r.dir, m.put("events", events))
  }

  /** Stop: leave the Mac's meeting, or stop recording and go on to transcribe or send. */
  fun stop() {
    stopLater?.let { Env.main.removeCallbacks(it) }
    stopLater = null
    if (mac != null) {
      Env.scope.launch { sendLog() }
      mac = null
      macLoop?.cancel()
      Bus.post(Bus.MEETING)
      return
    }
    val r = recording ?: return
    recording = null
    Env.scope.launch {
      val kept = withContext(Dispatchers.IO) {
        try {
          r.recorder.stop()
          true
        } catch (e: Exception) {
          // Stopped at once: nothing was recorded.
          gwLog.error("Recording stopped with nothing in it: ${e.message}")
          false
        } finally {
          try { r.recorder.release() } catch (_: Exception) {}
        }
      }
      stopped(r, kept)
    }
  }

  private suspend fun stopped(r: Recording, kept: Boolean) {
    val m = read(r.dir)
    if (!kept || m == null) {
      r.dir.deleteRecursively()
      Bus.post(Bus.MEETING, mapOf("ended" to "empty"))
      return
    }
    m.put("stopped", System.currentTimeMillis())
    m.put("state", if (m.str("way") == "mac") "waiting" else "transcribing")
    write(r.dir, m)
    Bus.post(Bus.MEETING, mapOf("ended" to "phone"))
    flush()
  }

  /** The app went to the back: recording stops after a minute away, keeping what was recorded. */
  fun appLeft() {
    if (recording == null) return
    val later = Runnable { if (recording != null) { gwLog.info("The app was away for a minute: the meeting stopped"); stop() } }
    stopLater = later
    Env.main.postDelayed(later, 60_000)
  }

  fun appBack() {
    stopLater?.let { Env.main.removeCallbacks(it) }
    stopLater = null
    Env.scope.launch { flush() }
  }

  // Meetings kept on the phone

  private val base: File get() = File(Env.app.filesDir, "GrndwrkFeedback/meetings").also { it.mkdirs() }

  private fun read(dir: File): JSONObject? = try { JSONObject(File(dir, "meeting.json").readText()) } catch (_: Exception) { null }

  private fun write(dir: File, m: JSONObject) {
    try {
      val tmp = File(dir, "meeting.json.tmp")
      tmp.writeText(m.toString())
      tmp.renameTo(File(dir, "meeting.json"))
    } catch (e: Exception) {
      gwLog.error("A meeting could not be kept: ${e.message}")
    }
  }

  data class Kept(val key: String, val title: String, val started: Long, val state: String, val way: Way, val why: String?, val sent: Long?, val again: Boolean = false) {
    /** Where it stands, in words. */
    val words: String
      get() = when (state) {
        "recording" -> "Recording"
        "transcribing" -> "Transcribing on this phone…"
        "review" -> if (again) "Transcribing again…" else "Transcribed. Read it, then send it to grndwrk."
        "waiting" -> if (way == Way.MAC) "Waiting to send to your Mac's Whisper" else "Waiting to send"
        "sending" -> "Sending"
        "sent" -> "Sent " + android.text.format.DateFormat.getTimeFormat(Env.app).format(java.util.Date(sent ?: 0L))
        else -> why ?: "Could not be transcribed"
      }
  }

  /** Every meeting on this phone, the newest first. Sent ones go after a day. */
  val kept: List<Kept>
    get() = (base.listFiles() ?: emptyArray()).mapNotNull { d ->
      val m = read(d) ?: return@mapNotNull null
      val sent = if (m.has("sent")) m.optLong("sent") else null
      if (sent != null && System.currentTimeMillis() - sent > 24 * 3600_000L) {
        d.deleteRecursively()
        return@mapNotNull null
      }
      Kept(m.str("key") ?: d.name, m.str("title") ?: "", m.optLong("started"), m.str("state") ?: "failed", if (m.str("way") == "mac") Way.MAC else Way.PHONE, m.str("why"), sent, m.has("again"))
    }.sortedByDescending { it.started }

  /** A meeting the phone could not transcribe: try again on the phone, or send it to the Mac's Whisper. */
  fun retry(key: String, wayNow: Way) {
    val dir = File(base, key)
    val m = read(dir) ?: return
    if (!File(dir, "audio.m4a").exists()) return
    m.put("way", if (wayNow == Way.MAC) "mac" else "phone").put("state", if (wayNow == Way.MAC) "waiting" else "transcribing").remove("why")
    m.remove("online")
    write(dir, m)
    Bus.post(Bus.MEETING)
    Env.scope.launch { flush() }
  }

  fun delete(key: String) {
    if (recording?.key == key) return
    File(base, key).deleteRecursively()
    Bus.post(Bus.MEETING)
  }

  /** Asked when a meeting needs the person's yes to transcribe online, with a way to answer. */
  enum class Online { YES, MAC, NOT_NOW }
  var askOnline: ((answer: (Online) -> Unit) -> Unit)? = null
  private var asked = false
  private var flushing = false

  /** Transcribe what waits for it, and send what waits to be sent. */
  suspend fun flush() {
    if (flushing) return
    flushing = true
    try {
      for (d in base.listFiles() ?: emptyArray()) {
        val m = read(d) ?: continue
        if (recording?.key == m.str("key")) continue
        when (m.str("state")) {
          "recording" -> {
            // The app closed while recording: what was recorded may still read.
            m.put("state", if (m.str("way") == "mac") "waiting" else "transcribing")
            write(d, m)
            process(d)
          }
          "transcribing", "waiting", "sending" -> process(d)
          // Transcribe again, asked while reading it.
          "review" -> if (m.has("again")) process(d)
        }
      }
    } finally {
      flushing = false
    }
  }

  private suspend fun process(dir: File) {
    var m = read(dir) ?: return
    if (m.str("state") == "transcribing" || (m.str("state") == "review" && m.has("again"))) {
      if (!transcribe(dir, m)) return
      m = read(dir) ?: return
    }
    if (m.str("state") == "waiting" || m.str("state") == "sending") {
      if (m.str("way") == "mac") sendAudio(dir, m) else sendTranscript(dir, m)
    }
  }

  /**
   * On the phone: the transcript, which then waits for the person to read it, its sound kept until Send or
   * Delete. A meeting being transcribed again (`again`: a language tag or `detect`) keeps its lines when it
   * fails, and says why. False while it cannot go on yet.
   */
  private suspend fun transcribe(dir: File, m: JSONObject): Boolean {
    val again = m.str("again")
    val audio = File(dir, "audio.m4a")
    fun stop(why: String): Boolean {
      if (again != null) {
        write(dir, m.apply { remove("again") })
        Bus.post(Bus.MEETING, mapOf("againFailed" to why))
      } else {
        write(dir, m.put("state", "failed").put("why", why))
        Bus.post(Bus.MEETING)
      }
      return false
    }
    if (!audio.exists()) return stop("The recording is gone from the phone.")
    if (!Transcriber.possible(Env.app)) {
      if (again != null) return stop("This phone cannot transcribe a recording: that needs Android 13 or later.")
      // Android 12 or earlier, or no speech recognition: the Mac's Whisper does it.
      write(dir, m.put("way", "mac").put("state", "waiting"))
      Bus.post(Bus.MEETING)
      return true
    }
    // On the device unless it cannot (no recognizer of its own, or the language is not on it).
    val onDevice = Transcriber.onDevice(Env.app) && !m.optBoolean("online")
    if (!onDevice && !onlineAllowed) {
      val ask = askOnline ?: return false
      if (asked) return false
      asked = true
      ask { choice ->
        when (choice) {
          Online.YES -> onlineAllowed = true
          Online.MAC -> write(dir, m.put("way", "mac").put("state", "waiting").apply { remove("again"); remove("lines") })
          // Asked once: it waits in the list, with Try again and Send to my Mac's Whisper.
          Online.NOT_NOW -> if (again != null) write(dir, m.apply { remove("again") })
            else write(dir, m.put("state", "failed").put("why", "Not transcribed yet: this phone cannot do it by itself right now."))
        }
        if (choice != Online.NOT_NOW) asked = false
        Bus.post(Bus.MEETING)
        Env.scope.launch { flush() }
      }
      return false
    }
    Bus.post(Bus.MEETING)
    val wanted = again ?: m.str("language")
    // Null: detect it (Detect by itself, or Detect the language when transcribing again).
    val fixed = if (wanted == LanguagePick.DETECT) null else wanted?.let { Locale.forLanguageTag(it) } ?: language
    val (lines, used) = try {
      Transcriber.transcribe(Env.app, audio, fixed, candidates, onDevice)
    } catch (e: Transcriber.Missing) {
      // The language is downloading for next time; this one goes online, once the person agreed, or to the Mac.
      gwLog.info("${e.words} Trying the phone's speech service online instead.")
      write(dir, m.put("online", true))
      return transcribe(dir, m)
    } catch (e: Why) {
      gwLog.error("A meeting could not be transcribed: ${e.words}")
      return stop(e.words)
    }
    if (lines.isEmpty()) return stop("Nothing was heard in the recording.")
    lastUsed = used.toLanguageTag()
    val list = JSONArray()
    lines.forEach { list.put(JSONObject().put("t", it.t).put("text", it.text)) }
    // Nothing goes before the person read it and pressed Send (n_i7y898). The sound stays until then, to transcribe again.
    m.remove("again")
    write(dir, m.put("lines", list).put("state", "review").put("language", used.toLanguageTag()).put("detected", fixed == null))
    Bus.post(Bus.MEETING, if (again != null) mapOf("again" to used.getDisplayName(Locale.getDefault())) else mapOf("toRead" to (m.str("title") ?: "")))
    return false
  }

  /** Transcribe the kept sound again, in `tag` or detecting the language (`LanguagePick.DETECT`): the lines are replaced once it worked. */
  fun again(key: String, tag: String) {
    val dir = File(base, key)
    val m = read(dir)?.takeIf { it.str("state") == "review" && !it.has("again") } ?: return
    if (!File(dir, "audio.m4a").exists()) return Bus.post(Bus.MEETING, mapOf("againFailed" to "The recording is gone from the phone."))
    // On the device first again: the language may be there by now.
    m.remove("online")
    write(dir, m.put("again", tag))
    Bus.post(Bus.MEETING)
    Env.scope.launch { flush() }
  }

  /** The first meeting transcribed on the phone that waits for the person to read it. */
  val toRead: Kept? get() = kept.lastOrNull { it.state == "review" }

  /** What a meeting waiting to be read holds: its lines, what was on screen, and its language. Null once it is not waiting to be read. */
  data class ToRead(
    val title: String, val started: Long, val language: Locale, val lines: List<Transcript.Line>, val events: List<Transcript.Event>,
    /** The language was detected, not picked: the header says "Detected: Swedish". */
    val detected: Boolean = false,
    /** Being transcribed again: in this language tag, or `detect`. */
    val again: String? = null,
    /** The sound is still on the phone, so it can be transcribed again. */
    val sound: Boolean = true,
  ) {
    /** The language in the header: "Detected: Swedish", or the language picked. */
    val languageWords: String get() = if (detected) "Detected: " + language.getDisplayLanguage(Locale.getDefault()) else language.getDisplayName(Locale.getDefault())

    /** While it is transcribed again: "Transcribing again in Swedish…", or detecting the language. */
    val againWords: String? get() = again?.let { if (it == LanguagePick.DETECT) "Transcribing again, detecting the language…" else "Transcribing again in ${Locale.forLanguageTag(it).getDisplayName(Locale.getDefault())}…" }
  }

  fun toRead(key: String): ToRead? {
    val dir = File(base, key)
    val m = read(dir)?.takeIf { it.str("state") == "review" } ?: return null
    val lines = m.optJSONArray("lines") ?: JSONArray()
    val events = m.optJSONArray("events") ?: JSONArray()
    return ToRead(
      m.str("title") ?: "", m.optLong("started"), m.str("language")?.takeIf { it != LanguagePick.DETECT }?.let { Locale.forLanguageTag(it) } ?: language,
      (0 until lines.length()).mapNotNull { lines.optJSONObject(it) }.map { Transcript.Line(it.optLong("t"), it.str("text") ?: "") },
      (0 until events.length()).mapNotNull { events.optJSONObject(it) }.map { Transcript.Event(it.optLong("t"), it.str("kind") ?: "", it.str("title"), it.str("text")) },
      m.optBoolean("detected"), m.str("again"), File(dir, "audio.m4a").exists(),
    )
  }

  /** The person fixed the words of one line. */
  fun fix(key: String, index: Int, text: String) {
    val dir = File(base, key)
    val m = read(dir)?.takeIf { it.str("state") == "review" && !it.has("again") } ?: return
    val lines = m.optJSONArray("lines") ?: return
    val now = (0 until lines.length()).mapNotNull { lines.optJSONObject(it) }.map { Transcript.Line(it.optLong("t"), it.str("text") ?: "") }
    val list = JSONArray()
    Transcript.fixed(now, index, text).forEach { list.put(JSONObject().put("t", it.t).put("text", it.text)) }
    write(dir, m.put("lines", list))
    Bus.post(Bus.MEETING)
  }

  /** The person read it: it goes to grndwrk now, or once grndwrk is reachable. The sound is no longer needed and goes now. */
  fun send(key: String) {
    val dir = File(base, key)
    val m = read(dir)?.takeIf { it.str("state") == "review" && !it.has("again") } ?: return
    write(dir, m.put("state", "waiting"))
    for (f in dir.listFiles() ?: emptyArray()) if (f.name != "meeting.json") f.delete()
    Bus.post(Bus.MEETING)
    Env.scope.launch { flush() }
  }

  /** The body of `api/feedback/meeting`. */
  fun transcriptBody(m: JSONObject): JSONObject = JSONObject()
    .put("key", m.str("key")).put("title", m.str("title") ?: "").put("started", m.optLong("started"))
    .put("platform", "android").put("transcriber", "android")
    .put("lines", m.optJSONArray("lines") ?: JSONArray()).put("events", m.optJSONArray("events") ?: JSONArray())

  /**
   * Near, or through the team's store or relay when joined (the store first, as comments go): kept until it goes.
   * To the store it is an inbox envelope `{ path: "/api/feedback/meeting", body, at }` (Store.send).
   */
  private suspend fun sendTranscript(dir: File, m: JSONObject) {
    val body = transcriptBody(m).toString().toByteArray()
    val status: Int = if (Connection.state is Connection.State.Connected) {
      val server = Locator.current ?: return
      try { Pairing.post(server, "api/feedback/meeting", body, 30_000).let { a -> if (a.status == 400) { failed(dir, m, a.json?.str("error")); return }; a.status } } catch (_: Why) { 0 }
    } else if (Store.joined != null && Store.joined?.refused == null) {
      when (Store.send("api/feedback/meeting", body)) {
        Relay.Sent.LEFT -> 201
        Relay.Sent.REFUSED -> 400
        else -> 0
      }
    } else if (Relay.joined != null && Relay.joined?.refused == null) {
      when (Relay.send("api/feedback/meeting", body)) {
        Relay.Sent.LEFT -> 201
        Relay.Sent.REFUSED -> 400
        else -> 0
      }
    } else 0
    if (status == 200 || status == 201) sent(dir, m)
    else if (status == 400) failed(dir, m, null)
  }

  private fun sent(dir: File, m: JSONObject) {
    // The transcript and what was on screen leave the phone once sent: only the row in the list stays, for a day.
    for (f in dir.listFiles() ?: emptyArray()) if (f.name != "meeting.json") f.delete()
    m.remove("lines")
    m.remove("events")
    write(dir, m.put("state", "sent").put("sent", System.currentTimeMillis()))
    Bus.post(Bus.MEETING, mapOf("sent" to (m.str("title") ?: "")))
  }

  private fun failed(dir: File, m: JSONObject, why: String?) {
    write(dir, m.put("state", "failed").put("why", why?.take(300) ?: "grndwrk did not take it."))
    Bus.post(Bus.MEETING)
  }

  /** The sound in pieces of 2 MB, for the Mac's Whisper: only near, never through the relay or a store. */
  private suspend fun sendAudio(dir: File, m: JSONObject) {
    if (Connection.state !is Connection.State.Connected) return
    val server = Locator.current ?: return
    val audio = File(dir, "audio.m4a")
    if (!audio.exists()) return failed(dir, m, "The recording is gone from the phone.")
    val total = AudioPieces.count(audio.length())
    var seq = 0
    var restarts = 0
    write(dir, m.put("state", "sending"))
    Bus.post(Bus.MEETING)
    while (true) {
      val last = seq == total - 1
      val body = JSONObject().put("key", m.str("key")).put("title", m.str("title") ?: "").put("started", m.optLong("started"))
        .put("platform", "android").put("seq", seq).put("last", last).put("audio", java.util.Base64.getEncoder().encodeToString(AudioPieces.read(audio, seq)))
      // What was on screen goes with the last piece, which grndwrk reads it from.
      if (last) body.put("events", m.optJSONArray("events") ?: JSONArray())
      val answer = try { Pairing.post(server, "api/feedback/meeting/audio", body.toString().toByteArray(), 60_000) } catch (e: Why) {
        gwLog.error("A piece of a meeting's sound was not sent: ${e.words}")
        write(dir, m.put("state", "waiting"))
        Bus.post(Bus.MEETING)
        return
      }
      if (answer.status == 400) return failed(dir, m, answer.json?.str("error"))
      val json = answer.json
      if (answer.status != 200 || json == null) {
        write(dir, m.put("state", "waiting"))
        Bus.post(Bus.MEETING)
        return
      }
      when (val step = AudioPieces.next(json.optInt("next", -1), json.str("state") ?: "", total)) {
        is AudioPieces.Step.Send -> seq = step.seq
        AudioPieces.Step.Restart -> {
          if (++restarts > 2) return failed(dir, m, "grndwrk lost the sound while it came in.")
          seq = 0
        }
        AudioPieces.Step.Done -> {
          audio.delete()
          return sent(dir, m)
        }
      }
    }
  }
}

/** A meeting's transcript as the phone shows it before sending (n_i7y898). The same as iOS's MeetingCore.rows and fixed. */
internal object Transcript {
  data class Line(val t: Long, val text: String)
  data class Event(val t: Long, val kind: String, val title: String?, val text: String?)

  sealed class Row {
    data class Said(val t: Long, val text: String, val index: Int) : Row()
    data class Screen(val t: Long, val title: String) : Row()
    data class Tap(val t: Long, val text: String) : Row()
    data class Mark(val t: Long) : Row()
  }

  /** What was said and what was on screen, in time order; what happened on screen comes before words said at the same time. */
  fun rows(lines: List<Line>, events: List<Event>): List<Row> {
    val shown = events.mapNotNull { e ->
      when (e.kind) {
        "screen" -> e.title?.let { Triple(e.t, 0, Row.Screen(e.t, it)) }
        "tap" -> e.text?.let { Triple(e.t, 0, Row.Tap(e.t, it)) }
        "mark" -> Triple(e.t, 0, Row.Mark(e.t))
        else -> null
      }
    }
    val said = lines.mapIndexed { i, l -> Triple(l.t, 1, Row.Said(l.t, l.text, i)) }
    return (shown + said).withIndex().sortedWith(compareBy({ it.value.first }, { it.value.second }, { it.index })).map { it.value.third }
  }

  /** A line the person fixed before sending: its new words, trimmed. Empty words keep the line as it was. */
  fun fixed(lines: List<Line>, index: Int, text: String): List<Line> {
    val words = text.trim()
    if (index !in lines.indices || words.isEmpty()) return lines
    return lines.toMutableList().also { it[index] = it[index].copy(text = words.take(2000)) }
  }
}

/** The sound of a meeting in pieces of 2 MB, and which piece to send after grndwrk's answer. */
internal object AudioPieces {
  const val SIZE = 2 * 1024 * 1024

  fun count(bytes: Long): Int = maxOf(1, ((bytes + SIZE - 1) / SIZE).toInt())

  fun read(file: File, seq: Int): ByteArray = RandomAccessFile(file, "r").use { r ->
    val start = seq.toLong() * SIZE
    val n = maxOf(0L, minOf(SIZE.toLong(), r.length() - start)).toInt()
    val out = ByteArray(n)
    r.seek(start)
    r.readFully(out)
    out
  }

  sealed class Step {
    data class Send(val seq: Int) : Step()
    object Restart : Step()
    object Done : Step()
  }

  /**
   * grndwrk answers `{ next, state }`: the piece it wants next (the same `next` for a piece sent twice
   * or out of order), `missing` to start again from 0, and anything but `receiving` once the last
   * piece was taken and it transcribes.
   */
  fun next(next: Int, state: String, total: Int): Step = when {
    state == "missing" -> Step.Restart
    state != "receiving" -> Step.Done
    next in 0 until total -> Step.Send(next)
    else -> Step.Restart
  }
}
