import { router, Stack } from "expo-router";

import { AlbumEqualizerScreen } from "~/features/equalizer/equalizer-screen";
import { useIdParam } from "~/features/library/params";

export default function AlbumEqualizerRoute() {
  const id = useIdParam();
  return (
    <>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon="xmark"
          accessibilityLabel="Close"
          onPress={() => router.back()}
        />
      </Stack.Toolbar>
      <AlbumEqualizerScreen albumId={id} />
    </>
  );
}
