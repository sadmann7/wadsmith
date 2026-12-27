import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
// These feed canvas pixels, image rendering or browser metadata, which can't read CSS tokens.
const allowed = new Set([
  "app/layout.tsx",
  "app/opengraph-image.tsx",
  "lib/map/catalog.ts",
]);
const rawColor =
  /#[0-9a-f]{3,8}\b|\b(?:oklch|oklab|lch|lab|hwb|rgba?|hsla?)\(/i;
const namedCssColor =
  /:\s*(?:[^;{}]*\s)?(?:black|white|red|green|blue|yellow|orange|gray|grey)\s*(?:;|$)/im;
// A utility follows a space or a quote, never a slash as in an import path or
// the bracket of an arbitrary property.
const colorUtility =
  /(?<![\w/[-])(bg|text|border|outline|from)-([a-z][\w-]*|\[[^\]]+\])(?:\/\d+)?(?![\w-])/g;
// Utilities with these prefixes that set something other than a color.
const otherUtilities: Record<string, RegExp> = {
  bg: /^(?:transparent|linear-to-[a-z]+)$/,
  text: /^(?:xs|sm|base|lg|xl|\dxl|left|center|right|balance|pretty|inherit|transparent|input|\[\d+px\])$/,
  border:
    /^(?:[tblrxy](?:-\d+)?|\d+|\[[\d.]+px\]|solid|dashed|dotted|transparent|collapse|separate|spacing-\d+|box)$/,
  outline: /^(?:none|transparent|offset-\d+|solid|dashed|dotted|double)$/,
  from: /^$/,
};

const css = readFileSync(join(root, "styles/globals.css"), "utf8");
const components = css.slice(css.indexOf("@layer components"));
const tokens = new Set(
  [...css.matchAll(/--color-([\w-]+):/g)].map((match) => match[1]),
);

const sources = sourceFiles(root).map((file) => ({
  file: relative(root, file),
  text: readFileSync(file, "utf8"),
}));

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.")
      ? [path]
      : [];
  });
}

describe("color tokens", () => {
  it("keeps raw CSS colors inside the theme", () => {
    expect(components.match(new RegExp(rawColor, "gi"))).toBeNull();
    expect(components.match(namedCssColor)).toBeNull();
  });

  it("keeps raw colors out of components", () => {
    const offenders = sources
      .filter(({ file, text }) => !allowed.has(file) && rawColor.test(text))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it("declares every token again where the page stays dark", () => {
    const start = css.indexOf(".game-stage,\n.scene {");
    const scope = css.slice(start, css.indexOf("\n}", start));
    const declared = (text: string) =>
      [...text.matchAll(/(--(?:color|shadow)-[\w-]+):\s*([^;]+);/g)].map(
        (match) => `${match[1]}: ${match[2].replace(/\s+/g, " ")}`,
      );
    const theme = css.slice(
      css.indexOf("@theme static"),
      css.indexOf("@theme inline"),
    );
    expect(start).toBeGreaterThan(0);
    expect(declared(scope)).toEqual(declared(theme));
  });

  it("sets the text color where the page stays dark", () => {
    const start = css.indexOf(".game-stage,\n.scene {");
    const scope = css.slice(start, css.indexOf("\n}", start));
    expect(scope).toMatch(/^\s*color: var\(--color-foreground\);$/m);
  });

  it("uses only defined color variables", () => {
    const used = [...sources.map(({ text }) => text), css].flatMap((text) => [
      ...text.matchAll(/var\(--color-([\w-]+)/g),
    ]);
    expect(
      used.map((match) => match[1]).filter((name) => !tokens.has(name)),
    ).toEqual([]);
  });

  it("uses only theme colors in class names", () => {
    const unknown = sources.flatMap(({ file, text }) =>
      [...text.matchAll(colorUtility)]
        .filter(
          ([, prefix, name]) =>
            !tokens.has(name) && !otherUtilities[prefix].test(name),
        )
        .map(([value]) => `${file}: ${value}`),
    );
    expect(unknown).toEqual([]);
  });
});

// shadcn/ui's ui-sdk-nova style, neutral base color, from https://ui.shadcn.com/r/colors/neutral.json.
const shadcnLines = {
  border: "light-dark(oklch(0.922 0 0), oklch(1 0 0 / 10%))",
  input: "light-dark(oklch(0.922 0 0), oklch(1 0 0 / 15%))",
};
const lineTokens = new Set([
  "border",
  "input",
  "line-strong",
  "ring",
  "transparent",
]);
const stateTokens = new Set([
  "primary",
  "destructive",
  "warning",
  "success",
  "info",
]);

describe("border colors", () => {
  it.each(Object.entries(shadcnLines))(
    "takes --color-%s from shadcn",
    (name, value) => {
      expect(values.get(name)).toBe(value);
    },
  );

  it("draws resting borders and rings with line or state tokens", () => {
    const utility =
      /(?<![\w/[:-])(?:border|ring|outline|divide)(?:-[trblxy])?-([a-z][\w-]*)(?:\/\d+)?(?![\w-])/g;
    const offenders = sources.flatMap(({ file, text }) =>
      [...text.matchAll(utility)]
        .filter(([, name]) => tokens.has(name))
        .filter(([, name]) => !lineTokens.has(name) && !stateTokens.has(name))
        .map(([match]) => `${file}: ${match}`),
    );
    expect(offenders).toEqual([]);
  });

  it("keeps the faint input line on borders and rings", () => {
    const inputFills = sources.flatMap(({ file, text }) =>
      [
        ...text.matchAll(
          /(?<![\w-])(?:bg|fill|stroke)-input(?![\w/-])|var\(--color-input\)/g,
        ),
      ].map(([match]) => `${file}: ${match}`),
    );
    const inputInCss = [
      ...components.matchAll(/([\w-]+):[^;{}]*var\(--color-input\)/g),
    ]
      .map((match) => match[1])
      .filter((property) => !property.startsWith("border"));
    expect([...inputFills, ...inputInCss]).toEqual([]);
  });

  it("draws borders in the stylesheet with line, state or map tokens", () => {
    const used = [
      ...components.matchAll(/border[\w-]*:[^;]*var\(--color-([\w-]+)\)/g),
    ].map((match) => match[1]);
    expect(
      used.filter(
        (name) =>
          !lineTokens.has(name) &&
          !stateTokens.has(name) &&
          !name.startsWith("map-"),
      ),
    ).toEqual([]);
  });
});

const surfaces = ["background", "card", "popover", "muted", "accent"];
const schemes = ["light", "dark"] as const;
type Scheme = (typeof schemes)[number];

describe("color contrast", () => {
  it.each(
    pairs(
      ["foreground", "muted-foreground"].flatMap((text) =>
        surfaces.map((surface): [string, string] => [text, surface]),
      ),
    ),
  )("reads %s on %s at 4.5:1 in %s", (text, surface, scheme) => {
    expect(contrast(text, surface, scheme)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(
    pairs([
      ["primary", "background"],
      ["primary", "card"],
      ["primary", "muted"],
      ["primary-foreground", "primary"],
      ["destructive", "card"],
      ["destructive", "muted"],
      ["warning", "card"],
      ["success", "card"],
      ["info", "card"],
      ["foreground", "map-sector"],
      ["foreground", "map-select-fill"],
      ["muted-foreground", "map-sector"],
      ["muted-foreground", "map-select-fill"],
    ]),
  )("reads %s on %s at 4.5:1 in %s", (text, surface, scheme) => {
    expect(contrast(text, surface, scheme)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(
    pairs([
      ["brand-shade", "background"],
      ["brand-shade", "card"],
    ]),
  )(
    "draws the logo's shaded walls on %s at 3:1 in %s",
    (front, back, scheme) => {
      expect(contrast(front, back, scheme)).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(
    pairs([
      ["ring", "background"],
      ["ring", "card"],
      ["ring", "muted"],
      ["line-strong", "background"],
      ["line-strong", "card"],
      ["line-strong", "popover"],
      ["map-wall", "map-sector"],
      ["map-wall", "map-bg"],
      ["canvas-focus", "map-bg"],
      ["canvas-focus", "map-sector"],
      ["canvas-focus", "map-grid"],
      ["map-portal", "map-sector"],
      ["map-select", "map-sector"],
      ["map-select", "map-bg"],
      ["thing-enemy", "map-sector"],
      ["thing-start", "map-sector"],
      ["thing-item", "map-sector"],
      ["thing-health", "map-sector"],
      ["map-wall", "map-select-fill"],
      ["map-select", "map-select-fill"],
      ["thing-enemy", "map-select-fill"],
      ["thing-start", "map-select-fill"],
      ["thing-item", "map-select-fill"],
      ["thing-health", "map-select-fill"],
    ]),
  )("draws %s on %s at 3:1 in %s", (front, back, scheme) => {
    expect(contrast(front, back, scheme)).toBeGreaterThanOrEqual(3);
  });

  it("rings the 3D view, which stays dark, at 3:1", () => {
    expect(contrast("canvas-focus", "void", "dark")).toBeGreaterThanOrEqual(3);
  });

  it("keeps the canvas focus ring apart from the selection", () => {
    expect(values.get("canvas-focus")).not.toMatch(/primary|ring|map-select/);
  });
});

function pairs(list: [string, string][]) {
  return schemes.flatMap((scheme) =>
    list.map(([front, back]) => [front, back, scheme] as const),
  );
}

function contrast(front: string, back: string, scheme: Scheme) {
  const [light, dark] = [
    luminance(front, scheme),
    luminance(back, scheme),
  ].toSorted((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

// OKLCH to linear sRGB, as in the CSS Color 4 spec.
function luminance(name: string, scheme: Scheme) {
  const [l, c, h] = oklchOf(name, scheme);
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const lms = [
    l + 0.3963377774 * a + 0.2158037573 * b,
    l - 0.1055613458 * a - 0.0638541728 * b,
    l - 0.0894841775 * a - 1.291485548 * b,
  ].map((value) => value ** 3);
  const rgb = [
    4.0767416621 * lms[0] - 3.3077115913 * lms[1] + 0.2309699292 * lms[2],
    -1.2684380046 * lms[0] + 2.6097574011 * lms[1] - 0.3413193965 * lms[2],
    -0.0041960863 * lms[0] - 0.7034186147 * lms[1] + 1.707614701 * lms[2],
  ].map((value) => Math.min(1, Math.max(0, value)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

const values = new Map(
  [...css.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map((match) => [
    match[1],
    match[2].replace(/\s+/g, " ").replace(/\( | \)/g, (gap) => gap.trim()),
  ]),
);

const oklch = String.raw`oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)`;

function oklchOf(name: string, scheme: Scheme): [number, number, number] {
  const value = values.get(name) ?? "";
  const reference = /^var\(--color-([\w-]+)\)$/.exec(value);
  if (reference) return oklchOf(reference[1], scheme);
  const pair = new RegExp(`^light-dark\\(${oklch}, ${oklch}\\)$`).exec(value);
  const plain = new RegExp(`^${oklch}$`).exec(value);
  const parts = pair
    ? scheme === "light"
      ? pair.slice(1, 4)
      : pair.slice(4, 7)
    : plain?.slice(1, 4);
  if (!parts) {
    throw new Error(`--color-${name} isn't an oklch() or light-dark() color.`);
  }
  return [Number(parts[0]), Number(parts[1]), Number(parts[2])];
}
