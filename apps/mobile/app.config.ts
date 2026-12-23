import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * `APP_VARIANT=development` builds "SYNQ Dev": its own bundle ID, name,
 * scheme, and icon, so it installs next to the App Store app. Every
 * development binary uses it: the simulator and phone dev clients
 * (scripts/sim.sh, scripts/phone.sh). Only store builds are SYNQ. See
 * apps/mobile/README.md.
 */
const dev = process.env.APP_VARIANT === "development";

/**
 * The phone test of updating from 2.5.2 (the `upgrade-test` profile): still
 * SYNQ Dev's bundle ID, so the App Store app is left alone, but with the name
 * and icon a real update would bring.
 */
const upgradeTest = process.env.SYNQ_UPGRADE_TEST === "1";

const EAS_PROJECT_ID = "df86bb9d-1587-48b7-a40e-85a09eee2a72";

/**
 * The iOS runtime version: an over-the-air update reaches only the
 * binaries built with the same one. Updates are only hotfixes, built from
 * the tag of the store build they fix. A store build whose native code
 * differs from the previous store build's raises it before building
 * (docs/releasing.md), so a hotfix never reaches native code it wasn't
 * built against. 3.0 starts at `ios-1`; raise it to `ios-2` and so on.
 */
const RUNTIME_VERSION = "ios-2";

/**
 * The 2.5.2 app icons, registered as iOS alternate icons under the names
 * 2.5.2 gave them. iOS remembers someone's choice by name, so these names
 * must never change. SYNQ's primary icon, `synq`, is `icon-blue` again under
 * its own name, and SYNQ Dev's is `synq-dev` (assets/icons/README.md).
 */
const ALTERNATE_ICONS = [
  "icon-blue",
  "icon-mint",
  "icon-red",
  "icon-yellow",
  "icon-purple",
  "icon-orange",
  "icon-pink",
].map((name) => `./assets/icons/${name}.icon`);

/**
 * Whether every build carries the CarPlay audio entitlement. Apple has
 * granted it, and it's on both App IDs (SYNQ and SYNQ Dev). `false` would put
 * it only in simulator builds (plugins/with-carplay.cjs).
 */
const CARPLAY_ENTITLEMENT = true;

/**
 * SYNQ is said "sync". Siri needs telling (plugins/with-siri.cjs), and SYNQ
 * Dev mustn't answer to plain "Sync": it sits beside the App Store app.
 */
const SPOKEN_NAME = dev
  ? { name: "Sync Dev", soundsLike: "sink dev" }
  : { name: "Sync", soundsLike: "sink" };

/**
 * The app's background in dark mode, behind every screen and the splash
 * (src/features/preferences/palette.ts).
 */
const BACKGROUND = "#141414";
/** The splash in light mode, the light background. */
const LIGHT_BACKGROUND = "#ffffff";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: upgradeTest ? "SYNQ 3.0" : dev ? "SYNQ Dev" : "SYNQ",
  slug: "synq",
  owner: "directedbyshawn",
  scheme: dev ? "synq-dev" : "synq",
  version: "3.7.0",
  orientation: "portrait",
  icon: dev ? "./assets/icons/synq-dev.png" : "./assets/icons/icon-blue.png",
  // Light or dark, following the system.
  userInterfaceStyle: "automatic",
  backgroundColor: BACKGROUND,
  platforms: ["ios"],
  // Over-the-air updates (EAS Update) reach only binaries with the same
  // runtime version. Each build profile has its own channel (eas.json).
  updates: {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
    checkAutomatically: "ON_LOAD",
    fallbackToCacheTimeout: 0,
  },
  ios: {
    // Liquid Glass, from Icon Composer documents (assets/icons/README.md).
    icon:
      dev && !upgradeTest
        ? "./assets/icons/synq-dev.icon"
        : "./assets/icons/synq.icon",
    bundleIdentifier: dev
      ? "com.directedbyshawn.synq.dev"
      : "com.directedbyshawn.synq",
    runtimeVersion: RUNTIME_VERSION,
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      // Playback continues in the background and on the lock screen.
      UIBackgroundModes: ["audio"],
      // 2.5.2 showed its Documents folder in the Files app; keep it there.
      UIFileSharingEnabled: true,
      LSSupportsOpeningDocumentsInPlace: true,
      // Wi-Fi Transfer runs a web server on the local network once it's been used,
      // and a download server may be on the local network.
      NSLocalNetworkUsageDescription:
        "SYNQ uses your local network for Wi-Fi Transfer and for download servers on your network.",
    },
  },
  plugins: [
    // iOS 26 and later: the app is built for Liquid Glass only. Same iPhones
    // as iOS 26 itself (iPhone 11 and later, SE 2nd generation and later).
    ["expo-build-properties", { ios: { deploymentTarget: "26.0" } }],
    // CarPlay's scene and entitlement (modules/synq-carplay). Early, so its
    // simulator entitlements include every later plugin's.
    ["./plugins/with-carplay.cjs", { entitlement: CARPLAY_ENTITLEMENT }],
    // Adopts the UIScene life cycle the iOS 27 SDK requires; remove with SDK 58.
    "./plugins/with-ios-scene-lifecycle.cjs",
    // Siri plays the library, even with the app closed (modules/synq-siri).
    ["./plugins/with-siri.cjs", { spokenName: SPOKEN_NAME }],
    ["./plugins/with-alternate-icons.cjs", { icons: ALTERNATE_ICONS }],
    // Strips the prebuilt frameworks' symbol tables from Release builds.
    "./plugins/with-stripped-frameworks.cjs",
    "expo-router",
    // Playback in the background and on the lock screen (packages/audio).
    "@synq/audio",
    // Download's server addresses, in the Keychain. No Face ID, so no prompt.
    ["expo-secure-store", { faceIDPermission: false }],
    [
      "expo-splash-screen",
      {
        // No logo: the app starts fast enough that one only flickers. The
        // color matches the app background, which fades in over it.
        backgroundColor: LIGHT_BACKGROUND,
        dark: { backgroundColor: BACKGROUND },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    eas: { projectId: EAS_PROJECT_ID },
  },
});
