/**
 * Naming the library's files (docs/rewrite.md → On disk): names follow
 * edits, a taken name gets a number, and a move that fails or races an edit
 * leaves the library as it was.
 */
import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { eq } from "drizzle-orm";

import type { LibraryFiles } from "./organize.ts";
import { albums, songs } from "../schema.ts";
import { nodeLibraryFiles } from "../testing/library-files.ts";
import { library, read, T } from "../testing/merge-fixture.ts";
import {
  pending,
  songPath,
  songsLibrary,
} from "../testing/organize-fixture.ts";
import { countUnorganizedSongs, planLibraryFiles } from "./organize-plan.ts";
import { organizeLibraryFiles } from "./organize.ts";
import { editSong } from "./song-writes.ts";

/** Node's files, with one operation that fails for chosen paths. */
function failing(root: string, fails: (path: string) => boolean) {
  const files = nodeLibraryFiles(root);
  return {
    ...files,
    combineCover: (folder, to) =>
      fails(to)
        ? Promise.reject(new Error("disk full"))
        : files.combineCover(folder, to),
    move: (from, to) => {
      if (fails(to)) throw new Error("disk full");
      files.move(from, to);
    },
  } satisfies LibraryFiles;
}

void describe("a run in parts", () => {
  void test("moves at most its limit and says how many are left", async (t) => {
    const lib = await songsLibrary(t);
    const files = nodeLibraryFiles(lib.root);

    assert.deepEqual(await organizeLibraryFiles(lib.db, files, { limit: 2 }), {
      moved: 2,
      remaining: 1,
    });
    assert.deepEqual(await organizeLibraryFiles(lib.db, files, { limit: 2 }), {
      moved: 1,
      remaining: 0,
    });
    assert.equal(songPath(lib.db, 3)?.filePath, "Songs/Ana - song 3.mp3");
  });

  void test("leaves a file more than one song points at", async (t) => {
    const lib = await songsLibrary(t);
    lib.db
      .update(songs)
      .set({ filePath: "library/1/Song.mp3" })
      .where(eq(songs.id, 2))
      .run();

    await organizeLibraryFiles(lib.db, nodeLibraryFiles(lib.root));

    assert.equal(songPath(lib.db, 1)?.filePath, "library/1/Song.mp3");
    assert.equal(songPath(lib.db, 2)?.filePath, "library/1/Song.mp3");
    assert.equal(read(lib, "library/1/Song.mp3"), "audio 1");
    assert.equal(songPath(lib.db, 3)?.filePath, "Songs/Ana - song.mp3");
  });

  void test("knows at once how many songs are left to name", async (t) => {
    const lib = await songsLibrary(t);
    assert.equal(countUnorganizedSongs(lib.db), 3);
    await organizeLibraryFiles(lib.db, nodeLibraryFiles(lib.root));
    assert.equal(countUnorganizedSongs(lib.db), 0);
  });
});

void describe("taken names", () => {
  void test("get a number, ignoring case, and someone's own file is never touched", async (t) => {
    const lib = await songsLibrary(t);
    lib.file("Songs/Ana - Song.mp3", "someone's own");

    await organizeLibraryFiles(lib.db, nodeLibraryFiles(lib.root));

    assert.equal(songPath(lib.db, 1)?.filePath, "Songs/Ana - Song 2.mp3");
    assert.equal(songPath(lib.db, 2)?.filePath, "Songs/Ana - Song 3.mp3");
    assert.equal(songPath(lib.db, 3)?.filePath, "Songs/Ana - song 4.mp3");
    assert.equal(read(lib, "Songs/Ana - Song.mp3"), "someone's own");
    assert.equal(read(lib, "Songs/Ana - Song 3.mp3"), "audio 2");
  });

  void test("stay with their numbers, so nothing moves twice", async (t) => {
    const lib = await songsLibrary(t);
    const files = nodeLibraryFiles(lib.root);
    await organizeLibraryFiles(lib.db, files);
    lib.db.delete(songs).where(eq(songs.id, 1)).run();
    files.remove("Songs/Ana - Song.mp3");

    assert.deepEqual(planLibraryFiles(lib.db, files), []);
  });
});

void describe("edits", () => {
  void test("rename a song's audio and cover the next time it runs", async (t) => {
    const lib = await songsLibrary(t);
    lib.covers("song", 1, "cover");
    lib.db
      .update(songs)
      .set({ artworkVersion: T })
      .where(eq(songs.id, 1))
      .run();
    const files = nodeLibraryFiles(lib.root);
    await organizeLibraryFiles(lib.db, files);

    editSong(lib.db, 1, { title: "Renamed", artists: [{ name: "Bo" }] });
    await organizeLibraryFiles(lib.db, files);

    assert.deepEqual(songPath(lib.db, 1), {
      artworkPath: "Song Covers/Bo - Renamed.jpg",
      filePath: "Songs/Bo - Renamed.mp3",
    });
    assert.equal(read(lib, "Songs/Bo - Renamed.mp3"), "audio 1");
    assert.equal(read(lib, "Song Covers/Bo - Renamed.jpg"), "cover full");
  });

  void test("that only change case rename too", async (t) => {
    const lib = await songsLibrary(t);
    const files = nodeLibraryFiles(lib.root);
    await organizeLibraryFiles(lib.db, files);

    editSong(lib.db, 3, { title: "SONG" });
    await organizeLibraryFiles(lib.db, files);

    assert.equal(songPath(lib.db, 3)?.filePath, "Songs/Ana - SONG 3.mp3");
    assert.equal(read(lib, "Songs/Ana - SONG 3.mp3"), "audio 3");
  });

  void test("rename an album's cover when the album's artists change", async (t) => {
    const lib = await library();
    t.after(() => rmSync(lib.root, { force: true, recursive: true }));
    lib.artist(1, "Ana");
    lib.album(1, "Record", { cover: "record" });
    lib.albumArtist(1, 1);
    const files = nodeLibraryFiles(lib.root);
    await organizeLibraryFiles(lib.db, files);
    assert.equal(
      lib.db.select().from(albums).get()?.artworkPath,
      "Album Covers/Ana - Record.jpg",
    );

    lib.db.update(albums).set({ name: "Record (Deluxe)" }).run();
    await organizeLibraryFiles(lib.db, files);

    assert.equal(
      lib.db.select().from(albums).get()?.artworkPath,
      "Album Covers/Ana - Record (Deluxe).jpg",
    );
    assert.equal(
      read(lib, "Album Covers/Ana - Record (Deluxe).jpg"),
      "record full",
    );
  });
});

void describe("a move that fails", () => {
  void test("leaves its file and row as they were, and is tried again next time", async (t) => {
    const lib = await songsLibrary(t);
    lib.covers("song", 1, "cover");
    lib.db
      .update(songs)
      .set({ artworkVersion: T })
      .where(eq(songs.id, 1))
      .run();

    await organizeLibraryFiles(
      lib.db,
      failing(lib.root, (path) => path.includes("Ana - Song.")),
    );

    assert.deepEqual(songPath(lib.db, 1), {
      artworkPath: null,
      filePath: "library/1/Song.mp3",
    });
    assert.equal(read(lib, "library/1/Song.mp3"), "audio 1");
    assert.equal(read(lib, "library/1/cover_full.jpg"), "cover full");
    assert.equal(songPath(lib.db, 2)?.filePath, "Songs/Ana - Song 2.mp3");
    assert.deepEqual(pending(lib.db), []);

    await organizeLibraryFiles(lib.db, nodeLibraryFiles(lib.root));
    // Its name was free again, as the failed move never took it.
    assert.deepEqual(songPath(lib.db, 1), {
      artworkPath: "Song Covers/Ana - Song.jpg",
      filePath: "Songs/Ana - Song.mp3",
    });
    assert.equal(existsSync(join(lib.root, "library")), false);
  });

  void test("of a cover pair that's gone leaves the row without artwork", async (t) => {
    const lib = await songsLibrary(t);
    lib.db
      .update(songs)
      .set({ artworkVersion: T })
      .where(eq(songs.id, 1))
      .run();

    await organizeLibraryFiles(lib.db, nodeLibraryFiles(lib.root));

    assert.equal(
      lib.db.select().from(songs).where(eq(songs.id, 1)).get()?.artworkVersion,
      null,
    );
  });
});

void describe("a row that changes during its move", () => {
  void test("doesn't get the file, which goes", async (t) => {
    const lib = await songsLibrary(t);
    const files = nodeLibraryFiles(lib.root);
    const racing = {
      ...files,
      move: (from: string, to: string) => {
        files.move(from, to);
        // The song is deleted while its file moves; its delete removed the old path.
        if (from === "library/2/Song.mp3") {
          lib.db.delete(songs).where(eq(songs.id, 2)).run();
        }
      },
    } satisfies LibraryFiles;

    await organizeLibraryFiles(lib.db, racing);

    assert.equal(existsSync(join(lib.root, "Songs/Ana - Song 2.mp3")), false);
    assert.deepEqual(pending(lib.db), []);
  });
});
