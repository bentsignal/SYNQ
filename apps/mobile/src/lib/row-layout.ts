// The heights of the rows lists repeat: a title over a line of detail. Every
// row in a list is the same height, worked out from the text size, so the list
// lays rows out without measuring them (docs/ui.md → Text size).
import type { TypeScale } from "./dynamic-type";
import { rowHeight } from "./dynamic-type";

/** A song row's height at the default text size. */
export const SONG_ROW_MIN_HEIGHT = 64;
/** A collection row's height at the default text size. */
export const COLLECTION_ROW_MIN_HEIGHT = 72;
/** A queue row's height at the default text size, and its least at any. */
export const QUEUE_ROW_MIN_HEIGHT = 60;

/**
 * A row's title lines and its height, at least `minimum`. At the
 * accessibility sizes the title gets a second line.
 */
function titleRowLayout(scale: TypeScale, minimum: number) {
  const titleLines = scale.lines(1, 2);
  return {
    height: rowHeight(scale, minimum, [
      ["body", titleLines],
      ["subheadline", 1],
    ]),
    titleLines,
  };
}

export function songRowLayout(scale: TypeScale) {
  return titleRowLayout(scale, SONG_ROW_MIN_HEIGHT);
}

export function collectionRowLayout(scale: TypeScale) {
  return titleRowLayout(scale, COLLECTION_ROW_MIN_HEIGHT);
}

/** The queue places its rows by this height, on the UI thread. */
export function queueRowLayout(scale: TypeScale) {
  return titleRowLayout(scale, QUEUE_ROW_MIN_HEIGHT);
}
