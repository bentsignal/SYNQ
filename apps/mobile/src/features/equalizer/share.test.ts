import assert from "node:assert/strict";
import { test } from "node:test";

import { PRESETS } from "./curves.ts";
import { curveFromText, curveText } from "./share.ts";

const CUSTOM = {
  gainsDb: [6, 5, 4, 2, -4, 6.5, 0, 4, 0, -12],
  preampDb: -3,
};

void test("a curve comes back whole from its text", () => {
  assert.deepEqual(curveFromText(curveText(CUSTOM)), CUSTOM);
  for (const { curve } of PRESETS) {
    assert.deepEqual(curveFromText(curveText(curve)), curve);
  }
});

void test("the text names a preset, and reads on its own", () => {
  const bass = PRESETS[1];
  assert.equal(
    curveText(bass.curve),
    "SYNQ Equalizer: Bass Boost\nPre −3 · 32 +6 · 64 +5 · 125 +4 · 250 +2 · 500 0 · 1K 0 · 2K 0 · 4K 0 · 8K 0 · 16K 0",
  );
  assert.equal(curveText(CUSTOM).split("\n")[0], "SYNQ Equalizer");
});

void test("pasted text can be retyped or rearranged", () => {
  assert.deepEqual(
    curveFromText(
      "16k: -12, 8k 0, 4k 4, 2k 0, 1k 6.5, 500 -4, 250 2, 125 4, 64 5, 32 6, pre -3",
    ),
    CUSTOM,
  );
});

void test("text that isn't a whole curve pastes nothing", () => {
  assert.equal(curveFromText(""), null);
  assert.equal(curveFromText("Pre −3 · 32 +6 · 64 +5"), null);
  assert.equal(curveFromText("https://synq.cc"), null);
});

void test("values past the sliders' range are clamped and rounded", () => {
  const curve = curveFromText(
    "Pre 20 · 32 -30 · 64 1.3 · 125 0 · 250 0 · 500 0 · 1K 0 · 2K 0 · 4K 0 · 8K 0 · 16K 0",
  );
  assert.ok(curve);
  assert.equal(curve.preampDb, 12);
  assert.deepEqual(curve.gainsDb.slice(0, 2), [-12, 1.5]);
});
