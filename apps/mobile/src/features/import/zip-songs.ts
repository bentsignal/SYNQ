import type { FolderEntry } from "./folder-songs.ts";
import { backupKind } from "../backup/manifest.ts";
import { manifestFolder } from "../export/export-manifest.ts";
import { fileExtension } from "./clean-tags.ts";
import { findFolderSongs } from "./folder-songs.ts";

/** An entry in a zip's table of contents (`listContents`). */
export interface ZipContentsEntry {
  path: string;
  size: number;
  isDirectory: boolean;
  isEncrypted: boolean;
}

/** A song in a zip: its name, and where it is inside the zip. */
export interface ZipSong {
  name: string;
  /** Relative to where the zip is extracted: "Album/01 Song.mp3". */
  path: string;
  size: number;
}

/** A folder inside a zip, built from its entries' paths. */
interface ZipFolder {
  folders: Map<string, ZipFolder>;
  files: Map<string, ZipContentsEntry>;
}

function emptyFolder() {
  return {
    files: new Map<string, ZipContentsEntry>(),
    folders: new Map<string, ZipFolder>(),
  } satisfies ZipFolder;
}

/** "/Album/./03 Song.mp3" → ["Album", "03 Song.mp3"]. */
function partsOf(path: string) {
  return path.split("/").filter((part) => part !== "" && part !== ".");
}

/** The zip's entries as folders, since a zip may list only its files. */
function folderTree(entries: readonly ZipContentsEntry[]) {
  const root = emptyFolder();
  for (const entry of entries) {
    const parts = partsOf(entry.path);
    const name = entry.isDirectory ? undefined : parts.pop();
    let folder = root;
    for (const part of parts) {
      let inner = folder.folders.get(part);
      if (inner === undefined) {
        inner = emptyFolder();
        folder.folders.set(part, inner);
      }
      folder = inner;
    }
    if (name !== undefined) folder.files.set(name, entry);
  }
  return root;
}

function listZipFolder(folder: ZipFolder) {
  return [
    ...[...folder.folders].map(
      ([name, inner]): FolderEntry<ZipFolder, ZipContentsEntry> => ({
        entry: { folder: inner },
        name,
      }),
    ),
    ...[...folder.files].map(
      ([name, file]): FolderEntry<ZipFolder, ZipContentsEntry> => ({
        entry: { file },
        name,
      }),
    ),
  ];
}

/** Whether a picked file is a zip, by its name or the type Files gave it. */
export function isZip(name: string, mimeType: string | null) {
  return (
    fileExtension(name) === "zip" ||
    mimeType === "application/zip" ||
    mimeType === "application/x-zip-compressed"
  );
}

/**
 * The songs to import from a zip (`imports`: what SYNQ can import), in the
 * order Import Folder would take them from the same files unzipped: folder
 * by folder, sorted by name, skipping hidden files such as the `__MACOSX`
 * folder's `._Song.mp3`. An export's tracks are numbered, so they come in
 * the album's or playlist's order. A SYNQ backup is for Backup & Restore,
 * and a zip whose songs are password protected can't be read.
 */
export function planZipImport(
  entries: readonly ZipContentsEntry[],
  imports: (name: string) => boolean,
) {
  const paths = entries.map((entry) => entry.path);
  if (backupKind(paths) !== null) {
    return { kind: "backup" as const };
  }
  const { songs } = findFolderSongs(
    folderTree(entries),
    listZipFolder,
    imports,
  );
  if (songs.some((song) => song.file.isEncrypted)) {
    return { kind: "encrypted" as const };
  }
  return {
    kind: "songs" as const,
    /** Where SYNQ's export manifest is, if the zip has one. */
    manifestFolder: manifestFolder(paths),
    songs: songs.map(
      ({ file, name }): ZipSong => ({
        name,
        path: partsOf(file.path).join("/"),
        size: file.size,
      }),
    ),
  };
}
