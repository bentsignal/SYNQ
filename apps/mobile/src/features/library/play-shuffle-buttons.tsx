import type { SFSymbol } from "expo-symbols";
import { Pressable, View } from "react-native";

import type { PlaybackSource } from "~/features/player/actions";
import { SymbolIcon } from "~/components/symbol-icon";
import { Text, useTypeScale } from "~/components/text";
import { playSongs } from "~/features/player/actions";
import { cn } from "~/lib/cn";
import { lightImpact } from "~/lib/haptics";

function Capsule({
  icon,
  label,
  across,
  onPress,
}: {
  icon: SFSymbol;
  label: string;
  /** In a row beside the other, or stacked full width. */
  across: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      className={cn(
        "bg-fill min-h-12 flex-row items-center justify-center gap-2 rounded-full px-4 py-2 active:opacity-70",
        across && "flex-1",
      )}
      onPress={() => {
        lightImpact();
        onPress();
      }}
    >
      <SymbolIcon name={icon} size={16} tintColorClassName="accent-accent" />
      <Text className="text-body text-accent font-semibold">{label}</Text>
    </Pressable>
  );
}

/**
 * Play and Shuffle at the top of every song collection: two equal
 * capsules on `fill` with the accent symbol and label, one over the other
 * at the accessibility sizes. `songIds` is read when tapped, in the order
 * shown.
 */
export function PlayShuffleButtons({
  songIds,
  source,
  className,
}: {
  songIds: () => readonly number[];
  source: PlaybackSource;
  className?: string;
}) {
  const across = !useTypeScale().accessibility;
  return (
    <View
      className={cn(
        className ?? "gap-3 px-4 pt-2 pb-3",
        across ? "flex-row" : "flex-col",
      )}
    >
      <Capsule
        icon="play.fill"
        label="Play"
        across={across}
        onPress={() => playSongs(songIds(), { source })}
      />
      <Capsule
        icon="shuffle"
        label="Shuffle"
        across={across}
        onPress={() => playSongs(songIds(), { shuffle: true, source })}
      />
    </View>
  );
}
