import type { PasteEventPayload } from "expo-clipboard";
import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { ClipboardPasteButton } from "expo-clipboard/build/ClipboardPasteButton";
import { HStack, RNHostView, Spacer } from "@expo/ui/swift-ui";
import { useCSSVariable } from "uniwind";

import type { EqualizerCurve } from "@synq/db";

import { SymbolIcon } from "~/components/symbol-icon";
import { copyText } from "~/lib/clipboard";
import { selectionTick } from "~/lib/haptics";
import { curveFromText, curveText } from "./share";

/** How long Copy reads "Copied" after a tap. */
const COPIED_MS = 1500;

/** Copy and Paste are the same size: Paste is iOS's paste control. */
const PILL = { height: 40, width: 136 };

/**
 * Copy puts the curve on the clipboard as text to send someone (`share.ts`);
 * Paste plays and saves a curve copied that way. Paste is iOS's paste
 * control, so text copied in another app pastes without a permission alert.
 */
export function CopyPasteRow({
  curve,
  onPaste,
}: {
  curve: EqualizerCurve;
  onPaste: (curve: EqualizerCurve) => void;
}) {
  const [accent, background] = useCSSVariable([
    "--color-accent",
    "--color-background",
  ]);
  const [copied, setCopied] = useState(false);
  function copy() {
    setCopied(true);
    selectionTick();
    setTimeout(() => setCopied(false), COPIED_MS);
    copyText(curveText(curve)).catch(() => {
      setCopied(false);
      Alert.alert("Couldn't Copy Equalizer", "Please try again.");
    });
  }
  function paste(data: PasteEventPayload) {
    const pasted = data.type === "text" ? curveFromText(data.text) : null;
    if (pasted === null) {
      Alert.alert("No Equalizer to Paste", "Copy one in SYNQ first.");
      return;
    }
    selectionTick();
    onPaste(pasted);
  }
  return (
    <HStack>
      <Spacer />
      <RNHostView matchContents>
        <View className="flex-row gap-3 py-1">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copied ? "Copied" : "Copy"}
            onPress={copy}
            className="bg-accent flex-row items-center justify-center gap-2 rounded-full active:opacity-70"
            style={PILL}
          >
            <SymbolIcon
              name={copied ? "checkmark" : "doc.on.doc"}
              size={17}
              tintColorClassName="accent-background"
            />
            <Text className="text-background text-[17px] font-medium">
              {copied ? "Copied" : "Copy"}
            </Text>
          </Pressable>
          <ClipboardPasteButton
            acceptedContentTypes={["plain-text"]}
            backgroundColor={typeof accent === "string" ? accent : null}
            foregroundColor={typeof background === "string" ? background : null}
            cornerStyle="capsule"
            displayMode="iconAndLabel"
            onPress={paste}
            style={PILL}
          />
        </View>
      </RNHostView>
      <Spacer />
    </HStack>
  );
}
