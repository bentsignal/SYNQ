/**
 * What the library's files are called (docs/rewrite.md → On disk).
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { fileStem, songStem } from "./file-names.ts";

void describe("names", () => {
  void test("are safe file names", () => {
    assert.equal(fileStem("AC/DC: Live\\Wire"), "AC_DC_ Live_Wire");
    assert.equal(fileStem("  .hidden  title.  "), "hidden title");
    assert.equal(fileStem("Tab\there\u0007"), "Tab here");
    assert.equal(fileStem("Café"), "Café");
    assert.equal(fileStem("..."), "");
    const long = fileStem("東".repeat(200));
    assert.ok(new TextEncoder().encode(long).length <= 200);
    assert.ok(long.length > 60);
  });

  void test("say who and what, or keep a file's own name without a title", () => {
    assert.equal(
      songStem("Song", ["Ana", "Bo"], "library/1/x.mp3"),
      "Ana, Bo - Song",
    );
    assert.equal(songStem("Song", [], "library/1/x.mp3"), "Song");
    assert.equal(
      songStem("", ["Ana"], "library/1/01 Track.mp3"),
      "Ana - 01 Track",
    );
    assert.equal(songStem("", [], null), "Untitled");
  });
});
