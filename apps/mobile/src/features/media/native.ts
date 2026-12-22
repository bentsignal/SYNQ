import { requireOptionalNativeModule } from "expo";

/** What `readAudioFile` found: raw tag text, cleaned by `cleanTags`. */
export interface NativeAudioInfo {
  durationMs: number;
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  year?: string | null;
  track?: string | null;
  /** The embedded artwork was written to the given artwork URI. */
  hasArtwork: boolean;
}

export interface TransferEvents {
  onTransferStart: (event: {
    id: string;
    name: string;
    size: number;
    /** Newer than the event: older binaries leave it out. */
    mimeType?: string;
  }) => void;
  onTransferProgress: (event: {
    id: string;
    received: number;
    size: number;
  }) => void;
  onTransferFile: (event: {
    id: string;
    uri: string;
    name: string;
    mimeType: string;
    size: number;
  }) => void;
  onTransferFailed: (event: { id: string }) => void;
  onTransferStopped: (event: { reason: string }) => void;
  /** How many pages hold the live link. Only with `setTransferState`. */
  onTransferClients: (event: { count: number }) => void;
}

/** `modules/synq-media` (Swift). */
interface SynqMediaModule {
  readAudioFile: (
    fileUri: string,
    artworkUri: string,
  ) => Promise<NativeAudioInfo>;
  /**
   * Renders an image as a library cover at `fileUri`: one JPEG, at most
   * 1500 px, with a 200 px preview in its header.
   */
  writeCover: (imageUri: string, fileUri: string) => Promise<void>;
  /**
   * Writes 2.5.2's cover pair, or what's left of it, as one cover at
   * `fileUri`, leaving the pair. False when neither file is there.
   */
  combineCover: (
    fullUri: string | null,
    smallUri: string | null,
    fileUri: string,
  ) => Promise<boolean>;
  /** A cover's average top and bottom colors (`#rrggbb`), or none. */
  artworkColors?: (imageUri: string) => Promise<string[]>;
  spliceFile: (
    sourceUri: string,
    destinationUri: string,
    skip: number,
    head: Uint8Array,
  ) => Promise<void>;
  tagMp4: (
    sourceUri: string,
    destinationUri: string,
    tags: {
      title: string | null;
      artist: string | null;
      album: string | null;
      year: number | null;
      track: number | null;
    },
    artworkUri: string | null,
  ) => Promise<void>;
  linkTree: (fromUri: string, toUri: string) => Promise<void>;
  startTransferServer: (
    port: number,
    page: string,
    uploadDirectoryUri: string,
    extensions: string[],
  ) => Promise<number>;
  stopTransferServer: () => void;
  /**
   * What the page is told, and whether uploads are allowed. Older binaries
   * lack these three; their server takes uploads whenever it runs.
   */
  setTransferState?: (stateJson: string, accepting: boolean) => void;
  /** Whether the server's listener still answers. */
  checkTransferServer?: () => Promise<boolean>;
  copyText?: (text: string) => void;
  /** The photo picker, then Move and Scale; null when nothing was chosen. */
  pickSquarePhoto?: () => Promise<{ uri: string; width: number } | null>;
  /**
   * The photo picker, videos only and several at once, copying them into
   * `directoryUri`. Empty when nothing was chosen. Older binaries lack this
   * and `extractAudio`.
   */
  pickVideos?: (
    directoryUri: string,
  ) => Promise<{ uri: string; name: string }[]>;
  /** Writes a video's sound to an M4A file. */
  extractAudio?: (videoUri: string, destinationUri: string) => Promise<void>;
  /** A still from the middle of a video, as a JPEG; false if it has none. */
  writeVideoFrame?: (videoUri: string, imageUri: string) => Promise<boolean>;
  /** A native alert whose button stays off until `phrase` is typed. */
  confirmTyped?: (
    title: string,
    message: string,
    phrase: string,
    confirmTitle: string,
  ) => Promise<boolean>;
  /**
   * Covers the screen with a picture of itself, then fades it out over
   * what's there now: the crossfade between light and dark. Older binaries
   * lack both.
   */
  holdScreen?: () => Promise<void>;
  releaseScreen?: (seconds: number) => Promise<void>;
  wifiAddress: () => string | null;
  addListener: <Name extends keyof TransferEvents>(
    name: Name,
    listener: TransferEvents[Name],
  ) => { remove: () => void };
}

// Optional, so a binary built before the module keeps running; the
// features that need it report themselves unavailable.
const native = requireOptionalNativeModule<SynqMediaModule>("SynqMedia");

/** The media module, or an error saying this build lacks it. */
export function synqMedia() {
  if (native === null) {
    throw new Error("This version of SYNQ can't read audio files.");
  }
  return native;
}

/** Whether this build can import a video's sound (`extractAudio`). */
export function videoImportAvailable() {
  return native?.extractAudio !== undefined && native.pickVideos !== undefined;
}

export function synqMediaAvailable() {
  return native !== null;
}

/** The screen crossfade, or null in a binary built before it. */
export function screenCrossfade() {
  const hold = native?.holdScreen;
  const release = native?.releaseScreen;
  return hold === undefined || release === undefined ? null : { hold, release };
}
