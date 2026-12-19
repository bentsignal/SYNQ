import { Directory, File, Paths } from "expo-file-system";

import type { ArtworkKind } from "@synq/db";
import { setArtwork } from "@synq/db";

import { documentDirectory } from "~/features/library/files";
import { writeLibrary } from "~/features/library/queries";
import { synqMedia } from "~/features/media/native";

/** A cover the library claimed for an Apple Music song (its album's, usually). */
export interface CoverJob {
  kind: ArtworkKind;
  id: number;
  dir: string;
  url: string;
}

const STAGING = new Directory(Paths.cache, "apple-music-covers");
/** Downloads at once; covers are a nicety, so they never crowd out playback. */
const AT_ONCE = 4;

const waiting = new Array<CoverJob>();
let running = 0;

/**
 * Writes Apple Music covers into the library's artwork files, as an import
 * writes a file's embedded cover, a few at a time in the background. A cover
 * that can't be had is given up: its album shows the placeholder.
 */
export function writeCovers(jobs: readonly CoverJob[]) {
  waiting.push(...jobs);
  while (running < AT_ONCE && waiting.length > 0) {
    running += 1;
    void drain();
  }
}

/** One worker: takes the next cover when its last is written. */
async function drain() {
  const job = waiting.shift();
  if (job === undefined) {
    running -= 1;
    return;
  }
  await writeCover(job);
  await drain();
}

async function writeCover(job: CoverJob) {
  const staged = new File(STAGING, `${job.kind}-${job.id}.jpg`);
  try {
    STAGING.create({ idempotent: true, intermediates: true });
    const downloaded = await File.downloadFileAsync(job.url, staged, {
      idempotent: true,
    });
    const folder = documentDirectory(job.dir);
    folder.create({ idempotent: true, intermediates: true });
    await synqMedia().writeCovers(downloaded.uri, folder.uri);
    // A new version, so everything showing the placeholder picks it up.
    writeLibrary((db) =>
      setArtwork(db, { id: job.id, kind: job.kind, present: true }),
    );
  } catch {
    writeLibrary((db) =>
      setArtwork(db, { id: job.id, kind: job.kind, present: false }),
    );
  }
  if (staged.exists) staged.delete();
}
