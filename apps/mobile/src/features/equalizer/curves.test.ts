import assert from "node:assert/strict";
import { test } from "node:test";

import {
  FLAT,
  formatDb,
  isFlat,
  presetNamed,
  PRESETS,
  resolveAlbum,
  resolveSong,
  roundDb,
} from "./curves.ts";

const GLOBAL = { gainsDb: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], preampDb: 0 };
const ALBUM = { gainsDb: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2], preampDb: -1 };
const SONG = { gainsDb: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3], preampDb: -2 };

void test("a song follows its album, and the album the global curve, by default", () => {
  assert.deepEqual(
    resolveSong({
      album: { curve: null, mode: "global" },
      global: GLOBAL,
      song: { curve: null, mode: "album" },
    }),
    { curve: GLOBAL, source: "global" },
  );
  assert.deepEqual(
    resolveSong({
      album: { curve: ALBUM, mode: "custom" },
      global: GLOBAL,
      song: { curve: null, mode: "album" },
    }),
    { curve: ALBUM, source: "album" },
  );
});

void test("a song with no album follows the global curve", () => {
  assert.deepEqual(
    resolveSong({
      album: null,
      global: GLOBAL,
      song: { curve: null, mode: "album" },
    }),
    { curve: GLOBAL, source: "global" },
  );
});

void test("a song's own choice wins over its album's", () => {
  const album = { curve: ALBUM, mode: "custom" } as const;
  assert.deepEqual(
    resolveSong({
      album,
      global: GLOBAL,
      song: { curve: SONG, mode: "custom" },
    }),
    { curve: SONG, source: "song" },
  );
  assert.deepEqual(
    resolveSong({
      album,
      global: GLOBAL,
      song: { curve: SONG, mode: "global" },
    }),
    { curve: GLOBAL, source: "global" },
  );
  assert.deepEqual(
    resolveSong({ album, global: GLOBAL, song: { curve: SONG, mode: "off" } }),
    { curve: FLAT, source: "off" },
  );
});

void test("an album that's off silences the equalizer for the songs that follow it", () => {
  assert.deepEqual(
    resolveSong({
      album: { curve: ALBUM, mode: "off" },
      global: GLOBAL,
      song: { curve: null, mode: "album" },
    }),
    { curve: FLAT, source: "off" },
  );
});

void test("custom with no curve yet is flat", () => {
  assert.deepEqual(
    resolveAlbum({ album: { curve: null, mode: "custom" }, global: GLOBAL }),
    { curve: FLAT, source: "album" },
  );
});

void test("presets are named, ten bands, within range, and distinct", () => {
  const names = new Set(PRESETS.map((preset) => preset.name));
  assert.equal(names.size, PRESETS.length);
  for (const { curve, name } of PRESETS) {
    assert.equal(curve.gainsDb.length, 10, name);
    for (const value of [curve.preampDb, ...curve.gainsDb]) {
      assert.ok(Math.abs(value) <= 12, name);
    }
    assert.equal(presetNamed(curve), name);
    assert.equal(curve.preampDb, 0, name);
  }
  assert.ok(isFlat(PRESETS[0].curve));
  assert.equal(presetNamed(SONG), undefined);
});

void test("a preset chosen in 3.0, with its lowered preamp, keeps its name", () => {
  const bass = PRESETS[1];
  assert.equal(
    presetNamed({ ...bass.curve, preampDb: bass.earlierPreampDb }),
    "Bass Boost",
  );
  assert.equal(presetNamed({ ...bass.curve, preampDb: -1 }), undefined);
});

void test("values round to half decibels within range and read with a sign", () => {
  assert.equal(roundDb(3.26), 3.5);
  assert.equal(roundDb(-40), -12);
  assert.equal(formatDb(0), "0");
  assert.equal(formatDb(3), "+3");
  assert.equal(formatDb(-1.5), "−1.5");
});
