import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const root = resolve(import.meta.dirname, "..");
const out = resolve(process.env.OUT ?? ".cache/dense");
const origin = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const tracing = process.env.TRACE === "1";
const runs = Number(process.env.RUNS ?? 1);
assert(
  Number.isSafeInteger(runs) && runs > 0,
  "RUNS must be a positive integer",
);
const targets =
  "At 5,000 things, target at least 45 fps when zooming and under 100 ms from input to paint at p95.";
const sizes = ["500", "1000", "5000", "10000", "MAP12"];
const requested = process.argv.slice(2);
const viewport = { width: 1280, height: 800 };
const build = readFileSync(resolve(root, ".next/BUILD_ID"), "utf8").trim();
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT ?? "playwright",
);

// Node needs the same aliases and extensionless imports as the app.
registerHooks({
  resolve(specifier, context, next) {
    const target = specifier.startsWith("@/")
      ? pathToFileURL(resolve(root, "src", specifier.slice(2))).href
      : specifier;
    try {
      return next(target, context);
    } catch (error) {
      if (!target.startsWith(".") && !target.startsWith("file:")) throw error;
      return next(`${target}.ts`, context);
    }
  },
});

const { parseMap, parseMapFile, serializeMap } =
  await import("@/lib/map/storage");
const { validateMap } = await import("@/lib/map/validate");
const { checkMap } = await import("@/lib/map/checks");
const { readWadAssets } = await import("@/lib/wad/assets");
const { readMaps } = await import("@/lib/wad/read-map");
const { decompileMap } = await import("@/lib/wad/decompile");
const { buildLevel, compileMap } = await import("@/lib/wad/compile");
const { buildNodes } = await import("@/lib/wad/nodes");
const iwad = readFileSync(resolve(root, "public/engine/freedoom2.wad"));
const { names } = readWadAssets(iwad, []);

mkdirSync(out, { recursive: true });
console.log(targets);
const browser = await chromium.launch({
  channel: process.env.CHANNEL ?? "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const size of requested.length ? requested : sizes) {
    assert(sizes.includes(size), `Expected one of ${sizes.join(", ")}`);
    const name = size === "MAP12" ? size : `Load${size}`;
    const text = fixture(name, Number(size));
    const map = parseMapFile(text);
    assert.equal(map.things.length, size === "MAP12" ? 716 : Number(size));
    const info = {
      name,
      targets,
      tracing,
      build,
      chrome: browser.version(),
      node: process.version,
      viewport,
      sha256: createHash("sha256").update(text).digest("hex"),
      things: map.things.length,
      sectors: map.sectors.length,
    };
    const samples = [];
    for (let run = 1; run <= runs; run++) {
      console.log(`Running ${name} (${run}/${runs})`);
      const stem = runs === 1 ? name : `${name}.${run}`;
      const page = await browser.newPage({ viewport });
      page.setDefaultTimeout(120000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const result = await measure(page, name, text, map, stem);
      await page.close();
      assert.deepEqual(errors, []);
      const sample = { ...result, isolated: isolatedCosts(text) };
      writeResult(stem, { ...info, ...sample });
      samples.push(sample);
    }
    const summary = summarize(samples);
    writeResult(`${name}.summary`, { ...info, runs, ...summary });
    console.log({ name, runs, ...summary });
  }
} finally {
  await browser.close();
}

function writeResult(stem, data) {
  writeFileSync(
    resolve(out, `${stem}.json`),
    JSON.stringify(data, null, 2) + "\n",
  );
}

function summarize(samples) {
  const keys = samples.flatMap((sample) => sample.keys);
  const stages = samples.map((sample) => sample.ms);
  function camera(kind) {
    const moves = samples.map((sample) => sample[kind]);
    const gaps = moves.flatMap((move) => move.gaps);
    return {
      medianFps: median(moves.map((move) => move.fps)),
      medianChangedFps: median(moves.map((move) => move.changedFps)),
      medianGap: median(gaps),
      gapP95: p95(gaps),
    };
  }
  return {
    medianMs: timings(stages, median),
    ...(samples.length >= 20 && { p95Ms: timings(stages, p95) }),
    zoom: camera("zoom"),
    pan: camera("pan"),
    medianKeyMs: median(keys.map((key) => key.duration ?? null)),
    ...keyPercentiles(keys),
    medianIsolatedMs: timings(
      samples.flatMap((sample) => sample.isolated),
      median,
    ),
  };
}

function timings(rows, statistic) {
  return Object.fromEntries(
    Object.keys(rows[0])
      .filter((key) => !key.endsWith("P95"))
      .map((key) => [key, statistic(rows.map((row) => row[key]))]),
  );
}

function median(values) {
  const sorted = values.toSorted((a, b) => (a ?? 0) - (b ?? 0));
  const mid = (sorted.length - 1) / 2;
  const low = sorted[Math.floor(mid)];
  return low === null ? null : (low + sorted[Math.ceil(mid)]) / 2;
}

function keyPercentiles(keys) {
  // Event Timing omits short events below its 16 ms reporting threshold.
  return {
    keyP95: p95(keys.map((key) => key.duration ?? 0)) || null,
    keyFrameP95: p95(keys.map((key) => key.frames)),
  };
}

function fixture(name, count) {
  if (process.env.FIXTURES)
    return readFileSync(resolve(process.env.FIXTURES, `${name}.json`), "utf8");
  if (name === "MAP12") {
    const level = readMaps([{ name: "freedoom2.wad", data: iwad }]).find(
      (item) => item.slot === name,
    );
    return serializeMap(parseMap(decompileMap(level, names).map));
  }
  const cols = Math.ceil(Math.sqrt(count));
  const side = 64 * (cols + 3);
  const vertices = {
    a: { x: 0, y: 0 },
    b: { x: side, y: 0 },
    c: { x: side, y: side },
    d: { x: 0, y: side },
  };
  const yard = {
    id: "yard",
    name: "Yard",
    vertices: Object.keys(vertices),
    floor: 0,
    ceiling: 128,
    light: 176,
    floorTexture: "FLOOR4_8",
    ceilingTexture: "CEIL3_5",
    wallTexture: "STARTAN3",
  };
  const things = [{ id: "t0", kind: "player", angle: 0, x: 96, y: 128 }];
  for (let i = 0; i < count - 1; i++) {
    things.push({
      id: `t${i + 1}`,
      kind: "clip",
      angle: 0,
      x: 64 + 64 * (i % cols),
      y: 192 + 64 * Math.floor(i / cols),
    });
  }
  const lines = {
    "b|c": {
      action: { kind: "exit", trigger: "switch", repeat: false, tag: 0 },
    },
  };
  const map = {
    name,
    complevel: "boom",
    vertices,
    sectors: [yard],
    things,
    switches: [],
    lines,
  };
  return JSON.stringify({ format: "wadsmith-map", version: 1, map });
}

function isolatedCosts(text) {
  const samples = [];
  for (let i = 0; i < 4; i++) {
    const times = {};
    function timed(key, run) {
      const start = performance.now();
      const value = run();
      times[key] = performance.now() - start;
      return value;
    }
    // Sharing a map between validation and checks would hit the inspection cache.
    const map = parseMapFile(text);
    const checked = parseMapFile(text);
    const compiled = parseMapFile(text);
    const { vertices, lines } = buildLevel(parseMapFile(text));
    assert.equal(
      timed("validate", () => validateMap(map, { names })).length,
      0,
    );
    timed("checks", () => checkMap(checked, { names }));
    timed("serialize", () => serializeMap(map));
    timed("nodes", () => buildNodes(vertices, lines));
    const data = timed("compile", () => compileMap(compiled));
    const [level] = readMaps([{ name: "test.wad", data }]);
    assert.equal(
      level.lines.length,
      lines.length,
      "Extra lift controls change the node input",
    );
    if (i) samples.push(times);
  }
  return samples;
}

async function measure(page, name, text, map, stem) {
  const ms = {};
  async function phase(key, run) {
    if (tracing)
      await page.evaluate((k) => performance.mark("dense:" + k), key);
    const start = performance.now();
    const value = await run();
    ms[key] = performance.now() - start;
    if (tracing) await page.evaluate((k) => performance.mark("done:" + k), key);
    return value;
  }
  const menu = page.getByText("File", { exact: true }).first();
  const ready = async () => {
    await menu.waitFor();
    await page.waitForFunction(() => !!window.agent);
    await frames(page);
  };
  const room = map.sectors[0];
  const light = room.light === 192 ? 176 : 192;
  await page.addInitScript(observe, {
    things: map.things.length,
    room: room.id,
    light,
  });
  const response = await page.goto(origin);
  assert(
    (await response.text()).includes(build),
    "Serve this checkout with pnpm start",
  );
  await ready();
  await menu.click();
  await page.getByText("Episode home", { exact: true }).click();
  const row = page.locator("tbody tr").nth(1);
  const finish = tracing ? await trace(page, stem) : null;
  await phase("import", async () => {
    await page
      .locator("input[type=file][multiple]")
      .first()
      .setInputFiles({
        name: `${name}.json`,
        mimeType: "application/json",
        buffer: Buffer.from(text),
      });
    await row.waitFor();
    await frames(page);
  });
  await phase("open", async () => {
    await row.locator("td:nth-child(4) button").click();
    await ready();
  });
  await phase("firstKey", () => mode(page, "l"));
  await wait(600);
  const dom = await page.evaluate(
    () => document.getElementsByTagName("*").length,
  );
  await page.mouse.move(377, 352);
  const zoom = await phase("zoom", () => motion(page, "zoom"));
  await wait(500);
  const pan = await phase("pan", () => motion(page, "pan"));
  await wait(500);
  await page.evaluate(() => {
    window.keyTimes = [];
  });
  await phase("input", async () => {
    for (let i = 0; i < 10; i++) {
      await mode(page, "v");
      await mode(page, "l");
    }
  });
  await wait(300);
  const keys = await page.evaluate(() => window.keyTimes);
  assert.equal(keys.length, 20);
  Object.assign(ms, keyPercentiles(keys));
  await phase("edit", async () => {
    const result = await page.evaluate(
      (args) =>
        window.agent.act({
          steps: [{ ref: "Map", action: "updateRoom", args: [args] }],
        }),
      { room: room.id, light },
    );
    assert(result.ok, result.error);
    await frames(page);
  });
  await wait(600);
  const save = () =>
    download(page, () => page.keyboard.press("ControlOrMeta+s"));
  const file = await phase("save", save);
  const saved = parseMapFile(file.toString());
  assert.deepEqual(saved, {
    ...map,
    sectors: [{ ...room, light }, ...map.sectors.slice(1)],
  });
  await page.waitForFunction(() => !!window.editedCheck);
  const check = await page.evaluate(() => window.editedCheck);
  ms.check = check.ms;
  await phase("reload", async () => {
    await page.reload();
    await ready();
  });
  assert.deepEqual(parseMapFile((await save()).toString()), saved);
  const button = page.getByRole("button", {
    name: "Download WAD",
    exact: true,
  });
  await phase("buildMenu", async () => {
    await menu.click();
    await page
      .getByText(/^Build WAD/)
      .first()
      .click();
    await button.waitFor();
  });
  const data = await phase("buildDownload", () =>
    download(page, () => button.click()),
  );
  const [level] = readMaps([{ name: "export.wad", data }]);
  assert.equal(level.things.length, map.things.length);
  const rendering = await finish?.();
  return {
    ms,
    dom,
    zoom,
    pan,
    keys,
    check,
    rendering,
    saveBytes: file.length,
    wadBytes: data.length,
  };
}

function observe({ things, room, light }) {
  window.keyTimes = [];
  addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "v" && event.key !== "l") return;
      const sample = { key: event.key, start: event.timeStamp };
      window.keyTimes.push(sample);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          sample.frames = performance.now() - sample.start;
        }),
      );
    },
    true,
  );
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.name !== "keydown") continue;
      const sample = window.keyTimes.find(
        (key) => Math.abs(key.start - entry.startTime) < 1,
      );
      if (sample) sample.duration = entry.duration;
    }
  }).observe({ type: "event", durationThreshold: 16 });
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (data, ...args) {
    if (
      data?.id !== undefined &&
      data.vanilla === undefined &&
      data.map?.things?.length === things &&
      data.map.sectors[0]?.id === room &&
      data.map.sectors[0].light === light
    ) {
      const start = performance.now();
      this.addEventListener(
        "message",
        ({ data: reply }) => {
          if (reply.id === data.id && reply.issues)
            window.editedCheck = {
              start,
              ms: performance.now() - start,
              issues: reply.issues.length,
            };
        },
        { once: true },
      );
    }
    return post.call(this, data, ...args);
  };
}

async function mode(page, key) {
  await page.keyboard.press(key);
  await frames(page);
  assert.equal(
    await page.locator(".map").getAttribute("data-mode"),
    key === "l" ? "lines" : "vertices",
  );
}

function frames(page) {
  return page.evaluate(
    () =>
      new Promise((resolveFrame) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolveFrame()),
        ),
      ),
  );
}

async function motion(page, kind) {
  await page.evaluate(
    () =>
      new Promise((start) => {
        const world = document.querySelector(".map-world");
        const samples = [];
        function tick(time) {
          samples.push({ time, view: world.style.transform });
          const id = requestAnimationFrame(tick);
          window.stopMotion = () => {
            cancelAnimationFrame(id);
            return samples;
          };
          start();
        }
        requestAnimationFrame(tick);
      }),
  );
  if (kind === "zoom") {
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, i < 4 ? -120 : 120);
      await wait(28);
    }
  } else {
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(457, 392, { steps: 8 });
    await page.mouse.move(377, 352, { steps: 8 });
    await page.mouse.up({ button: "middle" });
  }
  await frames(page);
  const samples = await page.evaluate(() => window.stopMotion());
  const gaps = samples.slice(1).map((frame, i) => frame.time - samples[i].time);
  const changes = samples
    .slice(1)
    .filter((frame, i) => frame.view !== samples[i].view).length;
  assert(changes > 0, `No camera movement during ${kind}`);
  const seconds = (samples.at(-1).time - samples[0].time) / 1000;
  return {
    fps: gaps.length / seconds,
    changes,
    changedFps: changes / seconds,
    gapP95: p95(gaps),
    gaps,
  };
}

function p95(values) {
  return values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
}

async function download(page, action) {
  const [file] = await Promise.all([page.waitForEvent("download"), action()]);
  return readFileSync(await file.path());
}

async function trace(page, name) {
  const session = await page.context().newCDPSession(page);
  const events = [];
  session.on("Tracing.dataCollected", ({ value }) => events.push(...value));
  await session.send("Tracing.start", {
    categories:
      "devtools.timeline,blink.user_timing,disabled-by-default-v8.cpu_profiler",
  });
  return async () => {
    const done = new Promise((resolveTrace) =>
      session.once("Tracing.tracingComplete", resolveTrace),
    );
    await session.send("Tracing.end");
    await done;
    writeFileSync(
      resolve(out, `${name}.trace.json.gz`),
      gzipSync(JSON.stringify({ traceEvents: events })),
    );
    const times = {};
    for (const mark of events.filter((event) =>
      event.name.startsWith("dense:"),
    )) {
      const key = mark.name.slice(6);
      const end = events.find((event) => event.name === "done:" + key);
      const totals = {
        UpdateLayoutTree: 0,
        Layout: 0,
        PrePaint: 0,
        Paint: 0,
        Layerize: 0,
      };
      for (const event of events) {
        if (
          event.pid === mark.pid &&
          event.tid === mark.tid &&
          event.ts >= mark.ts &&
          event.ts < end.ts &&
          event.ph === "X" &&
          Object.hasOwn(totals, event.name)
        ) {
          totals[event.name] += event.dur / 1000;
        }
      }
      times[key] = totals;
    }
    return times;
  };
}
