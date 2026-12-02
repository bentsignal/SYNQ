import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { audioExtension, isVideo } from "./clean-tags.ts";
import { isZip, planZipImport } from "./zip-songs.ts";

function file(path: string, options: { isEncrypted?: boolean } = {}) {
  return {
    isDirectory: false,
    isEncrypted: options.isEncrypted ?? false,
    path,
    size: path.length,
  };
}

function folder(path: string) {
  return { isDirectory: true, isEncrypted: false, path, size: 0 };
}

function isAudio(name: string) {
  return audioExtension(name) !== null;
}

function songPaths(entries: Parameters<typeof planZipImport>[0]) {
  const plan = planZipImport(entries, isAudio);
  assert.equal(plan.kind, "songs");
  return plan.songs.map((song) => song.path);
}

void describe("planZipImport", () => {
  void test("an export's tracks come in their numbered order", () => {
    assert.deepEqual(
      songPaths([
        file("songs/10 Ten.mp3"),
        file("songs/02 Two.m4a"),
        file("songs/01 One.flac"),
      ]),
      ["songs/01 One.flac", "songs/02 Two.m4a", "songs/10 Ten.mp3"],
    );
  });

  void test("names and sizes come from the entries", () => {
    const plan = planZipImport([file("Album/01 Song.mp3")], isAudio);
    assert.deepEqual(plan, {
      kind: "songs",
      manifestFolder: null,
      songs: [{ name: "01 Song.mp3", path: "Album/01 Song.mp3", size: 17 }],
    });
  });

  void test("goes folder by folder, the zip's own files first", () => {
    assert.deepEqual(
      songPaths([
        file("B/1.mp3"),
        folder("A/"),
        file("A/2.mp3"),
        file("A/1.mp3"),
        file("root.mp3"),
      ]),
      ["root.mp3", "A/1.mp3", "A/2.mp3", "B/1.mp3"],
    );
  });

  void test("skips macOS's resource forks, hidden files, and what isn't audio", () => {
    assert.deepEqual(
      songPaths([
        file("Album/01 Song.mp3"),
        file("__MACOSX/Album/._01 Song.mp3"),
        file("Album/.hidden.mp3"),
        file("Album/cover.jpg"),
        file("Album/notes.txt"),
      ]),
      ["Album/01 Song.mp3"],
    );
  });

  void test("takes videos when `imports` does", () => {
    const plan = planZipImport(
      [file("clip.mov"), file("song.mp3")],
      (name) => isAudio(name) || isVideo(name),
    );
    assert.equal(plan.kind, "songs");
    assert.equal(plan.songs.length, 2);
  });

  void test("paths are relative, without dot folders", () => {
    assert.deepEqual(songPaths([file("/./Album/01 Song.mp3")]), [
      "Album/01 Song.mp3",
    ]);
  });

  void test("finds an export's manifest, which isn't a song", () => {
    const plan = planZipImport(
      [file("01 Song.mp3"), file(".synq/export.json"), file(".synq/cover.jpg")],
      isAudio,
    );
    assert.equal(plan.kind, "songs");
    assert.equal(plan.manifestFolder, "");
    assert.equal(plan.songs.length, 1);
  });

  void test("a zip with nothing to import has no songs", () => {
    assert.deepEqual(songPaths([file("cover.jpg"), folder("Empty/")]), []);
  });

  void test("recognizes SYNQ backups, 3.0's and 2.5.2's", () => {
    assert.deepEqual(
      planZipImport(
        [file("manifest.json"), file("library.db"), file("library/1/song.mp3")],
        isAudio,
      ),
      { kind: "backup" },
    );
    assert.deepEqual(
      planZipImport(
        [file("Backup/SQLite/synq.db"), file("Backup/library/1.mp3")],
        isAudio,
      ),
      { kind: "backup" },
    );
  });

  void test("password-protected songs can't be imported", () => {
    assert.deepEqual(
      planZipImport(
        [file("a.mp3"), file("b.mp3", { isEncrypted: true })],
        isAudio,
      ),
      { kind: "encrypted" },
    );
  });

  void test("a password on what isn't imported doesn't matter", () => {
    assert.deepEqual(
      songPaths([file("a.mp3"), file("notes.txt", { isEncrypted: true })]),
      ["a.mp3"],
    );
  });
});

void describe("isZip", () => {
  void test("by extension or type", () => {
    assert.equal(isZip("Album.zip", null), true);
    assert.equal(isZip("Album.ZIP", null), true);
    assert.equal(isZip("download", "application/zip"), true);
    assert.equal(isZip("Song.mp3", "audio/mpeg"), false);
  });
});
