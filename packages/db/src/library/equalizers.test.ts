import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { sql } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import {
  DEFAULT_ALBUM_EQUALIZER,
  DEFAULT_SONG_EQUALIZER,
  equalizerCurveFrom,
  getAlbumEqualizer,
  getSongEqualizer,
  listEqualizers,
  setAlbumEqualizer,
  setSongEqualizer,
} from "../index.ts";
import { openTestLibraryDb } from "../testing/node-sqlite.ts";

const BASS = { gainsDb: [6, 5, 3, 0, 0, 0, 0, 0, 0, 0], preampDb: -4 };

let db: LibraryDb;
beforeEach(async () => {
  ({ db } = await openTestLibraryDb());
  db.run(
    sql`INSERT INTO songs (id, title, added_at) VALUES (1, 'one', 0), (2, 'two', 0)`,
  );
  db.run(sql`INSERT INTO albums (id, name, added_at) VALUES (1, 'A', 0)`);
});

void test("songs follow their album and albums the global one until told otherwise", () => {
  assert.deepEqual(getSongEqualizer(db, 1), DEFAULT_SONG_EQUALIZER);
  assert.deepEqual(getAlbumEqualizer(db, 1), DEFAULT_ALBUM_EQUALIZER);
  assert.deepEqual(listEqualizers(db), { albums: [], songs: [] });
});

void test("a choice is stored, and its curve kept while another mode is on", () => {
  const { changed } = setSongEqualizer(db, 1, { curve: BASS, mode: "custom" });
  assert.deepEqual(changed, ["song_equalizers"]);
  assert.deepEqual(getSongEqualizer(db, 1), { curve: BASS, mode: "custom" });

  setSongEqualizer(db, 1, { curve: BASS, mode: "off" });
  assert.deepEqual(getSongEqualizer(db, 1), { curve: BASS, mode: "off" });

  setAlbumEqualizer(db, 1, { curve: BASS, mode: "custom" });
  assert.deepEqual(listEqualizers(db), {
    albums: [{ albumId: 1, curve: BASS, mode: "custom" }],
    songs: [{ songId: 1, curve: BASS, mode: "off" }],
  });
});

void test("the default with no curve leaves no row", () => {
  setSongEqualizer(db, 1, { curve: null, mode: "global" });
  setSongEqualizer(db, 1, { curve: null, mode: "album" });
  setAlbumEqualizer(db, 1, { curve: null, mode: "off" });
  setAlbumEqualizer(db, 1, { curve: null, mode: "global" });
  assert.deepEqual(listEqualizers(db), { albums: [], songs: [] });
});

void test("a song or album that has gone is skipped, and deleting one takes its choice", () => {
  assert.deepEqual(
    setSongEqualizer(db, 99, { curve: BASS, mode: "custom" }).changed,
    [],
  );
  assert.deepEqual(
    setAlbumEqualizer(db, 99, { curve: BASS, mode: "custom" }).changed,
    [],
  );

  setSongEqualizer(db, 2, { curve: BASS, mode: "custom" });
  setAlbumEqualizer(db, 1, { curve: null, mode: "off" });
  db.run(sql`DELETE FROM songs WHERE id = 2`);
  db.run(sql`DELETE FROM albums WHERE id = 1`);
  assert.deepEqual(listEqualizers(db), { albums: [], songs: [] });
});

void test("a damaged curve or mode is read back repaired", () => {
  db.run(sql`INSERT INTO song_equalizers (song_id, mode, curve)
    VALUES (1, 'custom', '{"preampDb":"x","gainsDb":[40,-3,null]}')`);
  assert.deepEqual(getSongEqualizer(db, 1), {
    curve: { gainsDb: [12, -3, 0, 0, 0, 0, 0, 0, 0, 0], preampDb: 0 },
    mode: "custom",
  });
  assert.equal(equalizerCurveFrom("flat"), null);
  assert.equal(equalizerCurveFrom({ preampDb: 0 }), null);
});

void test("curves are stored clamped", () => {
  setAlbumEqualizer(db, 1, {
    curve: { gainsDb: [30, -30], preampDb: -99 },
    mode: "custom",
  });
  assert.deepEqual(getAlbumEqualizer(db, 1).curve, {
    gainsDb: [12, -12, 0, 0, 0, 0, 0, 0, 0, 0],
    preampDb: -12,
  });
});
