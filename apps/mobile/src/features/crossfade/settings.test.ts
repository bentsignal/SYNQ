import assert from "node:assert/strict";
import { test } from "node:test";

import { clampSeconds, crossfadeFrom, transitionsFor } from "./settings.ts";

void test("defaults when nothing is stored", () => {
  assert.deepEqual(crossfadeFrom(undefined), {
    enabled: false,
    gaplessAlbums: true,
    seconds: 6,
  });
});

void test("keeps good values and replaces bad ones", () => {
  assert.deepEqual(
    crossfadeFrom({ enabled: true, gaplessAlbums: "yes", seconds: 40 }),
    { enabled: true, gaplessAlbums: true, seconds: 12 },
  );
  assert.equal(crossfadeFrom({ seconds: 0.2 }).seconds, 1);
  assert.equal(clampSeconds(Number.NaN), 6);
  assert.equal(clampSeconds(4.6), 5);
});

void test("off is gapless for native", () => {
  assert.deepEqual(
    transitionsFor({ enabled: false, gaplessAlbums: true, seconds: 8 }, false),
    { crossfadeMs: 0, gaplessAlbums: true },
  );
  assert.deepEqual(
    transitionsFor({ enabled: true, gaplessAlbums: false, seconds: 8 }, false),
    { crossfadeMs: 8000, gaplessAlbums: false },
  );
  assert.deepEqual(
    transitionsFor({ enabled: true, gaplessAlbums: true, seconds: 8 }, true),
    { crossfadeMs: 8000, gaplessAlbums: false },
    "shuffle crossfades albums too",
  );
});
