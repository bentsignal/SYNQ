import { requireOptionalNativeModule } from "expo";

// Loaded optionally, like haptics: a build without expo-clipboard keeps
// running this JavaScript and hides what needs it (`clipboardAvailable`).
// Pasting is iOS's paste control (expo-clipboard's `ClipboardPasteButton`,
// imported from its own file so this module isn't required eagerly), which
// needs no permission alert.

interface ClipboardModule {
  setStringAsync: (text: string, options: object) => Promise<boolean>;
}

const clipboard = requireOptionalNativeModule<ClipboardModule>("ExpoClipboard");

export const clipboardAvailable = clipboard !== null;

export function copyText(text: string) {
  return clipboard?.setStringAsync(text, {}) ?? Promise.resolve(false);
}
