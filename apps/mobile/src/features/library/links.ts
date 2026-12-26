import type { Href } from "expo-router";
import type { SFSymbol } from "expo-symbols";
import { router } from "expo-router";

import type { MenuAction } from "~/components/menu";
import { downloadFeature } from "~/features/download/feature";
import { importFromFiles } from "~/features/import/pick-files";
import { importFromFolder } from "~/features/import/pick-folder";
import { importFromVideo } from "~/features/import/pick-videos";
import { videoImportAvailable } from "~/features/media/native";

/** The tabs whose stacks show library screens. */
export type LibraryTab = "library" | "search";

/** A library screen, wherever it's opened from. */
export type LibraryScreen =
  | { screen: "songs" | "albums" | "artists" | "playlists" }
  | { screen: "playlist" | "album" | "artist"; id: number };

/**
 * The tab in front. Library screens open inside it, so an album opened
 * from Search stays in Search's stack and Back returns to the results.
 * The tabs layout updates it as tabs gain focus.
 */
let currentTab: LibraryTab | undefined;

export function setLibraryTab(tab: LibraryTab) {
  currentTab = tab;
}

/**
 * Where `target` lives in `tab`: the Library tab's routes are at the root
 * (`/album/3`), the Search tab's under `/search` (the same screens,
 * re-exported from `src/app/(tabs)/search`).
 */
export function libraryHref(
  target: LibraryScreen,
  tab = currentTab ?? "library",
) {
  const base = tab === "search" ? "/search" : "";
  const path =
    "id" in target
      ? `${base}/${target.screen}/${target.id}`
      : `${base}/${target.screen}`;
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- Built from the route files above; typed routes can't follow a computed tab prefix.
  return path as Href;
}

/** Pushes a library screen onto the current tab's stack. */
export function openLibraryScreen(target: LibraryScreen) {
  router.push(libraryHref(target));
}

/**
 * From the full player: closes it and opens the library screen in the tab
 * underneath, as Apple Music does. A push would put a second copy of the tabs
 * over the player.
 */
export function openFromPlayer(target: LibraryScreen) {
  router.dismissTo(libraryHref(target));
}

/**
 * Opens an import flow (docs/ui.md → Import): the Files picker, for files or
 * a folder, the photo picker for videos, or Wi-Fi Transfer.
 */
export function openImport(kind: "files" | "folder" | "video" | "wifi") {
  if (kind === "files") importFromFiles();
  else if (kind === "folder") importFromFolder();
  else if (kind === "video") importFromVideo();
  else router.push("/import/wifi");
}

/** Whether this build can import a video's sound from Photos. */
export const VIDEO_IMPORT = videoImportAvailable();

/** Download (docs/download-servers.md). */
export const DOWNLOAD_ACTION =
  downloadFeature === null
    ? null
    : { label: "Download", onPress: () => router.push("/import/download") };

/**
 * The ways to add music, in the Library's `plus` menu and the empty
 * library's Add Music button: Import Files, Import Folder, Import from
 * Video, Wi-Fi Transfer, Download.
 */
export const IMPORT_ACTIONS = [
  {
    icon: "folder",
    key: "files",
    label: "Import Files",
    onPress: () => openImport("files"),
  },
  {
    icon: "folder.badge.plus",
    key: "folder",
    label: "Import Folder",
    onPress: () => openImport("folder"),
  },
  ...(VIDEO_IMPORT
    ? [
        {
          icon: "video",
          key: "video",
          label: "Import from Video",
          onPress: () => openImport("video"),
        } satisfies MenuAction,
      ]
    : []),
  {
    icon: "wifi",
    key: "wifi",
    label: "Wi-Fi Transfer",
    onPress: () => openImport("wifi"),
  },
  ...(DOWNLOAD_ACTION === null
    ? []
    : [
        {
          icon: "arrow.down.circle",
          key: "download",
          label: DOWNLOAD_ACTION.label,
          onPress: DOWNLOAD_ACTION.onPress,
        } satisfies MenuAction,
      ]),
] satisfies readonly MenuAction[];

/** Opens the New Playlist sheet. */
export function openNewPlaylist() {
  router.push("/new-playlist");
}

/** The Library tab's rows, in docs/ui.md's order. */
export const LIBRARY_ROWS = [
  { icon: "music.note.list", label: "Playlists", screen: "playlists" },
  { icon: "music.microphone", label: "Artists", screen: "artists" },
  { icon: "square.stack", label: "Albums", screen: "albums" },
  { icon: "music.note", label: "Songs", screen: "songs" },
] as const satisfies readonly {
  icon: SFSymbol;
  label: string;
  screen: LibraryScreen["screen"];
}[];
