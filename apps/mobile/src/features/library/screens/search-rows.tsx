import { Text, View } from "react-native";

import type { SearchItem } from "./search-items";
import { openCatalog, playCatalogSongs } from "~/features/apple-music/catalog";
import { catalogArtwork } from "~/features/apple-music/catalog-menu";
import { CatalogSongRow } from "~/features/apple-music/catalog-rows";
import { playSongs } from "~/features/player/actions";
import { albumMenu, artistMenu, playlistMenu } from "../collection-menu";
import { CollectionRow } from "../collection-row";
import { albumDetail, dotted, songCount } from "../format";
import { openLibraryScreen } from "../links";
import { SongRow } from "../song-row";
import { TITLE_HEIGHT } from "./search-items";

function SectionTitle({ title }: { title: string }) {
  return (
    <View className="justify-end px-4 pb-1.5" style={{ height: TITLE_HEIGHT }}>
      <Text
        accessibilityRole="header"
        className="text-foreground text-[22px] font-bold"
      >
        {title}
      </Text>
    </View>
  );
}

/** An Apple Music album or artist among the results. */
function CatalogRow({
  item,
}: {
  item: Extract<SearchItem, { type: "catalog-album" | "catalog-artist" }>;
}) {
  if (item.type === "catalog-album") {
    return (
      <CollectionRow
        artwork={catalogArtwork(item.album)}
        placeholder="album"
        name={item.album.title}
        detail={dotted(item.album.artist, "Apple Music")}
        onPress={() => openCatalog({ id: item.album.id, screen: "album" })}
      />
    );
  }
  return (
    <CollectionRow
      artwork={catalogArtwork(item.artist)}
      placeholder="artist"
      name={item.artist.name}
      detail="Apple Music"
      onPress={() => openCatalog({ id: item.artist.id, screen: "artist" })}
    />
  );
}

export function ResultRow({ item }: { item: SearchItem }) {
  switch (item.type) {
    case "title":
      return <SectionTitle title={item.title} />;
    case "song":
      return (
        <SongRow
          song={item.song}
          onPress={() =>
            playSongs(item.songIds, {
              source: { kind: "search" },
              startIndex: item.index,
            })
          }
        />
      );
    case "catalog-song":
      return (
        <CatalogSongRow
          song={item.song}
          onPress={() =>
            playCatalogSongs(item.songs, { startIndex: item.index })
          }
        />
      );
    case "catalog-album":
    case "catalog-artist":
      return <CatalogRow item={item} />;
    case "album":
      return (
        <CollectionRow
          artwork={item.album.artwork}
          placeholder="album"
          name={item.album.name}
          detail={albumDetail(item.album)}
          menu={albumMenu(item.album)}
          onPress={() =>
            openLibraryScreen({ id: item.album.id, screen: "album" })
          }
        />
      );
    case "artist":
      return (
        <CollectionRow
          artwork={item.artist.artwork}
          placeholder="artist"
          name={item.artist.name}
          detail={songCount(item.artist.songCount)}
          menu={artistMenu(item.artist)}
          onPress={() =>
            openLibraryScreen({ id: item.artist.id, screen: "artist" })
          }
        />
      );
    case "playlist":
      return (
        <CollectionRow
          artwork={item.playlist.artwork}
          placeholder={item.playlist.kind === "liked" ? "liked" : "playlist"}
          name={item.playlist.name}
          detail={songCount(item.playlist.songCount)}
          menu={playlistMenu(item.playlist)}
          onPress={() =>
            openLibraryScreen({ id: item.playlist.id, screen: "playlist" })
          }
        />
      );
  }
}
