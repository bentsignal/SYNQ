import { Linking } from "react-native";
import * as Application from "expo-application";
import { useRouter } from "expo-router";
import { FieldGroup, Text } from "@expo/ui";

import { supportsCrossfade, supportsEqualizer } from "@synq/audio";

import { useNativeColor } from "~/components/native-host";
import { useCrossfade } from "~/features/crossfade/store";
import { setPreference, usePreference } from "~/features/preferences/store";
import { contactSupport } from "~/features/support/contact-support";
import { FormSection, Row, SwitchRow } from "./form";
import { useAppIcon } from "./use-app-icon";

const LINKS = {
  discord: "https://discord.gg/KwC24St29g",
  instagram: "https://instagram.com/bentsignal",
  review: "https://apps.apple.com/app/id6624313712?action=write-review",
  source: "https://github.com/bentsignal/SYNQ",
  x: "https://x.com/bentsignal",
};

export function AppearanceSection() {
  const router = useRouter();
  const appIcon = useAppIcon();
  return (
    <FormSection title="Appearance">
      <Row
        icon="paintpalette"
        label="Theme"
        onPress={() => router.push("/settings/theme")}
      />
      {appIcon.available && (
        <Row
          icon="app.badge"
          label="App Icon"
          onPress={() => router.push("/settings/app-icon")}
        />
      )}
    </FormSection>
  );
}

export function PlaybackSection() {
  const router = useRouter();
  const haptics = usePreference("haptics");
  const crossfade = useCrossfade();
  return (
    <FormSection title="Playback">
      {supportsEqualizer && (
        <Row
          icon="slider.vertical.3"
          label="Equalizer"
          onPress={() => router.push("/settings/equalizer")}
        />
      )}
      {supportsCrossfade && (
        <Row
          icon="arrow.triangle.merge"
          label="Crossfade"
          detail={crossfade.enabled ? `${crossfade.seconds} s` : "Off"}
          onPress={() => router.push("/settings/crossfade")}
        />
      )}
      <SwitchRow
        icon="iphone.radiowaves.left.and.right"
        label="Haptics"
        value={haptics}
        onValueChange={(on) => setPreference("haptics", on)}
      />
    </FormSection>
  );
}

export function LibrarySection() {
  const router = useRouter();
  return (
    <FormSection title="Library">
      <Row
        icon="externaldrive"
        label="Backup & Restore"
        onPress={() => router.push("/settings/backup")}
      />
    </FormSection>
  );
}

function openSocial(url: string) {
  void Linking.openURL(url);
}

function version() {
  const name = Application.nativeApplicationVersion ?? "";
  const build = Application.nativeBuildVersion;
  return build ? `SYNQ ${name} (${build})` : `SYNQ ${name}`;
}

export function AboutSection() {
  const muted = useNativeColor("--color-muted");
  return (
    <FormSection title="SYNQ">
      <Row
        icon="star"
        label="Rate SYNQ"
        trailing="external"
        onPress={() => void Linking.openURL(LINKS.review)}
      />
      <Row
        icon="envelope"
        label="Contact Support"
        trailing="external"
        onPress={contactSupport}
      />
      <Row
        icon="chevron.left.forwardslash.chevron.right"
        label="Source Code"
        trailing="external"
        onPress={() => openSocial(LINKS.source)}
      />
      <Row
        icon="at"
        label="X"
        trailing="external"
        onPress={() => openSocial(LINKS.x)}
      />
      <Row
        icon="camera"
        label="Instagram"
        trailing="external"
        onPress={() => openSocial(LINKS.instagram)}
      />
      <Row
        icon="bubble.left.and.bubble.right"
        label="Discord"
        trailing="external"
        onPress={() => openSocial(LINKS.discord)}
      />
      <FieldGroup.SectionFooter>
        <Text textStyle={{ color: muted, fontSize: 13 }}>{version()}</Text>
      </FieldGroup.SectionFooter>
    </FormSection>
  );
}
