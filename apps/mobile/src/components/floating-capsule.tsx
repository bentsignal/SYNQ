import type { ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HStack } from "@expo/ui/swift-ui";
import {
  dynamicTypeSize,
  glassEffect,
  padding,
} from "@expo/ui/swift-ui/modifiers";

import { NativeHost, useNativeColor } from "./native-host";

/** Glass needs iOS 26; before that the capsule gets a solid background. */
const HAS_GLASS = Number.parseInt(String(Platform.Version), 10) >= 26;

/** From the bottom safe area to just above the mini player. */
const ABOVE_TAB_BAR = 113;

/** The glass's tint: the elevated background, at 85%. */
const TINT_ALPHA = "d9";

function Capsule({ children }: { children: ReactNode }) {
  // A six-digit hex in every mode (palette.ts).
  const elevated = useNativeColor("--color-background-elevated");
  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      exiting={FadeOutDown.duration(220)}
      className={
        HAS_GLASS ? undefined : "bg-background-elevated-2 rounded-full"
      }
    >
      <NativeHost matchContents>
        <HStack
          spacing={7}
          modifiers={[
            // It sits on the bars, so its text grows as theirs does: to the
            // largest standard size (`Text`'s `bar`).
            dynamicTypeSize({ max: "xxxLarge" }),
            padding({ horizontal: 14, vertical: 9 }),
            // Tinted, so the line stays readable over a list of songs.
            glassEffect({
              glass: {
                tint:
                  elevated === undefined ? undefined : elevated + TINT_ALPHA,
                variant: "regular",
              },
              shape: "capsule",
            }),
          ]}
        >
          {children}
        </HStack>
      </NativeHost>
    </Animated.View>
  );
}

/**
 * A small glass capsule floating above the mini player, on every tab. It floats
 * over the screen, so it can't move anything, and touches pass through it
 * unless it has an `onPress`.
 */
export function FloatingCapsule({
  label,
  onPress,
  children,
}: {
  /** What VoiceOver reads, when it can be pressed. */
  label?: string;
  onPress?: () => void;
  children: ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      pointerEvents={onPress === undefined ? "none" : "box-none"}
      className="absolute inset-x-0 items-center"
      style={{ bottom: bottom + ABOVE_TAB_BAR }}
    >
      {onPress === undefined ? (
        <Capsule>{children}</Capsule>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityShowsLargeContentViewer
          accessibilityLargeContentTitle={label}
          hitSlop={8}
          className="active:opacity-70"
          onPress={onPress}
        >
          <View pointerEvents="none">
            <Capsule>{children}</Capsule>
          </View>
        </Pressable>
      )}
    </View>
  );
}
