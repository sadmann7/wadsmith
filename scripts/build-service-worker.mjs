import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const next = join(root, ".next");
const engine = join(root, "public", "engine");

const pages = ["/", "/maps", "/source"];
const icons = ["/icon.svg", "/icon.png", "/apple-icon.png"];
const engineFiles = readdirSync(engine).filter((name) =>
  /^(woof\.(js|wasm|pk3)|freedoom-[\d.]+\.wad\.gz)$/.test(name),
);

if (!engineFiles.some((name) => name.startsWith("freedoom-"))) {
  throw new Error("public/engine has no Freedoom. Run pnpm setup:engine.");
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
    url: `/engine/${name}`,
    revision: createHash("sha256")
      .update(readFileSync(join(engine, name)))
      .digest("hex")
      .slice(0, 16),
  })),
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
