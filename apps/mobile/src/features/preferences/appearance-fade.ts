import { screenCrossfade } from "~/features/media/native";

const FADE_SECONDS = 0.4;
/** Frames for React to draw the new scheme under the picture. */
const DRAW_FRAMES = 2;

function afterFrames(frames: number, then: () => void) {
  requestAnimationFrame(() => {
    if (frames <= 1) then();
    else afterFrames(frames - 1, then);
  });
}

/**
 * Makes a light or dark switch under a picture of the screen, then fades
 * the picture out, so the two dissolve into each other
 * (`modules/synq-media/ios/ScreenCrossfade.swift`). Older binaries switch at
 * once.
 */
export function crossfadeAppearance(change: () => void) {
  const crossfade = screenCrossfade();
  if (crossfade === null) {
    change();
    return;
  }
  function release() {
    change();
    afterFrames(DRAW_FRAMES, () => {
      crossfade?.release(FADE_SECONDS).catch(() => undefined);
    });
  }
  crossfade.hold().then(release, release);
}
