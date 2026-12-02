/** Restoring a backup brings its equalizer choices where the library has none. */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getAlbumEqualizer,
  getSongEqualizer,
  setAlbumEqualizer,
  setSongEqualizer,
} from "../index.ts";
import { library, merge } from "../testing/merge-fixture.ts";

const BASS = { gainsDb: [6, 5, 3, 0, 0, 0, 0, 0, 0, 0], preampDb: -4 };
const VOCAL = { gainsDb: [0, 0, 0, 0, 2, 4, 4, 2, 0, 0], preampDb: 0 };

void test("a new song and album keep their choices, in their new ids", async () => {
  const current = await library();
  current.song(1, "Mine", "my audio");
  current.album(1, "My Album");
  const backup = await library();
  backup.song(1, "Theirs", "their audio");
  backup.album(1, "Their Album");
  backup.track(1, 1, 1);
  setSongEqualizer(backup.db, 1, { curve: BASS, mode: "custom" });
  setAlbumEqualizer(backup.db, 1, { curve: null, mode: "off" });

  await merge(current, backup);

  assert.deepEqual(getSongEqualizer(current.db, 1).mode, "album");
  assert.deepEqual(getAlbumEqualizer(current.db, 1).mode, "global");
  assert.deepEqual(getSongEqualizer(current.db, 2), {
    curve: BASS,
    mode: "custom",
  });
  assert.deepEqual(getAlbumEqualizer(current.db, 2), {
    curve: null,
    mode: "off",
  });
});

void test("the library's own choice wins over the backup's", async () => {
  const current = await library();
  current.song(5, "Same", "same audio");
  setSongEqualizer(current.db, 5, { curve: VOCAL, mode: "custom" });
  const backup = await library();
  backup.song(9, "Same", "same audio");
  setSongEqualizer(backup.db, 9, { curve: BASS, mode: "global" });

  await merge(current, backup);

  assert.deepEqual(getSongEqualizer(current.db, 5), {
    curve: VOCAL,
    mode: "custom",
  });
});

void test("a song the library has without a choice takes the backup's", async () => {
  const current = await library();
  current.song(5, "Same", "same audio");
  const backup = await library();
  backup.song(9, "Same", "same audio");
  setSongEqualizer(backup.db, 9, { curve: BASS, mode: "custom" });

  await merge(current, backup);

  assert.deepEqual(getSongEqualizer(current.db, 5), {
    curve: BASS,
    mode: "custom",
  });
});
