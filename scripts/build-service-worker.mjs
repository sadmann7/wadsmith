import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { engineFiles, engineVersion } from "./engine-version.mjs";

const root = resolve(import.meta.dirname, "..");
const next = join(root, ".next");
const engine = join(root, "public", "engine");

const pages = ["/", "/maps", "/source"];
const icons = ["/icon.svg", "/icon.png", "/apple-icon.png"];
const freedoom = existsSync(engine)
  ? readdirSync(engine).find((name) => /^freedoom-[\d.]+\.wad\.gz$/.test(name))
  : undefined;
const engineQuery = `?v=${engineVersion(engine)}`;

if (!freedoom || engineQuery.endsWith("unbuilt")) {
  throw new Error("public/engine isn't built. Run pnpm setup:engine.");
}

const version = readFileSync(join(next, "BUILD_ID"), "utf8").trim();
const files = [
  ...pages.map((url) => ({ url, revision: version })),
  ...icons.map((url) => ({ url, revision: version })),
  ...listFiles(join(next, "static")).map((path) => ({
    url: `/_next/static/${relative(join(next, "static"), path)}`,
    revision: "",
  })),
  ...engineFiles.map((name) => ({
    url: `/engine/${name}${engineQuery}`,
    revision: "",
  })),
  { url: `/engine/${freedoom}`, revision: "" },
];

const worker = readFileSync(join(import.meta.dirname, "service-worker.js"));
const script = `const version = ${JSON.stringify(version)};\nconst files = ${JSON.stringify(files)};\n\n${worker}`;
writeFileSync(join(root, "public", "sw.js"), script);
// Vercel's Next.js adapter copies public/ while next build runs, so its output
// needs the worker too.
const vercelStatic = join(root, ".vercel", "output", "static");
if (existsSync(vercelStatic))
  writeFileSync(join(vercelStatic, "sw.js"), script);
console.log(`Wrote public/sw.js: ${files.length} files, version ${version}.`);

function listFiles(directory) {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}
