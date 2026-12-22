import Foundation

/// The player session JavaScript keeps (`synq.player.session`,
/// `StoredSession` in `src/features/player/session.ts`), in the kv store it
/// keeps small values in (`~/lib/kv`: expo-sqlite's
/// `SQLiteStorage("preferences.db")`, one `storage` table).
public enum SessionStore {
  public static let key = "synq.player.session"

  private static var url: URL {
    documentsURL.appendingPathComponent("SQLite/preferences.db")
  }

  public static func read() -> [String: Any]? {
    guard let db = Database(url: url, readOnly: true),
      let raw = try? db.rows("SELECT value FROM storage WHERE key = ?1", [key], map: { $0.text(0) }).first,
      let data = raw?.data(using: .utf8)
    else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
  }

  public static func write(_ session: [String: Any]) {
    guard let db = Database(url: url, readOnly: false),
      let data = try? JSONSerialization.data(withJSONObject: session),
      let json = String(data: data, encoding: .utf8)
    else { return }
    try? db.run(
      "INSERT INTO storage (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [key, json]
    )
  }
}
