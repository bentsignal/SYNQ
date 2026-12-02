import type { File } from "expo-file-system";

import type { LibraryDb } from "@synq/db";
import {
  addSongsToPlaylist,
  artworkDir,
  createPlaylist,
  LibraryError,
  setArtwork,
} from "@synq/db";

import { nextPlaylistName } from "~/features/export/export-manifest";
import { failed } from "~/features/library/actions";
import { libraryDb } from "~/features/library/database";
import { documentDirectory } from "~/features/library/files";
import { synqMedia } from "~/features/media/native";

/** Enough "Road Trip 2"s for anyone; past it the songs just import. */
const MAX_NAME_ATTEMPTS = 100;

/** A new playlist called `name`, or "name 2" and so on when that's taken. */
function createNamedPlaylist(db: LibraryDb, name: string) {
  for (let attempt = 1; attempt <= MAX_NAME_ATTEMPTS; attempt++) {
    try {
      return createPlaylist(db, nextPlaylistName(name, attempt)).value.id;
    } catch (error) {
      if (!(error instanceof LibraryError && error.code === "duplicate-name")) {
        throw error;
      }
    }
  }
  throw new Error("No free playlist name.");
}

/** Gives the new playlist the zip's cover. A nicety: a failure goes without. */
async function addCover(playlistId: number, cover: File) {
  try {
    const folder = documentDirectory(artworkDir("playlist", playlistId));
    folder.create({ idempotent: true, intermediates: true });
    await synqMedia().writeCovers(cover.uri, folder.uri);
    setArtwork(libraryDb(), {
      id: playlistId,
      kind: "playlist",
      present: true,
    });
  } catch {
    // The playlist shows its placeholder, and can be given a cover in Edit.
  }
  try {
    cover.delete();
  } catch {
    // Only cache.
  }
}

/**
 * Makes a playlist again from an export zip, as its songs import: the
 * playlist comes with the first song that makes it into the library, and
 * each song after it is added in turn. The queue imports a zip's songs in
 * the manifest's order, so the playlist keeps it, less any that failed.
 * It's written like the songs are, and appears with them when the batch
 * is done. Returns what to call with each imported song's id.
 */
export function playlistFromZip(name: string, cover: File | null) {
  let playlistId: number | undefined;
  let broken = false;
  return (songId: number) => {
    if (broken) return;
    try {
      const db = libraryDb();
      if (playlistId === undefined) {
        playlistId = createNamedPlaylist(db, name);
        if (cover !== null) void addCover(playlistId, cover);
      }
      addSongsToPlaylist(db, playlistId, [songId]);
    } catch {
      // The songs still import; the playlist is what's lost.
      broken = true;
      failed(`Couldn't Make “${name}”`);
    }
  };
}
