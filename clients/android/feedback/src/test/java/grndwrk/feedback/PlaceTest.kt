package grndwrk.feedback

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Comments in place (n_ycyesy): the look's hashes match the server's (test/place.test.ts), and the five-way rules. The iOS package checks the same. */
class PlaceTest {
  @Test fun hashesAsTheServerDoes() {
    assertEquals("book a visit #", Place.lookText("  Book   a VISIT 12 "))
    assertEquals("9f9c7cfd", Place.hash("Patients"))
    assertEquals("2504cdd7", Place.hash("Luna, 3 years"))
    assertEquals(Place.hash("Luna, 3 years"), Place.hash("luna, 7 years"))
    assertEquals("e3fb75ae", Place.hash("Book a visit"))
    assertEquals(Place.hash("Book a visit"), Place.hash("book  a visit"))
    assertEquals("6892935c", Place.hash("ÅSA  Öberg"))
    // A space that is not ASCII counts as one, as JavaScript's \s does.
    assertEquals("book a visit", Place.lookText("Book a visit"))
  }

  @Test fun lookIsFortyDistinctHashesInOrder() {
    val look = Place.look(listOf("Patients", "Luna, 3 years", "luna, 7 years", ""), listOf("book"))
    assertEquals(listOf(Place.hash("Patients"), Place.hash("Luna, 3 years"), Place.hash("book")), look)
    assertEquals(40, Place.look((1..60).map { "Row $it ${"x".repeat(it)}" }, emptyList()).size)
  }

  private val book = Place.Box(20.0, 600.0, 120.0, 40.0)
  private val view = 400.0 to 800.0
  private val look = listOf("Appointments", "Bella, check-up", "Book a visit", "Settings").map { Place.hash(it) }

  private fun then(label: String = "Book a visit", role: String? = "button", id: String? = "book", box: Place.Box? = book, area: Place.Box? = null, look: List<String> = this.look, ios: Boolean = false) =
    Place.Then(label, role, id, box, if (box == null) null else view, area, look, ios)

  private fun now(vararg things: Place.Thing, look: List<String> = this.look, view: Pair<Double, Double> = this.view) =
    Place.Now(things.toList(), look, view)

  private fun thing(label: String? = "Book a visit", id: String? = "book", box: Place.Box = book, role: String = "button") = Place.Thing(box, label, id, role)

  @Test fun matchesWhereItWas() {
    val v = Place.classify(then(), now(thing()))
    assertEquals(Place.Result.MATCHES, v.result)
    assertEquals(book, v.at)
  }

  @Test fun changedWhenTheWordsOrRoleDifferByIdentifier() {
    val v = Place.classify(then(label = "Book"), now(thing(label = "Book a visit")))
    assertEquals(Place.Result.CHANGED, v.result)
    assertEquals("Book a visit", v.labelNow)
    assertEquals(Place.Result.CHANGED, Place.classify(then(), now(thing(role = "link"))).result)
    // The element and the box around it with the same test tag: one thing, the element.
    val twice = Place.classify(then(label = "Book"), now(thing(label = "Book a visit"), thing(label = "Book a visit", role = "area", box = book.copy(x = 21.0))))
    assertEquals(Place.Result.CHANGED, twice.result)
    // Digits and case are not a change.
    assertEquals(Place.Result.MATCHES, Place.classify(then(label = "Book a visit 2"), now(thing(label = "book a VISIT 3"))).result)
    // Made on an iPhone, whose roles differ: not a change.
    assertEquals(Place.Result.MATCHES, Place.classify(then(role = "Button", ios = true), now(thing())).result)
    // The words grndwrk did not keep (an element with an id): only the role is compared.
    assertEquals(Place.Result.MATCHES, Place.classify(then(label = ""), now(thing(label = "Anything"))).result)
  }

  @Test fun movedOrResized() {
    assertEquals(Place.Result.MOVED, Place.classify(then(), now(thing(box = book.copy(w = 160.0)))).result)
    assertEquals(Place.Result.MOVED, Place.classify(then(), now(thing(box = book.copy(y = 500.0)))).result)
    assertEquals(Place.Result.MATCHES, Place.classify(then(), now(thing(box = book.copy(y = 620.0)))).result)
    // A window much wider than then (turned sideways): a place elsewhere is no move.
    assertEquals(Place.Result.MATCHES, Place.classify(then(), now(thing(box = book.copy(y = 300.0)), view = 800.0 to 400.0)).result)
  }

  @Test fun byIdentifierOfSeveralTheNearest() {
    val v = Place.classify(then(), now(thing(box = book.copy(y = 100.0)), thing(box = book.copy(y = 590.0))))
    assertEquals(book.copy(y = 590.0), v.at)
  }

  @Test fun byWordsOnlyNeverAGuess() {
    // One with the same words and role: found.
    assertEquals(Place.Result.MATCHES, Place.classify(then(id = null), now(thing(id = null))).result)
    // An identifier that is not here: never found by its words instead.
    assertEquals(Place.Result.NOT_IN_VIEW, Place.classify(then(), now(thing(id = "confirm"))).result)
    // A different role is not it.
    assertEquals(Place.Result.NOT_IN_VIEW, Place.classify(then(id = null), now(thing(id = null, role = "text"))).result)
    // Two alike: the one within 24 dp of where it was, when the screen still looks alike.
    val far = book.copy(y = 100.0)
    assertEquals(book.copy(y = 610.0), Place.classify(then(id = null), now(thing(id = null, box = far), thing(id = null, box = book.copy(y = 610.0)))).at)
    assertEquals(Place.Result.NOT_IN_VIEW, Place.classify(then(id = null), now(thing(id = null, box = far), thing(id = null, box = far.copy(y = 200.0)))).result)
    // Two alike on a screen that looks different: not found, never a guess.
    assertEquals(Place.Result.SCREEN_CHANGED, Place.classify(then(id = null), now(thing(id = null), thing(id = null, box = far), look = listOf("00000000"))).result)
  }

  @Test fun notInViewOrScreenChanged() {
    assertEquals(Place.Result.NOT_IN_VIEW, Place.classify(then(), now(thing(id = "other", label = "Other"))).result)
    assertEquals(Place.Result.SCREEN_CHANGED, Place.classify(then(), now(look = listOf("00000000", "11111111"))).result)
    // No look kept: alike.
    assertEquals(Place.Result.NOT_IN_VIEW, Place.classify(then(look = emptyList()), now(look = listOf("00000000"))).result)
    assertEquals(0.5, Place.jaccard(listOf("a", "b", "c"), listOf("a", "b", "c", "d", "e", "f")), 0.0)
  }

  @Test fun madeInADialogThatIsClosedNow() {
    val inSheet = then(id = "confirm", label = "Book").copy(dialog = true, look = listOf("00000000"))
    val v = Place.classify(inSheet, now())
    assertEquals(Place.Result.NOT_IN_VIEW, v.result)
    assertTrue(v.inDialog)
    assertEquals("It was in a dialog. Open it to see it.", PlaceWords.result(v, "Book", "incoming"))
    // Made on the screen, a sheet over it now: covered, never "screen changed".
    assertEquals(Place.Result.NOT_IN_VIEW, Place.classify(then(), now(look = listOf("00000000")).copy(dialogOpen = true)).result)
    // The sheet open again: found as any other.
    assertEquals(Place.Result.MATCHES, Place.classify(inSheet, now(thing(id = "confirm", label = "Book"), look = listOf("00000000")).copy(dialogOpen = true)).result)
  }

  @Test fun madeBeforeThePlaceWasKept() {
    // Found by its identifier: pinned, never moved.
    assertEquals(Place.Result.MATCHES, Place.classify(then(box = null), now(thing(box = book.copy(y = 10.0)))).result)
    val lost = Place.classify(then(box = null, look = emptyList()), now(look = listOf("00000000")))
    assertEquals(Place.Result.NO_PLACE, lost.result)
    assertEquals(PlaceWords.BEFORE_PLACE, PlaceWords.result(lost, "Book a visit", "incoming"))
    // Two with the same words and no place: not pinned.
    assertEquals(Place.Result.NO_PLACE, Place.classify(then(id = null, box = null), now(thing(id = null), thing(id = null, box = book.copy(y = 10.0)))).result)
  }

  @Test fun areasAreDrawnOnTheirAnchor() {
    val area = Place.Box(0.5, 0.0, 0.5, 2.0)
    val v = Place.classify(then(label = "Bella · Vaccination", role = "area", area = area), now(thing(box = book.copy(x = 40.0))))
    assertEquals(Place.Result.MATCHES, v.result)
    assertEquals(Place.Box(100.0, 600.0, 60.0, 80.0), v.at)
    // Without an identifier: the anchor by the first of its words, any role; never "changed".
    val own = then(label = "Bella · Vaccination", role = "area", id = null, area = area)
    val byWords = Place.classify(own, now(thing(label = "Bella", id = null, role = "text", box = book.copy(x = 40.0))))
    assertEquals(Place.Result.MATCHES, byWords.result)
    assertEquals(Place.Box(100.0, 600.0, 60.0, 80.0), byWords.at)
    assertEquals(Place.Result.NOT_IN_VIEW, Place.classify(own, now(thing(label = "Milo", id = null))).result)
    assertEquals(Place.Box(0.25, 0.5, 0.5, 0.25), Place.fractions(Place.Box(0.0, 0.0, 100.0, 40.0), Place.Box(25.0, 20.0, 50.0, 10.0)))
  }

  @Test fun recordsAPlaceTheServerTakes() {
    val p = Place.record(book, 411.4 to 914.0, null, look)
    assertEquals("[20,600,120,40]", p.getJSONArray("box").toString())
    assertEquals("[411,914]", p.getJSONArray("view").toString())
    assertEquals(look, p.getJSONArray("look").strings())
    assertFalse(p.has("area"))
    assertTrue(Place.record(book, view, null, look, dialog = true).getBoolean("dialog"))
  }

  @Test fun parsesAndMergesOwnAndFetched() {
    val fetched = Place.parse(JSONObject().put("comments", JSONArray()
      .put(JSONObject().put("id", "n_abc123").put("title", "Book is easy to miss").put("text", "Book is easy to miss").put("state", "ready")
        .put("label", "").put("elementId", "book").put("role", "button").put("fix", "Bigger").put("picture", true)
        .put("place", JSONObject().put("box", JSONArray("[20,600,120,40]")).put("view", JSONArray("[400,800]")).put("look", look.joinToString(" ")))
        .put("screen", JSONArray().put("Appointments").put("MainActivity")).put("platform", "android"))
      .put(JSONObject().put("id", "../etc").put("title", "x"))
      .put(JSONObject().put("id", "n_ios001").put("title", "Luna").put("state", "weird").put("label", "Luna").put("screen", JSONArray().put("Patients")).put("platform", "ios"))))
    assertEquals(listOf("n_abc123", "n_ios001"), fetched.map { it.id })
    assertEquals(book, fetched[0].box)
    assertEquals(look, fetched[0].look)
    assertEquals("incoming", fetched[1].state)
    assertTrue(fetched[1].then.otherPlatform)

    val mine = Place.own(JSONObject().put("node", "n_abc123").put("key", "0123456789ABCDEF0123").put("text", "Book is easy to miss")
      .put("element", JSONObject().put("role", "button").put("label", "Book a visit").put("id", "book").put("component", "MainActivity"))
      .put("screen", "Appointments").put("place", Place.record(book, view, null, look)))!!
    val waiting = Place.own(JSONObject().put("key", "FEDCBA9876543210FEDC").put("text", "Offline one").put("screen", "Settings"), waiting = true)!!
    assertEquals("w-FEDCBA9876543210FEDC", waiting.id)
    // At the relay, without its card id yet: left out.
    assertNull(Place.own(JSONObject().put("key", "FEDCBA9876543210FEDC").put("text", "At the relay")))
    val all = Place.merge(listOf(mine, waiting), fetched)
    assertEquals(3, all.size)
    val merged = all.first { it.id == "n_abc123" }
    // grndwrk's state, the phone's words for the element.
    assertEquals("ready", merged.state)
    assertEquals("Book a visit", merged.label)
    assertTrue(merged.own)
    assertTrue(Place.onScreen(merged, listOf("appointments")))
    // By its name without a trailing View, Screen and the like, as iOS matches it.
    assertTrue(Place.sameScreen(listOf("PatientsScreen"), listOf("Patients")))
    assertTrue(Place.sameScreen(listOf("BookingViewController"), listOf("booking")))
    assertFalse(Place.onScreen(merged, listOf("Settings")))
  }

  @Test fun words() {
    assertEquals("3 comments on this screen", PlaceWords.onThisScreen(3))
    assertEquals("1 comment on this screen", PlaceWords.onThisScreen(1))
    assertEquals("On this screen · 3", PlaceWords.overviewRow(3))
    assertEquals("3 here · 1 not found · 5 on other screens", PlaceWords.capsule(3, 1, 5))
    assertEquals("3 here", PlaceWords.capsule(3, 0, 0))
    assertEquals("3 comments here, 1 not found.", PlaceWords.capsuleSpoken(3, 1))
    assertEquals("1 comment here.", PlaceWords.capsuleSpoken(1, 0))
    assertEquals("Patients · 3", PlaceWords.screenCount("Patients", 3))
    assertEquals("1 of 3", PlaceWords.position(0, 3))
    assertEquals("On the button “Book”", PlaceWords.on("button", "Book"))
    assertEquals("Your area “Bella · Vaccination”", PlaceWords.on("area", "Bella · Vaccination"))
    assertEquals("On the element", PlaceWords.on(null, ""))
    assertEquals("Changed since the comment. It said “Book”, now “Book a visit”.", PlaceWords.changed("Book", "Book a visit", false))
    assertEquals("Changed since the comment. It said “Book”, now “Book a visit”. That may be the fix.", PlaceWords.changed("Book", "Book a visit", true))
    assertEquals("Comment 1 of 3, on the button Book, fix ready to test.", PlaceWords.pinSpoken(0, 3, PlaceWords.on("button", "Book"), "ready"))
    assertEquals("Comment 2 of 3, on the button Book, incoming. Changed or moved since. And 1 more here.", PlaceWords.pinSpoken(1, 3, PlaceWords.on("button", "Book"), "incoming", differs = true, more = 1))
    assertEquals(PlaceWords.LOOKS_DIFFERENT, PlaceWords.result(Place.Verdict(Place.Result.SCREEN_CHANGED), "Book", "incoming"))
    assertEquals("Open Patients yourself. The pins show when you are there.", PlaceWords.openYourself("Patients"))
    assertEquals("Looking for 1 comment · Patients", PlaceWords.lookingFor(1, "Patients"))
    assertEquals("Ready to test", PlaceWords.status("ready"))
    assertEquals("Fix proposed", PlaceWords.status("proposed"))
    assertEquals("Made on an iPhone.", PlaceWords.madeOn("ios"))
    assertNull(PlaceWords.madeOn("android"))
    assertEquals("3 Dec", Place.day("2026-12-03T10:00:00Z"))
    assertEquals("As it looked on 3 Dec", PlaceWords.asItLookedOn(Place.day("2026-12-03")))
    assertNull(PlaceWords.result(Place.Verdict(Place.Result.MATCHES), "Book", "ready"))
    // Never the dashes.
    val all = listOf(PlaceWords.NOT_HERE, PlaceWords.LOOKS_DIFFERENT, PlaceWords.BEFORE_PLACE, PlaceWords.MOVED, PlaceWords.NOT_ANSWERING, PlaceWords.COULD_NOT_GET)
    assertTrue(all.none { it.contains('–') || it.contains('—') })
  }
}
