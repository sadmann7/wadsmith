// The service worker's cache decisions, kept apart from its event handlers so
// they can be tested. scripts/build-service-worker.mjs inlines this file into
// public/sw.js without its exports.

export const cachePrefix = "wadsmith-";
export const assetCache = `${cachePrefix}assets`;
export const metaCache = `${cachePrefix}meta`;
export const versionPrefix = `${cachePrefix}build-`;
export const manifestUrl = "/__wadsmith-manifest";
export const historyUrl = "/__wadsmith-history";

const historyLength = 10;
const installWindow = 24 * 60 * 60 * 1000;

export function versionCache(version) {
  return `${versionPrefix}${version}`;
}

// Hashed chunks, the versioned Freedoom file and the engine asked for by its
// version never change, so every build shares one copy of each.
export function isShared(key) {
  return key.startsWith("/_next/static/") || key.startsWith("/engine/");
}

// The engine's files are told apart by the version in their query; anything
// else is cached by path, since a query on it only busts the HTTP cache.
export function cacheKey(url) {
  return url.pathname.startsWith("/engine/")
    ? url.pathname + url.search
    : url.pathname;
}

export function fetchOptions(key) {
  return { cache: isShared(key) ? "default" : "no-cache" };
}

export function shellFor(pathname, shells) {
  const path = pathname.replace(/\/+$/, "") || "/";
  return shells.includes(path) ? path : "/";
}

export function recordActivation(history, version) {
  return [version, ...history.filter((item) => item !== version)].slice(
    0,
    historyLength,
  );
}

// The active build and the one before it stay, so a tab still running the
// older one can load its chunks offline. A build that never activated is an
// install still running unless it started over a day ago.
export function planCleanup({ names, history, manifests, files, now }) {
  const drop = [];
  const used = new Set(files);
  for (const name of names) {
    if (!name.startsWith(cachePrefix)) continue;
    if (name === assetCache || name === metaCache) continue;
    const manifest = manifests[name];
    const version = name.startsWith(versionPrefix)
      ? name.slice(versionPrefix.length)
      : null;
    const rank = version === null ? -1 : history.indexOf(version);
    const isInstalling =
      version !== null &&
      rank === -1 &&
      typeof manifest?.started === "number" &&
      now - manifest.started < installWindow;
    if (manifest && (rank === 0 || rank === 1 || isInstalling)) {
      for (const file of manifest.files) used.add(file);
    } else {
      drop.push(name);
    }
  }
  return { drop, used };
}

export function unusedAssets(keys, used) {
  return keys.filter((key) => !used.has(key));
}
