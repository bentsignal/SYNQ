import { organizeLibraryFiles } from "@synq/db";

import { queryClient } from "~/lib/query-client";
import { libraryDb } from "./database";
import { libraryFiles, withLibraryFiles } from "./library-files";

/** Covers combined per turn of the lock, so others wait only briefly. */
const COVER_BATCH = 40;

/** Renames are quick; combining 2.5.2's cover pairs is native work. */
const COVER_CONCURRENCY = 3;

/**
 * Library reads show the new paths (the player's queue, through them), once
 * files moved.
 */
function refreshAfterMoves(moved: number) {
  if (moved > 0) void queryClient.invalidateQueries({ queryKey: ["library"] });
}

async function organizeNow() {
  const db = libraryDb();
  const renamed = await withLibraryFiles(() =>
    organizeLibraryFiles(db, libraryFiles, { kinds: ["move"] }),
  );
  refreshAfterMoves(renamed.moved);
  for (;;) {
    const covers = await withLibraryFiles(() =>
      organizeLibraryFiles(db, libraryFiles, {
        concurrency: COVER_CONCURRENCY,
        kinds: ["cover"],
        limit: COVER_BATCH,
      }),
    );
    refreshAfterMoves(covers.moved);
    if (covers.remaining === 0 || covers.moved === 0) return;
  }
}

let running = false;
let again = false;

/**
 * Names the library's files after something changed what they're called (an
 * edit, an import, a restore, a new cover). A request while a run is going
 * runs it once more afterwards.
 */
export function organizeLibrarySoon() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  void organizeNow()
    .catch(() => undefined)
    .finally(() => {
      running = false;
      if (again) {
        again = false;
        organizeLibrarySoon();
      }
    });
}

/** Long enough for the first screen to settle. */
const AFTER_LAUNCH_MS = 2000;

/**
 * Names the rest once the app is up: 2.5.2's cover pairs (the first launch
 * after updating), and anything an earlier run didn't get to.
 */
export function organizeAfterLaunch() {
  setTimeout(organizeLibrarySoon, AFTER_LAUNCH_MS);
}
