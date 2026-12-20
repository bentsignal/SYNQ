/**
 * Naming a 2.5.2 library (docs/rewrite.md → On disk): the captured install
 * ends up in `Songs/` and the cover folders with every file's bytes as they
 * were, and a backup of a named library restores named.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import { importLegacyLibrary, LEGACY_DB_PATH } from "../legacy/index.ts";
import { songs } from "../schema.ts";
import { dumpLibrary } from "../testing/dump-library.ts";
import { listTree, nodeLibraryFiles } from "../testing/library-files.ts";
import { library, merge, read, T } from "../testing/merge-fixture.ts";
import { nodeFileSystem, openLegacyDatabaseFile } from "../testing/node-fs.ts";
import { openTestLibraryDb } from "../testing/node-sqlite.ts";
import { pending, songsLibrary } from "../testing/organize-fixture.ts";
import { organizeLibraryFiles } from "./organize.ts";

const fixture = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../fixtures/legacy-2.5.2/container/Documents",
);

function hash(path: string) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** Each song's audio bytes, by id. */
function audioHashes(db: LibraryDb, root: string) {
  return new Map(
    dumpLibrary(db)
      .songs.filter((song) => song.filePath !== null)
      .map((song) => [song.id, hash(join(root, song.filePath ?? ""))]),
  );
}

/** The library without where its files are. */
function withoutPaths(db: LibraryDb) {
  const dump = dumpLibrary(db);
  return {
    ...dump,
    albums: dump.albums.map(({ artworkPath: _path, ...row }) => row),
    artists: dump.artists.map(({ artworkPath: _path, ...row }) => row),
    playlists: dump.playlists.map(({ artworkPath: _path, ...row }) => row),
    songs: dump.songs.map(
      ({ artworkPath: _path, filePath: _file, ...row }) => row,
    ),
  };
}

void describe("the captured 2.5.2 install", () => {
  void test("is named, with every file's bytes as they were, and nothing left behind", async (t) => {
    const root = mkdtempSync(join(tmpdir(), "synq-organize-"));
    t.after(() => rmSync(root, { force: true, recursive: true }));
    cpSync(fixture, root, { recursive: true });
    // 2.5.2 made a folder for anything it showed; git keeps no empty ones.
    for (const folder of ["albums/4", "artists/7", "playlists/4"]) {
      mkdirSync(join(root, folder), { recursive: true });
    }
    const { db } = await openTestLibraryDb();
    const legacy = openLegacyDatabaseFile(join(root, LEGACY_DB_PATH));
    await importLegacyLibrary({
      asyncStorage: null,
      fs: nodeFileSystem,
      legacyDb: legacy.legacyDb,
      now: T,
      root,
      source: "install",
      targetDb: db,
    });
    legacy.close();
    const audio = audioHashes(db, root);
    const covers = {
      album1: hash(join(root, "albums/1/cover_full.jpg")),
      artist1: hash(join(root, "artists/1/cover_full.jpg")),
      playlist3: hash(join(root, "playlists/3/cover_full.jpg")),
      song10: hash(join(root, "library/10/cover_full.jpg")),
    };
    const before = withoutPaths(db);

    const { moved } = await organizeLibraryFiles(db, nodeLibraryFiles(root));

    assert.equal(moved, 25);
    assert.deepEqual(listTree(root), [
      "Album Covers/Marlow, The Architect, Neon Coast - Blueprints.jpg",
      "Album Covers/Neon Coast, Mira Vale, Lúa Moreno, Kaito Mori - Night Drive.jpg",
      "Album Covers/Saoirse Ní Bhriain - Glass Garden.jpg",
      "Artist Photos/Neon Coast.jpg",
      "Playlist Covers/Late Night.jpg",
      "SQLite/synq.db",
      "Song Covers/Lúa Moreno, Mira Vale - Café Ünïcødé.jpg",
      "Songs/Kaito Mori, Mira Vale, Lúa Moreno - 東京の夜 (Tokyo Night).m4a",
      "Songs/LOUD.MP3",
      "Songs/Lúa Moreno, Mira Vale - Café Ünïcødé.mp3",
      "Songs/Marlow, The Architect - Foundations.m4a",
      "Songs/Marlow, The Architect - Keystone.m4a",
      "Songs/Marlow, The Architect, Neon Coast - Scaffold & Steel.m4a",
      "Songs/Mira Vale - Interlude.mp3",
      "Songs/Mira Vale, Lúa Moreno - Lost Signal.mp3",
      "Songs/Neon Coast - Exit 9 (Ending).mp3",
      "Songs/Neon Coast - Headlights.mp3",
      "Songs/Neon Coast - Static Bloom (2024 Remaster).mp3",
      "Songs/Neon Coast, Mira Vale, Lúa Moreno - Overpass.mp3",
      "Songs/Neon Coast, Mira Vale, Lúa Moreno, Kaito Mori - An Extremely Long Song Title That Should Definitely Truncate In Every List Row (Extended Mix).m4a",
      "Songs/No Tags At All.mp3",
      "Songs/Saoirse Ní Bhriain - Dew Point.flac",
      "Songs/Saoirse Ní Bhriain - Fern Light.flac",
      "Songs/Saoirse Ní Bhriain - Glasshouse.flac",
      "Songs/Voice Memo 2024-05-01.wav",
      "Songs/field recording.wav",
      // Someone's own file in Documents stays where it is.
      "backup.zip",
    ]);
    // 2.5.2's folders went with their files, the empty ones too.
    for (const folder of ["library", "albums", "artists", "playlists"]) {
      assert.equal(existsSync(join(root, folder)), false, folder);
    }
    // Every song's audio, byte for byte, is where its row says.
    assert.deepEqual(audioHashes(db, root), audio);
    const dump = dumpLibrary(db);
    function cover(path: unknown) {
      return hash(join(root, String(path)));
    }
    assert.equal(
      cover(dump.albums.find((a) => a.id === 1)?.artworkPath),
      covers.album1,
    );
    assert.equal(
      cover(dump.artists.find((a) => a.id === 1)?.artworkPath),
      covers.artist1,
    );
    assert.equal(
      cover(dump.playlists.find((p) => p.id === 3)?.artworkPath),
      covers.playlist3,
    );
    assert.equal(
      cover(dump.songs.find((s) => s.id === 10)?.artworkPath),
      covers.song10,
    );
    // Nothing else about the library changed.
    assert.deepEqual(withoutPaths(db), before);
    assert.deepEqual(pending(db), []);
    // Named once: running again moves nothing.
    assert.deepEqual(await organizeLibraryFiles(db, nodeLibraryFiles(root)), {
      moved: 0,
      remaining: 0,
    });
  });
});

void describe("a backup", () => {
  void test("of a named library restores named, from its own folders", async (t) => {
    const backup = await songsLibrary(t);
    backup.covers("song", 1, "cover");
    backup.db
      .update(songs)
      .set({ artworkVersion: T })
      .where(eq(songs.id, 1))
      .run();
    backup.album(1, "Record", { cover: "record" });
    backup.track(1, 2, 1);
    await organizeLibraryFiles(backup.db, nodeLibraryFiles(backup.root));
    const current = await library();
    t.after(() => rmSync(current.root, { force: true, recursive: true }));

    await merge(current, backup);
    // A restore lands in id folders, then is named.
    assert.ok(
      listTree(current.root).every((path) => /^(library|albums)\//u.test(path)),
    );
    await organizeLibraryFiles(current.db, nodeLibraryFiles(current.root));

    assert.deepEqual(listTree(current.root), [
      "Album Covers/Record.jpg",
      "Song Covers/Ana - Song.jpg",
      "Songs/Ana - Song 2.mp3",
      "Songs/Ana - Song.mp3",
      "Songs/Ana - song 3.mp3",
    ]);
    assert.equal(read(current, "Album Covers/Record.jpg"), "record full");
    assert.equal(read(current, "Song Covers/Ana - Song.jpg"), "cover full");
    assert.equal(read(current, "Songs/Ana - Song 2.mp3"), "audio 2");
  });
});
