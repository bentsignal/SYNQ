import Foundation
import MusicKit

/// What stands between SYNQ and Apple Music, in words: the same checks on
/// a phone and in the simulator, which can reach the catalog but not play.
enum MusicKitCheck {
  /// Each check is "ok" or what went wrong.
  static func run() async -> [String: Any?] {
    var result: [String: Any?] = [
      "authorization": MusicKitSource.name(MusicAuthorization.currentStatus),
    ]
    do {
      _ = try await DefaultMusicTokenProvider().developerToken(options: .ignoreCache)
      result["developerToken"] = "ok"
    } catch {
      result["developerToken"] = describe(error)
    }
    do {
      var request = MusicCatalogSearchRequest(term: "love", types: [Song.self])
      request.limit = 1
      _ = try await request.response()
      result["catalog"] = "ok"
    } catch {
      result["catalog"] = describe(error)
    }
    if let subscription = try? await MusicSubscription.current {
      result["canPlayCatalogContent"] = subscription.canPlayCatalogContent
    }
    return result
  }

  static func describe(_ error: Error) -> String {
    if let error = error as? MusicTokenRequestError {
      return "\(error.rawValue): \(error.errorDescription ?? "")"
    }
    return "\(type(of: error)): \(error.localizedDescription)"
  }
}
