import { useState } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import {
  HStack,
  Image,
  Mask,
  Overlay,
  Rectangle,
  Text,
} from "@expo/ui/swift-ui";
import {
  Animation,
  animation,
  font,
  foregroundStyle,
  frame,
  imageScale,
  offset,
  onAppear,
  opacity,
  symbolEffect,
} from "@expo/ui/swift-ui/modifiers";

import { EmptyState } from "~/components/empty-state";
import {
  NativeHost,
  useNativeColor,
  useScheme,
} from "~/components/native-host";
import { ScreenScroll } from "~/components/screen-scroll";
import { useTypeScale } from "~/components/text";
import { revealWhenSettled } from "./launch-splash";

/**
 * How far the center of the bar's `plus` is from the screen's trailing edge
 * (a 44 pt button, 16 pt from the edge): the hint's arrow points up at it.
 */
const PLUS_CENTER_INSET = 38;
/** The sheen's width, as a share of the text size. */
const SHEEN_WIDTH = 3;
/** How far the sheen travels each side of center, as a share of the text size: past the end of "Get Started". */
const SHEEN_TRAVEL = 7;
/** Seconds one sweep takes, and the rest before the next. */
const SHEEN_SWEEP = 1.4;
const SHEEN_REST = 1.8;
/** How far the sheen lightens the text at its brightest: enough to catch the eye, never enough to lose a letter. */
const SHEEN_STRENGTH = 0.55;
/** Effectively forever: SwiftUI's repeat takes a count. */
const FOREVER = 100_000;

const LABEL_FONT = font({ textStyle: "subheadline", weight: "semibold" });

function Label({ color }: { color?: string }) {
  return (
    <Text
      modifiers={[
        LABEL_FONT,
        ...(color === undefined ? [] : [foregroundStyle(color)]),
      ]}
    >
      Get Started
    </Text>
  );
}

/**
 * "Get Started" in the accent, with a light sheen sweeping across it every
 * few seconds: the text, overlaid with a moving gradient from the accent to
 * white and back, masked to the text's own glyphs.
 */
function ShimmerLabel({ accent, still }: { accent: string; still: boolean }) {
  const size = useTypeScale().size("subheadline");
  // White in both appearances: the page's background in light, its text in
  // dark.
  const white = useNativeColor(
    useScheme() === "dark" ? "--color-foreground" : "--color-background",
  );
  // Flipped once the text is on screen, which starts the repeating sweep.
  const [sweeping, setSweeping] = useState(false);
  if (still || white === undefined) return <Label color={accent} />;
  const travel = size * SHEEN_TRAVEL;
  return (
    <Mask modifiers={[onAppear(() => setSweeping(true))]}>
      <Overlay>
        <Label color={accent} />
        <Overlay.Content>
          <Rectangle
            modifiers={[
              foregroundStyle({
                colors: [accent, white, accent],
                endPoint: { x: 1, y: 0.5 },
                startPoint: { x: 0, y: 0.5 },
                type: "linearGradient",
              }),
              frame({ width: size * SHEEN_WIDTH }),
              opacity(SHEEN_STRENGTH),
              offset({ x: sweeping ? travel : -travel }),
              animation(
                Animation.linear({ duration: SHEEN_SWEEP })
                  .delay(SHEEN_REST)
                  .repeat({ autoreverses: false, repeatCount: FOREVER }),
                sweeping,
              ),
            ]}
          />
        </Overlay.Content>
      </Overlay>
      <Mask.Content>
        <Label />
      </Mask.Content>
    </Mask>
  );
}

/**
 * Under the bar's `plus`, "Get Started" and an arrow up to it. The `plus` is
 * where music comes in for good, so the first import happens there, not from
 * a button that goes away. The text shimmers and the arrow nudges up now and
 * then, both still with Reduce Motion. VoiceOver skips it and reads the
 * `plus` itself, "Add Music".
 */
function PlusHint() {
  const accent = useNativeColor("--color-accent");
  const still = useReducedMotion();
  // The arrow, a large symbol at the text's size, is about a third wider than
  // the text is tall; its stem stays under the `plus`.
  const arrow = Math.round((useTypeScale().size("subheadline") * 4) / 3);
  if (accent === undefined) return null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row justify-end pt-1 pl-4"
      style={{ paddingRight: Math.max(PLUS_CENTER_INSET - arrow / 2, 4) }}
    >
      <NativeHost matchContents>
        <HStack spacing={6} alignment="bottom">
          <ShimmerLabel accent={accent} still={still} />
          <Image
            systemName="arrow.turn.right.up"
            color={accent}
            modifiers={[
              LABEL_FONT,
              imageScale("large"),
              ...(still
                ? []
                : [
                    symbolEffect(
                      { direction: "up", effect: "bounce" },
                      { options: { repeat: { delay: SHEEN_REST + 1 } } },
                    ),
                  ]),
            ]}
          />
        </HStack>
      </NativeHost>
    </View>
  );
}

/**
 * The Library tab with no music (docs/ui.md → Library): the empty state,
 * centered on the page, and a hint pointing at the `plus`.
 */
export function EmptyLibrary() {
  return (
    <>
      <ScreenScroll onLayout={revealWhenSettled}>
        <PlusHint />
      </ScreenScroll>
      <EmptyState icon="music.note.house" title="No Music Yet" centered />
    </>
  );
}
