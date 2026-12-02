import { router, Stack } from "expo-router";

import { SongEqualizerScreen } from "~/features/equalizer/equalizer-screen";
import { useIdParam } from "~/features/library/params";

export default function SongEqualizerRoute() {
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
      <SongEqualizerScreen songId={id} />
    </>
  );
}
