/** Helpers for the `organizeLibraryFiles` tests. */
import { rmSync } from "node:fs";
import { eq } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import { fileMoves, songs } from "../schema.ts";
import { library } from "./merge-fixture.ts";

export function songPath(db: LibraryDb, id: number) {
  return db
    .select({ filePath: songs.filePath, artworkPath: songs.artworkPath })
    .from(songs)
    .where(eq(songs.id, id))
    .get();
}

export function pending(db: LibraryDb) {
  return db.select().from(fileMoves).all();
}

/** A library with files in id folders, as an import or a restore leaves it. */
export async function songsLibrary(t: { after: (run: () => void) => void }) {
  const lib = await library();
  t.after(() => rmSync(lib.root, { force: true, recursive: true }));
  lib.artist(1, "Ana");
  for (const [id, title] of [
    [1, "Song"],
    [2, "Song"],
    [3, "song"],
  ] as const) {
    lib.song(id, title, `audio ${String(id)}`);
    lib.credit(id, 1);
  }
  return lib;
}
