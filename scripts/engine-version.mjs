import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const engineFiles = [
  "woof.js",
  "woof.wasm",
  "woof.pk3",
  "dehacked-tables.json",
];

// The engine's files keep their names across builds, so the page asks for
// them with this hash and a cached copy never answers for another build.
export function engineVersion(directory) {
  const hash = createHash("sha256");
  for (const name of engineFiles) {
    const path = join(directory, name);
    if (!existsSync(path)) return "unbuilt";
    hash.update(readFileSync(path));
  }
  return hash.digest("hex").slice(0, 16);
}
