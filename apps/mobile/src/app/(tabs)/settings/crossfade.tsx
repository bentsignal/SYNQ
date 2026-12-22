import { Stack } from "expo-router";

import { CrossfadeScreen } from "~/features/crossfade/crossfade-screen";

/** Settings → Crossfade: how one song runs into the next. */
export default function CrossfadeSettingsScreen() {
  return (
    <>
      <Stack.Screen
        options={{ headerLargeTitleEnabled: false, title: "Crossfade" }}
      />
      <CrossfadeScreen />
    </>
  );
}
