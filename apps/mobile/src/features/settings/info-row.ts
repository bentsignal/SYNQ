import {
  accessibilityLabel,
  accessibilityRemoveTraits,
  accessibilityValue,
} from "@expo/ui/swift-ui/modifiers";

/**
 * `ListItem` modifiers for a row that only shows something (Status,
 * Connected): `ListItem` is a button, and the value beside the name is drawn
 * where VoiceOver can't read it, so the row says both and isn't a button.
 */
export function infoRow(label: string, value?: string) {
  return [
    accessibilityLabel(label),
    ...(value === undefined ? [] : [accessibilityValue(value)]),
    accessibilityRemoveTraits(["isButton"]),
  ];
}
