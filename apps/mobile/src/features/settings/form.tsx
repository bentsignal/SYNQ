import type { SFSymbol, SymbolViewProps } from "expo-symbols";
import type { ComponentProps, ReactNode } from "react";
import { FieldGroup, Host, ListItem, Text } from "@expo/ui";
import { HStack, Image, Text as SwiftUIText, Toggle } from "@expo/ui/swift-ui";
import {
  aspectRatio,
  frame,
  resizable,
  scrollContentBackground,
} from "@expo/ui/swift-ui/modifiers";
import { useCSSVariable } from "uniwind";

import { HeaderGlass } from "~/components/header-glass";
import { SymbolIcon } from "~/components/symbol-icon";

/** iOS's secondary label gray, for `@expo/ui` text that takes a color. */
export const SECONDARY_LABEL = "#8E8E93";

/**
 * A SwiftUI host in SYNQ's dark appearance, tinted with the accent, so
 * native controls match the theme.
 */
export function FormHost(props: ComponentProps<typeof Host>) {
  const accent = useCSSVariable("--color-accent");
  return (
    <Host
      seedColor={typeof accent === "string" ? accent : undefined}
      colorScheme="dark"
      {...props}
    />
  );
}

/**
 * A grouped native form on the app's background (SwiftUI's own is pure
 * black), filling its screen.
 */
export function Form({ children }: { children: ReactNode }) {
  return (
    <FormHost style={{ flex: 1 }} className="bg-background">
      <FieldGroup modifiers={[scrollContentBackground("hidden")]}>
        {children}
      </FieldGroup>
    </FormHost>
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
  const accent = useCSSVariable("--color-accent");
  return (
    <Toggle isOn={value} onIsOnChange={onValueChange}>
      {/* Drawn like `Row`'s leading symbol: 19 pt, in the accent. */}
      <HStack spacing={12}>
        <Image
          systemName={icon}
          color={typeof accent === "string" ? accent : undefined}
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
