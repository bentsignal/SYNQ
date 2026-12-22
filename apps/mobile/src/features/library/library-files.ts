import { Paths } from "expo-file-system";

import type { LibraryFiles } from "@synq/db";
import { directoryIn, documentFile } from "@synq/db/expo";

import { synqMedia } from "~/features/media/native";

/** The last segment of an entry's file:// URI, with the exact bytes on disk. */
function nameFrom(uri: string) {
  const parts = uri.replace(/\/$/, "").split("/");
  return decodeURIComponent(parts.at(-1) ?? "");
}

/** The library's files in `Documents/`, for `organizeLibraryFiles`. */
export const libraryFiles = {
  combineCover: (folder, to) => {
    const target = documentFile(to);
    if (target.exists) throw new Error("A file is already there.");
    target.parentDirectory.create({ idempotent: true, intermediates: true });
    const full = documentFile(`${folder}/cover_full.jpg`);
    const small = documentFile(`${folder}/cover_small.jpg`);
    return synqMedia().combineCover(
      full.exists ? full.uri : null,
      small.exists ? small.uri : null,
      target.uri,
    );
  },
  exists: (path) => documentFile(path).exists,
  list: (folder) => {
    const directory = directoryIn(Paths.document, folder);
    if (!directory.exists) return null;
    // Plain records: `list()` wraps each entry in a native object.
    return directory.listAsRecords().map((entry) => nameFrom(entry.uri));
  },
  move: (from, to) => {
    const target = documentFile(to);
    if (target.exists) throw new Error("A file is already there.");
    target.parentDirectory.create({ idempotent: true, intermediates: true });
    // Within Documents, so this renames rather than copies.
    documentFile(from).moveSync(target);
  },
  remove: (path) => {
    const file = documentFile(path);
    if (file.exists) file.delete();
  },
  removeEmptyFolder: (path) => {
    const folder = directoryIn(Paths.document, path);
    if (folder.exists && folder.listAsRecords().length === 0) folder.delete();
  },
} satisfies LibraryFiles;

let lock = Promise.resolve<unknown>(undefined);

/**
 * Runs `work` when nothing else is changing the library's files. Organizing
 * plans from the database and the folders, so an import, a new cover, or a
 * restore must not be halfway through when it does.
 */
export function withLibraryFiles<Value>(work: () => Promise<Value> | Value) {
  const run = lock.then(work);
  lock = run.catch(() => undefined);
  return run;
}
