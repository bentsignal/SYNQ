import { useRef } from "react";
import { View } from "react-native";
import { Stack, useFocusEffect } from "expo-router";

import { searchLibrary } from "@synq/db";

import { ScreenList } from "~/components/screen-list";
import { appleMusic, appleMusicNative } from "~/features/apple-music/native";
import { useAppleMusicSetting } from "~/features/apple-music/state";
import {
  blurNativeSearch,
  focusNativeSearch,
  nativeSearchBarRef,
} from "~/features/search/native-search";
import {
  useSearchQuery,
  useSearchText,
} from "~/features/search/use-search-query";
import { queryClient } from "~/lib/query-client";
import { LibraryLinkRow } from "../library-link-row";
import { LIBRARY_ROWS, openLibraryScreen } from "../links";
import { libraryQueryOptions } from "../queries";
import { NoResults } from "../searchable-list";
import { itemSize, resultItems, withCatalog } from "./search-items";
import { ResultRow } from "./search-rows";

/** Apple Music's results for a word don't change within minutes. */
const CATALOG_STALE_MS = 5 * 60_000;

/** Before typing: the library's lists, to browse instead. */
function Browse() {
  return (
    <View className="pt-2">
      {LIBRARY_ROWS.map((row) => (
        <LibraryLinkRow
          key={row.screen}
          icon={row.icon}
          label={row.label}
          onPress={() => openLibraryScreen({ screen: row.screen })}
        />
      ))}
    </View>
  );
}

/**
 * The Search tab: the library's lists until you type, then songs (playable
 * in place), albums, artists, and playlists matching it, in sections, from
 * the library and every linked source.
 */
export default function SearchScreen() {
  const { clear, onChangeText, query } = useSearchText();
  const typed = useRef("");
  const linked = useAppleMusicSetting("linked") && appleMusicNative !== null;
  // Every source answers together, so the list never shows one source's
  // results and then grows when another's arrive. Apple Music's are cached
  // apart from the library's: a library write reads the library again, not
  // the network.
  const found = useSearchQuery({
    options: {
      ...libraryQueryOptions(["search", query, linked], (db) =>
        withCatalog(
          db,
          searchLibrary(db, query),
          linked
            ? queryClient.fetchQuery({
                queryFn: () => appleMusic().search(query, 15),
                queryKey: ["apple-music", "search", query],
                staleTime: CATALOG_STALE_MS,
              })
            : null,
        ),
      ),
      enabled: query !== "",
      select: resultItems,
    },
    query,
  });

  // Selecting the tab opens the search field over the keyboard. The frame
  // waits for the native search bar to attach on the first visit. Coming
  // back from a result leaves the results up, without the keyboard. This
  // reads a ref, not the query: a focus effect that depends on the query
  // cleans up whenever a search settles, which took the keyboard away
  // mid-typing.
  useFocusEffect(() => {
    const frame =
      typed.current === ""
        ? requestAnimationFrame(focusNativeSearch)
        : undefined;
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      blurNativeSearch();
    };
  });

  return (
    <>
      <Stack.Title>Search</Stack.Title>
      <Stack.SearchBar
        ref={nativeSearchBarRef}
        placeholder={
          linked
            ? "Your library and Apple Music"
            : "Songs, artists, albums, playlists"
        }
        hideWhenScrolling={false}
        obscureBackground={false}
        placement="automatic"
        onChangeText={(event) => {
          typed.current = event.nativeEvent.text;
          onChangeText(event.nativeEvent.text);
        }}
        onCancelButtonPress={() => {
          typed.current = "";
          clear();
        }}
      />
      {/* The list's own `keyboardDismissMode` only sees drags that start on a
          row: React Native's scroll view doesn't take touches on the blank
          space past its content. Its tap handling can't dismiss this field
          either, since it only knows about its own text inputs. */}
      <View
        className="flex-1"
        onTouchMove={blurNativeSearch}
        onTouchEnd={blurNativeSearch}
      >
        <ScreenList
          data={found.query === "" ? [] : (found.data ?? [])}
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.type}
          getFixedItemSize={itemSize}
          ListEmptyComponent={
            found.query === "" ? <Browse /> : <NoResults query={found.query} />
          }
          renderItem={({ item }) => <ResultRow item={item} />}
        />
      </View>
    </>
  );
}
