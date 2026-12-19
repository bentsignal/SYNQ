import assert from "node:assert/strict";
import { test } from "node:test";

import type { AppleMusicQueue } from "./queue.ts";
import {
  buildQueue,
  indexOfSong,
  insertSongs,
  shuffleQueue,
  unshuffleQueue,
} from "./queue.ts";

const songs = ["a", "b", "c", "d", "e"].map((id) => ({ id }));

/** Always the last remaining slot: a reversing "shuffle", so results are known. */
function last() {
  return 0.999;
}
function first() {
  return 0;
}

function ids(queue: AppleMusicQueue) {
  return queue.songs.map((song) => song.id);
}

void test("plays in order from the chosen song", () => {
  const queue = buildQueue(songs, { shuffle: false, startIndex: 2 });
  assert.deepEqual(ids(queue), ["a", "b", "c", "d", "e"]);
  assert.equal(queue.index, 2);
  assert.equal(queue.original, null);
});

void test("shuffled, puts the chosen song first and keeps the order to go back to", () => {
  const queue = buildQueue(songs, {
    random: first,
    shuffle: true,
    startIndex: 2,
  });
  assert.equal(ids(queue)[0], "c");
  assert.equal(queue.index, 0);
  assert.deepEqual([...ids(queue)].sort(), ["a", "b", "c", "d", "e"]);
  assert.equal(queue.original, songs);
});

void test("shuffles everything with no chosen song", () => {
  const queue = buildQueue(songs, {
    random: first,
    shuffle: true,
    startIndex: null,
  });
  assert.equal(queue.index, 0);
  assert.equal(queue.songs.length, 5);
});

void test("is empty with no songs", () => {
  assert.equal(buildQueue([], { shuffle: false, startIndex: 0 }).index, -1);
});

void test("keeps the song playing first, and goes back around it", () => {
  const start = buildQueue(songs, { shuffle: false, startIndex: 3 });
  const shuffled = shuffleQueue(start, last);
  assert.equal(ids(shuffled)[0], "d");
  assert.equal(shuffled.index, 0);
  const back = unshuffleQueue({ ...shuffled, index: 2 });
  assert.deepEqual(ids(back), ["a", "b", "c", "d", "e"]);
  assert.equal(back.songs[back.index], shuffled.songs[2]);
  assert.equal(back.original, null);
});

const added = [{ id: "x" }];

void test("Play Next goes right after the song playing", () => {
  const queue = buildQueue(songs, { shuffle: false, startIndex: 1 });
  const { after, queue: next } = insertSongs(queue, added, "next");
  assert.equal(after, 1);
  assert.deepEqual(ids(next), ["a", "b", "x", "c", "d", "e"]);
  assert.equal(next.index, 1);
});

void test("Add to Queue goes at the end, and into the order to unshuffle to", () => {
  const queue = shuffleQueue(
    buildQueue(songs, { shuffle: false, startIndex: 0 }),
    last,
  );
  const { after, queue: next } = insertSongs(queue, added, "last");
  assert.equal(after, 4);
  assert.equal(ids(next).at(-1), "x");
  assert.equal(next.original?.at(-1)?.id, "x");
});

const twice = { index: 1, original: null, songs: [...songs, { id: "b" }] };

void test("prefers the entry on, then the next one after it", () => {
  assert.equal(indexOfSong(twice, "b"), 1);
  assert.equal(indexOfSong({ ...twice, index: 2 }, "b"), 5);
  assert.equal(indexOfSong({ ...twice, index: 5 }, "a"), 0);
  assert.equal(indexOfSong(twice, "zzz"), -1);
  assert.equal(indexOfSong(twice, null), -1);
});
