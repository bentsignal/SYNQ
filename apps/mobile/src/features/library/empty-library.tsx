import { View } from "react-native";
import { Menu } from "@expo/ui/swift-ui";
import {
  buttonStyle,
  controlSize,
  font,
  foregroundStyle,
} from "@expo/ui/swift-ui/modifiers";

import { MenuItems } from "~/components/menu-items";
import { NativeHost, useNativeColor } from "~/components/native-host";
import { ScreenScroll } from "~/components/screen-scroll";
import { SymbolIcon } from "~/components/symbol-icon";
import { Text, useTypeScale } from "~/components/text";
import { revealWhenSettled } from "./launch-splash";
import { IMPORT_ACTIONS } from "./links";

/**
 * How far the center of the bar's `plus` is from the screen's trailing edge
 * (a 44 pt button, 16 pt from the edge): the hint's arrow points up at it.
 */
const PLUS_CENTER_INSET = 38;

/**
 * Under the bar's `plus`, "Get Started" and an arrow up to it, so the first
 * thing a new library shows is where music comes in. VoiceOver skips it:
 * Add Music below does the same thing.
 */
function PlusHint() {
  // The arrow grows with the text beside it, its stem kept under the `plus`.
  const arrow = Math.round((useTypeScale().size("subheadline") * 4) / 3);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row items-end justify-end gap-1.5 pt-1 pl-4"
      style={{ paddingRight: Math.max(PLUS_CENTER_INSET - arrow / 2, 4) }}
    >
      <Text className="text-subhead text-accent shrink font-semibold">
        Get Started
      </Text>
      <SymbolIcon
        name="arrow.turn.right.up"
        size={arrow}
        weight="semibold"
        tintColorClassName="accent-accent"
      />
    </View>
  );
}

/**
 * The Library tab with no music (docs/ui.md → Library): the empty state,
 * centered on the page, with Add Music, the `plus` menu's import choices as
 * a prominent button, and a hint pointing at the `plus` itself.
 */
export function EmptyLibrary() {
  // The label in `on-accent`, which keeps its contrast on every accent; the
  // system's white is faint on the light accents of dark mode.
  const onAccent = useNativeColor("--color-on-accent");
  return (
    <>
      <ScreenScroll onLayout={revealWhenSettled}>
        <PlusHint />
      </ScreenScroll>
      <View
        pointerEvents="box-none"
        className="absolute inset-0 items-center justify-center gap-2.5 px-10"
      >
        <SymbolIcon
          accessibilityElementsHidden
          name="music.note.house"
          size={26}
          tintColorClassName="accent-subtle"
        />
        <Text className="text-subhead text-muted text-center font-medium">
          No Music Yet
        </Text>
        <NativeHost matchContents style={{ marginTop: 12 }}>
          <Menu
            label="Add Music"
            systemImage="plus"
            modifiers={[
              buttonStyle("glassProminent"),
              controlSize("large"),
              font({ textStyle: "body", weight: "semibold" }),
              ...(onAccent === undefined ? [] : [foregroundStyle(onAccent)]),
            ]}
          >
            <MenuItems groups={[IMPORT_ACTIONS]} />
          </Menu>
        </NativeHost>
      </View>
    </>
  );
}
