import type { TypeScale } from "~/lib/dynamic-type";

export const CARD_GAP = 16;
export const CARD_PADDING = 16;
/** The space between a card's artwork and its text, and under the text. */
const CARD_TEXT_SPACE = 6;

/** A card's height: its artwork and two lines of footnote text under it. */
export function cardHeight(size: number, scale: TypeScale) {
  return size + 2 * CARD_TEXT_SPACE + scale.lineHeight("footnote", 2);
}
