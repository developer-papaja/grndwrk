package grndwrk.feedback

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Guided testing and meetings on the phone, against the shapes grndwrk reads and
 * writes: appTests and testedOnApp in src/server/feedback.ts, phoneMeeting and
 * phoneAudio in src/server/meeting.ts, screensForPhone in src/shared/screen-context.ts.
 */
class PhoneWorkTest {
  private val round = "0123456789abcdef"

  @Test fun readsWhatIsReadyToTest() {
    // As appTests answers it (test/phone-work.test.ts).
    val json = JSONObject(
      """{"tests":[{"id":"n_abc123","kind":"thought","round":"$round","title":"Book from the list","fix":"Added Book.","test":"1. Tap Book","steps":["Tap Book","Pick a day"],
      "checks":[{"kind":"agent","note":"tried it"},null],"places":[{"kind":"screen","screen":"Appointments","text":"Book"},{"kind":"web","path":"/visits","text":"Save"}],"screen":["Appointments","MainActivity"]},
      {"id":"../etc","kind":"comment","round":"x","title":"bad","steps":[]}]}""",
    )
    val list = Tests.parse(json)
    assertEquals(1, list.size)
    val t = list[0]
    assertEquals("thought", t.kind)
    assertEquals(round, t.round)
    assertEquals(listOf("Tap Book", "Pick a day"), t.steps)
    assertEquals("agent", t.checks[0]?.kind)
    assertNull(t.checks[1])
    assertEquals(Tests.Place("screen", screen = "Appointments", text = "Book"), t.places[0])
    assertEquals("web", t.places[1]?.kind)
    assertEquals(listOf("Appointments", "MainActivity"), t.screens)
    assertFalse(t.own)
  }

  @Test fun stepsBodyAsTestedOnAppReadsIt() {
    val run = Tests.Run("n_abc123", round)
    run.marks[0] = Tests.Mark.WORKS
    run.marks[1] = Tests.Mark.NO
    run.marks[2] = Tests.Mark.SKIP
    run.notes[1] = "  The day picker stays empty  "
    val jpeg = byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte(), 1, 2, 3)
    val body = Tests.stepsBody(run, mapOf(1 to jpeg))
    assertEquals("n_abc123", body.getString("id"))
    assertEquals(round, body.getString("round"))
    assertEquals(false, body.getBoolean("works"))
    assertEquals("android", body.getString("platform"))
    val steps = body.getJSONArray("steps")
    // Skipped steps are left out; numbers are 1-based.
    assertEquals(2, steps.length())
    assertEquals(1, steps.getJSONObject(0).getInt("n"))
    assertTrue(steps.getJSONObject(0).getBoolean("works"))
    assertFalse(steps.getJSONObject(0).has("image"))
    val no = steps.getJSONObject(1)
    assertEquals(2, no.getInt("n"))
    assertEquals("The day picker stays empty", no.getString("note"))
    assertEquals("data:image/jpeg;base64,/9j/AQID", no.getString("image"))
  }

  @Test fun picturesThatDoNotFitAreLeftOut() {
    val run = Tests.Run("n_abc123", round)
    run.marks[0] = Tests.Mark.NO
    run.marks[1] = Tests.Mark.NO
    val big = ByteArray(600_000) { 7 }
    val body = Tests.stepsBody(run, mapOf(0 to big, 1 to big), limit = 1_000_000)
    val steps = body.getJSONArray("steps")
    assertTrue(steps.getJSONObject(0).has("image"))
    assertFalse(steps.getJSONObject(1).has("image"))
    assertTrue(body.toString().length <= 1_000_000)
  }

  @Test fun endSummaryInTheSharedWords() {
    val run = Tests.Run("n_abc123", round)
    run.marks[0] = Tests.Mark.WORKS
    run.marks[1] = Tests.Mark.NO
    run.marks[2] = Tests.Mark.SKIP
    assertEquals("1 work, 1 does not, 2 not tried.", Tests.summary(run, 4))
  }

  @Test fun allWorksIsApprove() {
    val run = Tests.Run("n_abc123", round)
    run.marks[0] = Tests.Mark.WORKS
    run.marks[1] = Tests.Mark.SKIP
    assertTrue(Tests.works(run))
    assertTrue(Tests.stepsBody(run, emptyMap()).getBoolean("works"))
  }

  @Test fun awayTheNotesFoldIntoOneNote() {
    val run = Tests.Run("n_abc123", round)
    run.marks[0] = Tests.Mark.WORKS
    run.marks[1] = Tests.Mark.NO
    run.notes[1] = "Still empty"
    assertEquals("Step 2 does not work: Pick a day\nStill empty\n\nSteps that work: 1.", Tests.foldedNote(run, listOf("Tap Book", "Pick a day")))
  }

  @Test fun runIsKeptAndReadBack() {
    val run = Tests.Run("n_abc123", round, step = 2)
    run.marks[0] = Tests.Mark.WORKS
    run.marks[1] = Tests.Mark.NO
    run.notes[1] = "x"
    run.pictures[1] = "/data/p.jpg"
    val back = Tests.Run.fromJson(JSONObject(run.toJson().toString()))!!
    assertEquals(run, back)
  }

  @Test fun audioPiecesFollowNext() {
    assertEquals(1, AudioPieces.count(0))
    assertEquals(1, AudioPieces.count(AudioPieces.SIZE.toLong()))
    assertEquals(2, AudioPieces.count(AudioPieces.SIZE + 1L))
    assertEquals(AudioPieces.Step.Send(1), AudioPieces.next(1, "receiving", 3))
    // A piece sent twice: the same next again.
    assertEquals(AudioPieces.Step.Send(1), AudioPieces.next(1, "receiving", 3))
    assertEquals(AudioPieces.Step.Restart, AudioPieces.next(0, "missing", 3))
    assertEquals(AudioPieces.Step.Done, AudioPieces.next(3, "transcribing", 3))
    assertEquals(AudioPieces.Step.Done, AudioPieces.next(9, "transcribed", 3))
    assertEquals(AudioPieces.Step.Restart, AudioPieces.next(5, "receiving", 3))
  }

  @Test fun piecesAreCutAtTheQuietest() {
    // 70 seconds, quiet at 25 s and at 52 s.
    val energy = FloatArray(700) { 1000f }
    energy[250] = 3f
    energy[520] = 1f
    val cuts = Transcriber.cuts(energy)
    assertEquals(listOf(250, 520), cuts)
    assertEquals(listOf(0 to 250, 250 to 520, 520 to 700), Transcriber.pieces(700, cuts))
    // Short: one piece.
    assertEquals(emptyList<Int>(), Transcriber.cuts(FloatArray(120)))
    assertEquals(listOf(0 to 120), Transcriber.pieces(120, emptyList()))
  }

  @Test fun transcriptBodyAsPhoneMeetingReadsIt() {
    val m = JSONObject().put("key", "0123456789abcdef0123456789abcdef").put("title", "Coffee machine").put("started", 1796810000000L)
      .put("lines", JSONArray().put(JSONObject().put("t", 2000).put("text", "Free times first.")))
      .put("events", JSONArray().put(JSONObject().put("t", 1000).put("kind", "screen").put("title", "Appointments")))
    val b = Meetings.transcriptBody(m)
    assertEquals("android", b.getString("platform"))
    assertEquals("android", b.getString("transcriber"))
    assertTrue(Regex("^[A-Za-z0-9-]{16,64}$").matches(b.getString("key")))
    assertEquals(1796810000000L, b.getLong("started"))
    assertEquals("Free times first.", b.getJSONArray("lines").getJSONObject(0).getString("text"))
    assertEquals("screen", b.getJSONArray("events").getJSONObject(0).getString("kind"))
  }

  // Read before it goes (n_i7y898): the same rows and fixes as iOS's MeetingCore.
  @Test fun transcriptToRead() {
    val lines = listOf(Transcript.Line(500, "Where is it?"), Transcript.Line(4000, "On the left"))
    val events = listOf(
      Transcript.Event(0, "screen", "Booking", null),
      Transcript.Event(4000, "tap", "Booking", "Book"),
      Transcript.Event(5000, "mark", "Booking", null),
      Transcript.Event(6000, "other", null, null),
    )
    assertEquals(
      listOf(
        Transcript.Row.Screen(0, "Booking"), Transcript.Row.Said(500, "Where is it?", 0),
        Transcript.Row.Tap(4000, "Book"), Transcript.Row.Said(4000, "On the left", 1), Transcript.Row.Mark(5000),
      ),
      Transcript.rows(lines, events),
    )
    assertEquals(listOf(lines[0], Transcript.Line(4000, "On the right")), Transcript.fixed(lines, 1, "  On the right \n"))
    assertEquals(lines, Transcript.fixed(lines, 1, "   "))
    assertEquals(lines, Transcript.fixed(lines, 5, "x"))
  }

  @Test fun languageFallsBackToTheLikelyRegion() {
    val likely = { l: java.util.Locale -> mapOf("en" to "en-US", "sv" to "sv-SE")[l.language]?.let { java.util.Locale.forLanguageTag(it) } ?: l }
    val offered = setOf("en-AE", "en-GB", "en-US", "sv-SE")
    // English in Sweden: not offered, so en-US, never the first alphabetically (en-AE).
    assertEquals("en-US", Dictation.preferred(java.util.Locale.forLanguageTag("en-SE"), offered, likely).toLanguageTag())
    assertEquals("en-GB", Dictation.preferred(java.util.Locale.forLanguageTag("en-GB"), offered, likely).toLanguageTag())
    assertEquals("sv-SE", Dictation.preferred(java.util.Locale.forLanguageTag("sv"), offered, likely).toLanguageTag())
    // Not known yet: the phone's own.
    assertEquals("en-SE", Dictation.preferred(java.util.Locale.forLanguageTag("en-SE"), null, likely).toLanguageTag())
  }

  @Test fun logBodyCarriesThePhonesClock() {
    val b = Meetings.logBody("2026-12-09-a-b1", listOf(JSONObject().put("kind", "tap").put("text", "Book").put("at", 1000L)), 2000L)
    assertEquals("2026-12-09-a-b1", b.getString("id"))
    assertEquals(2000L, b.getLong("sent"))
    assertEquals(1000L, b.getJSONArray("events").getJSONObject(0).getLong("at"))
  }

  @Test fun teamScreensMatchTheAppsNames() {
    assertEquals(listOf("bookingview", "booking"), TeamScreens.names("BookingView", null))
    assertEquals(listOf("planner", "settingsviewcontroller", "settings"), TeamScreens.names("Planner", "SettingsViewController"))
    val list = JSONArray(
      """[{"match":["appointments","mainactivity"],"screen":{"title":"Appointments","purpose":"The day's visits.","personas":[{"name":"Clinic coordinator","summary":"Runs the day.","jobs":["Move visits"]}]}},
      {"match":["settings"],"screen":{"title":"Settings"}}]""",
    )
    assertEquals("Settings", TeamScreens.find(list, "SettingsScreen", null)?.getString("title"))
    assertEquals("Appointments", TeamScreens.find(list, "App", "MainActivity")?.getString("title"))
    assertNull(TeamScreens.find(list, "Billing", null))
    val about = Outbox.aboutLines(TeamScreens.find(list, "Appointments", null)!!, "Appointments")
    assertEquals("This screen: Appointments\nThe day's visits.\n\nFor Clinic coordinator\nRuns the day.\n• Move visits", about)
  }

  // Detect by itself: which languages are tried, and how one is picked (the same rules as iOS's).
  @Test fun detectTriesTheLastUsedFirstThenThePhonesOwn() {
    assertEquals(listOf("de-DE", "sv-SE", "en-US"), LanguagePick.candidates(listOf("sv-SE", "en-US", "de-DE"), "de-DE"))
    // One per language: en-GB after en-US adds nothing; a detect choice is never a language.
    assertEquals(listOf("sv-SE", "en-US"), LanguagePick.candidates(listOf("sv-SE", "en-US", "en-GB"), "detect"))
    assertEquals(listOf("en-GB", "sv-SE"), LanguagePick.candidates(listOf("sv-SE", "en-US"), "en-GB"))
    // At most three are tried on the first 20 seconds.
    assertEquals(listOf("fr-FR", "sv-SE", "en-US"), LanguagePick.candidates(listOf("sv-SE", "en-US", "de-DE"), "fr-FR", LanguagePick.MAX_TRIES))
    assertEquals(emptyList<String>(), LanguagePick.candidates(emptyList(), null))
  }

  @Test fun theRecognizersDetectionCountsOnlyWhenItIsSure() {
    val tags = listOf("sv-SE", "en-US")
    // Confident (2) or highly (3): the candidate of that language, in the region the phone uses.
    assertEquals("sv-SE", LanguagePick.detected("sv", 2, tags))
    assertEquals("en-US", LanguagePick.detected("en_US", 3, tags))
    // Another language it was allowed: taken as it said it.
    assertEquals("de-DE", LanguagePick.detected("de-DE", 3, tags))
    // Unsure or silent: tried by confidence instead.
    assertNull(LanguagePick.detected("sv-SE", 1, tags))
    assertNull(LanguagePick.detected("sv-SE", 0, tags))
    assertNull(LanguagePick.detected(null, 3, tags))
    assertNull(LanguagePick.detected("  ", 3, tags))
  }

  @Test fun withoutDetectionTheMostConfidentLanguageWins() {
    val sv = LanguagePick.Try("sv-SE", "Vi bokar besöket på tisdag", listOf(0.91f, 0.87f))
    val en = LanguagePick.Try("en-US", "We book the visit on Tuesday", listOf(0.42f))
    assertEquals("sv-SE", LanguagePick.byConfidence(listOf(en, sv)))
    // Unknown scores (negative) are left out of the mean.
    assertEquals("en-US", LanguagePick.byConfidence(listOf(sv.copy(confidence = listOf(-1f, 0.3f)), en)))
    // Without scores from every language that heard something: the most words.
    assertEquals("en-US", LanguagePick.byConfidence(listOf(sv.copy(text = "Vi bokar", confidence = emptyList()), en)))
    // A tie goes to the earlier one (the last used).
    assertEquals("en-US", LanguagePick.byConfidence(listOf(en, en.copy(tag = "de-DE"))))
    // A language that heard nothing never wins; nothing heard at all picks none.
    assertEquals("en-US", LanguagePick.byConfidence(listOf(LanguagePick.Try("sv-SE", " ", listOf(0.99f)), en)))
    assertNull(LanguagePick.byConfidence(listOf(LanguagePick.Try("sv-SE", "", emptyList()))))
  }

  // Meetings through the team's store: an inbox envelope whose body is exactly what goes near the Mac.
  @Test fun aMeetingGoesToTheStoreAsAnEnvelope() {
    val m = JSONObject().put("key", "0123456789abcdef0123456789abcdef").put("title", "Coffee machine").put("started", 1796810000000L)
      .put("lines", JSONArray().put(JSONObject().put("t", 2000).put("text", "Free times first.")))
      .put("events", JSONArray())
    val body = Meetings.transcriptBody(m)
    val near = body.toString()
    val (file, bytes) = Store.inboxFile("api/feedback/meeting", JSONObject(near), at = 1796810060000L, id = "ABCDEF01-2345-6789-ABCD-EF0123456789")!!
    assertEquals("r_ABCDEF01-2345-6789-ABCD-EF0123456789", file)
    val envelope = JSONObject(String(bytes))
    assertEquals("/api/feedback/meeting", envelope.getString("path"))
    assertEquals(1796810060000L, envelope.getLong("at"))
    assertEquals(JSONObject(near).toString(), envelope.getJSONObject("body").toString())
    // The sound never goes through a store.
    assertNull(Store.inboxFile("api/feedback/meeting/audio", JSONObject().put("seq", 0)))
    // Test results go as before.
    assertEquals("/api/feedback/tested", JSONObject(String(Store.inboxFile("api/feedback/tested", JSONObject().put("on_mac", true))!!.second)).getString("path"))
  }
}
