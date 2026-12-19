import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import type { LibraryDb } from "../client.ts";
import {
  addAppleMusicSongs,
  addSongs,
  appleMusicAlbumsWithoutCovers,
  getSong,
  listAlbumTracks,
  listAppleMusicIds,
  setArtwork,
  songIdsForAppleMusic,
} from "../index.ts";
import { openMigratedLibrary } from "../testing/migrated-library.ts";
import { NOW } from "../testing/write-test-helpers.ts";

let db: LibraryDb;
beforeEach(async () => {
  db = await openMigratedLibrary();
});

void test("Apple Music songs join the library's artists and albums, without a file", () => {
  const file = addSongs(
    db,
    [
      {
        title: "Kites",
        fileName: "kites.mp3",
        durationMs: 200_000,
        artists: "Glass Harbor",
        album: "Paper Suns",
        track: 1,
      },
    ],
    { now: NOW },
  ).value[0];
  assert.ok(file);

  const [added] = addAppleMusicSongs(
    db,
    [
      {
        appleMusicId: "1001",
        title: "Overpass",
        durationMs: 180_000,
        artists: "Glass Harbor",
        album: "Paper Suns",
        albumArtists: "Glass Harbor",
        track: 2,
        addedAt: 5,
      },
    ],
    { now: NOW },
  ).value;

  assert.ok(added);
  assert.equal(added.outcome, "new");
  const song = getSong(db, added.id);
  assert.ok(song);
  assert.equal(song.filePath, null);
  assert.equal(song.appleMusicId, "1001");
  assert.equal(song.addedAt, 5);
  assert.deepEqual(
    song.artists.map((artist) => artist.id),
    file.artistIds,
  );
  assert.equal(song.albums[0]?.id, file.albumId);
  assert.deepEqual(
    listAlbumTracks(db, file.albumId ?? -1).map((track) => track.title),
    ["Kites", "Overpass"],
  );
});

void test("a song you have as a file gets its Apple Music id instead of a second row", () => {
  const file = addSongs(
    db,
    [
      {
        title: "Kites",
        fileName: "kites.mp3",
        durationMs: 200_000,
        artists: "Glass Harbor",
        album: "Paper Suns",
      },
    ],
    { now: NOW },
  ).value[0];

  const added = addAppleMusicSongs(
    db,
    [
      {
        appleMusicId: "1001",
        title: " kites",
        durationMs: 201_500,
        artists: ["glass harbor"],
        album: "Paper Suns",
      },
    ],
    { now: NOW },
  ).value;

  assert.ok(file);
  assert.deepEqual(added[0], {
    appleMusicId: "1001",
    artworkTarget: null,
    id: file.id,
    outcome: "file",
  });
  assert.equal(getSong(db, file.id)?.filePath, file.filePath);
  assert.deepEqual([...listAppleMusicIds(db)], ["1001"]);
});

void test("adding the same Apple Music songs again changes nothing", () => {
  const input = {
    appleMusicId: "i.KoJeg8VCZLNZZq",
    title: "Demo",
    durationMs: 90_000,
    artists: "Mara Vey",
    album: "Field Notes",
  };
  const [first] = addAppleMusicSongs(db, [input], { now: NOW }).value;
  const second = addAppleMusicSongs(db, [input, input], { now: NOW }).value;

  assert.ok(first);
  assert.equal(first.outcome, "new");
  assert.ok(first.artworkTarget, "the new album's cover is the app's to write");
  assert.deepEqual(
    second.map((song) => [song.outcome, song.id]),
    [
      ["existing", first.id],
      ["existing", first.id],
    ],
  );
  assert.deepEqual(
    [...songIdsForAppleMusic(db, ["i.KoJeg8VCZLNZZq", "nope"])],
    [["i.KoJeg8VCZLNZZq", first.id]],
  );
});

void test("an Apple Music album whose cover failed is found again", () => {
  const [song] = addAppleMusicSongs(
    db,
    [
      {
        appleMusicId: "1001",
        title: "Overpass",
        durationMs: 180_000,
        artists: "Glass Harbor",
        album: "Night Drive",
      },
    ],
    { now: NOW },
  ).value;
  assert.ok(song?.artworkTarget);
  assert.deepEqual(appleMusicAlbumsWithoutCovers(db), []);

  setArtwork(db, { id: song.artworkTarget.id, kind: "album", present: false });

  assert.deepEqual(appleMusicAlbumsWithoutCovers(db), [
    { appleMusicId: "1001", target: song.artworkTarget },
  ]);
});
