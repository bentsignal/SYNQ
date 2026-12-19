import type {
  AlbumListItem,
  ArtistListItem,
  LibraryDb,
  LibrarySearchResults,
  PlaylistListItem,
  SongListItem,
} from "@synq/db";
import { songIdsForAppleMusic } from "@synq/db";

import type {
  AppleMusicAlbum,
  AppleMusicArtist,
  AppleMusicSearchResults,
  AppleMusicSong,
} from "~/features/apple-music/native";
import { COLLECTION_ROW_HEIGHT } from "../collection-row";
import { SONG_ROW_HEIGHT } from "../song-row";

export const TITLE_HEIGHT = 48;

/** How long Search waits for Apple Music before showing the library alone. */
const CATALOG_WAIT_MS = 4000;

export type SearchItem =
  | { type: "title"; key: string; title: string }
  | {
      type: "song";
      key: string;
      song: SongListItem;
      index: number;
      songIds: readonly number[];
    }
  | {
      type: "catalog-song";
      key: string;
      song: AppleMusicSong;
      index: number;
      songs: readonly AppleMusicSong[];
    }
  | { type: "album"; key: string; album: AlbumListItem }
  | { type: "catalog-album"; key: string; album: AppleMusicAlbum }
  | { type: "artist"; key: string; artist: ArtistListItem }
  | { type: "catalog-artist"; key: string; artist: AppleMusicArtist }
  | { type: "playlist"; key: string; playlist: PlaylistListItem };

export interface SearchResults {
  library: LibrarySearchResults;
  catalog: AppleMusicSearchResults;
}

const NO_CATALOG = { albums: [], artists: [], songs: [] };

function catalogOrNothing(catalog: Promise<AppleMusicSearchResults> | null) {
  if (catalog === null) return Promise.resolve(NO_CATALOG);
  const timeout = new Promise<AppleMusicSearchResults>((resolve) => {
    setTimeout(() => resolve(NO_CATALOG), CATALOG_WAIT_MS);
  });
  const answered = catalog.catch((error: unknown) => {
    console.warn("Apple Music search failed", error);
    return NO_CATALOG;
  });
  return Promise.race([answered, timeout]);
}

function nameKey(...parts: (string | undefined)[]) {
  return parts.map((part) => (part ?? "").toLowerCase()).join("\u0000");
}

/**
 * One answer from every source: the library's results, then Apple Music's
 * that aren't already in the library (docs/rewrite.md → Sources).
 */
export async function withCatalog(
  db: LibraryDb,
  library: LibrarySearchResults,
  catalog: Promise<AppleMusicSearchResults> | null,
) {
  const found = await catalogOrNothing(catalog);
  const saved = songIdsForAppleMusic(
    db,
    found.songs.map((song) => song.id),
  );
  const albums = new Set(
    library.albums.map((album) => nameKey(album.name, album.artists[0]?.name)),
  );
  const artists = new Set(
    library.artists.map((artist) => nameKey(artist.name)),
  );
  return {
    catalog: {
      albums: found.albums.filter(
        (album) => !albums.has(nameKey(album.title, album.artist)),
      ),
      artists: found.artists.filter(
        (artist) => !artists.has(nameKey(artist.name)),
      ),
      songs: found.songs.filter((song) => !saved.has(song.id)),
    },
    library,
  } satisfies SearchResults;
}

function songItems({ library, catalog }: SearchResults) {
  const songIds = library.songs.map((song) => song.id);
  return [
    ...library.songs.map(
      (song, index) =>
        ({
          index,
          key: `s${song.id}`,
          song,
          songIds,
          type: "song",
        }) satisfies SearchItem,
    ),
    ...catalog.songs.map(
      (song, index) =>
        ({
          index,
          key: `cs${song.id}`,
          song,
          songs: catalog.songs,
          type: "catalog-song",
        }) satisfies SearchItem,
    ),
  ];
}

function collectionItems({ library, catalog }: SearchResults) {
  return {
    albums: [
      ...library.albums.map(
        (album) =>
          ({ album, key: `al${album.id}`, type: "album" }) satisfies SearchItem,
      ),
      ...catalog.albums.map(
        (album) =>
          ({
            album,
            key: `cal${album.id}`,
            type: "catalog-album",
          }) satisfies SearchItem,
      ),
    ],
    artists: [
      ...library.artists.map(
        (artist) =>
          ({
            artist,
            key: `ar${artist.id}`,
            type: "artist",
          }) satisfies SearchItem,
      ),
      ...catalog.artists.map(
        (artist) =>
          ({
            artist,
            key: `car${artist.id}`,
            type: "catalog-artist",
          }) satisfies SearchItem,
      ),
    ],
    playlists: library.playlists.map(
      (playlist) =>
        ({
          key: `p${playlist.id}`,
          playlist,
          type: "playlist",
        }) satisfies SearchItem,
    ),
  };
}

/**
 * Results as one list: each kind under its title, every source's together
 * (docs/ui.md → Search).
 */
export function resultItems(results: SearchResults) {
  const { albums, artists, playlists } = collectionItems(results);
  const sections = [
    { items: songItems(results), title: "Songs" },
    { items: albums, title: "Albums" },
    { items: artists, title: "Artists" },
    { items: playlists, title: "Playlists" },
  ];
  return sections.flatMap(({ items, title }) =>
    items.length === 0
      ? []
      : [
          { key: `t-${title}`, title, type: "title" } satisfies SearchItem,
          ...items,
        ],
  );
}

export function itemSize(item: SearchItem) {
  if (item.type === "title") return TITLE_HEIGHT;
  return item.type === "song" || item.type === "catalog-song"
    ? SONG_ROW_HEIGHT
    : COLLECTION_ROW_HEIGHT;
}
