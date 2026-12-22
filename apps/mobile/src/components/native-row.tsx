import type { ReactNode } from "react";
import { processColor, StyleSheet, View } from "react-native";

import type { MenuGroups } from "./menu";
import { selectionTick } from "~/lib/haptics";
import {
  afterMenuCloses,
  MENU_WIDTH,
  menuAction,
  menuActionByKey,
  menuJson,
} from "./menu";
import { useNativeColor } from "./native-host";
import { MenuRowView } from "./native-menu-row";
import { RowSeparator } from "./row-separator";
import { SwiftUIRow } from "./swiftui-row";

export interface NativeRowProps {
  height: number;
  /** What VoiceOver reads for the row. */
  label: string;
  menu: MenuGroups;
  onPress: () => void;
  /** Where the separator starts, usually where the text starts; none when left out. */
  separatorInset?: number;
  /** Whether the trailing `ellipsis` button shows; long press works either way. */
  menuButton?: boolean;
  /** Artwork over text rather than a list row: a tap doesn't highlight it. */
  card?: boolean;
  /**
   * What dragging the row sideways does, like Spotify's rows: the `key` of an
   * action in `menu`. Always one of the menu's, since VoiceOver, Voice Control,
   * and Switch Control reach a row's swipes through its menu's actions.
   */
  swipe?: { left?: string; right?: string };
  children: ReactNode;
}

/** A list row lifts with these corners, and a card with its artwork's. */
const ROW_PREVIEW_RADIUS = 12;
const CARD_PREVIEW_RADIUS = 10;

/**
 * A list row with the native touches of a table view row: a tap
 * highlights it, a long press lifts its content into a context menu with
 * nothing behind it, and the trailing `ellipsis` button (song rows) opens the
 * same menu. VoiceOver reads it as one button whose actions are the menu's
 * items (`MenuRowView.swift`). `children` is the row's React Native look;
 * UIKit (modules/synq-menu) handles the touches and builds `menu` only when
 * one opens, so thousands of rows
 * scroll as cheaply as plain views (docs/ui.md → Song menu). Collection
 * rows and artwork cards use it too, without the button or a separator.
 */
export function NativeRow(props: NativeRowProps) {
  if (MenuRowView === null) return <SwiftUIRow {...props} />;
  return <MenuRow {...props} />;
}

/** What a row's swipe says to the native row. */
function swipeProps(menu: MenuGroups, swipe: NativeRowProps["swipe"]) {
  const left =
    swipe?.left === undefined ? undefined : menuActionByKey(menu, swipe.left);
  const right =
    swipe?.right === undefined ? undefined : menuActionByKey(menu, swipe.right);
  return {
    onRowSwipe: ({
      nativeEvent,
    }: {
      nativeEvent: { direction: "left" | "right" };
    }) => (nativeEvent.direction === "left" ? left : right)?.onPress(),
    swipeLeftSymbol: left?.icon,
    swipeRightSymbol: right?.icon,
  };
}

function MenuRow({
  height,
  label,
  menu,
  onPress,
  separatorInset,
  menuButton = true,
  card = false,
  swipe,
  children,
}: NativeRowProps) {
  const buttonWidth = menuButton ? MENU_WIDTH : 0;
  const muted = useNativeColor("--color-muted");
  const fill = useNativeColor("--color-fill");
  const accent = useNativeColor("--color-accent");
  if (MenuRowView === null) return null;
  return (
    <View style={{ height }}>
      <MenuRowView
        menu={menuJson(menu)}
        label={label}
        buttonWidth={buttonWidth}
        buttonColor={processColor(muted)}
        highlightColor={card ? null : processColor(fill)}
        previewRadius={card ? CARD_PREVIEW_RADIUS : ROW_PREVIEW_RADIUS}
        {...swipeProps(menu, swipe)}
        swipeColor={processColor(accent)}
        onRowPress={onPress}
        onRowSwipeReady={selectionTick}
        onRowMenuAction={({ nativeEvent }) => {
          const action = menuAction(menu, nativeEvent.id);
          if (action !== undefined) afterMenuCloses(action.onPress);
        }}
        // Starting a hairline down: rows under a header of fractional
        // height overlap by that much, and a tap's highlight would hide the
        // separator above.
        style={{
          height: height - StyleSheet.hairlineWidth,
          marginTop: StyleSheet.hairlineWidth,
        }}
      >
        <View
          className="flex-row items-center"
          style={{
            height: height - StyleSheet.hairlineWidth,
            paddingRight: buttonWidth,
          }}
        >
          {children}
        </View>
      </MenuRowView>
      {separatorInset !== undefined && <RowSeparator inset={separatorInset} />}
    </View>
  );
}
