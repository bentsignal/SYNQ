import { View } from "react-native";
import { HStack, List, RNHostView, Text, VStack } from "@expo/ui/swift-ui";
import {
  deleteDisabled,
  environment,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  listStyle,
} from "@expo/ui/swift-ui/modifiers";

import type { ArtworkRef } from "@synq/db";

import { Artwork } from "~/components/artwork";
import { NativeHost } from "~/components/native-host";
import { useTypeScale } from "~/components/text";

export interface ReorderRow {
  key: string;
  title: string;
  subtitle: string;
  artwork: ArtworkRef | null;
}

const ARTWORK_SIZE = 40;

/**
 * A native SwiftUI `List` in edit mode (docs/ui.md → Editing): drag the
 * handles to reorder. An album's and a playlist's Reorder Songs; songs come
 * and go in the song picker. The parent keeps the order.
 */
export function ReorderList({
  rows,
  onMove,
}: {
  rows: readonly ReorderRow[];
  onMove: (from: number[], to: number) => void;
}) {
  const lines = useTypeScale().lines(1, 2);
  return (
    <NativeHost style={{ flex: 1 }}>
      <List modifiers={[listStyle("plain"), environment("editMode", "active")]}>
        <List.ForEach onMove={onMove}>
          {rows.map((row) => (
            <HStack
              key={row.key}
              spacing={12}
              modifiers={[deleteDisabled(true)]}
            >
              <RNHostView matchContents>
                <View style={{ height: ARTWORK_SIZE, width: ARTWORK_SIZE }}>
                  <Artwork
                    artwork={row.artwork}
                    placeholder="song"
                    size={ARTWORK_SIZE}
                  />
                </View>
              </RNHostView>
              <VStack
                alignment="leading"
                spacing={2}
                modifiers={[
                  frame({ alignment: "leading", maxWidth: Infinity }),
                ]}
              >
                <Text modifiers={[lineLimit(lines)]}>{row.title}</Text>
                <Text
                  modifiers={[
                    lineLimit(lines),
                    font({ textStyle: "subheadline" }),
                    foregroundStyle({
                      style: "secondary",
                      type: "hierarchical",
                    }),
                  ]}
                >
                  {row.subtitle}
                </Text>
              </VStack>
            </HStack>
          ))}
        </List.ForEach>
      </List>
    </NativeHost>
  );
}
