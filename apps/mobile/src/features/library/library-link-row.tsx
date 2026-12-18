import type { SFSymbol } from "expo-symbols";
import { Pressable, View } from "react-native";

import { SymbolIcon } from "~/components/symbol-icon";
import { Text } from "~/components/text";

/**
 * A row that opens a library list: the accent symbol, its label, and a
 * chevron, with a hairline under the label as in Apple Music. It grows with
 * its label, which wraps at large text sizes.
 */
export function LibraryLinkRow({
  icon,
  label,
  onPress,
}: {
  icon: SFSymbol;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      className="active:bg-fill min-h-13 flex-row pl-4"
      onPress={onPress}
    >
      <View className="w-8 items-center justify-center">
        <SymbolIcon name={icon} size={22} tintColorClassName="accent-accent" />
      </View>
      <View className="border-b-hairline border-separator ml-3 flex-1 flex-row items-center gap-2 py-2 pr-4">
        <Text className="text-title-3 text-foreground flex-1">{label}</Text>
        <SymbolIcon
          name="chevron.right"
          size={13}
          weight="semibold"
          tintColorClassName="accent-subtle"
        />
      </View>
    </Pressable>
  );
}
