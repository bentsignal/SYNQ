import { Stack } from "expo-router";

import { GlobalEqualizerScreen } from "~/features/equalizer/equalizer-screen";

/** Settings → Equalizer: the global equalizer. */
export default function EqualizerSettingsScreen() {
  return (
    <>
      <Stack.Screen
        options={{ headerLargeTitleEnabled: false, title: "Equalizer" }}
      />
      <GlobalEqualizerScreen />
    </>
  );
}
