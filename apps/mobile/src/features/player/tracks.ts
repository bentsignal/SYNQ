import type { Track } from "@synq/audio";
import type { ArtworkRef, ArtworkSize, SongListItem } from "@synq/db";
import { artworkPath } from "@synq/db";
import { documentFile } from "@synq/db/expo";

import type { QueueEntry } from "./queue-model";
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

/** 2.5.2 cover pairs by version: one may exist in one size only. */
const artworkFiles = new Map<string, string | undefined>();

/**
 * A cover's file URL, for native (the lock screen), which reads files
 * directly: its one file, or of 2.5.2's pair the one at `size`, falling
 * back to the other.
 */
export function artworkFileUri(
  artwork: ArtworkRef | null,
  size: ArtworkSize = "full",
) {
  if (artwork === null) return undefined;
  if (artwork.path !== null) return documentFile(artwork.path).uri;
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
 * The native track for a queue entry: its key is the track id, and the file
 * URL is built from path segments (`documentFile`), never concatenated, so
 * 2.5.2 file names with `#` or `%` resolve.
 */
export function trackFor(entry: QueueEntry, song: SongListItem) {
  const album = song.albums[0];
  return {
    album: album?.name,
    // With the track number, keeps an album played in order gapless
    // when crossfading.
    albumId: album === undefined ? undefined : String(album.id),
    artist: artistLine(song),
    artworkUrl: artworkFileUri(song.artwork),
    durationMs: song.durationMs > 0 ? song.durationMs : undefined,
    equalizer: nativeEqualizerFor(song),
    id: entry.key,
    title: song.title,
    trackNumber: album?.track ?? undefined,
    // A song without a file still gets a URL: native reports it missing
    // and moves past it, like any other file that went away.
    url: audioUrl(song.filePath ?? `library/${song.id}/missing`),
  } satisfies Track;
}

/** Whether native needs the queue again because what it shows or plays with changed. */
export function sameTrack(a: Track, b: Track) {
  return (
    a.id === b.id &&
    a.url === b.url &&
    a.title === b.title &&
    a.artist === b.artist &&
    a.album === b.album &&
    a.albumId === b.albumId &&
    a.trackNumber === b.trackNumber &&
    a.artworkUrl === b.artworkUrl &&
    a.durationMs === b.durationMs &&
    sameEqualizer(a.equalizer, b.equalizer)
  );
}
