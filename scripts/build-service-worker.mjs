import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, parse, relative, resolve, sep } from "node:path";

import { engineFiles, engineVersion } from "./engine-version.mjs";

const root = resolve(import.meta.dirname, "..");
const next = join(root, ".next");
const engine = join(root, "public", "engine");

const pages = ["/episodes", "/maps", "/source"];
const icons = ["/icon.svg", "/icon.png", "/apple-icon.png"];
const freedoom = existsSync(engine)
  ? readdirSync(engine).find((name) => /^freedoom-[\d.]+\.wad\.gz$/.test(name))
  : undefined;
const engineQuery = `?v=${engineVersion(engine)}`;

if (!freedoom || engineQuery.endsWith("unbuilt")) {
  throw new Error("public/engine isn't built. Run pnpm setup:engine.");
}

const version = readFileSync(join(next, "BUILD_ID"), "utf8").trim();
// The home page is never served offline, so its pictures stay out of the cache.
const homeMedia = readdirSync(join(root, "src", "assets", "home")).map(
  (name) => parse(name).name,
);
const files = [
  ...pages,
  ...icons,
  ...listFiles(join(next, "static"))
    .map((path) => relative(join(next, "static"), path).split(sep).join("/"))
    .filter(
      (path) =>
        !path.endsWith(".map") &&
        !/opengraph-image/.test(path) &&
        !homeMedia.some((name) => basename(path).startsWith(`${name}.`)),
    )
    .map((path) => `/_next/static/${path}`),
  ...engineFiles.map((name) => `/engine/${name}${engineQuery}`),
  `/engine/${freedoom}`,
];

const worker = readFileSync(join(import.meta.dirname, "service-worker.js"));
const cache = readFileSync(
  join(import.meta.dirname, "service-worker-cache.mjs"),
  "utf8",
).replace(/^export /gm, "");
const script = `const version = ${JSON.stringify(version)};\nconst files = ${JSON.stringify(files)};\n\n${cache}\n${worker}`;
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
