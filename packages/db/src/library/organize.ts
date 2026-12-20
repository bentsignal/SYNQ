/**
 * Moves the library's files to their names (`file-names.ts`, planned by
 * `organize-plan.ts`; docs/rewrite.md → On disk). Everything 2.5.2 and earlier
 * 3.x versions kept in id folders (`library/12/`, `albums/3/cover_full.jpg`
 * and `cover_small.jpg`) moves the first time this runs, and so do new
 * imports and restores, which land in id folders first; an edit that changes
 * a name renames its files the next time it runs.
 *
 * Moving a file never changes its contents. A 2.5.2-style cover pair becomes
 * one JPEG (the full cover, with the small one as its EXIF preview), written
 * beside its target and moved into place before the pair is removed. Each
 * move is journaled (`file_moves`) before it happens and recorded on its row
 * only after, so a library row never names a file that isn't there, and a
 * move the app didn't live to finish is finished on the next run.
 */
import { asc, eq, sql } from "drizzle-orm";

import type { LibraryDb } from "../client.ts";
import type { FileMove, FileMoveKind } from "../schema.ts";
import type { ListFolder } from "./file-names.ts";
import type { PlannedMove } from "./organize-plan.ts";
import { fileMoves } from "../schema.ts";
import { changesOf } from "./changes.ts";
import {
  lastSegment,
  LEGACY_LIBRARY_FOLDERS,
  nameKey,
  parentOf,
} from "./file-names.ts";
import { planLibraryFiles } from "./organize-plan.ts";

/** The files `organizeLibraryFiles` works with, relative to `Documents/`. */
export interface LibraryFiles {
  list: ListFolder;
  exists: (path: string) => boolean;
  /** Renames a file, making the target's folder; throws if one is there. */
  move: (from: string, to: string) => void | Promise<void>;
  /**
   * Writes a 2.5.2-style pair (`cover_full.jpg` and `cover_small.jpg` in
   * `folder`, either possibly missing) as one cover at `to`, without
   * removing the pair. False when neither file is there.
   */
  combineCover: (folder: string, to: string) => Promise<boolean>;
  /** Removes a file if it's there. */
  remove: (path: string) => void;
  /** Removes a folder if it's there and empty. */
  removeEmptyFolder: (path: string) => void;
}

const PAIR = ["cover_full.jpg", "cover_small.jpg"] as const;

const ID = sql.identifier("id");
const VERSION = sql.identifier("artwork_version");
const ARTWORK_PATH = sql.identifier("artwork_path");

/** Whether the row still has the file the move takes: it can't have changed since. */
function stillAt(db: LibraryDb, move: PlannedMove) {
  const table = sql.identifier(move.table);
  const column = sql.identifier(move.column);
  const row = db.get<{ found: number } | undefined>(
    move.kind === "cover"
      ? sql`SELECT 1 AS found FROM ${table} WHERE ${ID} = ${move.rowId} AND ${VERSION} IS NOT NULL AND ${ARTWORK_PATH} IS NULL`
      : sql`SELECT 1 AS found FROM ${table} WHERE ${ID} = ${move.rowId} AND ${column} = ${move.from}`,
  );
  return row !== undefined;
}

/** Records the move on its row, if the row still has what it took. */
function pointAt(db: LibraryDb, move: PlannedMove) {
  const table = sql.identifier(move.table);
  const column = sql.identifier(move.column);
  return (
    changesOf(
      db.run(
        move.kind === "cover"
          ? sql`UPDATE ${table} SET ${ARTWORK_PATH} = ${move.to} WHERE ${ID} = ${move.rowId} AND ${VERSION} IS NOT NULL AND ${ARTWORK_PATH} IS NULL`
          : sql`UPDATE ${table} SET ${column} = ${move.to} WHERE ${ID} = ${move.rowId} AND ${column} = ${move.from}`,
      ),
    ) > 0
  );
}

/** A pair that turned out to be missing: the row has no artwork after all. */
function clearMissingCover(db: LibraryDb, move: PlannedMove) {
  const table = sql.identifier(move.table);
  db.run(
    sql`UPDATE ${table} SET ${VERSION} = NULL WHERE ${ID} = ${move.rowId} AND ${ARTWORK_PATH} IS NULL`,
  );
}

function journal(db: LibraryDb, move: PlannedMove) {
  return db
    .insert(fileMoves)
    .values({
      columnName: move.column,
      fromPath: move.from,
      kind: move.kind,
      rowId: move.rowId,
      tableName: move.table,
      toPath: move.to,
    })
    .returning({ id: fileMoves.id })
    .get().id;
}

function isLegacyFolder(path: string) {
  const [root, id, ...rest] = path.split("/");
  return (
    rest.length === 0 &&
    id !== undefined &&
    /^\d+$/u.test(id) &&
    LEGACY_LIBRARY_FOLDERS.some((name) => name === root)
  );
}

/**
 * Removes 2.5.2's empty id folders (it made one for anything it showed, art
 * or not), then its emptied folders of them. Anything with a file in it stays.
 */
function clearLegacyFolders(files: LibraryFiles) {
  for (const root of LEGACY_LIBRARY_FOLDERS) {
    try {
      for (const name of files.list(root) ?? []) {
        if (/^\d+$/u.test(name)) files.removeEmptyFolder(`${root}/${name}`);
      }
      files.removeEmptyFolder(root);
    } catch {
      // As in `tidy`.
    }
  }
}

/** The id folder a move emptied, if it did. */
function tidy(files: LibraryFiles, move: PlannedMove) {
  const folder = move.kind === "cover" ? move.from : parentOf(move.from);
  try {
    if (isLegacyFolder(folder)) files.removeEmptyFolder(folder);
  } catch {
    // A folder left behind is only clutter; it's tried again next time.
  }
}

type Outcome = "moved" | "missing" | "failed";

/**
 * After the file operation: the row is pointed at the new file and the
 * journal entry goes, in one transaction. A row that changed meanwhile (its
 * song deleted, its cover replaced) no longer wants the file, which goes too.
 */
function settle(
  db: LibraryDb,
  files: LibraryFiles,
  move: PlannedMove & { journalId: number; outcome: Outcome },
) {
  const { journalId, outcome } = move;
  if (outcome === "moved" && move.kind === "cover") {
    for (const name of PAIR) files.remove(`${move.from}/${name}`);
  }
  const unwanted = db.transaction((tx) => {
    let orphaned = false;
    if (outcome === "moved") orphaned = !pointAt(tx, move);
    else if (outcome === "missing") clearMissingCover(tx, move);
    tx.delete(fileMoves).where(eq(fileMoves.id, journalId)).run();
    return orphaned;
  });
  if (unwanted) files.remove(move.to);
  if (outcome === "moved") tidy(files, move);
}

/**
 * Where a rename that only changes case passes through: a volume that
 * ignores case sees its target as already there.
 */
function caseRenameStop(move: PlannedMove) {
  return `${parentOf(move.to)}/.${lastSegment(move.to)}.renaming`;
}

function onlyCaseDiffers(move: PlannedMove) {
  return (
    move.from !== move.to &&
    nameKey(move.from) === nameKey(move.to) &&
    parentOf(move.from) === parentOf(move.to)
  );
}

const MOVED = "moved" satisfies Outcome;
const MISSING = "missing" satisfies Outcome;
const FAILED = "failed" satisfies Outcome;

async function perform(files: LibraryFiles, move: PlannedMove) {
  try {
    if (move.kind === "cover") {
      return (await files.combineCover(move.from, move.to)) ? MOVED : MISSING;
    }
    if (onlyCaseDiffers(move)) {
      const stop = caseRenameStop(move);
      if (!files.exists(stop)) await files.move(move.from, stop);
      await files.move(stop, move.to);
    } else await files.move(move.from, move.to);
    return MOVED;
  } catch {
    return FAILED;
  }
}

async function runMove(db: LibraryDb, files: LibraryFiles, move: PlannedMove) {
  if (!stillAt(db, move)) return false;
  const journalId = journal(db, move);
  const outcome = await perform(files, move);
  settle(db, files, { ...move, journalId, outcome });
  return outcome !== FAILED;
}

function plannedFrom(row: FileMove) {
  return {
    column: row.columnName,
    from: row.fromPath,
    kind: row.kind,
    rowId: row.rowId,
    table: row.tableName,
    to: row.toPath,
  } satisfies PlannedMove;
}

/**
 * Finishes the moves the app didn't live to finish: one whose file reached its
 * target is recorded; one whose file is still where it was is done again.
 */
export async function finishFileMoves(db: LibraryDb, files: LibraryFiles) {
  const pending = db.select().from(fileMoves).orderBy(asc(fileMoves.id)).all();
  for (const row of pending) {
    const move = plannedFrom(row);
    let outcome: Outcome;
    const halfRenamed =
      onlyCaseDiffers(move) && files.exists(caseRenameStop(move));
    if (files.exists(move.to) && !halfRenamed) outcome = "moved";
    else if (
      move.kind === "cover"
        ? PAIR.some((name) => files.exists(`${move.from}/${name}`))
        : halfRenamed || files.exists(move.from)
    ) {
      outcome = await perform(files, move);
    } else outcome = move.kind === "cover" ? "missing" : "failed";
    settle(db, files, { ...move, journalId: row.id, outcome });
  }
  return pending.length;
}

export interface OrganizeOptions {
  /** Called between moves, so a long run can give the UI a turn. */
  pause?: () => Promise<void>;
  /** After each move, with how many are done of how many. */
  onProgress?: (done: number, total: number) => void;
  /** Only these kinds of move; the rest wait for a later run. */
  kinds?: readonly FileMoveKind[];
  /** Covers combined at once (each is native work off the JS thread). */
  concurrency?: number;
  /** At most this many moves; the rest are left for a later run. */
  limit?: number;
}

/**
 * Finishes any interrupted moves, then names every file that isn't named for
 * what it holds yet. A move that fails leaves its file and row as they were,
 * to be tried again next time. Returns how many files it moved, and how many
 * of the moves it was asked for it left for later (`limit`).
 */
export async function organizeLibraryFiles(
  db: LibraryDb,
  files: LibraryFiles,
  options: OrganizeOptions = {},
) {
  await finishFileMoves(db, files);
  const wanted = planLibraryFiles(db, files).filter(
    (move) => options.kinds?.includes(move.kind) ?? true,
  );
  const planned = wanted.slice(0, options.limit ?? wanted.length);
  let done = 0;
  let moved = 0;
  let next = 0;
  async function worker() {
    for (let index = next++; index < planned.length; index = next++) {
      const move = planned[index];
      if (move !== undefined && (await runMove(db, files, move))) moved += 1;
      done += 1;
      options.onProgress?.(done, planned.length);
      await options.pause?.();
    }
  }
  const workers = Math.max(1, options.concurrency ?? 1);
  await Promise.all(Array.from({ length: workers }, worker));
  const remaining = wanted.length - planned.length;
  if (remaining === 0) clearLegacyFolders(files);
  return { moved, remaining };
}
