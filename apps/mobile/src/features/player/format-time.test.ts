import assert from "node:assert/strict";
import { test } from "node:test";

import { formatTime, spokenPosition, spokenTime } from "./format-time.ts";

void test("formatTime shows minutes and seconds, and hours past an hour", () => {
  assert.equal(formatTime(26_400), "0:26");
  assert.equal(formatTime(3_727_000), "1:02:07");
});

void test("spokenTime says each unit, leaving out the empty ones", () => {
  assert.equal(spokenTime(0), "0 seconds");
  assert.equal(spokenTime(1_000), "1 second");
  assert.equal(spokenTime(26_900), "26 seconds");
  assert.equal(spokenTime(60_000), "1 minute");
  assert.equal(spokenTime(225_000), "3 minutes 45 seconds");
  assert.equal(spokenTime(3_720_000), "1 hour 2 minutes");
});

void test("the timeline's value is the position of the song's length", () => {
  assert.equal(
    spokenPosition(26_000, 225_000),
    "26 seconds of 3 minutes 45 seconds",
  );
  assert.equal(spokenPosition(26_000, 0), "26 seconds");
});
