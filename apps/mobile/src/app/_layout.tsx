import "~/global.css";

import type { ReactElement } from "react";
import { useWindowDimensions, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
  DarkTheme,
  DefaultTheme,
  router,
  Stack,
  ThemeProvider,
} from "expo-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { useCSSVariable } from "uniwind";

import type { TypeScale } from "~/lib/dynamic-type";
import { useNativeColor, useScheme } from "~/components/native-host";
import { SheetBackground } from "~/components/sheet-background";
import { useTypeScale } from "~/components/text";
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
import { typeScale } from "~/lib/dynamic-type";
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

/** React Navigation's colors from the theme tokens (palette.ts). */
function useNavigationTheme() {
  const base = useScheme() === "light" ? DefaultTheme : DarkTheme;
  const [accent, background, separator, foreground] = useCSSVariable([
    "--color-accent",
    "--color-background",
    "--color-separator",
    "--color-foreground",
  ]);
  return {
    ...base,
    colors: {
      ...base.colors,
      background: color(background, base.colors.background),
      border: color(separator, base.colors.border),
      card: color(background, base.colors.card),
      primary: color(accent, base.colors.primary),
      text: color(foreground, base.colors.text),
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
 * How much taller Wi-Fi Transfer's text is than at the default text size: its
 * three rows and its heading.
 */
function wifiTextGrowth(scale: TypeScale) {
  const base = typeScale(1);
  return (
    3 * (scale.lineHeight("body") - base.lineHeight("body")) +
    scale.lineHeight("subheadline") -
    base.lineHeight("subheadline")
  );
}

/**
 * A sheet (the queue, an edit sheet) closes with VoiceOver's escape
 * gesture, a two-finger Z, as Cancel or a swipe down would: escape goes from
 * the focused element up through its parents until one takes it. Back, so in a
 * sheet with its own stack it leaves a pushed page first. A sheet that fits its
 * content is left as it is, since a parent would change its size; those have a
 * Cancel button.
 */
function sheetLayout({
  children,
  navigation,
  options,
  route,
}: {
  children: ReactElement;
  navigation: { getState: () => { routes: { key: string; name: string }[] } };
  options: { presentation?: string; sheetAllowedDetents?: unknown };
  route: { key: string };
}) {
  const sheet =
    options.presentation === "modal" || options.presentation === "formSheet";
  if (!sheet || options.sheetAllowedDetents === "fitToContents")
    return children;
  const { routes } = navigation.getState();
  const below = routes.slice(
    0,
    routes.findIndex((each) => each.key === route.key),
  );
  return (
    <View
      collapsable={false}
      className="flex-1"
      onAccessibilityEscape={() => router.back()}
    >
      {children}
      {/* After the content: iOS finds the scroll view that expands a sheet by
          following first children, so nothing may come before it. */}
      {below.some((each) => each.name === "player") && (
        <PlayerSheetBackground
          lowestDetent={lowestDetent(options.sheetAllowedDetents)}
        />
      )}
    </View>
  );
}

/** A sheet's lowest detent, as a fraction of full height. */
function lowestDetent(detents: unknown) {
  return Array.isArray(detents) &&
    detents.every((each) => typeof each === "number")
    ? Math.min(...detents)
    : 1;
}

/**
 * A sheet over the player turns solid as it rises to full height. Without its
 * own background it's glass, which is what it should be partway up; but at full
 * height iOS swaps the glass for a material tinted by what's behind it, and
 * over the player's colors that comes out a murky green.
 */
function PlayerSheetBackground({ lowestDetent }: { lowestDetent: number }) {
  const background = useNativeColor("--color-background");
  if (background === undefined) return null;
  return <SheetBackground color={background} lowestDetent={lowestDetent} />;
}

/** The tabs, with the library's sheets over them (docs/ui.md → Editing). */
function RootStack() {
  const { height } = useWindowDimensions();
  const scale = useTypeScale();
  const wifiDetent = wifiSheetDetent(height, wifiTextGrowth(scale));
  // In light mode the glass over the dark player is a mid-gray that gray
  // text can't read on, so the queue is a solid sheet; in dark it's glass.
  const background = useNativeColor("--color-background");
  const queueBackground =
    useScheme() === "light" && background !== undefined
      ? { backgroundColor: background }
      : undefined;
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
        // Full screen over the tabs, which show as it's swiped down to close
        // (use-dismiss-drag.ts).
        options={{
          animation: "slide_from_bottom",
          presentation: "transparentModal",
        }}
      />
      <Stack.Screen
        name="queue"
        options={{
          contentStyle: queueBackground,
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
          // At the accessibility sizes it can also open all the way, should an
          // address wrap.
          sheetAllowedDetents:
            scale.accessibility && wifiDetent < 1
              ? [wifiDetent, 1]
              : [wifiDetent],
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
