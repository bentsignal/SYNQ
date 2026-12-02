import { QueryObserver } from "@tanstack/react-query";

import type {
  AlbumEqualizer,
  EqualizerCurve,
  LibraryDb,
  SongEqualizer,
  SongListItem,
} from "@synq/db";
import {
  DEFAULT_ALBUM_EQUALIZER,
  DEFAULT_SONG_EQUALIZER,
  listEqualizers,
} from "@synq/db";

import { libraryDb } from "~/features/library/database";
import {
  libraryQueryOptions,
  useLibraryQuery,
} from "~/features/library/queries";
import { queryClient } from "~/lib/query-client";
import { resolveAlbum, resolveSong } from "./curves";

/** Every song's and album's choice that isn't the default, by id. */
export interface EqualizerChoices {
  songs: ReadonlyMap<number, SongEqualizer>;
  albums: ReadonlyMap<number, AlbumEqualizer>;
}

const KEY = ["equalizers"] as const;
const READS = ["song_equalizers", "album_equalizers"] as const;

function readChoices(db: LibraryDb) {
  const { albums, songs } = listEqualizers(db);
  return {
    albums: new Map(
      albums.map(({ albumId, ...setting }) => [albumId, setting] as const),
    ),
    songs: new Map(
      songs.map(({ songId, ...setting }) => [songId, setting] as const),
    ),
  } satisfies EqualizerChoices;
}

export function songChoice(choices: EqualizerChoices, songId: number) {
  return choices.songs.get(songId) ?? DEFAULT_SONG_EQUALIZER;
}

export function albumChoice(choices: EqualizerChoices, albumId: number) {
  return choices.albums.get(albumId) ?? DEFAULT_ALBUM_EQUALIZER;
}

/** The choices, for a screen; `select` narrows what it re-renders for. */
export function useEqualizerChoices<Selected>(
  select: (choices: EqualizerChoices) => Selected,
) {
  return useLibraryQuery({ key: KEY, read: readChoices, reads: READS, select });
}

/** The full query key, for seeding the cache in tests. */
export const EQUALIZER_CHOICES_QUERY = ["library", ...KEY];

let observer: QueryObserver<EqualizerChoices> | undefined;

function ensureObserver() {
  observer ??= new QueryObserver<EqualizerChoices>(queryClient, {
    ...libraryQueryOptions(KEY, readChoices, READS),
    initialData: () => readChoices(libraryDb()),
  });
  return observer;
}

/**
 * The choices outside React (the player), kept current by an observer of
 * the same library query, so writes and a restore refresh them. `onChange`
 * runs after each refresh.
 */
export function watchEqualizerChoices(onChange: () => void) {
  return ensureObserver().subscribe(onChange);
}

export function currentEqualizerChoices() {
  return (
    queryClient.getQueryData<EqualizerChoices>(EQUALIZER_CHOICES_QUERY) ??
    ensureObserver().getCurrentResult().data ??
    readChoices(libraryDb())
  );
}

/**
 * Reads the choices again at once, after a write, so the player has them
 * before the preview it was playing is dropped.
 */
export function refreshEqualizerChoices() {
  queryClient.setQueryData(EQUALIZER_CHOICES_QUERY, readChoices(libraryDb()));
}

/**
 * An edit not yet saved: what the slider being dragged sounds like. The
 * player plays it in place of the saved choice until it's saved or dropped.
 */
export type EqualizerPreview =
  | { kind: "global"; curve: EqualizerCurve }
  | { kind: "album"; albumId: number; setting: AlbumEqualizer }
  | { kind: "song"; songId: number; setting: SongEqualizer };

/** What a song plays with, given the choices, the global curve, and any preview. */
export function resolveForSong(
  song: Pick<SongListItem, "id" | "albums">,
  {
    choices,
    global,
    preview,
  }: {
    choices: EqualizerChoices;
    global: EqualizerCurve;
    preview: EqualizerPreview | null;
  },
) {
  return resolveSong({
    album: previewedAlbum(song.albums[0]?.id, choices, preview),
    global: preview?.kind === "global" ? preview.curve : global,
    song:
      preview?.kind === "song" && preview.songId === song.id
        ? preview.setting
        : songChoice(choices, song.id),
  });
}

/** A song's album's choice, or the one previewed for it; null with no album. */
function previewedAlbum(
  albumId: number | undefined,
  choices: EqualizerChoices,
  preview: EqualizerPreview | null,
) {
  if (albumId === undefined) return null;
  return preview?.kind === "album" && preview.albumId === albumId
    ? preview.setting
    : albumChoice(choices, albumId);
}

/** What an album's songs that follow it play with. */
export function resolveForAlbum(
  albumId: number,
  choices: EqualizerChoices,
  global: EqualizerCurve,
) {
  return resolveAlbum({ album: albumChoice(choices, albumId), global });
}

let preview: EqualizerPreview | undefined;
const previewListeners = new Set<() => void>();

export function getEqualizerPreview() {
  return preview ?? null;
}

/** Plays `next` until it's saved or dropped (null). */
export function setEqualizerPreview(next: EqualizerPreview | null) {
  preview = next ?? undefined;
  for (const listener of previewListeners) listener();
}

export function subscribeEqualizerPreview(listener: () => void) {
  previewListeners.add(listener);
  return () => {
    previewListeners.delete(listener);
  };
}
