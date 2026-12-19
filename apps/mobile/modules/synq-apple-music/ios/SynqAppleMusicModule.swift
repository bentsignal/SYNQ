import ExpoModulesCore
import SynqAudio

/// Apple Music for JavaScript: access, the library, the catalog, and adding
/// to the library. Playback isn't here: SYNQ's engine plays Apple Music
/// songs through the stream player `SynqAppleMusicAppDelegate` gives it.
public final class SynqAppleMusicModule: Module {
  static var simulated: Bool {
    #if targetEnvironment(simulator)
    return true
    #else
    return false
    #endif
  }

  static let source: AppleMusicSource = {
    #if targetEnvironment(simulator)
    return SimulatedSource()
    #else
    return MusicKitSource()
    #endif
  }()

  public func definition() -> ModuleDefinition {
    Name("SynqAppleMusic")

    Constants(["simulated": Self.simulated])

    Function("authorizationStatus") {
      Self.source.authorizationStatus()
    }

    AsyncFunction("requestAuthorization") { () async -> String in
      await Self.source.requestAuthorization()
    }

    AsyncFunction("subscription") { () async -> [String: Any?] in
      await Self.source.subscription().dictionary
    }

    AsyncFunction("librarySongs") { () async throws -> [[String: Any?]] in
      try await Self.source.librarySongs().map(\.dictionary)
    }

    AsyncFunction("libraryPlaylists") { () async throws -> [[String: Any?]] in
      try await Self.source.libraryPlaylists().map(\.dictionary)
    }

    AsyncFunction("search") { (term: String, limit: Int) async throws -> [String: Any?] in
      try await Self.source.search(term, limit: limit).dictionary
    }

    AsyncFunction("album") { (id: String) async throws -> [String: Any?]? in
      guard let (album, songs) = try await Self.source.album(id) else { return nil }
      return ["album": album.dictionary, "songs": songs.map(\.dictionary)]
    }

    AsyncFunction("artist") { (id: String) async throws -> [String: Any?]? in
      guard let (artist, songs, albums) = try await Self.source.artist(id) else { return nil }
      return ["artist": artist.dictionary, "songs": songs.map(\.dictionary), "albums": albums.map(\.dictionary)]
    }

    AsyncFunction("check") { () async -> [String: Any?] in
      await MusicKitCheck.run()
    }

    /// What SYNQ asked of MusicKit's player and what it reported, lately.
    AsyncFunction("log") { () async -> String in
      await AppleMusicLog.shared.text
    }

    AsyncFunction("addToLibrary") { (ids: [String]) async throws in
      try await Self.source.addToLibrary(ids)
    }
  }
}

/// Gives the engine its Apple Music player at launch, before anything plays,
/// so CarPlay and Siri (which can start SYNQ without JavaScript) have it too.
public final class SynqAppleMusicAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    MainActor.assumeIsolated {
      PlaybackHub.shared.makeStreamPlayer = {
        #if targetEnvironment(simulator)
        return SimulatedStreamPlayer()
        #else
        return MusicKitStreamPlayer()
        #endif
      }
    }
    return true
  }
}
