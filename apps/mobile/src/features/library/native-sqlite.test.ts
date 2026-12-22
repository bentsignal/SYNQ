import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

/**
 * Native code must open the library through expo-sqlite's SQLite
 * (`exsqlite3_*`, `modules/synq-library/ios/Store/Database.swift`), never the
 * system's (`import SQLite3`, `sqlite3_*`). JavaScript holds library.db open
 * through expo-sqlite, and two copies of SQLite in one process don't see each
 * other's locks: after every native write, JavaScript read stale, mixed pages
 * until the app restarted.
 */
const ROOT = path.resolve(import.meta.dirname, "../../../../..");
const NATIVE_DIRS = ["apps/mobile/modules", "packages"];
const DATABASE = "apps/mobile/modules/synq-library/ios/Store/Database.swift";
const SYSTEM_SQLITE = /\bimport SQLite3\b|(?<![\w])sqlite3_[a-z]\w*\s*\(/;

/**
 * Build output, dependencies, and the Swift package's macOS tests, which make
 * their fixture databases with the system SQLite.
 */
const SKIPPED = new Set(["node_modules", ".build", "Pods", "Tests"]);

function swiftFiles(dir: string) {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".swift"))
    .filter((file) => !file.split(path.sep).some((part) => SKIPPED.has(part)))
    .map((file) => path.join(dir, file));
}

/** Database.swift's macOS stand-in for `swift test`, where expo-sqlite isn't. */
function withoutMacOSStandIn(source: string) {
  return source.replace(/#elseif os\(macOS\)[\s\S]*?#else\n/, "");
}

void test("native code calls expo-sqlite's SQLite, never the system's", () => {
  const offenders = NATIVE_DIRS.flatMap((dir) =>
    swiftFiles(path.join(ROOT, dir)),
  ).filter((file) => {
    const source = readFileSync(file, "utf8");
    const checked =
      path.relative(ROOT, file) === DATABASE
        ? withoutMacOSStandIn(source)
        : source;
    return SYSTEM_SQLITE.test(checked);
  });
  assert.deepEqual(
    offenders.map((file) => path.relative(ROOT, file)),
    [],
    "Use the Database in modules/synq-library (expo-sqlite's exsqlite3_*).",
  );
});

void test("the store uses expo-sqlite's SQLite in the app", () => {
  const source = readFileSync(path.join(ROOT, DATABASE), "utf8");
  assert.match(source, /#if canImport\(ExpoSQLite\)\nimport ExpoSQLite\n/);
  assert.match(source, /exsqlite3_open_v2\(/);
});
