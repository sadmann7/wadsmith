import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { engineInputs } from "./engine-files.mjs";

const root = resolve(import.meta.dirname, "..");
const info = resolve(root, "public/engine/engine.json");

describe.skipIf(!existsSync(info))("the built engine", () => {
  it("was built from the current engine patch and build scripts", () => {
    const built = JSON.parse(readFileSync(info, "utf8"));
    expect(
      built.inputs,
      "public/engine is older than engine/ or the build scripts. Run `pnpm setup:engine`.",
    ).toBe(engineInputs(root));
  });
});
