import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const css = readFileSync(join(root, "styles/globals.css"), "utf8");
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

const colorProperty =
  /color|background|border|outline|box-shadow|fill|stroke|shadow/;

describe("control transitions", () => {
  it("fades colors only through transition-control", () => {
    const offenders = sources.flatMap(({ file, text }) =>
      [
        ...text.matchAll(
          /(?<![\w-])transition(?:-colors|-all|-shadow|-\[([^\]]+)\])?(?![\w-])/g,
        ),
      ]
        .filter(([, list]) => !list || colorProperty.test(list))
        .map(([match]) => `${file}: ${match}`),
    );
    expect(offenders).toEqual([]);
  });

  it("never transitions every property", () => {
    expect(css).not.toMatch(/transition(?:-property)?:\s*all\b/);
    expect(sources.filter(({ text }) => /transition-all\b/.test(text))).toEqual(
      [],
    );
  });

  it("fades color, background, border, outline and shadow together", () => {
    const timing = controlTiming();
    expect(timing.map(({ property }) => property)).toEqual(
      expect.arrayContaining([
        "color",
        "background-color",
        "border-color",
        "outline-color",
        "box-shadow",
      ]),
    );
    for (const { property, duration } of timing) {
      if (property !== "filter") {
        expect(duration).toBe("var(--duration-control)");
      }
    }
  });

  it("starts colors without UI SDK's pending delay and keeps it on filter", () => {
    for (const { property, delay, pendingDelay } of controlTiming()) {
      expect(delay).toBe(property === "filter" ? "0.3s" : "0s");
      expect(pendingDelay).toBe(property === "filter" ? "0.15s" : "0s");
    }
  });

  it("snaps for reduced motion", () => {
    const reduced = css.slice(
      css.indexOf("@media (prefers-reduced-motion: reduce)"),
    );
    expect(reduced).toMatch(/^[^}]*--duration-control:\s*0s;/);
  });

  it("limits keyboard and theme overrides to controls", () => {
    expect(
      block(':root:is([data-input-mode="keyboard"], [data-hold-transitions])'),
    ).toMatch(/\)\s+\.transition-control\s*\{\s*--duration-control:\s*0s;/);
  });
});

function block(selector: string) {
  const start = css.indexOf(selector);
  return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
}

function controlTiming() {
  const rule = block("@utility transition-control");
  const pending = rule.slice(rule.indexOf("&[data-pending]"));
  const list = (text: string, name: string) =>
    (new RegExp(`${name}:([^;]+);`).exec(text)?.[1] ?? "")
      .split(/,(?![^(]*\))/)
      .map((value) => value.trim());
  const durations = list(rule, "transition-duration");
  const delays = list(rule, "transition-delay");
  const pendingDelays = list(pending, "transition-delay");
  return list(rule, "transition-property").map((property, index) => ({
    property,
    duration: durations[index],
    delay: delays[index],
    pendingDelay: pendingDelays[index],
  }));
}
