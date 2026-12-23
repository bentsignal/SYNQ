import { View } from "react-native";

import type { SongListItem } from "@synq/db";

import { Artwork, SeamlessArtwork } from "~/components/artwork";
import { SymbolIcon } from "~/components/symbol-icon";
import { Text, useTypeScale } from "~/components/text";
import { queueRowLayout } from "~/lib/row-layout";
import { artistLine } from "./tracks";

export const QUEUE_HANDLE_WIDTH = 56;
const ARTWORK = 44;

/** Every queue row's height at the person's text size. */
export function useQueueRowHeight() {
  return queueRowLayout(useTypeScale()).height;
}

/**
 * What a queue row shows: artwork, title, artist. `seamless` for the song
 * playing, whose cover changes in place: the old one stays until the new one
 * is ready, as in the player (`README.md`, Skipping).
 */
export function QueueRow({
  song,
  seamless = false,
}: {
  song: SongListItem;
  seamless?: boolean;
}) {
  const Cover = seamless ? SeamlessArtwork : Artwork;
  const { height, titleLines } = queueRowLayout(useTypeScale());
  return (
    <View
      // One stop for VoiceOver, as an Up Next row is.
      accessible
      accessibilityLabel={`${song.title}, ${artistLine(song)}`}
      className="flex-row items-center gap-3 pl-4"
      style={{ height }}
    >
      <Cover artwork={song.artwork} placeholder="song" size={ARTWORK} />
      <View className="flex-1">
        <Text numberOfLines={titleLines} className="text-body text-foreground">
          {song.title}
        </Text>
        <Text numberOfLines={1} className="text-subhead text-muted">
          {artistLine(song)}
        </Text>
      </View>
    </View>
  );
}

/**
 * The drag handle beside an Up Next row. It only shows where a drag starts
 * (`queue-list.tsx` handles the touch), and it sits outside the row's press
 * so a tap on it can't play the song.
 */
export function QueueHandle() {
  return (
    <View
      className="items-center justify-center"
      style={{ width: QUEUE_HANDLE_WIDTH }}
      pointerEvents="none"
      accessibilityElementsHidden
    >
      <SymbolIcon
        name="line.3.horizontal"
        size={20}
        tintColorClassName="accent-muted"
      />
    </View>
  );
}
