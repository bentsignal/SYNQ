import { NativeModule, requireOptionalNativeModule } from "expo";

/** Whether SYNQ may read the Music library (Settings → SYNQ → Media & Apple Music). */
export type AuthorizationStatus =
  | "notDetermined"
  | "denied"
  | "restricted"
  | "authorized";

/** A song in the Apple Music library. Ids are the library's, as strings. */
export interface AppleMusicSong {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId: string | null;
  artistId: string | null;
  durationMs: number;
  trackNumber: number;
  discNumber: number;
  /** In iCloud Music Library and not downloaded: it streams. */
  isCloud: boolean;
  /** The song whose cover stands for this one, or null with none. */
  artworkId: string | null;
}

export interface AppleMusicAlbum {
  id: string;
  title: string;
  artist: string;
  artistId: string | null;
  year: number | null;
  songCount: number;
  artworkId: string | null;
}

export interface AppleMusicArtist {
  id: string;
  name: string;
  songCount: number;
  artworkId: string | null;
}

export interface AppleMusicPlaylist {
  id: string;
  name: string;
  songCount: number;
  artworkId: string | null;
}

export type AppleMusicStatus =
  | "idle"
  | "loading"
  | "playing"
  | "paused"
  | "ended"
  | "error";

/** The queue player's state, sent on every change. */
export interface AppleMusicNativeState {
  status: AppleMusicStatus;
  songId: string | null;
  positionMs: number;
  durationMs: number;
}

/**
 * Named apart from `@synq/audio`'s events: native events with the same name
 * reach each other's listeners.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- expo's `NativeModule<EventsMap>` needs an index signature, which interfaces lack
type AppleMusicEvents = {
  appleMusicState: (state: AppleMusicNativeState) => void;
  appleMusicProgress: (progress: {
    positionMs: number;
    durationMs: number;
  }) => void;
  appleMusicError: (error: { message: string }) => void;
};

/** `modules/synq-apple-music` (Swift). */
declare class SynqAppleMusicModule extends NativeModule<AppleMusicEvents> {
  /** The simulator's made-up library and player. */
  readonly simulated: boolean;
  authorizationStatus(): AuthorizationStatus;
  requestAuthorization(): Promise<AuthorizationStatus>;
  songs(): Promise<AppleMusicSong[]>;
  albums(): Promise<AppleMusicAlbum[]>;
  artists(): Promise<AppleMusicArtist[]>;
  playlists(): Promise<AppleMusicPlaylist[]>;
  albumSongs(id: string): Promise<AppleMusicSong[]>;
  artistSongs(id: string): Promise<AppleMusicSong[]>;
  artistAlbums(id: string): Promise<AppleMusicAlbum[]>;
  playlistSongs(id: string): Promise<AppleMusicSong[]>;
  /** A JPEG of the song's cover at `pixels` square, or null with none. */
  artwork(songId: string, pixels: number): Promise<string | null>;
  play(ids: readonly string[], start: number): Promise<void>;
  /** The whole new order around the song playing, which carries on. */
  reorder(ids: readonly string[], index: number): Promise<void>;
  /** Inserts `ids` after the entry at `after` of `queue` (the order before). */
  insert(
    ids: readonly string[],
    after: number,
    queue: readonly string[],
  ): Promise<void>;
  resume(): Promise<void>;
  pause(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  skipTo(id: string): Promise<void>;
  seekTo(positionMs: number): Promise<void>;
  setRepeatMode(mode: "off" | "all" | "one"): Promise<void>;
  getState(): Promise<AppleMusicNativeState>;
}

/** The module, or null in a binary built before it. */
export const appleMusicNative =
  requireOptionalNativeModule<SynqAppleMusicModule>("SynqAppleMusic");

/** Whether this build can play the Apple Music library. */
export function appleMusicAvailable() {
  return appleMusicNative !== null;
}
