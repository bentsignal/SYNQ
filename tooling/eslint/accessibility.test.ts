import { describe, it } from "node:test";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";

import { accessibilityPlugin } from "./accessibility.ts";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const { rules } = accessibilityPlugin;

tester.run("control-role", rules["control-role"], {
  valid: [
    `<Pressable accessibilityRole="button" onPress={go}><Text>Play</Text></Pressable>`,
    `<Pressable role="link" onPress={go}><Text>Artist</Text></Pressable>`,
    `<Pressable {...props} />`,
    `<Pressable accessible={false} onPress={dismiss} />`,
    `<Text>Not a control</Text>`,
    `<Text accessibilityRole="link" onPress={go}>Artist</Text>`,
  ],
  invalid: [
    {
      code: `<Pressable onPress={go}><Text>Play</Text></Pressable>`,
      errors: 1,
    },
    { code: `<TouchableOpacity onPress={go} />`, errors: 1 },
    { code: `<Text onPress={go}>Artist</Text>`, errors: 1 },
  ],
});

tester.run("control-name", rules["control-name"], {
  valid: [
    `<Pressable accessibilityRole="button"><Text>Play</Text></Pressable>`,
    `<Pressable><View><Text className="x">Try Again</Text></View></Pressable>`,
    `<Pressable>Shuffle</Pressable>`,
    `<Pressable accessibilityLabel="Close"><SymbolIcon name="xmark" /></Pressable>`,
    `<Pressable aria-label="Close"><SymbolIcon name="xmark" /></Pressable>`,
    `<Pressable>{children}</Pressable>`,
    `<Pressable><RowTitle>{song.title}</RowTitle></Pressable>`,
    `<Pressable {...rest}><SymbolIcon name="xmark" /></Pressable>`,
    `<Stack.Toolbar.Button icon="xmark" accessibilityLabel="Close" onPress={close} />`,
    `<Stack.Toolbar.Menu icon="ellipsis" title="More" />`,
    `<Button systemImage="plus" label="Add" onPress={add} />`,
    `<Button systemImage="plus">Add</Button>`,
    `<SymbolIcon name="plus" icon="plus" />`,
  ],
  invalid: [
    {
      code: `<Pressable accessibilityRole="button" onPress={close}><SymbolIcon name="xmark" /></Pressable>`,
      errors: 1,
    },
    { code: `<Pressable onPress={play}><Artwork /></Pressable>`, errors: 1 },
    { code: `<Pressable onPress={play} />`, errors: 1 },
    {
      code: `<Stack.Toolbar.Button icon="xmark" onPress={close} />`,
      errors: 1,
    },
    { code: `<Stack.Toolbar.Menu icon="ellipsis" />`, errors: 1 },
    { code: `<Button systemImage="plus" onPress={add} />`, errors: 1 },
  ],
});

tester.run("text-scaling", rules["text-scaling"], {
  valid: [
    `<Text>Title</Text>`,
    `<Text allowFontScaling>Title</Text>`,
    `<Text allowFontScaling={true}>Title</Text>`,
    `Text.defaultProps.allowFontScaling = true;`,
  ],
  invalid: [
    { code: `<Text allowFontScaling={false}>Title</Text>`, errors: 1 },
    { code: `<TextInput allowFontScaling={scales} />`, errors: 1 },
    { code: `<Text maxFontSizeMultiplier={1.5}>Title</Text>`, errors: 1 },
    { code: `Text.defaultProps.allowFontScaling = false;`, errors: 1 },
  ],
});
