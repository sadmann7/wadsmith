import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const out = resolve(process.env.OUT ?? ".cache/geometry");

const sizes = ["500", "1000", "5000", "10000", "MAP12"];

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
const { applyPositions, updateSector } = await import("@/lib/map/edit");
const { readWadAssets } = await import("@/lib/wad/assets");
const { readMaps } = await import("@/lib/wad/read-map");
const { decompileMap } = await import("@/lib/wad/decompile");
const { compileLumps, compileMap } = await import("@/lib/wad/compile");
const { packWad } = await import("@/lib/wad/pack");

const { compileGraph, compileGraphLumps } = await import("@/lib/graph/compile");
const { graphFromDoom, graphFromRooms } = await import("@/lib/graph/convert");
const { allRegions, sectorAt } = await import("@/lib/graph/regions");
const { readMapDocument, serializeGraph } = await import("@/lib/graph/storage");

const iwad = readFileSync(resolve(root, "public/engine/freedoom2.wad"));
const { names } = readWadAssets(iwad, []);
const levels = readMaps([{ name: "freedoom2.wad", data: iwad }]);
mkdirSync(out, { recursive: true });

const bench = Object.fromEntries(
  (process.argv.slice(2).length ? process.argv.slice(2) : sizes).map((size) => [
    size,
    measure(size),
  ]),
);
writeFileSync(
  resolve(out, "bench.json"),
  JSON.stringify(bench, null, 2) + "\n",
);
console.table(
  Object.fromEntries(
    Object.entries(bench).map(([size, { median }]) => [size, median]),
  ),
);

const corpus = levels.map(compare);
writeFileSync(
  resolve(out, "corpus.json"),
  JSON.stringify(corpus, null, 2) + "\n",
);
console.table(corpus);

const runs = Number(process.env.RUNS ?? 5);

const graph = await import("@/lib/graph/commands");

function measure(size) {
  const text = fixture(size);
  const samples = [];
  for (let run = 0; run <= runs; run++) {
    const times = {};
    const map = parseMapFile(text);
    timed(times, "rooms.parse", () => parseMapFile(text));
    timed(times, "rooms.validate", () => validateMap(map, { names }));
    timed(times, "rooms.serialize", () => serializeMap(map));
    timed(times, "rooms.compile", () => compileMap(map));
    const room = map.sectors[0];
    timed(times, "rooms.editLight", () =>
      updateSector(map, room.id, { light: 160 }),
    );
    const [corner] = room.vertices;
    const at = map.vertices[corner];
    timed(times, "rooms.moveCorner", () =>
      applyPositions(map, { [corner]: { x: at.x - 8, y: at.y } }),
    );

    const doc = timed(times, "graph.convert", () => graphFromRooms(map));
    const saved = serializeGraph(doc);
    timed(times, "graph.parse", () => readMapDocument(saved));
    timed(times, "graph.serialize", () => serializeGraph(doc));
    timed(times, "graph.compile", () => compileGraph(doc));
    const regions = timed(times, "graph.regions", () => allRegions(doc));
    const sector = timed(times, "graph.hitTest", () =>
      sectorAt(doc, { x: at.x + 4, y: at.y + 4 }, regions),
    );
    assert(sector, `${size}: no sector beside the first corner`);
    timed(times, "graph.editLight", () =>
      graph.updateSector(doc, sector, { light: 160 }),
    );
    const vertex = graph.vertexNear(doc, at);
    timed(times, "graph.moveVertex", () =>
      graph.moveVertices(doc, { [vertex]: { x: at.x - 8, y: at.y } }),
    );
    const cut = timed(times, "graph.cut", () =>
      graph.drawStroke(doc, [
        { x: at.x + 2, y: at.y - 64 },
        { x: at.x + 2, y: at.y + 64 },
      ]),
    );
    assert.notEqual(cut.effect, "none", `${size}: the cut drew nothing`);
    if (size === "MAP12") {
      const level = levels.find((item) => item.slot === size);
      const native = timed(times, "graph.fromWad", () => graphFromDoom(level));
      timed(times, "graph.compileFromWad", () => compileGraph(native));
    }
    if (run > 0) samples.push(times);
  }
  const median = Object.fromEntries(
    Object.keys(samples[0]).map((key) => {
      const sorted = samples.map((item) => item[key]).toSorted((a, b) => a - b);
      return [key, Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10];
    }),
  );
  return { median, samples };
}

function fixture(size) {
  if (size === "MAP12") {
    const level = levels.find((item) => item.slot === size);
    return serializeMap(parseMap(decompileMap(level, names).map));
  }
  const count = Number(size);
  const cols = Math.ceil(Math.sqrt(count));
  const side = 64 * (cols + 3);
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
  const map = {
    name: `Load${size}`,
    complevel: "boom",
    vertices: {
      a: { x: 0, y: 0 },
      b: { x: side, y: 0 },
      c: { x: side, y: side },
      d: { x: 0, y: side },
    },
    sectors: [
      {
        id: "yard",
        name: "Yard",
        vertices: ["a", "b", "c", "d"],
        floor: 0,
        ceiling: 128,
        light: 176,
        floorTexture: "FLOOR4_8",
        ceilingTexture: "CEIL3_5",
        wallTexture: "STARTAN3",
      },
    ],
    things,
    switches: [],
    lines: {
      "b|c": {
        action: { kind: "exit", trigger: "switch", repeat: false, tag: 0 },
      },
    },
  };
  return JSON.stringify({ format: "wadsmith-map", version: 1, map });
}

function timed(times, key, run) {
  const start = performance.now();
  const value = run();
  times[key] = performance.now() - start;
  return value;
}

function compare(level) {
  const rooms = decompileMap(level, names).map;
  const roomLumps = compileLumps(rooms);
  const fromRooms = graphFromRooms(rooms);
  const native = graphFromDoom(level);
  const rebuilt = readLevel(compileGraphLumps(native));
  const roomLevel = readLevel(roomLumps);
  return {
    slot: level.slot,
    sectors: level.sectors.length,
    roomSectors: roomLevel.sectors.length,
    graphSectors: rebuilt.sectors.length,
    lines: level.lines.length,
    roomLines: roomLevel.lines.length,
    graphLines: rebuilt.lines.length,
    roomCompilersMatch: hex(compileGraphLumps(fromRooms)) === hex(roomLumps),
    graphKeepsRecords:
      same(rebuilt.lines, level.lines) &&
      same(rebuilt.sides, level.sides) &&
      same(rebuilt.sectors, level.sectors) &&
      same(rebuilt.things, level.things) &&
      same(ends(rebuilt), ends(level)),
    multiRegionSectors: countMultiRegion(native),
  };
}

function readLevel(lumps) {
  return readMaps([{ name: "level.wad", data: packWad(lumps) }])[0];
}

function hex(lumps) {
  return lumps.map((lump) => Buffer.from(lump.data).toString("hex")).join();
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function countMultiRegion(doc) {
  const counts = new Map();
  for (const region of allRegions(doc)) {
    counts.set(region.sector, (counts.get(region.sector) ?? 0) + 1);
  }
  return [...counts.values()].filter((count) => count > 1).length;
}

function ends(map) {
  return map.lines.flatMap((line) => [
    map.vertices[line.start],
    map.vertices[line.end],
  ]);
}
