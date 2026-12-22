/**
 * A run of `organizeLibraryFiles` the app didn't live to finish is finished
 * on the next launch, from its journal (`file_moves`).
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { eq } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import { fileMoves, songs } from "../schema.ts";
import { nodeLibraryFiles } from "../testing/library-files.ts";
import { read, T } from "../testing/merge-fixture.ts";
import {
  pending,
  songPath,
  songsLibrary,
} from "../testing/organize-fixture.ts";
import { organizeLibraryFiles } from "./organize.ts";

void describe("a run the app didn't live to finish", () => {
  /** Journals a move as `organizeLibraryFiles` does, before its file moves. */
  function journaled(db: LibraryDb, values: typeof fileMoves.$inferInsert) {
    db.insert(fileMoves).values(values).run();
  }

  void test("records a move whose file got there", async (t) => {
    const lib = await songsLibrary(t);
    const files = nodeLibraryFiles(lib.root);
    journaled(lib.db, {
      columnName: "file_path",
      fromPath: "library/1/Song.mp3",
      kind: "move",
      rowId: 1,
      tableName: "songs",
      toPath: "Songs/Somewhere.mp3",
    });
    files.move("library/1/Song.mp3", "Songs/Somewhere.mp3");

    await organizeLibraryFiles(lib.db, files, { kinds: [] });

    assert.equal(songPath(lib.db, 1)?.filePath, "Songs/Somewhere.mp3");
    assert.deepEqual(pending(lib.db), []);
  });

  void test("moves a file that hadn't, and gives up on one that's gone", async (t) => {
    const lib = await songsLibrary(t);
    const files = nodeLibraryFiles(lib.root);
    journaled(lib.db, {
      columnName: "file_path",
      fromPath: "library/1/Song.mp3",
      kind: "move",
      rowId: 1,
      tableName: "songs",
      toPath: "Songs/Somewhere.mp3",
    });
    journaled(lib.db, {
      columnName: "file_path",
      fromPath: "library/2/Song.mp3",
      kind: "move",
      rowId: 2,
      tableName: "songs",
      toPath: "Songs/Elsewhere.mp3",
    });
    files.remove("library/2/Song.mp3");

    await organizeLibraryFiles(lib.db, files, { kinds: [] });

    assert.equal(songPath(lib.db, 1)?.filePath, "Songs/Somewhere.mp3");
    assert.equal(read(lib, "Songs/Somewhere.mp3"), "audio 1");
    assert.equal(songPath(lib.db, 2)?.filePath, "library/2/Song.mp3");
    assert.deepEqual(pending(lib.db), []);
  });

  void test("finishes a cover: the combined file is kept and the pair goes", async (t) => {
    const lib = await songsLibrary(t);
    lib.covers("song", 1, "cover");
    lib.db
      .update(songs)
      .set({ artworkVersion: T })
      .where(eq(songs.id, 1))
      .run();
    const files = nodeLibraryFiles(lib.root);
    journaled(lib.db, {
      columnName: "artwork_path",
      fromPath: "library/1",
      kind: "cover",
      rowId: 1,
      tableName: "songs",
      toPath: "Song Covers/Ana - Song.jpg",
    });
    await files.combineCover("library/1", "Song Covers/Ana - Song.jpg");

    await organizeLibraryFiles(lib.db, files, { kinds: [] });

    assert.equal(
      songPath(lib.db, 1)?.artworkPath,
      "Song Covers/Ana - Song.jpg",
    );
    assert.equal(existsSync(join(lib.root, "library/1/cover_full.jpg")), false);
    assert.equal(
      existsSync(join(lib.root, "library/1/cover_small.jpg")),
      false,
    );
  });
});
