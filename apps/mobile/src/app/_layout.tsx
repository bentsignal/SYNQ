import "~/global.css";

import type { ReactElement } from "react";
import { useWindowDimensions, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { DarkTheme, router, Stack, ThemeProvider } from "expo-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { useCSSVariable } from "uniwind";

import { devAutomation } from "~/features/dev/dev-only";
import { downloadFeature } from "~/features/download/feature";
import { ExportBanner } from "~/features/export/export-banner";
import { ImportActivity } from "~/features/import/import-activity";
import { wifiSheetDetent } from "~/features/import/transfer-link";
import { installWifiTransfer } from "~/features/import/wifi-transfer";
import { holdSplash } from "~/features/library/launch-splash";
import { LibraryGate } from "~/features/library/library-gate";
import { QueueToast } from "~/features/player/queue-toast";
import { applyStoredPreferences } from "~/features/preferences/store";
import { queryClient } from "~/lib/query-client";

// The splash is a plain background, up until the Library tab has laid out.
holdSplash();
applyStoredPreferences();
devAutomation?.installDevAutomation();
installWifiTransfer();
downloadFeature?.installDownloads();

function color<Fallback>(
  value: string | number | undefined,
  fallback: Fallback,
) {
  return typeof value === "string" ? value : fallback;
}

/** React Navigation's colors from the theme tokens in global.css. */
function useNavigationTheme() {
  const [accent, background, separator] = useCSSVariable([
    "--color-accent",
    "--color-background",
    "--color-separator",
  ]);
  return {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: color(background, DarkTheme.colors.background),
      border: color(separator, DarkTheme.colors.border),
      card: color(background, DarkTheme.colors.card),
      primary: color(accent, DarkTheme.colors.primary),
    },
  };
}

/**
 * A small sheet whose action is a toolbar button (Vera's `TOOLBAR_SHEET`):
 * half height, growing to full, over the tabs.
 */
const TOOLBAR_SHEET = {
  headerShown: true,
  headerTransparent: true,
  presentation: "formSheet" as const,
  sheetAllowedDetents: [0.5, 1],
  sheetGrabberVisible: true,
};

/**
 * An edit or create sheet with its own stack (the form, and the lists it
 * pushes such as Reorder Songs), as a page sheet: a form sheet can't hold a stack.
 */
const EDIT_SHEET = { presentation: "modal" } as const;

/**
 * A song's or album's equalizer, over whatever opened it (the player too):
 * tall enough for the sliders, growing to full.
 */
const EQUALIZER_SHEET = {
  ...TOOLBAR_SHEET,
  sheetAllowedDetents: [0.75, 1],
};

/**
 * A sheet (the player, the queue, an edit sheet) closes with VoiceOver's escape
 * gesture, a two-finger Z, as Cancel or a swipe down would: escape goes from
 * the focused element up through its parents until one takes it. Back, so in a
 * sheet with its own stack it leaves a pushed page first. A sheet that fits its
 * content is left as it is, since a parent would change its size; those have a
 * Cancel button.
 */
function sheetLayout({
  children,
  options,
}: {
  children: ReactElement;
  options: { presentation?: string; sheetAllowedDetents?: unknown };
}) {
  const sheet =
    options.presentation === "modal" || options.presentation === "formSheet";
  if (!sheet || options.sheetAllowedDetents === "fitToContents")
    return children;
  return (
    <View
      collapsable={false}
      className="flex-1"
      onAccessibilityEscape={() => router.back()}
    >
      {children}
    </View>
  );
}

/** The tabs, with the library's sheets over them (docs/ui.md → Editing). */
function RootStack() {
  const { height } = useWindowDimensions();
  return (
    <Stack screenOptions={{ headerShown: false }} screenLayout={sheetLayout}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="new-playlist" options={EDIT_SHEET} />
      <Stack.Screen name="new-album" options={EDIT_SHEET} />
      <Stack.Screen
        name="new-artist"
        options={{ ...TOOLBAR_SHEET, title: "New Artist" }}
      />
      <Stack.Screen
        name="add-to-playlist"
        options={{
          ...TOOLBAR_SHEET,
          sheetAllowedDetents: [0.6, 1],
          title: "Add to Playlist",
        }}
      />
      <Stack.Screen
        name="delete-album/[id]"
        options={{
          // Clear, so iOS 26's glass shows through at this partial detent.
          contentStyle: { backgroundColor: "transparent" },
          headerShown: true,
          headerTransparent: true,
          presentation: "formSheet",
          sheetAllowedDetents: "fitToContents",
          sheetGrabberVisible: true,
          title: "Delete Album?",
        }}
      />
      <Stack.Screen name="playlist-songs/[id]" options={EDIT_SHEET} />
      <Stack.Screen name="album-songs/[id]" options={EDIT_SHEET} />
      <Stack.Screen name="edit-playlist/[id]" options={EDIT_SHEET} />
      <Stack.Screen name="edit-album/[id]" options={EDIT_SHEET} />
      <Stack.Screen name="edit-artist/[id]" options={EDIT_SHEET} />
      <Stack.Screen name="edit-song/[id]" options={EDIT_SHEET} />
      <Stack.Screen
        name="song-equalizer/[id]"
        options={{ ...EQUALIZER_SHEET, title: "Equalizer" }}
      />
      <Stack.Screen
        name="album-equalizer/[id]"
        options={{ ...EQUALIZER_SHEET, title: "Equalizer" }}
      />
      <Stack.Screen
        name="player"
        // A sheet over the tabs, closed with a swipe down.
        options={{ presentation: "modal" }}
      />
      <Stack.Screen
        name="queue"
        options={{
          headerShown: true,
          presentation: "formSheet",
          sheetAllowedDetents: [0.5, 1],
          sheetGrabberVisible: true,
          title: "Queue",
        }}
      />
      <Stack.Screen
        name="import/wifi"
        options={{
          // Clear, so iOS 26's glass shows through at this partial detent.
          contentStyle: { backgroundColor: "transparent" },
          headerShown: true,
          headerTransparent: true,
          presentation: "formSheet",
          sheetAllowedDetents: [wifiSheetDetent(height)],
          sheetGrabberVisible: true,
          title: "Wi-Fi Transfer",
        }}
      />
      <Stack.Screen name="import/download" options={EDIT_SHEET} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={useNavigationTheme()}>
        <QueryClientProvider client={queryClient}>
          <LibraryGate>
            <RootStack />
            <ImportActivity />
            <QueueToast />
            <ExportBanner />
          </LibraryGate>
        </QueryClientProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
