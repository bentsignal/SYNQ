import { useAppleMusicPlayback } from "~/features/apple-music/playback";
import { usePlayer } from "./hooks";
import { isPlaying } from "./store";

/**
 * What the player's controls show, from whichever player is in charge: the
 * library's, or Apple Music's while it is (`features/apple-music/playback.ts`).
 */

/** Whether Apple Music is the player in charge. */
export function useAppleMusicShowing() {
  return useAppleMusicPlayback((playback) => playback.active);
}

export function usePlayingNow() {
  const library = usePlayer((state) => isPlaying(state.status));
  const appleMusic = useAppleMusicPlayback((playback) =>
    playback.active ? isPlaying(playback.status) : null,
  );
  return appleMusic ?? library;
}

export function useShuffleNow() {
  const library = usePlayer((state) => state.shuffle);
  const appleMusic = useAppleMusicPlayback((playback) =>
    playback.active ? playback.shuffle : null,
  );
  return appleMusic ?? library;
}

export function useRepeatNow() {
  const library = usePlayer((state) => state.repeat);
  const appleMusic = useAppleMusicPlayback((playback) =>
    playback.active ? playback.repeat : null,
  );
  return appleMusic ?? library;
}
