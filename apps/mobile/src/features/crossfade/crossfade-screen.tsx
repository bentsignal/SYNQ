import { useState } from "react";
import {
  Form,
  HStack,
  Section,
  Slider,
  Spacer,
  Text,
  Toggle,
  VStack,
} from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  accessibilityValue,
  foregroundStyle,
  monospacedDigit,
  scrollContentBackground,
} from "@expo/ui/swift-ui/modifiers";

import { NativeHost, useNativeColor } from "~/components/native-host";
import { clampSeconds, CROSSFADE_SECONDS } from "./settings";
import { setCrossfade, useCrossfade } from "./store";

/** "6 s" on screen, "6 seconds" to VoiceOver. */
function spoken(seconds: number) {
  return seconds === 1 ? "1 second" : `${seconds} seconds`;
}

/**
 * How long songs overlap. The value follows a drag as it moves and is
 * saved when it ends, so native changes the fade once.
 */
function DurationRow({ seconds }: { seconds: number }) {
  const [dragging, setDragging] = useState<number | null>(null);
  const shown = dragging ?? seconds;
  return (
    <VStack alignment="leading" spacing={8}>
      <HStack>
        <Text>Duration</Text>
        <Spacer />
        <Text
          modifiers={[
            monospacedDigit(),
            foregroundStyle({ style: "secondary", type: "hierarchical" }),
          ]}
        >
          {`${shown} s`}
        </Text>
      </HStack>
      <Slider
        value={shown}
        min={CROSSFADE_SECONDS.min}
        max={CROSSFADE_SECONDS.max}
        step={1}
        onValueChange={(value) => setDragging(clampSeconds(value))}
        onEditingChanged={(editing) => {
          if (editing) return;
          if (dragging !== null) setCrossfade({ seconds: dragging });
          setDragging(null);
        }}
        modifiers={[
          accessibilityLabel("Crossfade duration"),
          accessibilityValue(spoken(shown)),
        ]}
      />
    </VStack>
  );
}

/** Settings → Crossfade. */
export function CrossfadeScreen() {
  const { enabled, seconds, gaplessAlbums } = useCrossfade();
  // The other settings screens' grouped background (settings/form.tsx).
  const background = useNativeColor("--color-background-grouped");
  return (
    <NativeHost style={{ backgroundColor: background, flex: 1 }}>
      <Form modifiers={[scrollContentBackground("hidden")]}>
        <Section>
          <Toggle
            label="Crossfade"
            isOn={enabled}
            onIsOnChange={(on) => setCrossfade({ enabled: on })}
          />
        </Section>
        {enabled && (
          <Section>
            <DurationRow seconds={seconds} />
            <Toggle
              label="Keep Albums Gapless"
              isOn={gaplessAlbums}
              onIsOnChange={(on) => setCrossfade({ gaplessAlbums: on })}
            />
          </Section>
        )}
      </Form>
    </NativeHost>
  );
}
