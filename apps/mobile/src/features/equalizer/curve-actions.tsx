import type { PasteEventPayload } from "expo-clipboard";
import type { SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { Alert, Pressable, useWindowDimensions, View } from "react-native";
import { ClipboardPasteButton } from "expo-clipboard/build/ClipboardPasteButton";
import {
  Button,
  HStack,
  RNHostView,
  Spacer,
  Alert as SwiftUIAlert,
  TextField,
} from "@expo/ui/swift-ui";
import { useCSSVariable } from "uniwind";

import type { EqualizerCurve } from "@synq/db";

import { SymbolIcon } from "~/components/symbol-icon";
import { Text, useTypeScale } from "~/components/text";
import { announce } from "~/lib/announce";
import { clipboardAvailable, copyText } from "~/lib/clipboard";
import { selectionTick } from "~/lib/haptics";
import { FLAT, presetNamed } from "./curves";
import {
  deletePreset,
  keepSharedPreset,
  savedPresetFor,
  savedPresetNamed,
  savePreset,
  useSavedPresets,
} from "./saved-presets";
import { curveText, sharedFromText } from "./share";

/** How long Copy reads "Copied" after a tap. */
const COPIED_MS = 1500;

/** The form's inset from the screen's edge to a row's content, each side. */
const ROW_INSET = 32;
const GAP = 12;

/** A button's height at the default text size. */
const PILL_HEIGHT = 44;

/**
 * Room above and below a button's label. Paste is iOS's paste control, which
 * draws nothing (a blank capsule) unless it's taller than its label with some
 * room to spare, and its label grows with the text size.
 */
const PILL_PADDING = 22;

/**
 * Every button is the same size, two to a row across the form, or one to a
 * row at the accessibility sizes, as tall as its label needs: Paste is iOS's
 * paste control, which needs a size of its own.
 */
function usePillLayout() {
  const { width } = useWindowDimensions();
  const scale = useTypeScale();
  const across = width - 2 * ROW_INSET;
  const perRow = scale.accessibility ? 1 : 2;
  return {
    /** The pills' rows: side by side, or one above another. */
    rowStyle: {
      flexDirection: perRow === 1 ? "column" : "row",
      gap: GAP,
    } as const,
    size: {
      height: Math.max(PILL_HEIGHT, scale.lineHeight("body") + PILL_PADDING),
      width: Math.floor((across - (perRow - 1) * GAP) / perRow),
    },
  };
}

function Pill({
  icon,
  label,
  size,
  onPress,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  size: { height: number; width: number };
  onPress: () => void;
}) {
  // The symbol grows with the label, as Paste's does.
  const iconSize = useTypeScale().size("body");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="bg-accent flex-row items-center justify-center gap-2 rounded-full active:opacity-70"
      style={size}
    >
      <SymbolIcon
        name={icon}
        size={iconSize}
        tintColorClassName="accent-on-accent"
      />
      <Text numberOfLines={1} className="text-body text-on-accent">
        {label}
      </Text>
    </Pressable>
  );
}

/** Saves the curve as `name`, asking first to replace a preset by that name. */
function saveAs(name: string, curve: EqualizerCurve) {
  const trimmed = name.trim();
  if (trimmed === "") return;
  const existing = savedPresetNamed(trimmed);
  if (existing === undefined) {
    savePreset(trimmed, curve);
    selectionTick();
    return;
  }
  Alert.alert(`Replace “${existing.name}”?`, undefined, [
    { style: "cancel", text: "Cancel" },
    {
      onPress: () => savePreset(trimmed, curve),
      style: "destructive",
      text: "Replace",
    },
  ]);
}

function askToDelete({ id, name }: { id: string; name: string }) {
  Alert.alert(`Delete “${name}”?`, undefined, [
    { style: "cancel", text: "Cancel" },
    {
      onPress: () => deletePreset(id),
      style: "destructive",
      text: "Delete",
    },
  ]);
}

/**
 * Save's name prompt: a SwiftUI alert, which (unlike React Native's) takes a
 * placeholder. `asked` counts the times it opened, so each opens empty.
 */
function NamePrompt({
  asked,
  open,
  onClose,
  onSave,
  children,
}: {
  asked: number;
  open: boolean;
  onClose: () => void;
  onSave: (name: string) => void;
  children: ReactNode;
}) {
  const name = useRef("");
  return (
    <SwiftUIAlert
      title="Save Preset"
      isPresented={open}
      onIsPresentedChange={(shown) => {
        if (!shown) onClose();
      }}
    >
      <SwiftUIAlert.Trigger>{children}</SwiftUIAlert.Trigger>
      <SwiftUIAlert.Actions>
        <TextField
          key={asked}
          placeholder="Preset Name"
          autoFocus
          onTextChange={(text) => {
            name.current = text;
          }}
        />
        <Button label="Cancel" role="cancel" onPress={onClose} />
        <Button
          label="Save"
          onPress={() => {
            onSave(name.current);
            name.current = "";
            onClose();
          }}
        />
      </SwiftUIAlert.Actions>
    </SwiftUIAlert>
  );
}

/**
 * Under the preset menu: Reset (to flat) and Save (as a preset, or Delete
 * when the curve is a saved one), then Copy and Paste, which share a curve as
 * text (`share.ts`). Paste is iOS's paste control, so text copied in another
 * app pastes without a permission alert.
 */
export function CurveActions({
  curve,
  onChange,
}: {
  curve: EqualizerCurve;
  onChange: (curve: EqualizerCurve) => void;
}) {
  const [accent, onAccent] = useCSSVariable([
    "--color-accent",
    "--color-on-accent",
  ]);
  const { rowStyle, size } = usePillLayout();
  const saved = savedPresetFor(useSavedPresets(), curve);
  const [copied, setCopied] = useState(false);
  /** Whether Save is asking for a name, and how many times it has. */
  const [naming, setNaming] = useState({ asked: 0, open: false });
  function copy() {
    setCopied(true);
    selectionTick();
    announce("Copied");
    setTimeout(() => setCopied(false), COPIED_MS);
    copyText(curveText(curve, saved?.name ?? presetNamed(curve))).catch(() => {
      setCopied(false);
      Alert.alert("Couldn't Copy Equalizer", "Please try again.");
    });
  }
  function paste(data: PasteEventPayload) {
    const shared = data.type === "text" ? sharedFromText(data.text) : null;
    if (shared === null) {
      Alert.alert("No Equalizer to Paste", "Copy one in SYNQ first.");
      return;
    }
    if (shared.name !== null) keepSharedPreset(shared.name, shared.curve);
    selectionTick();
    onChange(shared.curve);
  }
  function askName() {
    setNaming({ asked: naming.asked + 1, open: true });
  }
  return (
    <NamePrompt
      asked={naming.asked}
      open={naming.open}
      onClose={() => setNaming({ ...naming, open: false })}
      onSave={(name) => saveAs(name, curve)}
    >
      <HStack>
        <Spacer />
        <RNHostView matchContents>
          <View className="py-1" style={{ gap: GAP }}>
            <View style={rowStyle}>
              <Pill
                icon="arrow.counterclockwise"
                label="Reset"
                size={size}
                onPress={() => onChange(FLAT)}
              />
              {saved === undefined ? (
                <Pill
                  icon="square.and.arrow.down"
                  label="Save"
                  size={size}
                  onPress={askName}
                />
              ) : (
                <Pill
                  icon="trash"
                  label="Delete"
                  size={size}
                  onPress={() => askToDelete(saved)}
                />
              )}
            </View>
            {clipboardAvailable && (
              <View style={rowStyle}>
                <Pill
                  icon={copied ? "checkmark" : "doc.on.doc"}
                  label={copied ? "Copied" : "Copy"}
                  size={size}
                  onPress={copy}
                />
                <ClipboardPasteButton
                  acceptedContentTypes={["plain-text"]}
                  backgroundColor={typeof accent === "string" ? accent : null}
                  foregroundColor={
                    typeof onAccent === "string" ? onAccent : null
                  }
                  cornerStyle="capsule"
                  displayMode="iconAndLabel"
                  onPress={paste}
                  style={size}
                />
              </View>
            )}
          </View>
        </RNHostView>
        <Spacer />
      </HStack>
    </NamePrompt>
  );
}
