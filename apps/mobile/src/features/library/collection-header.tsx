import type { ReactNode } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { useRef } from "react";
import { Pressable, View } from "react-native";
import {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Stack } from "expo-router";
import { Menu, Text as SwiftUIText } from "@expo/ui/swift-ui";
import {
  font,
  foregroundStyle,
  frame,
  lineLimit,
  menuIndicator,
  multilineTextAlignment,
} from "@expo/ui/swift-ui/modifiers";
import { LegendList } from "@legendapp/list/react-native";

import type { AlbumListItem, ArtworkRef } from "@synq/db";

import type { ArtworkPlaceholder } from "~/components/artwork";
import type { MenuAction } from "~/components/menu";
import type { TypeScale } from "~/lib/dynamic-type";
import { Artwork } from "~/components/artwork";
import { MenuItems } from "~/components/menu-items";
import { NativeHost, useNativeColor } from "~/components/native-host";
import { NativeRow } from "~/components/native-row";
import { AnimatedText, Text, useTypeScale } from "~/components/text";
import { albumMenu } from "./collection-menu";
import { dotted, names } from "./format";
import { openLibraryScreen } from "./links";

/** Header artwork: 240 pt, or a 180 pt circle for artists. */
const ARTWORK_SIZE = 240;
const ARTIST_ARTWORK_SIZE = 180;
const TOP_PADDING = 12;
const TITLE_FADE = { duration: 220 };
/** Leaves the bar's buttons their room, however long the name. */
const TITLE_MAX_WIDTH = 220;
/** The album's artists wrap this far, then truncate; the menu lists them all. */
const ARTIST_LINES = 2;

/**
 * The scroll offset (below the bars) at which a header's name has gone
 * under them, so the bar shows it instead: past the artwork and most of the
 * name's first line.
 */
function nameOffset(placeholder: ArtworkPlaceholder, scale: TypeScale) {
  return (
    TOP_PADDING +
    (placeholder === "artist" ? ARTIST_ARTWORK_SIZE : ARTWORK_SIZE) +
    16 +
    Math.round(scale.lineHeight("title1") * 0.7)
  );
}

/**
 * The bar's title for a page whose header shows the name: clear while the name
 * is on screen, fading in once it scrolls under the bar, as in Apple Music.
 * Pass `onScroll` to the list and `opacity` to `DetailTitle`. Nothing
 * re-renders: the fade runs on the UI thread.
 */
export function useHeaderTitle(placeholder: ArtworkPlaceholder) {
  const opacity = useSharedValue(0);
  const titled = useRef(false);
  const scale = useTypeScale();
  return {
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentInset, contentOffset } = event.nativeEvent;
      const past =
        contentOffset.y + contentInset.top > nameOffset(placeholder, scale);
      if (past === titled.current) return;
      titled.current = past;
      opacity.set(withTiming(past ? 1 : 0, TITLE_FADE));
    },
    opacity,
  };
}

function FadingName({
  name,
  opacity,
}: {
  name: string;
  opacity: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <AnimatedText
      bar
      numberOfLines={1}
      className="text-headline text-foreground font-semibold"
      style={[{ maxWidth: TITLE_MAX_WIDTH }, style]}
    >
      {name}
    </AnimatedText>
  );
}

/**
 * A detail page's bar: no large title (the header has the name). With `opacity`,
 * the title fades with the scroll (`useHeaderTitle`); without it, it's the
 * system's title, for a page with no header to scroll past.
 */
export function DetailTitle({
  title,
  opacity,
}: {
  title: string;
  opacity?: SharedValue<number>;
}) {
  return (
    <Stack.Screen
      options={{
        headerLargeTitleEnabled: false,
        headerTitle:
          opacity === undefined
            ? title
            : () => <FadingName name={title} opacity={opacity} />,
        title,
      }}
    />
  );
}

/**
 * The top of a playlist, album, or artist page, scrolling with its songs
 * (docs/ui.md → Playlist, Album, Artist): artwork centered, the name, its
 * detail lines, then `children` (Play and Shuffle).
 */
export function CollectionHeader({
  artwork,
  placeholder,
  name,
  children,
  lines,
}: {
  artwork: ArtworkRef | null;
  placeholder: ArtworkPlaceholder;
  name: string;
  /** Detail lines under the name. */
  lines?: ReactNode;
  children?: ReactNode;
}) {
  const scale = useTypeScale();
  return (
    <View style={{ paddingTop: TOP_PADDING }}>
      <View className="items-center px-6">
        <Artwork
          artwork={artwork}
          placeholder={placeholder}
          size={placeholder === "artist" ? ARTIST_ARTWORK_SIZE : ARTWORK_SIZE}
        />
        <Text
          accessibilityRole="header"
          numberOfLines={scale.lines(2, 4)}
          className="text-title text-foreground mt-4 text-center font-bold"
        >
          {name}
        </Text>
        <View className="mt-1 items-center gap-0.5 self-stretch">{lines}</View>
      </View>
      <View className="pt-4">{children}</View>
    </View>
  );
}

/** A muted detail line under a header's name: it wraps at the accessibility sizes. */
export function HeaderLine({ children }: { children: ReactNode }) {
  const scale = useTypeScale();
  return (
    <Text
      numberOfLines={scale.lines(1, 3)}
      className="text-subhead text-muted text-center tabular-nums"
    >
      {children}
    </Text>
  );
}

/**
 * The album's artist in the accent, opening their page. Several are one link
 * that opens a native menu of them, since names side by side are hard to hit.
 */
export function ArtistLinks({
  artists,
}: {
  artists: readonly { id: number; name: string }[];
}) {
  const accent = useNativeColor("--color-accent");
  const scale = useTypeScale();
  const artistLines = scale.lines(ARTIST_LINES, 2 * ARTIST_LINES);
  const [only] = artists;
  if (only === undefined) return null;
  if (artists.length === 1) {
    return (
      <Pressable
        accessibilityRole="link"
        hitSlop={6}
        className="active:opacity-60"
        onPress={() => openLibraryScreen({ id: only.id, screen: "artist" })}
      >
        <Text
          numberOfLines={artistLines}
          className="text-body text-accent text-center font-medium"
        >
          {only.name}
        </Text>
      </Pressable>
    );
  }
  const menu = [
    artists.map(
      (artist) =>
        ({
          icon: "music.microphone",
          key: `artist-${artist.id}`,
          label: artist.name,
          onPress: () => openLibraryScreen({ id: artist.id, screen: "artist" }),
        }) satisfies MenuAction,
    ),
  ];
  return (
    <NativeHost
      matchContents={{ vertical: true }}
      style={{ alignSelf: "stretch" }}
    >
      <Menu
        label={
          <SwiftUIText
            modifiers={[
              font({ textStyle: "body", weight: "medium" }),
              ...(accent === undefined ? [] : [foregroundStyle(accent)]),
              lineLimit(artistLines),
              multilineTextAlignment("center"),
            ]}
          >
            {names(artists)}
          </SwiftUIText>
        }
        modifiers={[menuIndicator("hidden"), frame({ maxWidth: Infinity })]}
      >
        <MenuItems groups={menu} />
      </Menu>
    </NativeHost>
  );
}

/** A section title inside a page, such as an artist's "Albums" and "Songs". */
export function SectionTitle({ title }: { title: string }) {
  return (
    <Text
      accessibilityRole="header"
      className="text-title-2 text-foreground px-4 pt-5 pb-2 font-bold"
    >
      {title}
    </Text>
  );
}

const CARD_SIZE = 140;
/** The space between a card's artwork and its text, and under the text. */
const CARD_TEXT_SPACE = 6;

/**
 * An album card's lines and height: the artwork and its name and year under
 * it, the name on two lines at the accessibility sizes.
 */
function albumCardLayout(scale: TypeScale) {
  const nameLines = scale.lines(1, 2);
  return {
    height:
      CARD_SIZE +
      2 * CARD_TEXT_SPACE +
      scale.lineHeight("footnote", nameLines + 1),
    nameLines,
  };
}

function AlbumCard({
  album,
  artistId,
}: {
  album: AlbumListItem;
  artistId?: number;
}) {
  const { height, nameLines } = albumCardLayout(useTypeScale());
  return (
    <NativeRow
      card
      height={height}
      label={album.name}
      menu={albumMenu(album, { artistId })}
      menuButton={false}
      onPress={() => openLibraryScreen({ id: album.id, screen: "album" })}
    >
      <View style={{ width: CARD_SIZE }}>
        <Artwork artwork={album.artwork} placeholder="album" size={CARD_SIZE} />
        <Text
          numberOfLines={nameLines}
          className="text-footnote text-foreground mt-1.5 font-medium"
        >
          {album.name}
        </Text>
        <Text numberOfLines={1} className="text-footnote text-muted">
          {dotted(album.year) || " "}
        </Text>
      </View>
    </NativeRow>
  );
}

/** An artist's albums as a horizontal row of 140 pt cards. */
export function AlbumCards({
  albums,
  artistId,
}: {
  albums: readonly AlbumListItem[];
  /** The artist page they're on: their long-press menus skip Go to Artist for them. */
  artistId?: number;
}) {
  const { height } = albumCardLayout(useTypeScale());
  return (
    <LegendList
      horizontal
      data={albums}
      keyExtractor={(album) => String(album.id)}
      estimatedItemSize={CARD_SIZE + 12}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}
      style={{ height }}
      renderItem={({ item }) => (
        <View style={{ width: CARD_SIZE }}>
          <AlbumCard album={item} artistId={artistId} />
        </View>
      )}
    />
  );
}
