import { Text } from "react-native";
import { Stack } from "expo-router";

import { clearUpNext, cycleRepeat, toggleShuffle } from "./commands";
import { useRepeatNow, useShuffleNow } from "./now-showing";

/** Over the player, the theme's accent can clash with the song's colors. */
const TOOLBAR_TINT = "rgba(255, 255, 255, 0.75)";

export function SectionTitle({ title }: { title: string }) {
  return (
    <Text className="text-subhead text-muted px-4 pt-4 pb-1 font-semibold">
      {title}
    </Text>
  );
}

export function QueueToolbar({
  canClear,
  onClear,
}: {
  canClear: boolean;
  onClear?: () => void;
}) {
  const shuffle = useShuffleNow();
  const repeat = useRepeatNow();
  return (
    <>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon="shuffle"
          accessibilityLabel="Shuffle"
          selected={shuffle}
          tintColor={TOOLBAR_TINT}
          onPress={toggleShuffle}
        />
        <Stack.Toolbar.Button
          icon={repeat === "one" ? "repeat.1" : "repeat"}
          accessibilityLabel="Repeat"
          selected={repeat !== "off"}
          tintColor={TOOLBAR_TINT}
          onPress={cycleRepeat}
        />
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          disabled={!canClear}
          onPress={onClear ?? clearUpNext}
        >
          Clear
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
    </>
  );
}
