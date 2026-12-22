import type { SFSymbol, SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { FieldGroup, ListItem, Text } from "@expo/ui";
import { HStack, Image, Text as SwiftUIText, Toggle } from "@expo/ui/swift-ui";
import {
  accessibilityAddTraits,
  aspectRatio,
  frame,
  resizable,
  scrollContentBackground,
} from "@expo/ui/swift-ui/modifiers";

import { HeaderGlass } from "~/components/header-glass";
import { NativeHost, useNativeColor } from "~/components/native-host";
import { SymbolIcon } from "~/components/symbol-icon";

/**
 * A grouped native form on the app's grouped background (SwiftUI's own is
 * pure black in dark mode), filling its screen.
 */
export function Form({ children }: { children: ReactNode }) {
  const background = useNativeColor("--color-background-grouped");
  return (
    <NativeHost style={{ backgroundColor: background, flex: 1 }}>
      <FieldGroup modifiers={[scrollContentBackground("hidden")]}>
        {children}
      </FieldGroup>
    </NativeHost>
  );
}

/**
 * A form section, its title in `muted`: SwiftUI's own header gray is about
 * 3.3:1 on the light grouped background.
 */
export function FormSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const muted = useNativeColor("--color-muted");
  return (
    <FieldGroup.Section>
      <FieldGroup.SectionHeader>
        <Text textStyle={{ color: muted }}>{title}</Text>
      </FieldGroup.SectionHeader>
      {children}
    </FieldGroup.Section>
  );
}

/** `Form` under `RootTabTitle`, with its glass bar. */
export function RootTabForm({ children }: { children: ReactNode }) {
  return (
    <>
      <Form>{children}</Form>
      <HeaderGlass />
    </>
  );
}

function Chevron() {
  return (
    <SymbolIcon
      name="chevron.right"
      size={13}
      weight="semibold"
      tintColorClassName="accent-subtle"
    />
  );
}

/**
 * A form row: an accent symbol, its label, an optional detail, and (when
 * it opens something) a chevron or an outward arrow.
 */
export function Row({
  icon,
  label,
  detail,
  trailing = "chevron",
  onPress,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  detail?: string;
  trailing?: "chevron" | "external" | "none";
  onPress?: () => void;
}) {
  return (
    <ListItem
      leading={
        <SymbolIcon name={icon} size={19} tintColorClassName="accent-accent" />
      }
      trailing={
        trailing === "chevron" ? (
          <Chevron />
        ) : trailing === "external" ? (
          <SymbolIcon
            name="arrow.up.right"
            size={12}
            weight="semibold"
            tintColorClassName="accent-subtle"
          />
        ) : undefined
      }
      supportingText={detail}
      onPress={onPress}
    >
      <Text>{label}</Text>
    </ListItem>
  );
}

/**
 * A form row with an accent symbol and a switch, like `Row`. A SwiftUI
 * `Toggle` whose label is the row, so VoiceOver reads "Haptics, switch, on"
 * and Voice Control knows it by name; a `ListItem` is a button, which hid the
 * switch inside it.
 */
export function SwitchRow({
  icon,
  label,
  value,
  onValueChange,
}: {
  icon: SFSymbol;
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const accent = useNativeColor("--color-accent");
  return (
    <Toggle isOn={value} onIsOnChange={onValueChange}>
      {/* Drawn like `Row`'s leading symbol: 19 pt, in the accent. */}
      <HStack spacing={12}>
        <Image
          systemName={icon}
          color={accent}
          modifiers={[
            resizable(),
            aspectRatio({ contentMode: "fit" }),
            frame({ height: 19, width: 19 }),
          ]}
        />
        <SwiftUIText>{label}</SwiftUIText>
      </HStack>
    </Toggle>
  );
}

/** One of a few choices: a form row with an accent symbol, checked when chosen. */
export function CheckRow({
  icon,
  label,
  checked,
  onPress,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  checked: boolean;
  onPress: () => void;
}) {
  return (
    <ListItem
      leading={
        <SymbolIcon name={icon} size={19} tintColorClassName="accent-accent" />
      }
      trailing={
        checked ? (
          <SymbolIcon
            name="checkmark"
            size={15}
            weight="semibold"
            tintColorClassName="accent-accent"
          />
        ) : undefined
      }
      onPress={onPress}
      modifiers={[
        accessibilityAddTraits(
          checked ? ["isButton", "isSelected"] : ["isButton"],
        ),
      ]}
    >
      <Text>{label}</Text>
    </ListItem>
  );
}
