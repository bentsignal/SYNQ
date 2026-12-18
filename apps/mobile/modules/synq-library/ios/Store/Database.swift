import Foundation
import SQLite3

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
    guard sqlite3_open_v2(url.path, &handle, SQLITE_OPEN_READWRITE | SQLITE_OPEN_NOMUTEX, nil) == SQLITE_OK else {
      sqlite3_close(handle)
      handle = nil
      return nil
    }
    // JavaScript may be writing at the same moment.
    sqlite3_busy_timeout(handle, 3000)
    try? run(readOnly ? "PRAGMA query_only = ON" : "PRAGMA foreign_keys = ON")
  }

  deinit {
    sqlite3_close_v2(handle)
  }

  /// Rows the last statement inserted, updated, or deleted.
  public var changes: Int { Int(sqlite3_changes(handle)) }

  public var lastInsertedId: Int { Int(sqlite3_last_insert_rowid(handle)) }

  public func run(_ sql: String, _ args: [Any?] = []) throws {
    let statement = try prepare(sql, args)
    defer { sqlite3_finalize(statement) }
    let result = sqlite3_step(statement)
    guard result == SQLITE_DONE || result == SQLITE_ROW else { throw error() }
  }

  public func rows<T>(_ sql: String, _ args: [Any?] = [], map: (Row) throws -> T) throws -> [T] {
    let statement = try prepare(sql, args)
    defer { sqlite3_finalize(statement) }
    var results: [T] = []
    while true {
      let result = sqlite3_step(statement)
      if result == SQLITE_DONE { break }
      guard result == SQLITE_ROW else { throw error() }
      results.append(try map(Row(statement: statement)))
    }
    return results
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
    guard sqlite3_prepare_v2(handle, sql, -1, &statement, nil) == SQLITE_OK else { throw error() }
    for (offset, arg) in args.enumerated() {
      let index = Int32(offset + 1)
      switch arg {
      case let value as Int:
        sqlite3_bind_int64(statement, index, Int64(value))
      case let value as Double:
        sqlite3_bind_double(statement, index, value)
      case let value as String:
        sqlite3_bind_text(statement, index, value, -1, SQLITE_TRANSIENT_DESTRUCTOR)
      default:
        sqlite3_bind_null(statement, index)
      }
    }
    return statement
  }

  private func error() -> SQLiteError {
    SQLiteError(message: String(cString: sqlite3_errmsg(handle)))
  }
}

public struct Row {
  let statement: OpaquePointer?

  public func isNull(_ column: Int32) -> Bool {
    sqlite3_column_type(statement, column) == SQLITE_NULL
  }

  public func int(_ column: Int32) -> Int {
    Int(sqlite3_column_int64(statement, column))
  }

  public func double(_ column: Int32) -> Double {
    sqlite3_column_double(statement, column)
  }

  public func text(_ column: Int32) -> String? {
    guard let pointer = sqlite3_column_text(statement, column) else { return nil }
    return String(cString: pointer)
  }
}

/// SQLite copies bound text before `bind` returns (`SQLITE_TRANSIENT`, a macro
/// Swift can't import).
private let SQLITE_TRANSIENT_DESTRUCTOR = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
