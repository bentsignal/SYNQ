import type { AppleMusicSongInput, LibraryDb } from "@synq/db";
import {
  addAppleMusicSongs,
  addSongsToPlaylist,
  appleMusicAlbumsWithoutCovers,
  createPlaylist,
  LibraryError,
  songIdsForAppleMusic,
} from "@synq/db";

import type { CoverJob } from "./covers";
import type { AppleMusicPlaylist, AppleMusicSong } from "./native";
import { libraryDb } from "~/features/library/database";
import { writeLibrary } from "~/features/library/queries";
import { writeCovers } from "./covers";
import { appleMusic, appleMusicNative } from "./native";
import {
  getAppleMusicSettings,
  setSyncProgress,
  updateAppleMusicSettings,
} from "./state";

/** Songs written per transaction, so the app keeps drawing during an import. */
const BATCH = 200;

function nextFrame() {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** The library's input for an Apple Music song. */
export function songInput(song: AppleMusicSong) {
  return {
    addedAt: song.addedAt,
    album: song.album,
    albumArtists: song.albumArtist,
    appleMusicId: song.id,
    artists: song.artist,
    compilation: song.compilation,
    durationMs: song.durationMs,
    title: song.title,
    track: song.trackNumber,
    year: song.year,
  } satisfies AppleMusicSongInput;
}

/**
 * Adds Apple Music songs to SYNQ's library (those already there are left
 * alone), starts writing their covers, and returns their song ids in order.
 */
export async function addToLibrary(
  songs: readonly AppleMusicSong[],
  onProgress?: (done: number) => void,
) {
  const openAlbums = new Set<number>();
  const urls = new Map(songs.map((song) => [song.id, song.artworkUrl]));
  const ids = new Array<number>();
  for (let start = 0; start < songs.length; start += BATCH) {
    const batch = songs.slice(start, start + BATCH).map(songInput);
    const added = writeLibrary((db) =>
      addAppleMusicSongs(db, batch, { openAlbums }),
    );
    const covers = added.flatMap((song): CoverJob[] => {
      const url = urls.get(song.appleMusicId);
      return song.artworkTarget === null || url == null
        ? []
        : [{ ...song.artworkTarget, url }];
    });
    writeCovers(covers);
    ids.push(...added.map((song) => song.id));
    onProgress?.(Math.min(start + BATCH, songs.length));
    await nextFrame();
  }
  return ids;
}

/**
 * Albums whose cover couldn't be written before (no connection, or Apple
 * Music wasn't reachable yet) try again with the covers just read.
 */
function retryCovers(songs: readonly AppleMusicSong[]) {
  const urls = new Map(songs.map((song) => [song.id, song.artworkUrl]));
  writeCovers(
    appleMusicAlbumsWithoutCovers(libraryDb()).flatMap(
      ({ appleMusicId, target }): CoverJob[] => {
        const url = urls.get(appleMusicId);
        return url == null ? [] : [{ ...target, url }];
      },
    ),
  );
}

/**
 * Saves Apple Music songs in SYNQ (from search), and in the Apple Music
 * library too when that's on. Resolves with their song ids.
 */
export async function saveAppleMusicSongs(songs: readonly AppleMusicSong[]) {
  const ids = await addToLibrary(songs);
  if (getAppleMusicSettings().addToAppleMusic) {
    // The song is SYNQ's either way; Apple Music's copy is a courtesy.
    void appleMusic()
      .addToLibrary(songs.map((song) => song.id))
      .catch(() => undefined);
  }
  return ids;
}

/** A name for a copied playlist that no SYNQ playlist has. */
function copyPlaylist(db: LibraryDb, name: string) {
  for (const candidate of [name, `${name} (Apple Music)`]) {
    try {
      return createPlaylist(db, candidate);
    } catch (error) {
      if (!(error instanceof LibraryError) || error.code !== "duplicate-name") {
        throw error;
      }
    }
  }
  return null;
}

/** Copies Apple Music playlists not copied before into SYNQ playlists. */
function copyPlaylists(playlists: readonly AppleMusicPlaylist[]) {
  const imported = new Set(getAppleMusicSettings().importedPlaylists);
  for (const playlist of playlists) {
    if (imported.has(playlist.id)) continue;
    const songIds = songIdsForAppleMusic(libraryDb(), playlist.songIds);
    const ids = playlist.songIds.flatMap((id) => {
      const songId = songIds.get(id);
      return songId === undefined ? [] : [songId];
    });
    const created = writeLibrary((db) => {
      const result = copyPlaylist(db, playlist.name);
      return result ?? { changed: [], value: null };
    });
    if (created !== null && ids.length > 0) {
      writeLibrary((db) => addSongsToPlaylist(db, created.id, ids));
    }
    imported.add(playlist.id);
  }
  updateAppleMusicSettings({ importedPlaylists: [...imported] });
}

function syncOf(value: Promise<void> | null) {
  return value;
}

let syncing = syncOf(null);

/**
 * Brings SYNQ's library up to date with the Apple Music library: songs added
 * there since are added here. With `playlists`, its playlists are copied
 * too (once each, when linking). One sync at a time.
 */
export function syncAppleMusic({ playlists }: { playlists: boolean }) {
  syncing ??= runSync(playlists).finally(() => {
    syncing = null;
    setSyncProgress(null);
  });
  return syncing;
}

async function runSync(playlists: boolean) {
  setSyncProgress({ done: 0, phase: "reading", total: 0 });
  const songs = await appleMusic().librarySongs();
  setSyncProgress({ done: 0, phase: "adding", total: songs.length });
  await addToLibrary(songs, (done) => {
    setSyncProgress({ done, phase: "adding", total: songs.length });
  });
  retryCovers(songs);
  if (playlists) {
    setSyncProgress({ done: 0, phase: "playlists", total: 0 });
    copyPlaylists(await appleMusic().libraryPlaylists());
  }
  updateAppleMusicSettings({ syncedAt: Date.now() });
}

/**
 * Links Apple Music: asks for access, then imports the library and its
 * playlists. Resolves with the access it got.
 */
export async function linkAppleMusic() {
  const status = await appleMusic().requestAuthorization();
  if (status !== "authorized") return status;
  updateAppleMusicSettings({ linked: true });
  await syncAppleMusic({ playlists: true });
  return status;
}

/**
 * Unlinks: SYNQ stops following the Apple Music library. The songs already
 * in SYNQ stay, playlists and likes included.
 */
export function unlinkAppleMusic() {
  updateAppleMusicSettings({ linked: false, syncedAt: null });
}

/** On launch: picks up songs added to the Apple Music library since. */
export function syncAppleMusicOnLaunch() {
  if (appleMusicNative === null || !getAppleMusicSettings().linked) return;
  if (appleMusicNative.authorizationStatus() !== "authorized") return;
  void syncAppleMusic({ playlists: false }).catch(() => undefined);
}
