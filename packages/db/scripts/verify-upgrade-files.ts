/**
 * The file checks of `verify-upgrade.ts`: 2.5.2's files after 3.x named them,
 * and the check runner.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { drizzle } from "drizzle-orm/expo-sqlite/driver";

import {
  LEGACY_LIBRARY_FOLDERS,
  LIBRARY_FOLDERS,
} from "../src/library/file-names.ts";
import * as schema from "../src/schema.ts";
import { dumpLibrary } from "../src/testing/dump-library.ts";
import { assertSongFilesOnDisk } from "../src/testing/real-fixture-assert.ts";
import { BUNDLE_ID } from "../src/testing/synthetic-install.ts";

/** The 2.5.2 folders whose files 3.x keeps (named, for the library's). */
const LEGACY_ROOTS = [
  "Documents",
  join("Library", "Application Support", BUNDLE_ID),
];

/** Files 3.0 adds next to 2.5.2's, which the legacy check allows. */
export const NEW_FILE =
  /^Documents\/SQLite\/(library|preferences)\.db(-wal|-shm|-journal)?$/;

/** In 2.5.2's id folders: the library's files, which 3.x names. */
function isLibraryFile(path: string) {
  return LEGACY_LIBRARY_FOLDERS.some((folder) =>
    path.startsWith(`Documents/${folder}/`),
  );
}

/** Where 3.x names them. */
function isNamedFile(path: string) {
  return Object.values(LIBRARY_FOLDERS).some((folder) =>
    path.startsWith(`Documents/${folder}/`),
  );
}

/** PostHog's own files (2.5.2's SDK wrote them): not library data. */
const ANALYTICS_FILE = /^(\.posthog-rn\.json|posthog\.)/;

/**
 * sha256 of every file under the legacy roots but PostHog's, keyed by raw
 * relative path.
 */
export function hashLegacyFiles(container: string) {
  const files = new Map<string, string>();
  function walk(relative: string) {
    const absolute = join(container, relative);
    if (!existsSync(absolute)) return;
    if (statSync(absolute).isDirectory()) {
      for (const name of readdirSync(absolute)) {
        if (!ANALYTICS_FILE.test(name)) walk(join(relative, name));
      }
      return;
    }
    files.set(
      relative,
      createHash("sha256").update(readFileSync(absolute)).digest("hex"),
    );
  }
  for (const root of LEGACY_ROOTS) walk(root);
  return files;
}

/** Widens `JSON.parse`'s `any`, so callers check what they read. */
export function asUnknown(value: unknown) {
  return value;
}

export function readJsonFile(path: string) {
  return asUnknown(JSON.parse(readFileSync(path, "utf8")));
}

let failures = 0;

export function check(name: string, run: () => string | void) {
  try {
    const note = run();
    console.log(`PASS ${name}${note ? `: ${note}` : ""}`);
  } catch (error) {
    failures += 1;
    const message = error instanceof Error ? error.message : String(error);
    console.log(`FAIL ${name}\n${message.replace(/^/gm, "     ")}`);
  }
}

export function legacyManifest(runDir: string) {
  const stored = readJsonFile(join(runDir, "legacy-files.json"));
  assert.ok(typeof stored === "object" && stored !== null);
  return new Map(
    Object.entries(stored).map(([path, hash]) => [path, String(hash)]),
  );
}

export function checkLegacyFiles(container: string, runDir: string) {
  check("2.5.2's other files are untouched", () => {
    const before = legacyManifest(runDir);
    const after = hashLegacyFiles(container);
    const changed = [...before].filter(
      ([path, hash]) => !isLibraryFile(path) && after.get(path) !== hash,
    );
    const added = [...after.keys()].filter((path) => !before.has(path));
    assert.deepEqual(changed, [], "changed or missing legacy files");
    assert.deepEqual(
      added.filter((path) => !NEW_FILE.test(path) && !isNamedFile(path)),
      [],
      "unexpected new files",
    );
    assert.deepEqual(
      [...after.keys()].filter(isLibraryFile),
      [],
      "files left in 2.5.2's id folders",
    );
    return `${before.size} files before; 3.x added ${added.length}`;
  });
}

export const COVER_TABLES = [
  ["songs", schema.songs],
  ["albums", schema.albums],
  ["artists", schema.artists],
  ["playlists", schema.playlists],
] as const;

/** Each song's audio is its 2.5.2 file, named, byte for byte. */
export function checkSongFiles(
  db: ReturnType<typeof drizzle<typeof schema>>,
  documents: string,
  legacy: ReadonlyMap<string, string>,
) {
  const legacyPaths = new Map<number, string>();
  check(
    "every song's audio is its 2.5.2 file, byte for byte, in Songs/",
    () => {
      assertSongFilesOnDisk(db, documents);
      for (const song of dumpLibrary(db).songs) {
        const prefix = `Documents/library/${song.id}/`;
        const [path, hash] =
          [...legacy].find(
            ([candidate]) =>
              candidate.startsWith(prefix) &&
              !/\/cover_(full|small)\.jpg$/u.test(candidate),
          ) ?? [];
        assert.ok(path && hash, `song ${song.id} had a 2.5.2 file`);
        const filePath = song.filePath ?? "";
        assert.ok(filePath.startsWith(`${LIBRARY_FOLDERS.songs}/`), filePath);
        const now = createHash("sha256")
          .update(readFileSync(join(documents, filePath)))
          .digest("hex");
        assert.equal(now, hash, `song ${song.id}: ${song.filePath}`);
        legacyPaths.set(song.id, path.slice("Documents/".length));
      }
      return `${legacyPaths.size} songs`;
    },
  );
  return legacyPaths;
}

/** Every cover is one JPEG in its named folder. */
export function checkCovers(
  db: ReturnType<typeof drizzle<typeof schema>>,
  documents: string,
) {
  check("every cover is one named JPEG", () => {
    let covers = 0;
    for (const [name, table] of COVER_TABLES) {
      const rows = db
        .select({
          id: table.id,
          path: table.artworkPath,
          version: table.artworkVersion,
        })
        .from(table)
        .all();
      for (const row of rows.filter((r) => r.version !== null)) {
        assert.ok(row.path, `${name} ${row.id} has a cover file`);
        const bytes = readFileSync(join(documents, row.path));
        assert.ok(
          bytes[0] === 0xff && bytes[1] === 0xd8,
          `${row.path} is a JPEG`,
        );
        covers += 1;
      }
    }
    return `${covers} covers`;
  });
}

/** How many checks failed. */
export function failureCount() {
  return failures;
}
