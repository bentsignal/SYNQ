import type { Href } from "expo-router";
import type { SFSymbol } from "expo-symbols";
import { router } from "expo-router";

/** An Apple Music screen in the Library tab. */
export type AppleMusicScreen =
  | { screen: "home" | "songs" | "albums" | "artists" | "playlists" }
  | { screen: "album" | "artist" | "playlist"; id: string };

/** Pushes an Apple Music screen (`src/app/(tabs)/(library)/apple-music`). */
export function openAppleMusic(target: AppleMusicScreen) {
  const path =
    "id" in target
      ? `/apple-music/${target.screen}/${encodeURIComponent(target.id)}`
      : target.screen === "home"
        ? "/apple-music"
        : `/apple-music/${target.screen}`;
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- Built from the route files above; typed routes can't follow a computed path.
  router.push(path as Href);
}

/** The Apple Music page's rows, in the Library tab's order. */
export const APPLE_MUSIC_ROWS = [
  { icon: "music.note.list", label: "Playlists", screen: "playlists" },
  { icon: "music.microphone", label: "Artists", screen: "artists" },
  { icon: "square.stack", label: "Albums", screen: "albums" },
  { icon: "music.note", label: "Songs", screen: "songs" },
] as const satisfies readonly {
  icon: SFSymbol;
  label: string;
  screen: AppleMusicScreen["screen"];
}[];
