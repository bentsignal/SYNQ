import type { ComponentProps } from "react";
import type { TextProps as NativeTextProps } from "react-native";
import { Text as NativeText, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";

import type { TextStyleName } from "~/lib/dynamic-type";
import { barMaxMultiplier, typeScale } from "~/lib/dynamic-type";

/** The `text-*` classes (global.css), and the iOS text style each one is. */
const STYLE_CLASSES = new Map<string, TextStyleName>([
  ["text-body", "body"],
  ["text-callout", "callout"],
  ["text-caption", "caption1"],
  ["text-caption-2", "caption2"],
  ["text-footnote", "footnote"],
  ["text-headline", "headline"],
  ["text-large-title", "largeTitle"],
  ["text-subhead", "subheadline"],
  ["text-tab-title", "title1"],
  ["text-title", "title1"],
  ["text-title-2", "title2"],
  ["text-title-3", "title3"],
]);

/** The text style a class list sets, `body` when it sets none. */
function textStyleOf(className: string | undefined) {
  for (const name of className?.split(/\s+/) ?? []) {
    const style = STYLE_CLASSES.get(name);
    if (style !== undefined) return style;
  }
  return "body" satisfies TextStyleName;
}

export interface TextProps extends NativeTextProps {
  /**
   * Text in a bar of fixed height (the mini player, a toolbar): it grows to
   * the largest standard size, never the accessibility sizes, as iOS's own
   * bars do. Pair it with the Large Content Viewer
   * (`accessibilityShowsLargeContentViewer` on the bar).
   */
  bar?: boolean;
}

/** What makes text scale as its iOS text style does. */
function scaling(className: string | undefined, bar: boolean) {
  const style = textStyleOf(className);
  return {
    dynamicTypeRamp: style,
    maxFontSizeMultiplier: bar ? barMaxMultiplier(style) : undefined,
  };
}

/**
 * The app's text: React Native's, scaled as the iOS text style its `text-*`
 * class names (`text-body` is Body), not by one factor for every size. At
 * AX5, Body is 53 pt and Large Title 60 pt, as in Apple's apps, where a
 * single factor would make the title 121 pt. Rows that hold text take their
 * height from `useTypeScale`, which knows the same sizes.
 */
export function Text({ bar = false, ...props }: TextProps) {
  return <NativeText {...scaling(props.className, bar)} {...props} />;
}

const AnimatedNativeText = Animated.createAnimatedComponent(NativeText);

/** `Text` for Reanimated styles. */
export function AnimatedText({
  bar = false,
  ...props
}: Omit<TextProps, "style"> & {
  style?: ComponentProps<typeof AnimatedNativeText>["style"];
}) {
  return <AnimatedNativeText {...scaling(props.className, bar)} {...props} />;
}

/**
 * The text sizes at the person's text size, for layouts that depend on them:
 * row heights, lines, and reflowing at the accessibility sizes. Updates when
 * the text size changes.
 */
export function useTypeScale(options?: { bar?: boolean }) {
  const { fontScale } = useWindowDimensions();
  return typeScale(fontScale, options);
}
