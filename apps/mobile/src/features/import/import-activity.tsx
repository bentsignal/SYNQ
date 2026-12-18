import { Image, ProgressView, Text } from "@expo/ui/swift-ui";
import {
  animation,
  Animation,
  contentTransition,
  controlSize,
  font,
  foregroundStyle,
  monospacedDigit,
} from "@expo/ui/swift-ui/modifiers";

import type { ImportState } from "./queue";
import { FloatingCapsule } from "~/components/floating-capsule";
import { SECONDARY_LABEL } from "~/features/settings/form";
import { activityLine } from "./progress";
import { useImportState } from "./session";

function isFinished({ finished }: ImportState) {
  return finished;
}

/** What the line's numbers animate on. */
function shownDone({ shown }: ImportState) {
  return shown.done;
}

/**
 * A small capsule floating above the mini player while a batch imports in
 * the background, from Files or Wi-Fi: on every tab, passing touches through,
 * and gone a moment after the batch is. It floats over the screen, so it
 * can't move anything. Its count follows the batch at its own pace
 * (`stepCapsule`), so files flying through don't make the numbers flicker.
 */
export function ImportActivity() {
  const line = useImportState(activityLine);
  const finished = useImportState(isFinished);
  const done = useImportState(shownDone);
  if (line === null) return null;
  return (
    <FloatingCapsule>
      {finished ? (
        <Image systemName="checkmark" size={12} color={SECONDARY_LABEL} />
      ) : (
        <ProgressView modifiers={[controlSize("small")]} />
      )}
      <Text
        modifiers={[
          font({ textStyle: "footnote", weight: "medium" }),
          monospacedDigit(),
          foregroundStyle("#ffffff"),
          contentTransition("numericText"),
          animation(Animation.default, done),
        ]}
      >
        {line}
      </Text>
    </FloatingCapsule>
  );
}
