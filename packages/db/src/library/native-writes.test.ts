/**
 * The writes native code makes without JavaScript (CarPlay, Siri, Shortcuts:
 * `LibraryStore` in apps/mobile/modules/synq-library) must leave the library
 * as these functions do. native-writes.json holds the scenarios and the
 * outcome this test reaches through @synq/db; the Swift tests run the same
 * scenarios natively and compare with the same outcome.
 *
 * UPDATE_NATIVE_WRITES=1 rewrites the outcome after a deliberate change here;
 * then make LibraryStore match (`pnpm test:swift` in apps/mobile).
 */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { asc, sql } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import { playlists, playlistSongs, songs } from "../schema.ts";
import { openTestLibraryDb } from "../testing/node-sqlite.ts";
import { addSongsToPlaylist } from "./playlist-songs.ts";
import { createPlaylist, setSongLiked } from "./playlists.ts";
import { nameKey } from "./text.ts";

type Step =
  | { op: "like"; songId: number; liked: boolean; now: number }
  | { op: "add"; songId: number; playlist: string; now: number };

interface Scenario {
  name: string;
  seed: string[];
  steps: Step[];
  expected: unknown;
}

const FILE = path.join(import.meta.dirname, "native-writes.json");
// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the fixture's shape is this file's own
const fixture = JSON.parse(readFileSync(FILE, "utf8")) as {
  about: string;
  scenarios: Scenario[];
};

function songExists(db: LibraryDb, id: number) {
  return (
    db
      .select({ id: songs.id })
      .from(songs)
      .where(sql`${songs.id} = ${id}`)
      .get() !== undefined
  );
}

/**
 * What a native step does, through @synq/db. Natively, a song that isn't in
 * the library writes nothing at all (not even Liked Songs), so a library the
 * 2.5.2 import hasn't filled yet stays empty for it.
 */
function run(db: LibraryDb, step: Step) {
  if (!songExists(db, step.songId)) return;
  const options = { now: step.now };
  if (step.op === "like") {
    setSongLiked(db, step.songId, step.liked, options);
    return;
  }
  const key = nameKey(step.playlist);
  const existing = db
    .select({ id: playlists.id, name: playlists.name })
    .from(playlists)
    .all()
    .find((playlist) => nameKey(playlist.name) === key);
  const id =
    existing?.id ?? createPlaylist(db, step.playlist, options).value.id;
  addSongsToPlaylist(db, id, [step.songId], options);
}

function outcome(db: LibraryDb) {
  return {
    playlists: db
      .select({
        id: playlists.id,
        name: playlists.name,
        kind: playlists.kind,
        createdAt: playlists.createdAt,
        updatedAt: playlists.updatedAt,
      })
      .from(playlists)
      .orderBy(asc(playlists.id))
      .all(),
    playlistSongs: db
      .select({
        playlistId: playlistSongs.playlistId,
        songId: playlistSongs.songId,
        position: playlistSongs.position,
      })
      .from(playlistSongs)
      .orderBy(asc(playlistSongs.playlistId), asc(playlistSongs.position))
      .all(),
  };
}

const update = process.env.UPDATE_NATIVE_WRITES === "1";

for (const scenario of fixture.scenarios) {
  void test(`native writes: ${scenario.name}`, async () => {
    const { db } = await openTestLibraryDb();
    for (const statement of scenario.seed) db.run(sql.raw(statement));
    for (const step of scenario.steps) run(db, step);
    if (update) scenario.expected = outcome(db);
    else assert.deepEqual(outcome(db), scenario.expected);
  });
}

if (update) {
  void test("native writes: save the outcome", () => {
    writeFileSync(FILE, `${JSON.stringify(fixture, null, 2)}\n`);
  });
}
