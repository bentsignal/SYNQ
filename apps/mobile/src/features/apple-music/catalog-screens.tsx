import type { ReactNode } from "react";
import { Alert, Text } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useLocalSearchParams } from "expo-router";

import type { AppleMusicAlbum, AppleMusicSong } from "./native";
import type { ArtworkPlaceholder } from "~/components/artwork";
import { EmptyState } from "~/components/empty-state";
import { ScreenList } from "~/components/screen-list";
import { ScreenScroll } from "~/components/screen-scroll";
import {
  CollectionHeader,
  DetailTitle,
  HeaderLine,
  useHeaderTitle,
} from "~/features/library/collection-header";
import { CollectionRow } from "~/features/library/collection-row";
import { collectionSummary, dotted } from "~/features/library/format";
import { PlayShuffleRow } from "~/features/library/play-shuffle-buttons";
import { SONG_ROW_HEIGHT } from "~/features/library/song-row";
import { showQueueToast } from "~/features/player/queue-toast-store";
import {
  openCatalog,
  playCatalogSongs,
  useCatalogAlbum,
  useCatalogArtist,
} from "./catalog";
import { catalogArtwork } from "./catalog-menu";
import { CatalogSongRow } from "./catalog-rows";
import { saveAppleMusicSongs } from "./sync";

function useIdParam() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return id;
}

/** Nothing while it loads, then the page fades in; a failure says so. */
function Loaded({
  read,
  children,
}: {
  read: { isPending: boolean; isError: boolean };
  children: ReactNode;
}) {
  if (read.isError) {
    return (
      <ScreenScroll>
        <EmptyState
          icon="exclamationmark.triangle"
          title="Couldn't Reach Apple Music"
        />
      </ScreenScroll>
    );
  }
  if (read.isPending) return <ScreenScroll />;
  return (
    <Animated.View className="flex-1" entering={FadeIn.duration(200)}>
      {children}
    </Animated.View>
  );
}

function saveAll(songs: readonly AppleMusicSong[]) {
  saveAppleMusicSongs(songs).then(
    () => showQueueToast("Added to Library"),
    () => Alert.alert("Couldn't Add the Songs", "Try again."),
  );
}

/** Play, Shuffle, and Add to Library for a page's songs. */
function PageButtons({ songs }: { songs: readonly AppleMusicSong[] }) {
  if (songs.length === 0) return null;
  return (
    <>
      <PlayShuffleRow
        onPlay={() => playCatalogSongs(songs, { shuffle: false })}
        onShuffle={() => playCatalogSongs(songs, { shuffle: true })}
      />
      <Text
        accessibilityRole="button"
        className="text-body text-accent pt-3 text-center"
        onPress={() => saveAll(songs)}
      >
        Add to Library
      </Text>
    </>
  );
}

function SongsPage({
  title,
  placeholder,
  artworkUrl,
  lines,
  songs,
  read,
  footer,
}: {
  title: string;
  placeholder: ArtworkPlaceholder;
  artworkUrl: string | null;
  lines: ReactNode;
  songs: readonly AppleMusicSong[];
  read: { isPending: boolean; isError: boolean };
  footer?: ReactNode;
}) {
  const header = useHeaderTitle(placeholder);
  const durationMs = songs.reduce((sum, song) => sum + song.durationMs, 0);
  return (
    <>
      <DetailTitle title={title} opacity={header.opacity} />
      <Loaded read={read}>
        <ScreenList
          data={songs}
          keyExtractor={(song, index) => `${song.id}.${String(index)}`}
          getFixedItemSize={() => SONG_ROW_HEIGHT}
          scrollEventThrottle={32}
          onScroll={header.onScroll}
          ListHeaderComponent={
            <CollectionHeader
              artwork={catalogArtwork({ artworkUrl, id: title })}
              placeholder={placeholder}
              name={title}
              lines={lines}
            >
              <PageButtons songs={songs} />
            </CollectionHeader>
          }
          ListFooterComponent={
            <>
              {footer}
              {songs.length > 0 && (
                <Text className="text-footnote text-muted px-4 pt-4 pb-8 tabular-nums">
                  {collectionSummary(songs.length, durationMs)}
                </Text>
              )}
            </>
          }
          renderItem={({ item, index }) => (
            <CatalogSongRow
              song={item}
              onPress={() => playCatalogSongs(songs, { startIndex: index })}
            />
          )}
        />
      </Loaded>
    </>
  );
}

/** An Apple Music album from search, laid out like a library album. */
export function CatalogAlbumScreen() {
  const id = useIdParam();
  const read = useCatalogAlbum(id);
  const album = read.data?.album;
  return (
    <SongsPage
      title={album?.title ?? ""}
      placeholder="album"
      artworkUrl={album?.artworkUrl ?? null}
      lines={
        album && (
          <HeaderLine>
            {dotted(album.artist, album.year, "Apple Music")}
          </HeaderLine>
        )
      }
      songs={read.data?.songs ?? []}
      read={read}
    />
  );
}

function AlbumRows({ albums }: { albums: readonly AppleMusicAlbum[] }) {
  return albums.map((album) => (
    <CollectionRow
      key={album.id}
      artwork={catalogArtwork(album)}
      placeholder="album"
      name={album.title}
      detail={dotted(album.year, "Album")}
      onPress={() => openCatalog({ id: album.id, screen: "album" })}
    />
  ));
}

/** An Apple Music artist from search: their top songs, then their albums. */
export function CatalogArtistScreen() {
  const id = useIdParam();
  const read = useCatalogArtist(id);
  const artist = read.data?.artist;
  return (
    <SongsPage
      title={artist?.name ?? ""}
      placeholder="artist"
      artworkUrl={artist?.artworkUrl ?? null}
      lines={<HeaderLine>Apple Music</HeaderLine>}
      songs={read.data?.songs ?? []}
      read={read}
      footer={<AlbumRows albums={read.data?.albums ?? []} />}
    />
  );
}
