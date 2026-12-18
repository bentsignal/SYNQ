import { AccessibilityInfo } from "react-native";

/**
 * Says a result VoiceOver users can't see, such as "Added to Queue": a toast,
 * or a row that quietly changed. Queued behind whatever VoiceOver is saying,
 * so it doesn't cut off the action's own name. Silent without VoiceOver.
 */
export function announce(text: string) {
  AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
}
