import { Pressable, View } from "react-native";

import type { ArtworkRef } from "@synq/db";

import type { ArtworkPlaceholder } from "~/components/artwork";
import type { MenuGroups } from "~/components/menu";
import { Artwork } from "~/components/artwork";
import { ChoiceMark } from "~/components/choice-mark";
import { NativeRow } from "~/components/native-row";
import { SymbolIcon } from "~/components/symbol-icon";
import { Text, useTypeScale } from "~/components/text";
import { collectionRowLayout } from "~/lib/row-layout";

const ARTWORK_SIZE = 56;
const LEADING = 16;
const GAP = 12;

/** Every collection row's height at the person's text size. */
export function useCollectionRowHeight() {
  return collectionRowLayout(useTypeScale()).height;
}

/** A choice's state: chosen, not, or (for some of several songs) mixed. */
export type RowMark = "on" | "off" | "mixed";

function RowText({
  name,
  titleLines,
  detail,
  chevron,
  mark,
}: {
  name: string;
  titleLines: number;
  detail: string | undefined;
  chevron: boolean;
  mark: RowMark | undefined;
}) {
  return (
    <>
      <View className="flex-1 justify-center">
        <Text numberOfLines={titleLines} className="text-body text-foreground">
          {name}
        </Text>
        {detail !== undefined && detail !== "" && (
          <Text numberOfLines={1} className="text-subhead text-muted">
            {detail}
          </Text>
        )}
      </View>
      {mark !== undefined && (
        <ChoiceMark chosen={mark === "on"} mixed={mark === "mixed"} />
      )}
      {chevron && mark === undefined && (
        <SymbolIcon
          name="chevron.right"
          size={13}
          weight="semibold"
          tintColorClassName="accent-subtle"
        />
      )}
    </>
  );
}

/**
 * A playlist, album, or artist in a list (docs/ui.md → Collection row):
 * artwork, name over a muted detail (`12 songs`, `Kestrel · 2021`), and a
 * chevron. Artists' artwork is round. `menu` is what a long press offers
 * (collection-menu.ts); a row that picks something in a sheet has none.
 * `mark` makes it a choice in a checklist, with a circle for the chevron.
 */
export function CollectionRow({
  artwork,
  placeholder,
  name,
  detail,
  chevron = true,
  mark,
  menu,
  onPress,
}: {
  artwork: ArtworkRef | null;
  placeholder: ArtworkPlaceholder;
  name: string;
  detail?: string;
  chevron?: boolean;
  mark?: RowMark;
  menu?: MenuGroups;
  onPress: () => void;
}) {
  const label = detail === undefined ? name : `${name}, ${detail}`;
  const { height, titleLines } = collectionRowLayout(useTypeScale());
  if (menu !== undefined) {
    return (
      <NativeRow
        height={height}
        label={label}
        menu={menu}
        menuButton={false}
        separatorInset={LEADING + ARTWORK_SIZE + GAP}
        onPress={onPress}
      >
        <View style={{ width: LEADING }} />
        <Artwork
          artwork={artwork}
          placeholder={placeholder}
          size={ARTWORK_SIZE}
        />
        <View
          className="h-full flex-1 flex-row items-center pr-4"
          style={{ marginLeft: GAP }}
        >
          <RowText
            name={name}
            titleLines={titleLines}
            detail={detail}
            chevron={chevron}
            mark={mark}
          />
        </View>
      </NativeRow>
    );
  }
  return (
    <Pressable
      accessibilityRole={mark === undefined ? "button" : "checkbox"}
      accessibilityLabel={label}
      accessibilityState={
        mark === undefined
          ? undefined
          : { checked: mark === "mixed" ? "mixed" : mark === "on" }
      }
      className="active:bg-fill flex-row items-center"
      style={{ height, paddingLeft: LEADING }}
      onPress={onPress}
    >
      <Artwork
        artwork={artwork}
        placeholder={placeholder}
        size={ARTWORK_SIZE}
      />
      <View
        className="border-b-hairline border-separator h-full flex-1 flex-row items-center pr-4"
        style={{ marginLeft: GAP }}
      >
        <RowText
          name={name}
          titleLines={titleLines}
          detail={detail}
          chevron={chevron}
          mark={mark}
        />
      </View>
    </Pressable>
  );
}
