import { Stack } from "expo-router";

import { Form } from "~/features/settings/form";
import {
  AppearanceChoices,
  ColorChoices,
} from "~/features/settings/theme-settings";

/** Settings → Theme: light or dark, and the accent color. */
export default function ThemeScreen() {
  return (
    <>
      <Stack.Screen
        options={{ headerLargeTitleEnabled: false, title: "Theme" }}
      />
      <Form>
        <AppearanceChoices />
        <ColorChoices />
      </Form>
    </>
  );
}
