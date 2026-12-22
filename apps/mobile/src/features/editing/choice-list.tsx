import { router, Stack } from "expo-router";
import {
  Button,
  HStack,
  Image,
  List,
  Section,
  Spacer,
  Text,
  VStack,
} from "@expo/ui/swift-ui";
import {
  accessibilityAddTraits,
  accessibilityHidden,
  buttonStyle,
  contentShape,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  listStyle,
  shapes,
} from "@expo/ui/swift-ui/modifiers";

import { matchesSearch } from "@synq/db";

import type { Pick } from "./pick";
import { NativeHost, useNativeColor } from "~/components/native-host";
import { useTypeScale } from "~/components/text";
import { useSearchText } from "~/features/search/use-search-query";
import { pickKey } from "./pick";

/** A choice's name and detail, each up to `lines` lines. */
function ChoiceText({
  label,
  detail,
  lines,
}: {
  label: string;
  detail?: string;
  lines: number;
}) {
  return (
    <>
      <Text modifiers={[lineLimit(lines)]}>{label}</Text>
      {detail !== undefined && (
        <Text
          modifiers={[
            lineLimit(lines),
            font({ textStyle: "subheadline" }),
            foregroundStyle({ style: "secondary", type: "hierarchical" }),
          ]}
        >
          {detail}
        </Text>
      )}
    </>
  );
}

function ChoiceRow({
  label,
  detail,
  checked,
  onPress,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onPress: () => void;
}) {
  const accent = useNativeColor("--color-accent");
  const scale = useTypeScale();
  const lines = scale.lines(1, 3);
  return (
    <Button
      modifiers={[
        buttonStyle("plain"),
        // The checkmark, said the way VoiceOver says a chosen row.
        accessibilityAddTraits(checked ? ["isSelected"] : []),
      ]}
      onPress={onPress}
    >
      {/* The whole row takes the tap, not just the name. */}
      <HStack
        modifiers={[
          frame({ maxWidth: Infinity }),
          contentShape(shapes.rectangle()),
        ]}
      >
        {/* Side by side, or the detail under the name at the accessibility sizes. */}
        {scale.accessibility ? (
          <VStack alignment="leading">
            <ChoiceText label={label} detail={detail} lines={lines} />
          </VStack>
        ) : (
          <ChoiceText label={label} detail={detail} lines={lines} />
        )}
        <Spacer />
        {checked && (
          <Image
            systemName="checkmark"
            size={15}
            color={accent ?? "primary"}
            modifiers={[accessibilityHidden(true)]}
          />
        )}
      </HStack>
    </Button>
  );
}

function NewButton({ noun, onPress }: { noun: string; onPress: () => void }) {
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        icon="plus"
        accessibilityLabel={`New ${noun}`}
        onPress={onPress}
      />
    </Stack.Toolbar>
  );
}

function detailOf(
  pick: Pick,
  options: readonly { id: number; detail?: string }[],
) {
  return "id" in pick
    ? options.find((option) => option.id === pick.id)?.detail
    : "New";
}

/**
 * Picks artists or albums for an edit sheet: the chosen ones first, in
 * credit order (the first album is the song's primary one), then every
 * other, filtered by the bar's search field. The bar's `plus` opens the
 * sheet that creates one. Typing a name that isn't there also offers it as a
 * new one; `canAddNamed` can offer one that is, for albums, where two can
 * share a name. `single` (a song's album) keeps one choice: picking one
 * replaces it and goes back to the form.
 */
export function ChoiceList({
  noun,
  options,
  picked,
  single = false,
  canAddNamed,
  onChange,
  onNew,
}: {
  /** "Artist" or "Album", for the search field and the New row. */
  noun: string;
  options: readonly {
    id: number;
    name: string;
    detail?: string;
    artworkVersion?: number | null;
    artworkPath?: string | null;
  }[];
  picked: readonly Pick[];
  single?: boolean;
  canAddNamed?: (name: string) => boolean;
  onChange: (picked: Pick[]) => void;
  onNew: () => void;
}) {
  const search = useSearchText();
  const typed = search.query.trim();
  const pickedKeys = new Set(picked.map(pickKey));
  const others = options.filter(
    (option) =>
      !pickedKeys.has(pickKey(option)) && matchesSearch(typed, [option.name]),
  );
  function sameName(option: { name: string }) {
    return option.name.toLowerCase() === typed.toLowerCase();
  }
  const exists =
    typed === "" ||
    picked.some((pick) => !("id" in pick) && sameName(pick)) ||
    (canAddNamed === undefined
      ? [...options, ...picked].some(sameName)
      : !canAddNamed(typed));
  function choose(pick: Pick) {
    onChange(single ? [pick] : [...picked, pick]);
    if (single) router.back();
  }
  return (
    <>
      <NewButton noun={noun} onPress={onNew} />
      <Stack.SearchBar
        placeholder={`Search or Add ${noun}`}
        onChangeText={(event) => search.onChangeText(event.nativeEvent.text)}
        onCancelButtonPress={search.clear}
      />
      <NativeHost style={{ flex: 1 }}>
        <List modifiers={[listStyle("insetGrouped")]}>
          {!exists && (
            <Section>
              <Button
                label={`New ${noun} “${typed}”`}
                systemImage="plus.circle.fill"
                onPress={() => choose({ name: typed })}
              />
            </Section>
          )}
          {picked.length > 0 && (
            <Section title="Chosen">
              {picked.map((pick) => (
                <ChoiceRow
                  key={pickKey(pick)}
                  label={pick.name}
                  detail={detailOf(pick, options)}
                  checked
                  onPress={() =>
                    onChange(
                      picked.filter(
                        (other) => pickKey(other) !== pickKey(pick),
                      ),
                    )
                  }
                />
              ))}
            </Section>
          )}
          {others.length > 0 && (
            <Section title={`All ${noun}s`}>
              {others.map((option) => (
                <ChoiceRow
                  key={option.id}
                  label={option.name}
                  detail={option.detail}
                  checked={false}
                  onPress={() => choose(option)}
                />
              ))}
            </Section>
          )}
        </List>
      </NativeHost>
    </>
  );
}
