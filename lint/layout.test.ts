import { readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const TEST = /\.(test|spec)\.tsx?$/;

describe("source layout", () => {
  it("keeps React out of src/lib", () => {
    expect(filesIn("src/lib").filter((file) => file.endsWith(".tsx"))).toEqual(
      [],
    );
  });

  it("names each file in src/hooks use-<name>.ts", () => {
    expect(
      filesIn("src/hooks").filter(
        (file) =>
          !TEST.test(file) && !/^src\/hooks\/use-[a-z0-9-]+\.ts$/.test(file),
      ),
    ).toEqual([]);
  });
});

const root = resolve(import.meta.dirname, "..");

function filesIn(folder: string) {
  return readdirSync(join(root, folder), { recursive: true })
    .map((name) => relative(root, join(root, folder, String(name))))
    .filter((file) => /\.[jt]sx?$/.test(file));
}
