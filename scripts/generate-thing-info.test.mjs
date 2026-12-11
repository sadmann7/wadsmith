import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { modulePath, notePath, readThingRows } from "./generate-thing-info.mjs";

describe("generate-thing-info", () => {
  it("left thing-info.ts matching its sourced table", () => {
    const rows = readThingRows(readFileSync(notePath, "utf8"));
    const written = [
      ...readFileSync(modulePath, "utf8").matchAll(
        /\[(\d+), \{ radius: (\w+), height: (\w+), category: "(\w+)", health: (\w+) \}\]/g,
      ),
    ].map(([, number, radius, height, category, health]) => ({
      number: Number(number),
      radius: JSON.parse(radius),
      height: JSON.parse(height),
      category,
      health: JSON.parse(health),
    }));
    expect(written, "Run node scripts/generate-thing-info.mjs.").toEqual(rows);
  });

  it("refuses a row that cites no listed source", () => {
    const note = "| 1 | Start | 16 | 56 | decor | | [nowhere] |\n";
    expect(() => readThingRows(note)).toThrow(/cites no known link/);
  });
});
