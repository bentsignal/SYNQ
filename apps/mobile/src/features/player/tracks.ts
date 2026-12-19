import type { Track } from "@synq/audio";
import type { ArtworkSize, SongListItem } from "@synq/db";
import { artworkPath } from "@synq/db";
import { documentFile } from "@synq/db/expo";

import type { QueueEntry } from "./queue-model";
import type { PlayerSong } from "./songs";
import type { ArtworkSource } from "~/components/artwork-source";
import {
  nativeEqualizerFor,
  sameEqualizer,
} from "~/features/equalizer/playback";

/** How a song's artists read in the player, the lock screen, and rows. */
export function artistLine(song: Pick<SongListItem, "artists">) {
  return song.artists.length === 0
    ? "Unknown Artist"
    : song.artists.map((artist) => artist.name).join(", ");
}

/** Artwork files by version: a 2.5.2 cover may exist in one size only. */
const artworkFiles = new Map<string, string | undefined>();

/**
 * A cover's file URL, preferring `size` and falling back to the other; for
 * native (the lock screen), which reads files directly.
 */
export function artworkFileUri(
  artwork: ArtworkSource | null,
  size: ArtworkSize = "full",
) {
  if (artwork === null) return undefined;
  // A catalog song's cover is on the web: the lock screen goes without.
  if (artwork.kind === "file") {
    return artwork.uri.startsWith("file:") ? artwork.uri : undefined;
  }
  const cacheKey = `${artwork.kind}/${artwork.id}/${artwork.version}/${size}`;
  if (artworkFiles.has(cacheKey)) return artworkFiles.get(cacheKey);
  const sizes =
    size === "full"
      ? (["full", "small"] as const)
      : (["small", "full"] as const);
  const file = sizes
    .map((candidate) => documentFile(artworkPath(artwork, candidate)))
    .find((candidate) => candidate.exists);
  artworkFiles.set(cacheKey, file?.uri);
  return file?.uri;
}

/**
 * Audio file URLs by stored path. Building one makes native objects, and a
 * queue's tracks are built again whenever the library changes.
 */
const audioUrls = new Map<string, string>();

function audioUrl(path: string) {
  let url = audioUrls.get(path);
  if (url === undefined) {
    url = documentFile(path).uri;
    audioUrls.set(path, url);
  }
  return url;
}

/**
 * Where native plays a song from: its file, or Apple Music for a song
 * without one. The file URL is built from path segments (`documentFile`),
 * never concatenated, so 2.5.2 file names with `#` or `%` resolve.
 */
function audioOf(song: PlayerSong) {
  if (song.filePath === null && song.appleMusicId !== null) {
    return { appleMusicId: song.appleMusicId };
  }
  // A song without a file still gets a URL: native reports it missing and
  // moves past it, like any other file that went away.
  return { url: audioUrl(song.filePath ?? `library/${song.id}/missing`) };
}

/** The native track for a queue entry: its key is the track id. */
export function trackFor(entry: QueueEntry, song: PlayerSong) {
  return {
    ...audioOf(song),
    album: song.albums[0]?.name,
    artist: artistLine(song),
    artworkUrl: artworkFileUri(song.artwork),
    durationMs: song.durationMs > 0 ? song.durationMs : undefined,
    equalizer: nativeEqualizerFor(song),
    id: entry.key,
    title: song.title,
  } satisfies Track;
}

/** Whether native needs the queue again because what it shows or plays with changed. */
export function sameTrack(a: Track, b: Track) {
  return (
    a.id === b.id &&
    a.url === b.url &&
    a.appleMusicId === b.appleMusicId &&
    a.title === b.title &&
    a.artist === b.artist &&
    a.album === b.album &&
    a.artworkUrl === b.artworkUrl &&
    a.durationMs === b.durationMs &&
    sameEqualizer(a.equalizer, b.equalizer)
  );
}
