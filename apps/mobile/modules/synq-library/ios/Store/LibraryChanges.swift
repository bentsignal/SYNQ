import Foundation

/// Native code wrote to the library (CarPlay, Siri, Shortcuts). While
/// JavaScript runs, `SynqLibraryModule` passes it on as a `change` event and
/// the library's queries refresh (`src/features/library/native-changes.ts`).
public enum LibraryChanges {
  public static let notification = Notification.Name("SynqLibraryChanged")

  public static func post() {
    NotificationCenter.default.post(name: notification, object: nil)
  }
}
