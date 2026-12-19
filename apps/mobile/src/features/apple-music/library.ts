// eslint-disable-next-line no-restricted-imports -- The Apple Music library is an async native read of the Music library, not SQLite: a screen shows at once and its rows fade in when they're ready.
import { useQuery } from "@tanstack/react-query";

import type { FileArtwork } from "~/components/artwork-source";
import { queryClient } from "~/lib/query-client";
import { appleMusicNative } from "./native";

/** Every Apple Music query's key starts with this. */
const APPLE_MUSIC = "apple-music";

/**
 * The Music library changes outside SYNQ (a song added in the Music app), so
 * its reads go stale after a while and refresh when a screen next shows them.
 */
const STALE_MS = 60_000;

function library() {
  if (appleMusicNative === null) {
    throw new Error("This build of SYNQ can't open Apple Music.");
  }
  return appleMusicNative;
}

/**
 * One Apple Music read: undefined until it's ready. `select` narrows what the
 * component subscribes to.
 */
function useAppleMusicQuery<Data, Selected>(
  key: readonly unknown[],
  read: () => Promise<Data>,
  select: (data: Data) => Selected,
) {
  return useQuery({
    gcTime: 10 * 60_000,
    queryFn: read,
    queryKey: [APPLE_MUSIC, ...key],
    refetchOnMount: true,
    select,
    staleTime: STALE_MS,
  });
}

function all<T>(items: T) {
  return items;
}

const byTitle = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

export function useAppleMusicSongs() {
  return useAppleMusicQuery(
    ["songs"],
    async () =>
      (await library().songs()).sort((a, b) =>
        byTitle.compare(a.title, b.title),
      ),
    all,
  );
}

export function useAppleMusicAlbums() {
  return useAppleMusicQuery(
    ["albums"],
    async () =>
      (await library().albums()).sort((a, b) =>
        byTitle.compare(a.title, b.title),
      ),
    all,
  );
}

export function useAppleMusicArtists() {
  return useAppleMusicQuery(
    ["artists"],
    async () =>
      (await library().artists()).sort((a, b) =>
        byTitle.compare(a.name, b.name),
      ),
    all,
  );
}

export function useAppleMusicPlaylists() {
  return useAppleMusicQuery(
    ["playlists"],
    async () =>
      (await library().playlists()).sort((a, b) =>
        byTitle.compare(a.name, b.name),
      ),
    all,
  );
}

export function useAppleMusicAlbum(id: string) {
  return useAppleMusicQuery(
    ["album", id],
    async () => {
      const [albums, songs] = await Promise.all([
        library().albums(),
        library().albumSongs(id),
      ]);
      return { album: albums.find((album) => album.id === id) ?? null, songs };
    },
    all,
  );
}

export function useAppleMusicArtist(id: string) {
  return useAppleMusicQuery(
    ["artist", id],
    async () => {
      const [albums, songs] = await Promise.all([
        library().artistAlbums(id),
        library().artistSongs(id),
      ]);
      return {
        albums: albums.sort((a, b) => (b.year ?? 0) - (a.year ?? 0)),
        songs: songs.sort((a, b) => byTitle.compare(a.title, b.title)),
      };
    },
    all,
  );
}

export function useAppleMusicPlaylist(id: string) {
  return useAppleMusicQuery(
    ["playlist", id],
    () => library().playlistSongs(id),
    all,
  );
}

/** Whether SYNQ may read the Music library; asking updates it. */
export function useAuthorization() {
  return useAppleMusicQuery(
    ["authorization"],
    () => Promise.resolve(library().authorizationStatus()),
    all,
  );
}

/** Asks for the library (once: after that, it's Settings). */
export async function requestAuthorization() {
  const status = await library().requestAuthorization();
  queryClient.setQueryData([APPLE_MUSIC, "authorization"], status);
  if (status === "authorized") {
    void queryClient.invalidateQueries({ queryKey: [APPLE_MUSIC] });
  }
  return status;
}

/** Covers at 3x the points they're drawn at, in a few sizes so they're shared. */
function artworkPixels(points: number) {
  return points <= 64 ? 192 : points <= 160 ? 480 : 1024;
}

/**
 * A song's cover as a file (written to Caches by native), for `Artwork`:
 * null while it's read, or when there's none.
 */
export function useAppleMusicArtwork(artworkId: string | null, points: number) {
  const pixels = artworkPixels(points);
  const uri = useQuery({
    enabled: artworkId !== null && appleMusicNative !== null,
    gcTime: 10 * 60_000,
    queryFn: () =>
      artworkId === null ? null : library().artwork(artworkId, pixels),
    queryKey: [APPLE_MUSIC, "artwork", artworkId, pixels],
    select: all,
  }).data;
  return artworkId === null || uri === undefined || uri === null
    ? null
    : ({
        id: `${artworkId}-${pixels}`,
        kind: "file",
        uri,
      } satisfies FileArtwork);
}
