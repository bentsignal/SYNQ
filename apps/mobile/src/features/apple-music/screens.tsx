import { Linking, View } from "react-native";

import type { AppleMusicAlbum } from "./native";
import { EmptyState } from "~/components/empty-state";
import { ScreenList } from "~/components/screen-list";
import { ScreenScroll } from "~/components/screen-scroll";
import { TabTitle } from "~/components/tab-title";
import { COLLECTION_ROW_HEIGHT } from "~/features/library/collection-row";
import { dotted, songCount } from "~/features/library/format";
import { LibraryLinkRow } from "~/features/library/library-link-row";
import {
  requestAuthorization,
  useAppleMusicAlbums,
  useAppleMusicArtists,
  useAppleMusicPlaylists,
  useAppleMusicSongs,
  useAuthorization,
} from "./library";
import { APPLE_MUSIC_ROWS, openAppleMusic } from "./links";
import { Loaded, PlayAllButtons } from "./loaded";
import { playAppleMusic } from "./playback";
import {
  AppleMusicCollectionRow,
  AppleMusicSongRow,
  SONG_ROW_HEIGHT,
} from "./rows";

function openSettings() {
  void Linking.openSettings();
}

function connect() {
  void requestAuthorization().catch(() => undefined);
}

/**
 * Apple Music in the Library tab: the library's Playlists, Artists,
 * Albums, and Songs once SYNQ may read it, else a way to allow it.
 */
export function AppleMusicHomeScreen() {
  const authorization = useAuthorization();
  const status = authorization.data;
  return (
    <>
      <TabTitle title="Apple Music" />
      <Loaded read={authorization}>
        <ScreenScroll>
          {status === "authorized" ? (
            <View className="pt-2">
              {APPLE_MUSIC_ROWS.map((row) => (
                <LibraryLinkRow
                  key={row.screen}
                  icon={row.icon}
                  label={row.label}
                  onPress={() => openAppleMusic({ screen: row.screen })}
                />
              ))}
            </View>
          ) : status === "notDetermined" ? (
            <EmptyState
              icon="music.note"
              title="Not Connected"
              actions={[{ label: "Connect Apple Music", onPress: connect }]}
            />
          ) : (
            <EmptyState
              icon="lock"
              title="No Access to Your Music"
              actions={[{ label: "Open Settings", onPress: openSettings }]}
            />
          )}
        </ScreenScroll>
      </Loaded>
    </>
  );
}

export function AppleMusicSongsScreen() {
  const read = useAppleMusicSongs();
  const songs = read.data;
  return (
    <>
      <TabTitle title="Songs" />
      <Loaded read={read}>
        <ScreenList
          data={songs ?? []}
          keyExtractor={(song) => song.id}
          getFixedItemSize={() => SONG_ROW_HEIGHT}
          estimatedItemSize={SONG_ROW_HEIGHT}
          ListHeaderComponent={
            songs !== undefined && songs.length > 0 ? (
              <PlayAllButtons songs={songs} />
            ) : null
          }
          ListEmptyComponent={<EmptyState icon="music.note" title="No Songs" />}
          renderItem={({ item, index }) => (
            <AppleMusicSongRow
              song={item}
              onPress={() => playAppleMusic(songs ?? [], { startIndex: index })}
            />
          )}
        />
      </Loaded>
    </>
  );
}

function albumDetail(album: AppleMusicAlbum) {
  return dotted(album.artist, album.year);
}

export function AppleMusicAlbumsScreen() {
  const read = useAppleMusicAlbums();
  return (
    <>
      <TabTitle title="Albums" />
      <Loaded read={read}>
        <ScreenList
          data={read.data ?? []}
          keyExtractor={(album) => album.id}
          getFixedItemSize={() => COLLECTION_ROW_HEIGHT}
          estimatedItemSize={COLLECTION_ROW_HEIGHT}
          ListEmptyComponent={
            <EmptyState icon="square.stack" title="No Albums" />
          }
          renderItem={({ item }) => (
            <AppleMusicCollectionRow
              artworkId={item.artworkId}
              placeholder="album"
              name={item.title}
              detail={albumDetail(item)}
              onPress={() => openAppleMusic({ id: item.id, screen: "album" })}
            />
          )}
        />
      </Loaded>
    </>
  );
}

export function AppleMusicArtistsScreen() {
  const read = useAppleMusicArtists();
  return (
    <>
      <TabTitle title="Artists" />
      <Loaded read={read}>
        <ScreenList
          data={read.data ?? []}
          keyExtractor={(artist) => artist.id}
          getFixedItemSize={() => COLLECTION_ROW_HEIGHT}
          estimatedItemSize={COLLECTION_ROW_HEIGHT}
          ListEmptyComponent={
            <EmptyState icon="music.microphone" title="No Artists" />
          }
          renderItem={({ item }) => (
            <AppleMusicCollectionRow
              artworkId={item.artworkId}
              placeholder="artist"
              name={item.name}
              detail={songCount(item.songCount)}
              onPress={() => openAppleMusic({ id: item.id, screen: "artist" })}
            />
          )}
        />
      </Loaded>
    </>
  );
}

export function AppleMusicPlaylistsScreen() {
  const read = useAppleMusicPlaylists();
  return (
    <>
      <TabTitle title="Playlists" />
      <Loaded read={read}>
        <ScreenList
          data={read.data ?? []}
          keyExtractor={(playlist) => playlist.id}
          getFixedItemSize={() => COLLECTION_ROW_HEIGHT}
          estimatedItemSize={COLLECTION_ROW_HEIGHT}
          ListEmptyComponent={
            <EmptyState icon="music.note.list" title="No Playlists" />
          }
          renderItem={({ item }) => (
            <AppleMusicCollectionRow
              artworkId={item.artworkId}
              placeholder="playlist"
              name={item.name}
              detail={songCount(item.songCount)}
              onPress={() =>
                openAppleMusic({ id: item.id, screen: "playlist" })
              }
            />
          )}
        />
      </Loaded>
    </>
  );
}

export {
  AppleMusicAlbumScreen,
  AppleMusicArtistScreen,
  AppleMusicPlaylistScreen,
} from "./detail-screens";
