import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  exportManifest,
  exportManifestFrom,
  inManifestOrder,
  manifestFolder,
  nextPlaylistName,
} from "./export-manifest.ts";

const PLAYLIST = exportManifest({
  cover: "cover.jpg",
  kind: "playlist",
  name: "Road Trip",
  songs: ["01 B.mp3", "02 A.m4a", "03 C.mp3"],
});

void describe("exportManifestFrom", () => {
  void test("reads back what an export writes", () => {
    assert.deepEqual(
      exportManifestFrom(JSON.parse(JSON.stringify(PLAYLIST))),
      PLAYLIST,
    );
  });

  void test("refuses what isn't a manifest this version can read", () => {
    for (const json of [
      null,
      "playlist",
      { ...PLAYLIST, format: "synq-backup" },
      { ...PLAYLIST, version: 2 },
      { ...PLAYLIST, version: "1" },
      { ...PLAYLIST, kind: "mixtape" },
      { ...PLAYLIST, name: 3 },
      { ...PLAYLIST, songs: "01 B.mp3" },
    ]) {
      assert.equal(exportManifestFrom(json), null, JSON.stringify(json));
    }
  });

  void test("drops a bad song entry, and a cover that isn't a plain name", () => {
    const manifest = exportManifestFrom({
      ...PLAYLIST,
      cover: "../../Documents/library.db",
      songs: ["01 B.mp3", 2, null, "02 A.m4a"],
    });
    assert.ok(manifest !== null);
    assert.deepEqual(manifest.songs, ["01 B.mp3", "02 A.m4a"]);
    assert.equal(manifest.cover, null);
  });
});

void describe("manifestFolder", () => {
  void test("at the root, as SYNQ writes it", () => {
    assert.equal(manifestFolder(["01 A.mp3", ".synq/export.json"]), "");
  });

  void test("one folder down, in a zip made again", () => {
    assert.equal(
      manifestFolder(["Road Trip/01 A.mp3", "Road Trip/.synq/export.json"]),
      "Road Trip",
    );
  });

  void test("not deeper, not in __MACOSX, and not without one", () => {
    assert.equal(manifestFolder(["a/b/.synq/export.json"]), null);
    assert.equal(manifestFolder(["__MACOSX/.synq/export.json"]), null);
    assert.equal(manifestFolder(["01 A.mp3", ".synq/cover.jpg"]), null);
  });
});

void describe("inManifestOrder", () => {
  const songs = [
    { path: "01 B.mp3" },
    { path: "02 A.m4a" },
    { path: "03 C.mp3" },
    { path: "extra.mp3" },
  ];

  void test("the manifest's order first, then the rest as they were", () => {
    const manifest = { ...PLAYLIST, songs: ["03 C.mp3", "01 B.mp3"] };
    assert.deepEqual(inManifestOrder(songs, manifest, ""), {
      listed: 2,
      songs: [
        { path: "03 C.mp3" },
        { path: "01 B.mp3" },
        { path: "02 A.m4a" },
        { path: "extra.mp3" },
      ],
    });
  });

  void test("skips songs the zip doesn't have, and lists each once", () => {
    const manifest = {
      ...PLAYLIST,
      songs: ["gone.mp3", "02 A.m4a", "02 A.m4a"],
    };
    const ordered = inManifestOrder(songs, manifest, "");
    assert.equal(ordered.listed, 1);
    assert.equal(ordered.songs.length, 4);
  });

  void test("matches inside the manifest's folder", () => {
    const nested = [{ path: "Road Trip/02 A.m4a" }, { path: "02 A.m4a" }];
    assert.deepEqual(
      inManifestOrder(
        nested,
        { ...PLAYLIST, songs: ["02 A.m4a"] },
        "Road Trip",
      ),
      { listed: 1, songs: nested },
    );
  });
});

void describe("nextPlaylistName", () => {
  void test("the name, then numbered", () => {
    assert.equal(nextPlaylistName("Road Trip", 1), "Road Trip");
    assert.equal(nextPlaylistName("Road Trip", 2), "Road Trip 2");
  });
});
