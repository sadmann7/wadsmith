import { describe, expect, it } from "vitest";

import {
  assetCache,
  cacheKey,
  fetchOptions,
  metaCache,
  planCleanup,
  recordActivation,
  shellFor,
  unusedAssets,
  versionCache,
} from "./service-worker-cache.mjs";

const day = 24 * 60 * 60 * 1000;
const now = 10 * day;

describe("service worker cache", () => {
  it("keys the engine by its version and everything else by path", () => {
    expect(cacheKey(new URL("https://w.test/engine/woof.wasm?v=abc"))).toBe(
      "/engine/woof.wasm?v=abc",
    );
    expect(cacheKey(new URL("https://w.test/_next/static/a.js?dpl=1"))).toBe(
      "/_next/static/a.js",
    );
    expect(cacheKey(new URL("https://w.test/icon.svg?x"))).toBe("/icon.svg");
  });

  it("revalidates only the files whose URL doesn't change with them", () => {
    expect(fetchOptions("/_next/static/chunks/a.js")).toEqual({
      cache: "default",
    });
    expect(fetchOptions("/engine/freedoom-0.13.0.wad.gz")).toEqual({
      cache: "default",
    });
    expect(fetchOptions("/maps")).toEqual({ cache: "no-cache" });
    expect(fetchOptions("/icon.svg")).toEqual({ cache: "no-cache" });
  });

  it("answers a page offline with its own shell, with or without a slash", () => {
    const shells = ["/", "/editor", "/maps", "/source"];
    expect(shellFor("/source", shells)).toBe("/source");
    expect(shellFor("/source/", shells)).toBe("/source");
    expect(shellFor("/", shells)).toBe("/");
    expect(shellFor("/editor", shells)).toBe("/editor");
    expect(shellFor("/editor/", shells)).toBe("/editor");
    expect(shellFor("/maps", shells)).toBe("/maps");
    for (const path of ["/episodes/abc/map01", "/shared/abc", "/join/abc"]) {
      expect(shellFor(path, shells)).toBe("/editor");
    }
  });

  it("keeps the new build and the one before it after a deploy", () => {
    const history = activate(["A", "B", "C"]);
    const names = ["A", "B", "C"].map(versionCache);
    const { drop } = planCleanup({
      names: [assetCache, metaCache, ...names],
      history,
      manifests: Object.fromEntries(names.map((name) => [name, manifest([])])),
      files: [],
      now,
    });
    expect(drop).toEqual([versionCache("A")]);
  });

  it("keeps the build open tabs run after a rollback and a new deploy", () => {
    const history = activate(["A", "B", "A", "C"]);
    expect(history.slice(0, 2).map((item) => item.version)).toEqual(["C", "A"]);
    const names = ["A", "B", "C"].map(versionCache);
    const { drop } = planCleanup({
      names,
      history,
      manifests: Object.fromEntries(names.map((name) => [name, manifest([])])),
      files: [],
      now,
    });
    expect(drop).toEqual([versionCache("B")]);
  });

  it("keeps everything it knows when the active build's cache is missing", () => {
    const { drop, used } = planCleanup({
      names: [versionCache("A")],
      history: activate(["A", "B"]),
      manifests: { [versionCache("A")]: manifest(["/_next/static/a.js"]) },
      files: ["/_next/static/b.js"],
      now,
    });
    expect(drop).toEqual([]);
    expect([...used].toSorted((a, b) => a.localeCompare(b))).toEqual([
      "/_next/static/a.js",
      "/_next/static/b.js",
    ]);
  });

  it("leaves an install alone while an older build activates", () => {
    const { drop } = planCleanup({
      names: ["A", "B", "C", "D"].map(versionCache),
      history: activate(["A", "B", "C", "D"]),
      manifests: {
        [versionCache("A")]: manifest([], now - 60_000),
        [versionCache("B")]: manifest([], 0),
        [versionCache("C")]: manifest([]),
        [versionCache("D")]: manifest([]),
      },
      files: [],
      now,
    });
    expect(drop).toEqual([versionCache("B")]);
  });

  it("leaves a recent install alone and drops a stale or unknown cache", () => {
    const { drop } = planCleanup({
      names: [
        versionCache("B"),
        versionCache("D"),
        versionCache("E"),
        versionCache("F"),
        "wadsmith-old",
        "someone-else",
      ],
      history: activate(["A", "B"]),
      manifests: {
        [versionCache("B")]: manifest([]),
        [versionCache("D")]: manifest([], now - 60_000),
        [versionCache("E")]: manifest([], now - 2 * day),
        "wadsmith-old": manifest([]),
      },
      files: [],
      now,
    });
    expect(drop).toEqual([versionCache("E"), "wadsmith-old"]);
  });

  it("drops the shared files no kept build lists", () => {
    const history = activate(["A", "B", "C"]);
    const { used } = planCleanup({
      names: ["A", "B", "C"].map(versionCache),
      history,
      manifests: {
        [versionCache("A")]: manifest(["/_next/static/a.js", "/freedoom"]),
        [versionCache("B")]: manifest(["/_next/static/b.js", "/freedoom"]),
        [versionCache("C")]: manifest(["/_next/static/c.js", "/freedoom"]),
      },
      files: ["/_next/static/c.js", "/freedoom"],
      now,
    });
    expect(
      unusedAssets(
        [
          "/_next/static/a.js",
          "/_next/static/b.js",
          "/_next/static/c.js",
          "/freedoom",
        ],
        used,
      ),
    ).toEqual(["/_next/static/a.js"]);
  });
});

function activate(versions) {
  return versions.reduce(
    (history, version, index) =>
      recordActivation(history, version, index * day),
    [],
  );
}

function manifest(files, started = 0) {
  return { files, started };
}
