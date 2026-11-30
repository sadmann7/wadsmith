// The service worker that keeps Wadsmith working offline. The build writes it
// to public/sw.js with `version`, `files` and scripts/service-worker-cache.mjs
// filled in by scripts/build-service-worker.mjs.

const cacheName = versionCache(version);
const known = new Set(files);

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
  if (known.has(key) || isShared(key)) {
    event.respondWith(fromCache(request, key));
  }
});

// The manifest goes in first, so an older build activating meanwhile keeps
// the shared files this install relies on.
async function install() {
  const cache = await caches.open(cacheName);
  await cache.put(manifestUrl, Response.json({ files, started: Date.now() }));
  const assets = await caches.open(assetCache);
  await inBatches(files, 6, async (file) => {
    const target = isShared(file) ? assets : cache;
    if (target === assets && (await assets.match(file))) return;
    const response = await fetch(file, fetchOptions(file));
    if (!response.ok) throw new Error(`${file} answered ${response.status}.`);
    await target.put(file, response);
  });
}

async function inBatches(items, size, run) {
  const queue = [...items];
  const workers = Array.from({ length: size }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await run(item);
  });
  await Promise.all(workers);
}

async function activate() {
  const meta = await caches.open(metaCache);
  const stored = await meta.match(historyUrl);
  const history = recordActivation(
    stored ? await stored.json() : [],
    version,
    Date.now(),
  );
  await meta.put(historyUrl, Response.json(history));

  const names = await caches.keys();
  const manifests = {};
  for (const name of names) {
    if (!name.startsWith(versionPrefix)) continue;
    const listed = await (await caches.open(name)).match(manifestUrl);
    if (listed) manifests[name] = await listed.json();
  }
  const { drop, used } = planCleanup({
    names,
    history,
    manifests,
    files,
    now: Date.now(),
  });
  await Promise.all(drop.map((name) => caches.delete(name)));

  const assets = await caches.open(assetCache);
  const requests = await assets.keys();
  const keys = requests.map((request) => cacheKey(new URL(request.url)));
  const unused = new Set(unusedAssets(keys, used));
  await Promise.all(
    requests
      .filter((_, index) => unused.has(keys[index]))
      .map((request) => assets.delete(request)),
  );
}

const shells = files.filter((file) => !isShared(file));

async function navigate(request, url) {
  try {
    return await fetch(request);
  } catch (error) {
    const cached = await caches.match(shellFor(url.pathname, shells), {
      cacheName,
    });
    if (cached) return cached;
    throw error;
  }
}

async function fromCache(request, key) {
  const cached = await caches.match(key, {
    cacheName: isShared(key) ? assetCache : cacheName,
  });
  if (!cached) return fetch(request);
  // A worker takes its location from the response's URL, which a cached
  // response keeps without the query or hash. Turbopack passes a worker its
  // chunks in the hash, so an unnamed copy lets the request's URL stand.
  if (request.destination === "worker")
    return new Response(cached.body, cached);
  return cached;
}
