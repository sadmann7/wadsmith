// The service worker that keeps Wadsmith working offline. The build writes it
// to public/sw.js with `version` and `files` filled in by
// scripts/build-service-worker.mjs, so each deploy installs a new cache.

const prefix = "wadsmith-";
const cacheName = `${prefix}${version}`;
const manifestUrl = "/__wadsmith-manifest";
const byPath = new Map(files.map((file) => [file.url, file]));

self.addEventListener("install", (event) => {
  event.waitUntil(install().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(activate().then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(navigate(request, url));
    return;
  }
  // Router data is fetched fresh; when it fails offline, Next.js falls back to
  // a full page load, which navigate() answers.
  if (request.headers.get("RSC") || url.searchParams.has("_rsc")) return;
  const key = cacheKey(url);
  if (
    byPath.has(key) ||
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/engine/")
  ) {
    event.respondWith(fromCache(request, key));
  }
});

// The engine's files are told apart by the version in their query; anything
// else is cached by path, since a query on it only busts the HTTP cache.
function cacheKey(url) {
  return url.pathname.startsWith("/engine/")
    ? url.pathname + url.search
    : url.pathname;
}

async function install() {
  const cache = await caches.open(cacheName);
  const previous = await previousFiles();
  const missing = [];
  for (const file of files) {
    if (await cache.match(file.url)) continue;
    const kept = previous.get(file.url);
    const copy =
      kept && kept.revision === file.revision
        ? await caches.match(file.url, { cacheName: kept.cache })
        : undefined;
    if (copy) await cache.put(file.url, copy);
    else missing.push(file);
  }
  await inBatches(missing, 6, async (file) => {
    const response = await fetch(file.url, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`${file.url} answered ${response.status}.`);
    }
    await cache.put(file.url, response);
  });
  await cache.put(manifestUrl, Response.json(files));
}

async function previousFiles() {
  const found = new Map();
  for (const name of await caches.keys()) {
    if (!name.startsWith(prefix) || name === cacheName) continue;
    const cache = await caches.open(name);
    const listed = await cache.match(manifestUrl);
    if (!listed) continue;
    for (const file of await listed.json()) {
      found.set(file.url, { revision: file.revision, cache: name });
    }
  }
  return found;
}

async function inBatches(items, size, run) {
  const queue = [...items];
  const workers = Array.from({ length: size }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await run(item);
  });
  await Promise.all(workers);
}

// The last complete version before this one stays, so a tab still running it
// can load its own chunks while offline. A cache without its manifest is an
// install that never finished. Newer caches belong to installs still running.
async function activate() {
  const names = (await caches.keys()).filter((name) => name.startsWith(prefix));
  const older = names.slice(0, names.indexOf(cacheName));
  let previous = null;
  for (const name of older) {
    const cache = await caches.open(name);
    if (await cache.match(manifestUrl)) previous = name;
  }
  await Promise.all(
    older
      .filter((name) => name !== previous)
      .map((name) => caches.delete(name)),
  );
}

async function navigate(request, url) {
  try {
    return await fetch(request);
  } catch (error) {
    const cache = await caches.open(cacheName);
    const shell = byPath.has(url.pathname) ? url.pathname : "/";
    const cached = await cache.match(shell);
    if (cached) return cached;
    throw error;
  }
}

async function fromCache(request, key) {
  const cached =
    (await caches.match(key, { cacheName })) ?? (await caches.match(key));
  if (!cached) return fetch(request);
  // A worker takes its location from the response's URL, which a cached
  // response keeps without the query or hash. Turbopack passes a worker its
  // chunks in the hash, so an unnamed copy lets the request's URL stand.
  return new Response(cached.body, cached);
}
