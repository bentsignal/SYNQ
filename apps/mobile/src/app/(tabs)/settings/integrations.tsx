import { Stack } from "expo-router";

import { IntegrationsScreen } from "~/features/apple-music/integrations-screen";

/** Settings → Integrations: Apple Music. */
export default function IntegrationsSettingsScreen() {
  return (
    <>
      <Stack.Screen
        options={{ headerLargeTitleEnabled: false, title: "Integrations" }}
      />
      <IntegrationsScreen />
    </>
  );
}
