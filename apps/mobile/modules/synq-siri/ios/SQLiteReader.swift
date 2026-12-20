import SQLite3
import Foundation

/// A read-only SQLite connection, for reading the library and the preferences
/// while JavaScript (expo-sqlite, WAL) may have them open too.
final class SQLiteReader {
  private let db: OpaquePointer

  init?(path: String) {
    guard FileManager.default.fileExists(atPath: path) else { return nil }
    var handle: OpaquePointer?
    guard sqlite3_open_v2(path, &handle, SQLITE_OPEN_READONLY, nil) == SQLITE_OK, let handle else {
      sqlite3_close(handle)
      return nil
    }
    sqlite3_busy_timeout(handle, 2000)
    db = handle
  }

  deinit {
    sqlite3_close(db)
  }

  /// Whether `table` has `column`: a database the app hasn't migrated yet
  /// (just after an update, before it first opens) can lack a new one.
  func hasColumn(_ table: String, _ column: String) -> Bool {
    var found = false
    each("SELECT 1 FROM pragma_table_info(?) WHERE name = ?", [table, column]) { _ in found = true }
    return found
  }

  /// Runs `sql` with `bindings` (Int or String) and calls `read` for each row.
  func each(_ sql: String, _ bindings: [Any] = [], _ read: (SQLiteRow) -> Void) {
    var statement: OpaquePointer?
    guard sqlite3_prepare_v2(db, sql, -1, &statement, nil) == SQLITE_OK, let statement else {
      sqlite3_finalize(statement)
      return
    }
    defer { sqlite3_finalize(statement) }
    for (offset, value) in bindings.enumerated() {
      let index = Int32(offset + 1)
      switch value {
      case let number as Int:
        sqlite3_bind_int64(statement, index, Int64(number))
      case let text as String:
        sqlite3_bind_text(statement, index, text, -1, SQLITE_TRANSIENT_DESTRUCTOR)
      default:
        sqlite3_bind_null(statement, index)
      }
    }
    while sqlite3_step(statement) == SQLITE_ROW {
      read(SQLiteRow(statement: statement))
    }
  }
}

/// SQLite copies bound text (`SQLITE_TRANSIENT`, a macro Swift can't import).
private let SQLITE_TRANSIENT_DESTRUCTOR = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

struct SQLiteRow {
  let statement: OpaquePointer

  func int(_ column: Int32) -> Int? {
    sqlite3_column_type(statement, column) == SQLITE_NULL
      ? nil : Int(sqlite3_column_int64(statement, column))
  }

  func text(_ column: Int32) -> String? {
    guard let pointer = sqlite3_column_text(statement, column) else { return nil }
    return String(cString: pointer)
  }
}
