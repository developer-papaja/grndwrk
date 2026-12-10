import SwiftUI
#if DEBUG
import GrndwrkFeedback
#endif

/// A small app to try GrndwrkFeedback on in the Simulator: two screens, a sheet with a text field,
/// and `openScreen`, so guided testing can take the person to a step's screen.
@main
struct VetClinicApp: App {
  @StateObject private var router = Router.shared

  init() {
    #if DEBUG
    // GRNDWRK_SERVER: grndwrk somewhere else than localhost:7777, like http://localhost:7915.
    let server = ProcessInfo.processInfo.environment["GRNDWRK_SERVER"].flatMap(URL.init(string:))
    GrndwrkFeedback.start(server: server)
    GrndwrkFeedback.openScreen = { name in
      switch name.lowercased() {
      case "appointments": Router.shared.show(nil); return true
      case "patients": Router.shared.show("Patients"); return true
      default: return false
      }
    }
    #endif
  }

  var body: some Scene {
    WindowGroup {
      NavigationStack(path: $router.path) {
        AppointmentsView()
          .navigationDestination(for: String.self) { _ in PatientsView() }
      }
    }
  }
}

@MainActor
final class Router: ObservableObject {
  static let shared = Router()
  @Published var path: [String] = []
  @Published var booking = false

  func show(_ screen: String?) {
    booking = false
    path = screen.map { [$0] } ?? []
  }
}

struct AppointmentsView: View {
  @ObservedObject private var router = Router.shared
  @State private var booked: String?
  /// For trying "Comments here" (n_ycyesy): VET_BOOK_LABEL renames Book (a change since a comment),
  /// VET_MORE_VISITS=1 adds two visits above it (it moves, and a comment on one of them is gone without it).
  private let env = ProcessInfo.processInfo.environment

  var body: some View {
    List {
      Section("Today") {
        Label("Bella, 09:00, vaccination", systemImage: "pawprint")
        Label("Max, 10:30, check-up", systemImage: "pawprint")
        if env["VET_MORE_VISITS"] == "1" {
          Label("Milo, 11:00, dental", systemImage: "pawprint")
          Label("Luna, 12:00, booster", systemImage: "pawprint")
        }
        if let booked { Label("New visit: \(booked)", systemImage: "calendar.badge.plus").accessibilityIdentifier("booked") }
      }
      Section {
        Button(env["VET_BOOK_LABEL"] ?? "Book") { router.booking = true }.accessibilityIdentifier("book")
        NavigationLink("Patients", value: "Patients")
      }
    }
    .navigationTitle("Appointments")
    .sheet(isPresented: $router.booking) {
      BookView { day in
        booked = day
        router.booking = false
      }
    }
  }
}

struct BookView: View {
  var picked: (String) -> Void
  @State private var notes = ""
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Form {
        Section("Day") {
          Button("Today") { picked("Today") }
          Button("Tomorrow") { picked("Tomorrow") }
        }
        Section("Notes") { TextField("Notes for the vet", text: $notes) }
      }
      .navigationTitle("Book a visit")
      .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
    }
  }
}

struct PatientsView: View {
  var body: some View {
    List {
      ForEach(["Bella", "Max", "Luna"], id: \.self) { name in
        Button(name) {}.accessibilityIdentifier("patient-\(name.lowercased())")
      }
    }
    .navigationTitle("Patients")
  }
}
