import Constants from "expo-constants";
import { Paths } from "expo-file-system";

import type { LibraryDb } from "@synq/db";
import type { LegacySettings } from "@synq/db/legacy";
import {
  countUnorganizedSongs,
  ensureLikedPlaylist,
  finishFileMoves,
  organizeLibraryFiles,
} from "@synq/db";
import {
  createExpoLegacyFileSystem,
  hasLegacyDatabase,
  legacyAsyncStorageDirectory,
  migrateLibraryDb,
  openLegacyDatabaseCopy,
  openLibraryDb,
} from "@synq/db/expo";
import {
  getLegacyImport,
  importLegacyLibrary,
  readLegacyAsyncStorage,
} from "@synq/db/legacy";

import { recoverInterruptedRestore } from "~/features/backup/restore-files";
import { readJson, writeJson } from "~/lib/kv";
import { applyLegacySettings } from "./legacy-settings";
import { libraryFiles } from "./library-files";
import { watchNativeLibraryChanges } from "./native-changes";

/**
 * The bundle id that owns the AsyncStorage folder the importer reads: 2.5.2's, on
 * any store build. The app's own, so a phone test of the update under SYNQ Dev's
 * id finds its settings too (the `upgrade-test` build profile).
 */
const LEGACY_BUNDLE_ID =
  Constants.expoConfig?.ios?.bundleIdentifier ?? "com.directedbyshawn.synq";

let current: LibraryDb | undefined;
let currentClient: ReturnType<typeof openLibraryDb>["client"] | undefined;

/**
 * The open library database. Only screens behind the startup gate
 * (`useLibraryStartup`) call it, so it's always open by then.
 */
export function libraryDb() {
  if (current === undefined) throw new Error("The library isn't open yet.");
  return current;
}

/**
 * The open database's expo-sqlite connection, for development tools that
 * need SQL the library API doesn't offer (the dev seed). Never for features.
 */
export function libraryClientForDev() {
  if (currentClient === undefined)
    throw new Error("The library isn't open yet.");
  return currentClient;
}

/** Imports a 2.5.2 install's library and settings into the empty 3.0 one. */
async function importLegacyInstall(db: LibraryDb) {
  const asyncStorageDir = legacyAsyncStorageDirectory(LEGACY_BUNDLE_ID);
  const fs = createExpoLegacyFileSystem([Paths.document, asyncStorageDir]);
  const legacy = await openLegacyDatabaseCopy();
  const imported = importLegacyLibrary({
    asyncStorage: await readLegacyAsyncStorage(asyncStorageDir.uri, fs),
    fs,
    legacyDb: legacy.legacyDb,
    root: Paths.document.uri,
    source: "install",
    targetDb: db,
  });
  // The copy is closed and deleted whether or not the import worked.
  await imported.then(legacy.close, async (error: unknown) => {
    await legacy.close();
    throw error;
  });
}

/** Songs left unnamed after the last launch's run: files that are gone. */
const UNNAMED_KEY = "unnamedSongFiles";

function countFrom(stored: unknown) {
  return typeof stored === "number" ? stored : -1;
}

/**
 * Before the library opens: finishes the moves the app didn't live to
 * finish, and names songs' files still in 2.5.2-style id folders (the first
 * launch after updating), so the player starts with their new paths. Songs
 * that stay unnamed (their file is gone) don't hold up later launches. The
 * rest (cover pairs, names an edit changed) waits for `organizeLibrarySoon`.
 */
async function organizeOnLaunch(db: LibraryDb) {
  try {
    await finishFileMoves(db, libraryFiles);
    const unnamed = countUnorganizedSongs(db);
    if (unnamed === 0 || unnamed === readJson(UNNAMED_KEY, countFrom)) return;
    await organizeLibraryFiles(db, libraryFiles, { kinds: ["move"] });
    writeJson(UNNAMED_KEY, countUnorganizedSongs(db));
  } catch {
    // Unnamed files still play; the next launch tries again.
  }
}

/**
 * Opens the library: Drizzle migrations, then (once, on the first launch
 * after updating from 2.5.2) the legacy import, then the 2.5.2 settings
 * applied to this app's stores. The import is one transaction and leaves
 * 2.5.2's files untouched, so a failure here retries cleanly next time.
 * Settings are applied from the import's own record, so a crash between
 * the import and applying them can't lose them. A restore the app didn't
 * live to finish is cleared away here too, and files still in 2.5.2's id
 * folders are named (`organizeOnLaunch`).
 */
export async function openLibrary() {
  const { client, db } = openLibraryDb();
  await migrateLibraryDb(db);
  if (hasLegacyDatabase() && getLegacyImport(db) === null) {
    await importLegacyInstall(db);
  }
  const imported = getLegacyImport(db);
  if (imported !== null && imported.source === "install") {
    applyLegacySettings(imported.id, legacySettingsFrom(imported.settings));
  }
  recoverInterruptedRestore(db);
  await organizeOnLaunch(db);
  ensureLikedPlaylist(db);
  current = db;
  currentClient = client;
  watchNativeLibraryChanges();
  return true;
}

/** The import record's settings column, which the importer wrote from `LegacySettings`. */
function legacySettingsFrom(stored: unknown) {
  if (typeof stored !== "object" || stored === null) return null;
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- The importer wrote this column from its typed LegacySettings; @synq/db types the JSON column as unknown.
  return stored as LegacySettings;
}
