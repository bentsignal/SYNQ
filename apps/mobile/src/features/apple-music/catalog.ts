import { router } from "expo-router";
// eslint-disable-next-line no-restricted-imports -- Apple Music's catalog is a web read, not SQLite: a page shows at once and its rows fade in when they're ready.
import { useQuery } from "@tanstack/react-query";

import type { AppleMusicSong } from "./native";
import { playSongs } from "~/features/player/actions";
import { playerIdsFor } from "./catalog-songs";
import { appleMusic } from "./native";

/** Catalog pages change rarely; one read a session is plenty. */
const STALE_MS = 30 * 60_000;

function useCatalogQuery<Data>(
  key: readonly unknown[],
  read: () => Promise<Data>,
) {
  return useQuery({
    gcTime: STALE_MS,
    queryFn: read,
    queryKey: ["apple-music", ...key],
    select: (data: Data) => data,
    staleTime: STALE_MS,
  });
}

/** A catalog album and its songs. */
export function useCatalogAlbum(id: string) {
  return useCatalogQuery(["album", id], () => appleMusic().album(id));
}

/** A catalog artist, their top songs, and their albums. */
export function useCatalogArtist(id: string) {
  return useCatalogQuery(["artist", id], () => appleMusic().artist(id));
}

/**
 * Plays catalog songs: those in the library as themselves, the rest as
 * catalog songs (`catalog-songs.ts`).
 */
export function playCatalogSongs(
  songs: readonly AppleMusicSong[],
  options: { startIndex?: number; shuffle?: boolean },
) {
  playSongs(playerIdsFor(songs), { ...options, source: { kind: "search" } });
}

/** Opens a catalog album or artist page (Search's stack). */
export function openCatalog(target: {
  screen: "album" | "artist";
  id: string;
}) {
  router.push({
    params: { id: target.id },
    pathname:
      target.screen === "album"
        ? "/search/apple-music/album/[id]"
        : "/search/apple-music/artist/[id]",
  });
}
