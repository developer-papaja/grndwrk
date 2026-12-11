package grndwrk.feedback

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The long-press menu's words (n_itzhv9): the iOS package (Menu.swift) says exactly the same. */
class MenuWordsTest {
  @Test fun statusLineNeverHoldsTheAddress() {
    assertEquals("Connected to “Vet Clinic”", MenuWords.status(MenuWords.Kind.CONNECTED, "Vet Clinic", 0))
    assertEquals("“Vet Clinic” is not paired", MenuWords.status(MenuWords.Kind.NOT_PAIRED, "Vet Clinic", 0))
    assertEquals("Through your team's relay", MenuWords.status(MenuWords.Kind.RELAY, "", 0))
    assertEquals("Through your team's store", MenuWords.status(MenuWords.Kind.STORE, "", 0))
    assertEquals("Not connected · 2 waiting", MenuWords.status(MenuWords.Kind.OFFLINE, "", 2))
    assertEquals("Looking for grndwrk... · 1 waiting", MenuWords.status(MenuWords.Kind.UNKNOWN, "", 1))
  }

  @Test fun statusLineReadsAsOneButton() {
    assertEquals("Connected to Vet Clinic. 2 comments waiting. Opens settings.", MenuWords.statusSpoken(MenuWords.Kind.CONNECTED, "Vet Clinic", 2))
    assertEquals("Not connected. 1 comment waiting. Opens settings.", MenuWords.statusSpoken(MenuWords.Kind.OFFLINE, "", 1))
    assertEquals("Vet Clinic is not paired. Opens settings.", MenuWords.statusSpoken(MenuWords.Kind.NOT_PAIRED, "Vet Clinic", 0))
  }

  @Test fun tilesAndRows() {
    assertEquals("Nothing to test", MenuWords.testTile(0))
    assertEquals("Test 1 fix", MenuWords.testTile(1))
    assertEquals("Test 2 fixes", MenuWords.testTile(2))
    assertEquals("Share 1 comment as a file", MenuWords.share(1))
    assertEquals("Share 2 comments as a file", MenuWords.share(2))
  }

  @Test fun meetingBar() {
    assertEquals("12:04", MenuWords.elapsed(724_000))
    assertEquals("0:05", MenuWords.elapsed(5_400))
    assertEquals("1:02:04", MenuWords.elapsed(3_724_000))
    assertEquals("Recording · Weekly check-in · 12:04", MenuWords.meeting(false, "Weekly check-in", 724_000))
    assertEquals("Recording · 0:00", MenuWords.meeting(false, " ", 0))
    assertEquals("Your Mac is recording this meeting", MenuWords.meeting(true, "Weekly check-in", null))
    assertEquals("“Weekly check-in” is ready to read", MenuWords.toRead(" Weekly check-in "))
    assertEquals("A meeting is ready to read", MenuWords.toRead(""))
  }

  @Test fun screenCard() {
    val found = JSONObject("""{"title":"Appointments","purpose":"The day's visits.","personas":[{"name":"Clinic coordinator","summary":"Runs the day.","jobs":["Move visits"]},{"name":"Vet","jobs":[]}]}""")
    val about = Outbox.about(found, "MainActivity")
    assertEquals("Appointments", about.title)
    assertEquals("The day's visits.", about.purpose)
    assertEquals("Clinic coordinator, Vet", MenuWords.whoValue(about.personas.map { it.name }))
    assertEquals("Who it is for", MenuWords.WHO_TITLE)
    assertEquals("Who it is for, Clinic coordinator, Vet", MenuWords.whoSpoken(about.personas.map { it.name }))
    assertEquals("What they come here to do", MenuWords.JOBS_CAPTION)
    assertEquals(listOf("Move visits"), about.personas[0].jobs)
    assertNull(about.personas[1].summary)
    val bare = Outbox.about(JSONObject("{}"), "MainActivity")
    assertEquals("MainActivity", bare.title)
    assertNull(bare.purpose)
    assertNull(MenuWords.whoValue(emptyList()))
    assertEquals("This screen, Appointments. See the day.", MenuWords.cardSpoken("Appointments", "See the day"))
    assertEquals("This screen, App. No purpose written yet.", MenuWords.cardSpoken("App", null))
    assertEquals("No purpose written yet.", MenuWords.purposeOf("  "))
  }

  @Test fun settings() {
    assertEquals(listOf("Connection", "Your team", "Transcription", "The button"), MenuWords.HEADINGS)
    assertEquals("Your Mac", MenuWords.macTitle(""))
    assertEquals("Vet Clinic", MenuWords.macTitle("Vet Clinic"))
    assertEquals("Connected", MenuWords.macState(MenuWords.Mac.CONNECTED))
    assertEquals("Not paired", MenuWords.macState(MenuWords.Mac.NOT_PAIRED))
    assertEquals("Not connected", MenuWords.macState(MenuWords.Mac.OFFLINE))
    assertEquals("Looking...", MenuWords.macState(MenuWords.Mac.LOOKING))
    assertNull(MenuWords.connectionFooter(MenuWords.Mac.CONNECTED, false))
    assertEquals("Pairing shows four digits here and in the map on the Mac.", MenuWords.connectionFooter(MenuWords.Mac.NOT_PAIRED, false))
    assertEquals("Start grndwrk with --lan on the Mac, on the same Wi-Fi. Comments wait on this phone.", MenuWords.connectionFooter(MenuWords.Mac.OFFLINE, false))
    assertEquals("Comments go through your team for now.", MenuWords.connectionFooter(MenuWords.Mac.OFFLINE, true))
    assertEquals("Vet Clinic, Connected, localhost:7940", MenuWords.statusSpoken("Vet Clinic", "Connected", "localhost:7940"))
    assertEquals("Your Mac, Looking...", MenuWords.statusSpoken("Your Mac", "Looking...", null))
    assertEquals("Waiting to be allowed", MenuWords.relayState(true))
    assertEquals("Joined", MenuWords.relayState(false))
    assertEquals("Refused", MenuWords.storeState(true))
    assertEquals("Your digits, 4, 8, 2, 1", MenuWords.digitsSpoken("4821"))
    assertEquals("For sending comments when you are away from the Mac.", MenuWords.TEAM_NONE)
    assertEquals("Tell the digits to whoever invited you. They allow this phone in the map.", MenuWords.RELAY_WAITING)
    assertEquals("The store no longer takes this phone's link. Ask your team for a new one.", MenuWords.STORE_REFUSED)
    assertEquals("Only the transcript goes to grndwrk. The sound stays on this phone until the meeting is sent or deleted.", MenuWords.transcriptionFooter(true))
    assertEquals("The sound goes to your Mac's Whisper when the phone is near it, and is deleted from the phone once the Mac has it.", MenuWords.transcriptionFooter(false))
    assertEquals("You read it before it is sent.", MenuWords.transcriberLine(true))
    assertEquals("The sound goes to Whisper on your Mac.", MenuWords.transcriberLine(false))
    assertEquals("It comes back when the app is opened again.", MenuWords.HIDE_FOOTER)
  }

  @Test fun oneFixAtMost() {
    val k = MenuWords.Kind.values()
    assertEquals(MenuWords.Fix.PAIR, MenuWords.fix(MenuWords.Kind.NOT_PAIRED, storeRefused = true, relayRefused = false, joinedTeam = true))
    assertNull(MenuWords.fix(MenuWords.Kind.CONNECTED, storeRefused = true, relayRefused = true, joinedTeam = true))
    assertNull(MenuWords.fix(MenuWords.Kind.UNKNOWN, storeRefused = false, relayRefused = false, joinedTeam = false))
    assertEquals(MenuWords.Fix.STORE_AGAIN, MenuWords.fix(MenuWords.Kind.OFFLINE, storeRefused = true, relayRefused = true, joinedTeam = true))
    assertEquals(MenuWords.Fix.DIGITS, MenuWords.fix(MenuWords.Kind.OFFLINE, storeRefused = false, relayRefused = true, joinedTeam = true))
    assertEquals(MenuWords.Fix.ADDRESS, MenuWords.fix(MenuWords.Kind.OFFLINE, storeRefused = false, relayRefused = false, joinedTeam = false))
    assertNull(MenuWords.fix(MenuWords.Kind.RELAY, storeRefused = false, relayRefused = false, joinedTeam = true))
    assertEquals(6, k.size)
  }
}
