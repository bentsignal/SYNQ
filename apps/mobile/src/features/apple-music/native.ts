import { NativeModule, requireOptionalNativeModule } from "expo";

/** Whether SYNQ may use Apple Music (Settings → SYNQ → Media & Apple Music). */
export type AuthorizationStatus =
  | "notDetermined"
  | "denied"
  | "restricted"
  | "authorized";

/**
 * A song from the Apple Music library or catalog. `id` is what SYNQ stores
 * as `songs.apple_music_id`: the catalog id, or `library:` and the library
 * id for a song that isn't in the catalog.
 */
export interface AppleMusicSong {
  id: string;
  title: string;
  artist: string;
  album: string | null;
  albumArtist: string | null;
  compilation: boolean;
  /** The catalog album, when known. */
  albumId: string | null;
  trackNumber: number | null;
  discNumber: number | null;
  durationMs: number;
  year: number | null;
  /** When it was added to the Apple Music library (ms), for library songs. */
  addedAt: number | null;
  /** A downloadable cover, or null. */
  artworkUrl: string | null;
}

export interface AppleMusicAlbum {
  id: string;
  title: string;
  artist: string;
  year: number | null;
  trackCount: number;
  artworkUrl: string | null;
}

export interface AppleMusicArtist {
  id: string;
  name: string;
  artworkUrl: string | null;
}

export interface AppleMusicPlaylist {
  id: string;
  name: string;
  songIds: string[];
}

export interface AppleMusicSearchResults {
  songs: AppleMusicSong[];
  albums: AppleMusicAlbum[];
  artists: AppleMusicArtist[];
}

export interface AppleMusicSubscription {
  canPlayCatalogContent: boolean;
  canBecomeSubscriber: boolean;
  hasCloudLibraryEnabled: boolean;
}

/** Each check is "ok" or what went wrong. */
export interface AppleMusicCheck {
  authorization: AuthorizationStatus;
  /** MusicKit's developer token: needs the MusicKit service on the App ID. */
  developerToken: string;
  catalog: string;
  canPlayCatalogContent?: boolean;
}

declare class SynqAppleMusicModule extends NativeModule {
  /** The simulator's made-up Apple Music. */
  readonly simulated: boolean;
  authorizationStatus(): AuthorizationStatus;
  requestAuthorization(): Promise<AuthorizationStatus>;
  subscription(): Promise<AppleMusicSubscription>;
  librarySongs(): Promise<AppleMusicSong[]>;
  libraryPlaylists(): Promise<AppleMusicPlaylist[]>;
  search(term: string, limit: number): Promise<AppleMusicSearchResults>;
  album(
    id: string,
  ): Promise<{ album: AppleMusicAlbum; songs: AppleMusicSong[] } | null>;
  artist(id: string): Promise<{
    artist: AppleMusicArtist;
    songs: AppleMusicSong[];
    albums: AppleMusicAlbum[];
  } | null>;
  addToLibrary(ids: string[]): Promise<void>;
  /** Missing in dev clients built before it. */
  check?(): Promise<AppleMusicCheck>;
  /** What SYNQ asked of MusicKit's player and what it reported, lately. */
  log?(): Promise<string>;
}

/**
 * Null in a binary built without the module (an older dev client, a store
 * build before it): Apple Music is then missing from Settings and search.
 */
export const appleMusicNative =
  requireOptionalNativeModule<SynqAppleMusicModule>("SynqAppleMusic");

export function appleMusic() {
  if (appleMusicNative === null) {
    throw new Error("Apple Music isn't in this build of SYNQ.");
  }
  return appleMusicNative;
}
