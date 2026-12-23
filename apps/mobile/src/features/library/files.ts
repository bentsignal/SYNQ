import { Directory, Paths } from "expo-file-system";

import type { ArtworkKind, ArtworkRef } from "@synq/db";
import {
  artworkDir,
  currentArtworkPath,
  legacyArtworkPath,
  setArtwork,
} from "@synq/db";
import { documentFile } from "@synq/db/expo";

import { synqMedia } from "~/features/media/native";
import { libraryDb } from "./database";
import { withLibraryFiles } from "./library-files";
import { organizeLibrarySoon } from "./organize";
import { writeLibrary } from "./queries";

/**
 * A folder inside `Documents/` from a stored relative path, joined by
 * segment (see `documentFile` in `@synq/db/expo`).
 */
export function documentDirectory(relativePath: string) {
  return new Directory(
    Paths.document,
    ...relativePath.split("/").filter(Boolean),
  );
}

/**
 * Removes the files and folders a delete reported (`deletePaths`), after its
 * commit. One that's already gone, or won't go, is left: the database no
 * longer points at it.
 */
export function deleteLibraryFolders(paths: readonly string[]) {
  for (const path of paths) {
    try {
      const folder = documentDirectory(path);
      if (folder.exists) folder.delete();
      const file = documentFile(path);
      if (file.exists) file.delete();
    } catch {
      // Orphaned files are harmless; the delete itself already happened.
    }
  }
}

/** 2.5.2's cover pair in an entity's id folder, if any of it is left. */
function removeLegacyPair(kind: ArtworkKind, id: number) {
  for (const size of ["full", "small"] as const) {
    const file = documentFile(legacyArtworkPath({ id, kind }, size));
    if (file.exists) file.delete();
  }
}

/**
 * Writes a picked photo (already square, from Move and Scale) as the
 * entity's cover, then records it, so the new artwork shows everywhere at
 * once (`artwork_version` changes). A cover that has a file is written over
 * in place; a new one goes in the entity's id folder until it's named.
 */
export function writeArtwork({
  kind,
  id,
  uri,
}: {
  kind: ArtworkKind;
  id: number;
  /** The picked image's URI. */
  uri: string;
}) {
  return withLibraryFiles(async () => {
    const path =
      currentArtworkPath(libraryDb(), kind, id) ??
      `${artworkDir(kind, id)}/cover.jpg`;
    const file = documentFile(path);
    file.parentDirectory.create({ idempotent: true, intermediates: true });
    await synqMedia().writeCover(uri, file.uri);
    writeLibrary((db) => setArtwork(db, { id, kind, path, present: true }));
    removeLegacyPair(kind, id);
    organizeLibrarySoon();
  });
}

/**
 * Gives an album with no cover a copy of a song's, as an import gives a new
 * album the first song's. The song's own files stay where they are. A cover
 * is a nicety here, so a failure leaves the album without one.
 */
export function copyCoverToAlbum(albumId: number, cover: ArtworkRef) {
  try {
    // Where the song's cover is now: a run may have named it since `cover`.
    const source = currentArtworkPath(libraryDb(), cover.kind, cover.id);
    const path =
      source === null ? null : `${artworkDir("album", albumId)}/cover.jpg`;
    const copies =
      source === null || path === null
        ? (["full", "small"] as const).map((size) => ({
            from: legacyArtworkPath(cover, size),
            to: legacyArtworkPath({ id: albumId, kind: "album" }, size),
          }))
        : [{ from: source, to: path }];
    for (const { from, to } of copies) {
      const original = documentFile(from);
      if (!original.exists) continue;
      const target = documentFile(to);
      target.parentDirectory.create({ idempotent: true, intermediates: true });
      if (target.exists) target.delete();
      original.copySync(target);
    }
    writeLibrary((db) =>
      setArtwork(db, { id: albumId, kind: "album", path, present: true }),
    );
    organizeLibrarySoon();
  } catch {
    // The album shows its placeholder, and can be given a cover in Edit.
  }
}

/** Deletes an entity's cover file and records that it has none. */
export function removeArtwork(kind: ArtworkKind, id: number) {
  const path = currentArtworkPath(libraryDb(), kind, id);
  if (path !== null) {
    const file = documentFile(path);
    if (file.exists) file.delete();
  }
  removeLegacyPair(kind, id);
  writeLibrary((db) => setArtwork(db, { id, kind, present: false }));
}
