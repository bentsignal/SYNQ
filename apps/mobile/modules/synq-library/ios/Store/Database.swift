import Foundation

// expo-sqlite's SQLite, never the system's. JavaScript holds library.db and
// preferences.db open through expo-sqlite, which bundles its own SQLite with
// every function renamed `exsqlite3_*`; a plain `sqlite3_*` call links the
// system's copy instead. Two copies in one process don't see each other's
// locks: each native close checkpointed the WAL under JavaScript's open
// connection, which then read stale, mixed pages until the app restarted
// (sqlite.org/howtocorrupt.html, 2.2.1). `native-sqlite.test.ts` keeps any
// other native code from calling the system's.
#if canImport(ExpoSQLite)
import ExpoSQLite
#elseif os(macOS)
// The Swift package's tests (`pnpm test:swift`) have no expo-sqlite; the
// system SQLite stands in, under expo's names.
import SQLite3
private let exsqlite3_bind_double = sqlite3_bind_double
private let exsqlite3_bind_int64 = sqlite3_bind_int64
private let exsqlite3_bind_null = sqlite3_bind_null
private let exsqlite3_bind_text = sqlite3_bind_text
private let exsqlite3_busy_timeout = sqlite3_busy_timeout
private let exsqlite3_changes = sqlite3_changes
private let exsqlite3_close = sqlite3_close
private let exsqlite3_close_v2 = sqlite3_close_v2
private let exsqlite3_column_double = sqlite3_column_double
private let exsqlite3_column_int64 = sqlite3_column_int64
private let exsqlite3_column_text = sqlite3_column_text
private let exsqlite3_column_type = sqlite3_column_type
private let exsqlite3_errmsg = sqlite3_errmsg
private let exsqlite3_finalize = sqlite3_finalize
private let exsqlite3_last_insert_rowid = sqlite3_last_insert_rowid
private let exsqlite3_open_v2 = sqlite3_open_v2
private let exsqlite3_prepare_v2 = sqlite3_prepare_v2
private let exsqlite3_step = sqlite3_step
#else
#error("SynqLibrary must link ExpoSQLite: the app's SQLite is expo-sqlite's.")
#endif

public struct SQLiteError: Error, CustomStringConvertible {
  public var message: String
  public var description: String { message }
}

/// A connection to an existing database file; never creates one. JavaScript
/// (expo-sqlite, WAL) may have the same file open and be writing to it.
public final class Database {
  private var handle: OpaquePointer?

  public init?(url: URL, readOnly: Bool) {
    guard FileManager.default.fileExists(atPath: url.path) else { return nil }
    // Read-write even to read: a read-only connection can't open a WAL
    // database whose `-shm` file isn't there yet. `query_only` keeps reads reads.
    guard exsqlite3_open_v2(url.path, &handle, SQLITE_OPEN_READWRITE | SQLITE_OPEN_NOMUTEX, nil) == SQLITE_OK else {
      exsqlite3_close(handle)
      handle = nil
      return nil
    }
    // JavaScript may be writing at the same moment.
    exsqlite3_busy_timeout(handle, 3000)
    try? run(readOnly ? "PRAGMA query_only = ON" : "PRAGMA foreign_keys = ON")
  }

  deinit {
    exsqlite3_close_v2(handle)
  }

  /// Rows the last statement inserted, updated, or deleted.
  public var changes: Int { Int(exsqlite3_changes(handle)) }

  public var lastInsertedId: Int { Int(exsqlite3_last_insert_rowid(handle)) }

  public func run(_ sql: String, _ args: [Any?] = []) throws {
    let statement = try prepare(sql, args)
    defer { exsqlite3_finalize(statement) }
    let result = exsqlite3_step(statement)
    guard result == SQLITE_DONE || result == SQLITE_ROW else { throw error() }
  }

  public func rows<T>(_ sql: String, _ args: [Any?] = [], map: (Row) throws -> T) throws -> [T] {
    let statement = try prepare(sql, args)
    defer { exsqlite3_finalize(statement) }
    var results: [T] = []
    while true {
      let result = exsqlite3_step(statement)
      if result == SQLITE_DONE { break }
      guard result == SQLITE_ROW else { throw error() }
      results.append(try map(Row(statement: statement)))
    }
    return results
  }

  /// Whether `table` has `column`: native code can run on a database the app
  /// hasn't migrated yet, before its first launch after an update.
  public func hasColumn(_ table: String, _ column: String) -> Bool {
    let found = try? rows("SELECT 1 FROM pragma_table_info(?) WHERE name = ?", [table, column]) { _ in true }
    return found?.isEmpty == false
  }

  /// Runs `body` in one transaction, taking the write lock up front so a
  /// write from JavaScript waits (busy timeout) rather than failing halfway.
  /// Rolls back when it throws.
  public func transaction<T>(_ body: () throws -> T) throws -> T {
    try run("BEGIN IMMEDIATE")
    do {
      let value = try body()
      try run("COMMIT")
      return value
    } catch {
      try? run("ROLLBACK")
      throw error
    }
  }

  private func prepare(_ sql: String, _ args: [Any?]) throws -> OpaquePointer? {
    var statement: OpaquePointer?
    guard exsqlite3_prepare_v2(handle, sql, -1, &statement, nil) == SQLITE_OK else { throw error() }
    for (offset, arg) in args.enumerated() {
      let index = Int32(offset + 1)
      switch arg {
      case let value as Int:
        exsqlite3_bind_int64(statement, index, Int64(value))
      case let value as Double:
        exsqlite3_bind_double(statement, index, value)
      case let value as String:
        exsqlite3_bind_text(statement, index, value, -1, SQLITE_TRANSIENT_DESTRUCTOR)
      default:
        exsqlite3_bind_null(statement, index)
      }
    }
    return statement
  }

  private func error() -> SQLiteError {
    SQLiteError(message: String(cString: exsqlite3_errmsg(handle)!))
  }
}

public struct Row {
  let statement: OpaquePointer?

  public func isNull(_ column: Int32) -> Bool {
    exsqlite3_column_type(statement, column) == SQLITE_NULL
  }

  public func int(_ column: Int32) -> Int {
    Int(exsqlite3_column_int64(statement, column))
  }

  public func double(_ column: Int32) -> Double {
    exsqlite3_column_double(statement, column)
  }

  public func text(_ column: Int32) -> String? {
    guard let pointer = exsqlite3_column_text(statement, column) else { return nil }
    return String(cString: pointer)
  }
}

/// SQLite copies bound text before `bind` returns (`SQLITE_TRANSIENT`, a macro
/// Swift can't import).
private let SQLITE_TRANSIENT_DESTRUCTOR = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
