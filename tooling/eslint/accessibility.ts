import type { Rule } from "eslint";
import { defineConfig } from "eslint/config";

/**
 * Generic accessibility guards for React Native: regressions that lint can
 * see without knowing the app. They catch the obvious misses only; the
 * `accessibility` skill is how UI work gets checked for real.
 */

interface JSXName {
  type: "JSXIdentifier" | "JSXMemberExpression" | "JSXNamespacedName";
  name?: string | JSXName;
  object?: JSXName;
  property?: JSXName;
}
interface JSXAttribute {
  type: "JSXAttribute" | "JSXSpreadAttribute";
  name?: JSXName;
  value?: {
    type: string;
    value?: unknown;
    expression?: { type: string; value?: unknown };
  } | null;
}
interface JSXElement {
  type: "JSXElement";
  openingElement: { name: JSXName; attributes: JSXAttribute[] };
  children: JSXChild[];
}
interface JSXChild {
  type: string;
  value?: unknown;
  expression?: { type: string };
  openingElement?: JSXElement["openingElement"];
  children?: JSXChild[];
}

/** The element's name as written: `Pressable`, `Stack.Toolbar.Button`. */
function elementName(name: JSXName): string {
  if (name.type === "JSXMemberExpression" && name.object && name.property) {
    return `${elementName(name.object)}.${elementName(name.property)}`;
  }
  return typeof name.name === "string" ? name.name : "";
}

/** The last segment of the name: `Button` for `Stack.Toolbar.Button`. */
function baseName(element: JSXElement) {
  return elementName(element.openingElement.name).split(".").at(-1) ?? "";
}

function attribute(element: JSXElement, name: string) {
  return element.openingElement.attributes.find(
    (attr) => attr.type === "JSXAttribute" && attr.name?.name === name,
  );
}

function hasAttribute(element: JSXElement, ...names: string[]) {
  return names.some((name) => attribute(element, name) !== undefined);
}

function hasSpread(element: JSXElement) {
  return element.openingElement.attributes.some(
    (attr) => attr.type === "JSXSpreadAttribute",
  );
}

/** The attribute's literal value, `true` for a bare one, else undefined. */
function literal(attr: JSXAttribute) {
  if (attr.value === null || attr.value === undefined) return true;
  if (attr.value.type === "Literal") return attr.value.value;
  if (attr.value.expression?.type === "Literal") {
    return attr.value.expression.value;
  }
  return undefined;
}

/** Components that are tappable controls with a View's props. */
const PRESSABLES = new Set([
  "Pressable",
  "TouchableOpacity",
  "TouchableHighlight",
  "TouchableWithoutFeedback",
  "TouchableNativeFeedback",
  "PlatformPressable",
  "RectButton",
  "BorderlessButton",
  "BaseButton",
]);

const NAME_PROPS = [
  "accessibilityLabel",
  "aria-label",
  "accessibilityLabelledBy",
  "aria-labelledby",
];
const ROLE_PROPS = ["accessibilityRole", "role"];
const PRESS_PROPS = ["onPress", "onLongPress", "onPressIn", "onPressOut"];

/** Taken out of the accessibility tree on purpose, so no name or role. */
function hiddenFromAssistiveTech(element: JSXElement) {
  const accessible = attribute(element, "accessible");
  if (accessible !== undefined && literal(accessible) === false) return true;
  const hidden = ["accessibilityElementsHidden", "aria-hidden"].some((name) => {
    const attr = attribute(element, name);
    return attr !== undefined && literal(attr) === true;
  });
  const important = attribute(element, "importantForAccessibility");
  return (
    hidden ||
    (important !== undefined && literal(important) === "no-hide-descendants")
  );
}

/**
 * What a control's children say about its name: "text" when they render
 * visible text a screen reader can read (raw text, or an element named
 * like `Text`, `Label` or `Title`), "unknown" when they're computed and
 * lint can't tell, and "none" for icon-only or opaque content.
 */
function childText(children: JSXChild[]): "text" | "unknown" | "none" {
  let result: "unknown" | "none" = "none";
  for (const child of children) {
    if (child.type === "JSXText") {
      if (typeof child.value === "string" && child.value.trim() !== "") {
        return "text";
      }
    } else if (child.type === "JSXElement" && child.openingElement) {
      const name = elementName(child.openingElement.name);
      if (/(Text|Label|Title)$/.test(name)) return "text";
      const inner = childText(child.children ?? []);
      if (inner === "text") return "text";
      if (inner === "unknown") result = "unknown";
    } else if (child.type === "JSXFragment") {
      const inner = childText(child.children ?? []);
      if (inner === "text") return "text";
      if (inner === "unknown") result = "unknown";
    } else if (
      child.type === "JSXExpressionContainer" &&
      child.expression?.type !== "JSXEmptyExpression"
    ) {
      result = "unknown";
    }
  }
  return result;
}

function isPressable(element: JSXElement) {
  return (
    PRESSABLES.has(baseName(element)) ||
    (baseName(element) === "Text" && hasAttribute(element, ...PRESS_PROPS))
  );
}

/**
 * A tappable control must say what it is. Without `accessibilityRole` (or
 * `role`), a screen reader announces a `Pressable` as plain text and Voice
 * Control can't target it by its kind.
 */
const controlRole: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: { description: "Require a role on pressable controls" },
    schema: [],
  },
  create(context) {
    return {
      JSXElement(node: Rule.Node) {
        const element = node as unknown as JSXElement;
        if (!isPressable(element) || hasSpread(element)) return;
        if (hiddenFromAssistiveTech(element)) return;
        if (hasAttribute(element, ...ROLE_PROPS)) return;
        context.report({
          node,
          message: `Give this ${baseName(element)} an \`accessibilityRole\` ("button", "link", "checkbox", ...) so assistive tech says what it is.`,
        });
      },
    };
  },
};

/**
 * A control must have a name. A pressable with no visible text (an icon,
 * artwork, or a component lint can't see into) needs `accessibilityLabel`,
 * and so does an icon-only button or menu (`icon` or `systemImage` with no
 * title), or a screen reader reads the symbol's name or nothing at all.
 */
const controlName: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: { description: "Require an accessible name on controls" },
    schema: [],
  },
  create(context) {
    function report(node: Rule.Node, what: string) {
      context.report({
        node,
        message: `${what} has no accessible name. Add an \`accessibilityLabel\` that says what it does, as a person would say it ("Close", "Add to Playlist").`,
      });
    }
    return {
      JSXElement(node: Rule.Node) {
        const element = node as unknown as JSXElement;
        if (hasSpread(element) || hasAttribute(element, ...NAME_PROPS)) return;
        if (hiddenFromAssistiveTech(element)) return;
        const name = baseName(element);
        if (isPressable(element)) {
          if (childText(element.children) === "none") {
            report(node, `This ${name} shows no text and`);
          }
          return;
        }
        const iconOnly =
          hasAttribute(element, "icon", "systemImage") &&
          !hasAttribute(element, "title", "label", "children") &&
          childText(element.children) === "none";
        if (iconOnly && /(Button|Menu)$/.test(name)) {
          report(node, `This icon-only ${name}`);
        }
      },
    };
  },
};

/**
 * Text follows the reader's text size. `allowFontScaling={false}` turns
 * that off, and `maxFontSizeMultiplier` caps it; a cap is sometimes right
 * (fixed-size chrome), so it needs a disable comment that says why.
 */
const textScaling: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: { description: "Disallow turning off or capping text scaling" },
    schema: [],
  },
  create(context) {
    return {
      JSXAttribute(node: Rule.Node) {
        const attr = node as unknown as JSXAttribute;
        const name = attr.name?.name;
        if (name === "allowFontScaling" && literal(attr) !== true) {
          context.report({
            node,
            message:
              "Don't turn off text scaling: people who set a larger text size need this text to grow. Make the layout fit larger text instead.",
          });
        } else if (name === "maxFontSizeMultiplier") {
          context.report({
            node,
            message:
              "This caps how large the text can grow. Let it scale and make the layout fit; if a cap is really needed, disable this rule on the line and say why after `--`.",
          });
        }
      },
      "AssignmentExpression[right.value=false] > MemberExpression.left[property.name='allowFontScaling']"(
        node: Rule.Node,
      ) {
        context.report({
          node,
          message:
            "Don't turn off text scaling for every Text: people who set a larger text size need the app's text to grow.",
        });
      },
    };
  },
};

export const accessibilityPlugin = {
  rules: {
    "control-name": controlName,
    "control-role": controlRole,
    "text-scaling": textScaling,
  },
};

export const accessibilityConfig = defineConfig({
  files: ["**/*.tsx", "**/*.jsx"],
  plugins: { accessibility: accessibilityPlugin },
  rules: {
    "accessibility/control-name": "error",
    "accessibility/control-role": "error",
    "accessibility/text-scaling": "error",
  },
});
