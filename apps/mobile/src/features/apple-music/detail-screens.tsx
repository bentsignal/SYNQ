import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import type {
  AppleMusicAlbum,
  AppleMusicPlaylist,
  AppleMusicSong,
} from "./native";
import type { ArtworkPlaceholder } from "~/components/artwork";
import { EmptyState } from "~/components/empty-state";
import { HeaderGlass } from "~/components/header-glass";
import { ScreenList } from "~/components/screen-list";
import {
  CollectionHeader,
  DetailTitle,
  HeaderLine,
  SectionTitle,
  useHeaderTitle,
} from "~/features/library/collection-header";
import {
  albumCount,
  collectionSummary,
  dotted,
  songCount,
} from "~/features/library/format";
import {
  useAppleMusicAlbum,
  useAppleMusicArtist,
  useAppleMusicPlaylist,
  useAppleMusicPlaylists,
} from "./library";
import { openAppleMusic } from "./links";
import { Loaded, PlayAllButtons } from "./loaded";
import { playAppleMusic } from "./playback";
import {
  AppleMusicArtwork,
  AppleMusicCollectionRow,
  AppleMusicSongRow,
  SONG_ROW_HEIGHT,
} from "./rows";

function useIdParam() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return id;
}

function SummaryFooter({ songs }: { songs: readonly AppleMusicSong[] }) {
  if (songs.length === 0) return null;
  const durationMs = songs.reduce((sum, song) => sum + song.durationMs, 0);
  return (
    <Text className="text-footnote text-muted px-4 pt-4 pb-8 tabular-nums">
      {collectionSummary(songs.length, durationMs)}
    </Text>
  );
}

/**
 * An Apple Music album, artist, or playlist page, laid out like the
 * library's: the header (cover, name, lines, Play and Shuffle, `extra`),
 * then its songs; a tap plays the list from that song.
 */
function SongsPage({
  title,
  placeholder,
  artworkId,
  lines,
  extra,
  songs,
  read,
  row,
}: {
  title: string;
  placeholder: ArtworkPlaceholder;
  artworkId: string | null;
  lines: ReactNode;
  extra?: ReactNode;
  songs: readonly AppleMusicSong[];
  read: { isPending: boolean; isError: boolean };
  row?: (song: AppleMusicSong) => { track?: number | null; subtitle?: string };
}) {
  const header = useHeaderTitle(placeholder);
  return (
    <>
      <DetailTitle title={title} opacity={header.opacity} />
      <Loaded read={read}>
        <ScreenList
          data={songs}
          keyExtractor={(song, index) => `${song.id}.${index}`}
          getFixedItemSize={() => SONG_ROW_HEIGHT}
          estimatedItemSize={SONG_ROW_HEIGHT}
          scrollEventThrottle={32}
          onScroll={header.onScroll}
          ListHeaderComponent={
            <CollectionHeader
              artwork={null}
              placeholder={placeholder}
              name={title}
              lines={lines}
              cover={
                <AppleMusicArtwork
                  artworkId={artworkId}
                  placeholder={placeholder}
                  size={placeholder === "artist" ? 180 : 240}
                />
              }
            >
              {songs.length > 0 && <PlayAllButtons songs={songs} />}
              {extra}
            </CollectionHeader>
          }
          ListEmptyComponent={
            <EmptyState compact icon="music.note" title="No Songs" />
          }
          ListFooterComponent={<SummaryFooter songs={songs} />}
          renderItem={({ item, index }) => (
            <AppleMusicSongRow
              song={item}
              {...row?.(item)}
              onPress={() => playAppleMusic(songs, { startIndex: index })}
            />
          )}
        />
      </Loaded>
      <HeaderGlass />
    </>
  );
}

function albumLines(album: AppleMusicAlbum | null) {
  if (album === null) return null;
  return (
    <>
      <HeaderLine>{album.artist}</HeaderLine>
      <HeaderLine>{dotted("Album", album.year)}</HeaderLine>
    </>
  );
}

/** An Apple Music album: track numbers, and a track's artist only when it differs. */
export function AppleMusicAlbumScreen() {
  const read = useAppleMusicAlbum(useIdParam());
  const album = read.data?.album ?? null;
  const artist = album?.artist;
  return (
    <SongsPage
      title={album?.title ?? ""}
      placeholder="album"
      artworkId={album?.artworkId ?? null}
      lines={albumLines(album)}
      songs={read.data?.songs ?? []}
      read={read}
      row={(song) => ({
        subtitle: song.artist === artist ? "" : song.artist,
        track: song.trackNumber > 0 ? song.trackNumber : null,
      })}
    />
  );
}

function ArtistAlbums({ albums }: { albums: readonly AppleMusicAlbum[] }) {
  if (albums.length === 0) return null;
  return (
    <View>
      <SectionTitle title="Albums" />
      {albums.map((album) => (
        <AppleMusicCollectionRow
          key={album.id}
          artworkId={album.artworkId}
          placeholder="album"
          name={album.title}
          detail={dotted(album.year, songCount(album.songCount))}
          onPress={() => openAppleMusic({ id: album.id, screen: "album" })}
        />
      ))}
      <SectionTitle title="Songs" />
    </View>
  );
}

function artistCounts(
  albums: readonly AppleMusicAlbum[],
  songs: readonly AppleMusicSong[],
) {
  return dotted(
    albums.length > 0 ? albumCount(albums.length) : null,
    songCount(songs.length),
  );
}

/** An Apple Music artist: their albums, then all their songs. */
export function AppleMusicArtistScreen() {
  const read = useAppleMusicArtist(useIdParam());
  const songs = read.data?.songs ?? [];
  const albums = read.data?.albums ?? [];
  const first = albums[0] ?? songs[0];
  return (
    <SongsPage
      title={first?.artist ?? ""}
      placeholder="artist"
      artworkId={first?.artworkId ?? null}
      lines={<HeaderLine>{artistCounts(albums, songs)}</HeaderLine>}
      extra={<ArtistAlbums albums={albums} />}
      songs={songs}
      read={read}
    />
  );
}

function playlistById(
  playlists: readonly AppleMusicPlaylist[] | undefined,
  id: string,
) {
  return playlists?.find((playlist) => playlist.id === id) ?? null;
}

/** An Apple Music playlist, in its own order. */
export function AppleMusicPlaylistScreen() {
  const id = useIdParam();
  const read = useAppleMusicPlaylist(id);
  const playlist = playlistById(useAppleMusicPlaylists().data, id);
  const songs = read.data ?? [];
  return (
    <SongsPage
      title={playlist?.name ?? ""}
      placeholder="playlist"
      artworkId={playlist?.artworkId ?? songs[0]?.artworkId ?? null}
      lines={<HeaderLine>Apple Music Playlist</HeaderLine>}
      songs={songs}
      read={read}
    />
  );
}
