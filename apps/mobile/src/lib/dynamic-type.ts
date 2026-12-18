/**
 * Dynamic Type for layout (docs/ui.md → Text size). Text in the app scales as
 * iOS's text styles do (`~/components/text`, `dynamicTypeRamp`), and lists lay
 * rows out by height before measuring them, so a row's height comes from here:
 * the size each text style has at the person's text size, the same table
 * `UIFontMetrics` scales by.
 */

/**
 * React Native's font scale for each content size category, extra small
 * through AX5 (`RCTAccessibilityManager.mm`): it reports the category this way.
 */
const FONT_SCALES = [
  0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143,
  3.571,
];
/** The default size, Large. */
const DEFAULT_CATEGORY = 3;
/** The first of the five accessibility sizes (AX1). */
const FIRST_ACCESSIBILITY_CATEGORY = 7;
/** The largest standard size (xxxLarge): what text in a bar grows to. */
const LARGEST_STANDARD_CATEGORY = 6;

/**
 * Each iOS text style's point size in each category, extra small through AX5
 * (Apple's Human Interface Guidelines → Typography → Dynamic Type sizes), by
 * the names React Native's `dynamicTypeRamp` uses.
 */
const POINT_SIZES = {
  largeTitle: [31, 32, 33, 34, 36, 38, 40, 44, 48, 52, 56, 60],
  title1: [25, 26, 27, 28, 30, 32, 34, 38, 43, 48, 53, 58],
  title2: [19, 20, 21, 22, 24, 26, 28, 34, 39, 44, 50, 56],
  title3: [17, 18, 19, 20, 22, 24, 26, 31, 37, 43, 49, 55],
  headline: [14, 15, 16, 17, 19, 21, 23, 28, 33, 40, 47, 53],
  body: [14, 15, 16, 17, 19, 21, 23, 28, 33, 40, 47, 53],
  callout: [13, 14, 15, 16, 18, 20, 22, 26, 32, 38, 44, 51],
  subheadline: [12, 13, 14, 15, 17, 19, 21, 25, 30, 36, 42, 49],
  footnote: [12, 12, 12, 13, 15, 17, 19, 23, 27, 33, 38, 44],
  caption1: [11, 11, 11, 12, 14, 16, 18, 22, 26, 32, 37, 43],
  caption2: [11, 11, 11, 11, 13, 15, 17, 20, 24, 29, 34, 40],
} satisfies Record<string, readonly number[]>;

/** iOS's text styles. */
export type TextStyleName = keyof typeof POINT_SIZES;

/**
 * A line of San Francisco is this many times its point size tall
 * (`UIFont.lineHeight`: 20.3 pt at 17 pt), rounded up so text never clips.
 */
const LINE_HEIGHT = 1.2;

/** The content size category React Native's `fontScale` stands for. */
export function categoryOf(fontScale: number) {
  let nearest = DEFAULT_CATEGORY;
  FONT_SCALES.forEach((scale, index) => {
    const best = FONT_SCALES[nearest] ?? 1;
    if (Math.abs(scale - fontScale) < Math.abs(best - fontScale)) {
      nearest = index;
    }
  });
  return nearest;
}

/** A style's point size in a category. */
function pointSize(style: TextStyleName, category: number) {
  const sizes = POINT_SIZES[style];
  return sizes[category] ?? sizes[DEFAULT_CATEGORY] ?? 17;
}

/** Sizes at a content size category: `bar` stops at the largest standard size, as iOS's bars do. */
export function typeScale(
  fontScale: number,
  { bar = false }: { bar?: boolean } = {},
) {
  const found = categoryOf(fontScale);
  const category = bar ? Math.min(found, LARGEST_STANDARD_CATEGORY) : found;
  const accessibility = category >= FIRST_ACCESSIBILITY_CATEGORY;
  return {
    /** One of the five accessibility sizes, where layouts reflow (more lines, one column). */
    accessibility,
    /** The height of `lines` lines of a style, in points. */
    lineHeight: (style: TextStyleName, lines = 1) =>
      lines * Math.ceil(pointSize(style, category) * LINE_HEIGHT),
    /** How many lines a text gets: `regular`, or `large` at the accessibility sizes. */
    lines: (regular: number, large: number) =>
      accessibility ? large : regular,
    /** A style's point size. */
    size: (style: TextStyleName) => pointSize(style, category),
  };
}

export type TypeScale = ReturnType<typeof typeScale>;

/**
 * How much a style grows at `fontScale`, over the default size: for spacing
 * and symbols that grow with their text.
 */
export function styleMultiplier(
  style: TextStyleName,
  fontScale: number,
  options?: { bar?: boolean },
) {
  return (
    typeScale(fontScale, options).size(style) /
    pointSize(style, DEFAULT_CATEGORY)
  );
}

/**
 * The most a style grows in a bar, for `maxFontSizeMultiplier`: to its size
 * at the largest standard size (xxxLarge), never the accessibility sizes,
 * which a bar of fixed height can't hold. iOS's own bars stop there too, and
 * show the Large Content Viewer instead.
 */
export function barMaxMultiplier(style: TextStyleName) {
  return (
    pointSize(style, LARGEST_STANDARD_CATEGORY) /
    pointSize(style, DEFAULT_CATEGORY)
  );
}

/** Space above and below a row's text, at the least. */
export const ROW_TEXT_PADDING = 10;

/**
 * A list row's height: `minimum` (its height at the default size, set by its
 * artwork), or more when its lines of text, with `ROW_TEXT_PADDING` above and
 * below, need it. Every row of a list is the same height, so lists can lay
 * them out without measuring.
 */
export function rowHeight(
  scale: TypeScale,
  minimum: number,
  lines: readonly (readonly [style: TextStyleName, count: number])[],
) {
  const text = lines.reduce(
    (sum, [style, count]) => sum + scale.lineHeight(style, count),
    0,
  );
  return Math.max(minimum, text + 2 * ROW_TEXT_PADDING);
}

/** Whether `value` names one of the iOS text styles. */
export function isTextStyle(value: unknown): value is TextStyleName {
  return typeof value === "string" && Object.hasOwn(POINT_SIZES, value);
}
