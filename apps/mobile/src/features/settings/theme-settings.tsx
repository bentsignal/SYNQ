import type { SymbolViewProps } from "expo-symbols";
import { View } from "react-native";
import { Button, RNHostView, Row as UIRow } from "@expo/ui";
import {
  accessibilityAddTraits,
  accessibilityElement,
  accessibilityLabel,
} from "@expo/ui/swift-ui/modifiers";

import type { AppearanceMode } from "~/features/preferences/apply-theme";
import type { ThemeId } from "~/features/preferences/themes";
import { useScheme } from "~/components/native-host";
import { SymbolIcon } from "~/components/symbol-icon";
import { crossfadeAppearance } from "~/features/preferences/appearance-fade";
import { useContrast } from "~/features/preferences/contrast";
import { accentFor } from "~/features/preferences/palette";
import { setPreference, usePreference } from "~/features/preferences/store";
import { THEMES } from "~/features/preferences/themes";
import { selectionTick } from "~/lib/haptics";
import { CheckRow, FormSection } from "./form";

const APPEARANCES = [
  { icon: "circle.lefthalf.filled", label: "Automatic", mode: "automatic" },
  { icon: "sun.max", label: "Light", mode: "light" },
  { icon: "moon", label: "Dark", mode: "dark" },
] as const satisfies readonly {
  icon: SymbolViewProps["name"];
  label: string;
  mode: AppearanceMode;
}[];

/** Automatic (the system's), Light, or Dark. */
export function AppearanceChoices() {
  const appearance = usePreference("appearance");
  function choose(mode: AppearanceMode) {
    if (mode === appearance) return;
    selectionTick();
    crossfadeAppearance(() => setPreference("appearance", mode));
  }
  return (
    <FormSection title="Appearance">
      {APPEARANCES.map((option) => (
        <CheckRow
          key={option.mode}
          icon={option.icon}
          label={option.label}
          checked={appearance === option.mode}
          onPress={() => choose(option.mode)}
        />
      ))}
    </FormSection>
  );
}

function Swatch({
  color,
  name,
  selected,
  onPress,
}: {
  color: string;
  name: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      variant="text"
      onPress={onPress}
      modifiers={[
        accessibilityElement("ignore"),
        accessibilityLabel(`${name} theme`),
        accessibilityAddTraits(
          selected ? ["isButton", "isSelected"] : ["isButton"],
        ),
      ]}
    >
      <RNHostView matchContents>
        <View
          className="size-[38px] items-center justify-center rounded-full border-2"
          style={{ borderColor: selected ? color : "transparent" }}
        >
          <View
            className="size-[29px] items-center justify-center rounded-full"
            style={{ backgroundColor: color }}
          >
            {selected && (
              <SymbolIcon
                name="checkmark"
                size={12}
                weight="bold"
                tintColorClassName="accent-on-accent"
              />
            )}
          </View>
        </View>
      </RNHostView>
    </Button>
  );
}

/** The accent colors, as they look in the current scheme and contrast. */
export function ColorChoices() {
  const theme = usePreference("theme");
  const scheme = useScheme();
  const contrast = useContrast();
  function choose(id: ThemeId) {
    if (id === theme) return;
    selectionTick();
    setPreference("theme", id);
  }
  return (
    <FormSection title="Color">
      <UIRow spacing={2}>
        {THEMES.map((option) => (
          <Swatch
            key={option.id}
            color={accentFor(option.id, scheme, contrast)}
            name={option.name}
            selected={theme === option.id}
            onPress={() => choose(option.id)}
          />
        ))}
      </UIRow>
    </FormSection>
  );
}
