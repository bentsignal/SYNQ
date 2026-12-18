import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Toggle } from "@expo/ui/swift-ui";
import { labelsHidden } from "@expo/ui/swift-ui/modifiers";

import { Text, useTypeScale } from "~/components/text";
import { removeAlbum } from "~/features/library/actions";
import { useIdParam } from "~/features/library/params";
import { FormHost } from "~/features/settings/form";

/** From the sheet's top, past its bar, to the first line. */
const CONTENT_TOP = 72;
const ROW_HEIGHT = 50;

function deleteSongsLabel(count: number) {
  return count === 1
    ? "Also Delete 1 Song"
    : `Also Delete ${count.toLocaleString("en-US")} Songs`;
}

/**
 * Asks before deleting an album with songs, and whether they go too. The name
 * and count come as parameters, so the sheet stays as it was while it closes
 * over the deleted album.
 */
export default function DeleteAlbumScreen() {
  const id = useIdParam();
  const { name, songs } = useLocalSearchParams<{
    name: string;
    songs: string;
  }>();
  const [withSongs, setWithSongs] = useState(true);
  const deleting = useRef(false);
  const scale = useTypeScale();
  return (
    <>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon="xmark"
          accessibilityLabel="Cancel"
          onPress={() => router.back()}
        />
      </Stack.Toolbar>
      <View className="gap-4 px-4" style={{ paddingTop: CONTENT_TOP }}>
        <Text
          className="text-body text-foreground text-center"
          numberOfLines={scale.lines(3, 6)}
        >
          “{name}” will be deleted.
        </Text>
        <View
          className="flex-row items-center justify-between rounded-[25px] bg-white/10 px-4"
          style={{ minHeight: ROW_HEIGHT }}
        >
          <Text className="text-body text-foreground flex-1 py-2">
            {deleteSongsLabel(Number(songs))}
          </Text>
          <FormHost matchContents>
            <Toggle
              label={deleteSongsLabel(Number(songs))}
              isOn={withSongs}
              modifiers={[labelsHidden()]}
              onIsOnChange={setWithSongs}
            />
          </FormHost>
        </View>
        <Pressable
          accessibilityRole="button"
          className="min-h-12 items-center justify-center rounded-full bg-white/10 px-4 py-2 active:opacity-70"
          onPress={() => {
            if (deleting.current) return;
            deleting.current = true;
            if (removeAlbum(id, { withSongs })) router.back();
            else deleting.current = false;
          }}
        >
          <Text className="text-body text-destructive font-semibold">
            Delete Album
          </Text>
        </Pressable>
      </View>
    </>
  );
}
