import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { GameMap, Point } from "@/lib/map/types";
import type { Lump } from "@/lib/wad/compile";

import { defined } from "@/lib/defined";
import { arenaMap } from "@/lib/map/arena-map";
import { applyPositions } from "@/lib/map/edit";
import { featuredMaps } from "@/lib/map/featured";
import { drawLines, joinRooms } from "@/lib/map/reshape";
import { blankMap, starterMap } from "@/lib/map/starter-map";
import { serializeMap } from "@/lib/map/storage";
import { islandMap, pillarMap, testMap } from "@/lib/map/test-map";
import { compileLumps } from "@/lib/wad/compile";
import { decompileMap } from "@/lib/wad/decompile";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import type { MapGraph } from "./types";

import {
  drawStroke,
  joinSectors,
  mergeSectors,
  moveProblem,
  moveSector,
  moveVertices,
  updateLine,
  updateSector,
  vertexNear,
} from "./commands";
import { compileGraphLumps } from "./compile";
import { graphFromDoom, graphFromRooms } from "./convert";
import { demoRooms } from "./demo";
import { readMapDocument } from "./document";
import { commit, redo, startHistory, undo } from "./history";
import { sectorAt, sectorRegions } from "./regions";
import { serializeGraph } from "./storage";

const roomMaps: [string, GameMap][] = [
  ["test map", testMap],
  ["island map", islandMap],
  ["pillar map", pillarMap],
  ["starter map", starterMap],
  ["blank map", blankMap],
  ["arena map", arenaMap],
  ["shared floor demo", demoRooms],
  ...featuredMaps.map(({ title, map }): [string, GameMap] => [title, map]),
];

const sectorCount = (graph: MapGraph) => Object.keys(graph.sectors).length;

describe("reading room maps into the graph", () => {
  it.each(roomMaps)("compiles %s to the same bytes", (_, map) => {
    const graph = graphFromRooms(map);
    expect(lumpBytes(compileGraphLumps(graph))).toEqual(
      lumpBytes(compileLumps(map)),
    );
  });

  it.each(roomMaps)("opens %s from either saved format", (_, map) => {
    const fromRooms = readMapDocument(serializeMap(map));
    expect(fromRooms.source).toBe("rooms");
    const fromGraph = readMapDocument(serializeGraph(fromRooms.graph));
    expect(fromGraph.source).toBe("graph");
    expect(fromGraph.graph).toEqual(fromRooms.graph);
  });
});

function lumpBytes(lumps: Lump[]) {
  return Object.fromEntries(
    lumps.map((lump) => [lump.name, Buffer.from(lump.data).toString("hex")]),
  );
}

describe("reading WAD maps into the graph", () => {
  const wad = new Uint8Array(
    readFileSync(
      resolve(import.meta.dirname, "../wad/fixtures/freedoom1-e1m8-e3m3.wad"),
    ),
  );

  it.each(readMaps([{ name: "freedoom1.wad", data: wad }]))(
    "keeps every record of $slot",
    (level) => {
      const rebuilt = readLevel(compileGraphLumps(graphFromDoom(level)));
      expect(rebuilt.lines).toEqual(level.lines);
      expect(rebuilt.sides).toEqual(level.sides);
      expect(rebuilt.sectors).toEqual(level.sectors);
      expect(rebuilt.things).toEqual(level.things);
      const ends = (map: typeof level) =>
        map.lines.flatMap((line) => [
          map.vertices[line.start],
          map.vertices[line.end],
        ]);
      expect(ends(rebuilt)).toEqual(ends(level));
      const rooms = compileLumps(decompileMap(level).map);
      expect(readLevel(rooms).sectors.length).toBeGreaterThan(
        level.sectors.length,
      );
    },
  );
});

describe("sector regions", () => {
  it("finds the outline, holes and loose lines of each sector", () => {
    const graph = graphFromRooms(demoRooms);
    const regions = sectorRegions(graph);
    const [yard] = defined(regions.get("s1"));
    expect(regions.get("s1")).toHaveLength(1);
    expect(yard.outline.area).toBe(768 * 384);
    expect(yard.holes).toHaveLength(2);
    expect(yard.loose).toHaveLength(1);
    expect(sectorAt(graph, { x: 350, y: 100 })).toBe("s2");
    expect(sectorAt(graph, { x: 608, y: 256 })).toBe("s4");
    expect(sectorAt(graph, { x: 10, y: 10 })).toBe("s1");
    expect(sectorAt(graph, { x: -10, y: 10 })).toBeNull();
  });

  it("gives a joined sector one region per floor", () => {
    const joined = defined(
      joinSectors(graphFromRooms(demoRooms), ["s2", "s3"]),
    );
    expect(sectorRegions(joined).get("s2")).toHaveLength(2);
    expect(joined.sectors.s3).toBeUndefined();
    expect(sectorAt(joined, { x: 600, y: 230 })).toBe("s2");
  });
});

describe("drawing strokes", () => {
  const room = graphFromRooms(blankMap);

  it("cuts a sector in two with a stroke from wall to wall", () => {
    const { graph, effect, sectors } = drawStroke(room, [
      { x: 192, y: 0 },
      { x: 192, y: 320 },
    ]);
    expect(effect).toBe("cut");
    expect(sectors).toHaveLength(1);
    expect(sectorCount(graph)).toBe(2);
    expect(sectorAt(graph, { x: 100, y: 100 })).not.toBe(
      sectorAt(graph, { x: 300, y: 100 }),
    );
  });

  it("crosses walls from outside and splits them at new vertices", () => {
    const { graph, effect } = drawStroke(room, [
      { x: 192, y: -64 },
      { x: 192, y: 400 },
    ]);
    expect(effect).toBe("cut");
    expect(Object.keys(graph.lines)).toHaveLength(7);
    expect(vertexNear(graph, { x: 192, y: 0 })).not.toBeNull();
  });

  it("leaves a stroke that closes nothing as a line in the sector", () => {
    const { graph, effect } = drawStroke(room, [
      { x: 192, y: 64 },
      { x: 192, y: 256 },
    ]);
    expect(effect).toBe("line");
    expect(sectorCount(graph)).toBe(1);
    const line = Object.values(graph.lines).at(-1);
    expect(graph.sides[defined(line?.back)].sector).toBe(
      graph.sides[defined(line?.front)].sector,
    );
  });

  it("cuts a joined sector's region without touching its other floor", () => {
    const joined = defined(
      joinSectors(graphFromRooms(demoRooms), ["s2", "s3"]),
    );
    const { graph, sectors } = drawStroke(joined, [
      { x: 352, y: 64 },
      { x: 352, y: 128 },
    ]);
    expect(sectors).toHaveLength(1);
    expect(sectorRegions(graph).get("s2")).toHaveLength(2);
  });

  it("matches the room editor's split, and its join matches merge", () => {
    const stroke = [
      { x: 192, y: 0 },
      { x: 192, y: 320 },
    ];
    const oldCut = defined(drawLines(blankMap, stroke, 1, "split"));
    const newCut = drawStroke(room, stroke);
    expect(canonical(compileGraphLumps(newCut.graph))).toEqual(
      canonical(compileLumps(oldCut.map)),
    );
    const oldJoined = defined(
      joinRooms(
        oldCut.map,
        oldCut.map.sectors.map((sector) => sector.id),
      ),
    );
    const newMerged = defined(
      mergeSectors(newCut.graph, Object.keys(newCut.graph.sectors)),
    );
    expect(canonical(compileGraphLumps(newMerged))).toEqual(
      canonical(compileLumps(oldJoined.map)),
    );
  });

  it("matches the room editor when a corner moves", () => {
    const moved = applyPositions(blankMap, { v3: { x: 416, y: 352 } });
    const graph = moveVertices(room, {
      [defined(vertexNear(room, { x: 384, y: 320 }))]: { x: 416, y: 352 },
    });
    expect(canonical(compileGraphLumps(graph))).toEqual(
      canonical(compileLumps(moved)),
    );
  });
});

// Lines as the game sees them, with their sectors' looks in place of
// indices, so two builds compare whatever order they wrote records in.
function canonical(lumps: Lump[]) {
  const level = readLevel(lumps);
  const sectorOf = (side: number | null) => {
    if (side === null) return "-";
    const sector = level.sectors[level.sides[side].sector];
    return [sector.floor, sector.ceiling, sector.light, sector.tag].join(",");
  };
  return level.lines
    .map((line) => {
      const a = level.vertices[line.start];
      const b = level.vertices[line.end];
      const [first, second] = [`${a.x},${a.y}`, `${b.x},${b.y}`].toSorted();
      const sectors = [sectorOf(line.front), sectorOf(line.back)].toSorted();
      return `${first} ${second} ${sectors.join(" | ")} ${line.special}`;
    })
    .toSorted();
}

function readLevel(lumps: Lump[]) {
  return readMaps([{ name: "level.wad", data: packWad(lumps) }])[0];
}

describe("joining and merging", () => {
  it("merges sectors and drops the lines between them", () => {
    const cut = drawStroke(graphFromRooms(blankMap), [
      { x: 192, y: 0 },
      { x: 192, y: 320 },
    ]).graph;
    const merged = defined(mergeSectors(cut, Object.keys(cut.sectors)));
    expect(sectorCount(merged)).toBe(1);
    expect(Object.keys(merged.lines)).toHaveLength(6);
    expect(sectorRegions(merged).get("s1")).toHaveLength(1);
  });

  it("refuses to join a sector with nothing", () => {
    expect(joinSectors(graphFromRooms(blankMap), ["s1"])).toBeNull();
  });

  it("stitches a vertex dropped onto another", () => {
    const graph = drawStroke(graphFromRooms(blankMap), [
      { x: 192, y: 64 },
      { x: 192, y: 256 },
    ]).graph;
    const loose = defined(vertexNear(graph, { x: 192, y: 64 }));
    const other = defined(vertexNear(graph, { x: 192, y: 256 }));
    const stitched = moveVertices(graph, { [loose]: { x: 192, y: 256 } });
    expect(stitched.vertices[loose]).toBeUndefined();
    expect(
      Object.values(stitched.lines).some(
        (line) => line.from === other && line.to === other,
      ),
    ).toBe(false);
  });
});

describe("one undo per command", () => {
  it("restores the whole graph after a move, join, cut and edit", () => {
    const start = graphFromRooms(demoRooms);
    let history = startHistory(start);
    history = commit(
      history,
      moveSector(history.present, "s4", { x: 8, y: 0 }),
    );
    history = commit(
      history,
      defined(joinSectors(history.present, ["s2", "s3"])),
    );
    history = commit(
      history,
      drawStroke(history.present, [
        { x: 0, y: 192 },
        { x: 768, y: 192 },
      ]).graph,
    );
    history = commit(
      history,
      updateSector(history.present, "s2", { floor: 32 }),
    );
    const end = history.present;
    for (let step = 0; step < 4; step += 1) history = undo(history);
    expect(history.present).toEqual(start);
    for (let step = 0; step < 4; step += 1) history = redo(history);
    expect(history.present).toBe(end);
  });
});

describe("strokes that land off the grid", () => {
  it("keeps every vertex whole, so a cut saves, opens and compiles", () => {
    const strokes = [];
    for (let x = -64; x <= 448; x += 32) {
      for (let y = -64; y <= 384; y += 32) {
        strokes.push([
          { x: -64, y: -56 },
          { x, y },
        ]);
        strokes.push([
          { x: -8, y: 8 },
          { x: x + 8, y: y + 8 },
        ]);
      }
    }
    for (const base of [graphFromRooms(blankMap), graphFromRooms(demoRooms)]) {
      for (const points of strokes) {
        const { graph } = drawStroke(base, points);
        for (const vertex of Object.values(graph.vertices)) {
          expect(Number.isInteger(vertex.x) && Number.isInteger(vertex.y)).toBe(
            true,
          );
        }
        expect(readMapDocument(serializeGraph(graph)).graph).toEqual(graph);
        expect(() => compileGraphLumps(graph)).not.toThrow();
      }
    }
  });

  it("meets a corner the stroke passes beside instead of splitting next to it", () => {
    const { graph } = drawStroke(graphFromRooms(blankMap), [
      { x: -64, y: -56 },
      { x: 240, y: 208 },
    ]);
    expect(vertexNear(graph, { x: 0.48, y: 0 })).toBe(
      vertexNear(graph, { x: 0, y: 0 }),
    );
    expect(() => compileGraphLumps(graph)).not.toThrow();
  });
});

describe("reading graph files", () => {
  it("refuses ids that only exist on every object", () => {
    const graph = graphFromRooms(blankMap);
    const [id, line] = Object.entries(graph.lines)[0];
    const broken = {
      ...graph,
      lines: { ...graph.lines, [id]: { ...line, from: "constructor" } },
    };
    expect(() => readMapDocument(serializeGraph(broken))).toThrow(
      "A line ends at a vertex that isn't there.",
    );
  });

  it("keeps a WAD vertex at the bottom edge of the word", () => {
    const graph = graphFromRooms(blankMap);
    const [id] = Object.keys(graph.vertices);
    const edge = {
      ...graph,
      vertices: { ...graph.vertices, [id]: { x: -32768, y: 32768 } },
    };
    expect(readMapDocument(serializeGraph(edge)).graph).toEqual(edge);
  });
});

describe("refusing edits the game can't build", () => {
  const demo = graphFromRooms(demoRooms);

  it("refuses to merge sectors that share no line", () => {
    expect(mergeSectors(demo, ["s2", "s3"])).toBeNull();
  });

  it("names a move that crosses lines or folds a sector away", () => {
    const corner = defined(vertexNear(demo, { x: 320, y: 64 }));
    const opposite = defined(vertexNear(demo, { x: 384, y: 128 }));
    const crossed = moveVertices(demo, { [corner]: { x: 400, y: 96 } });
    expect(moveProblem(demo, crossed, [corner])).toBe(
      "That move makes lines cross.",
    );
    const folded = moveVertices(demo, { [corner]: demo.vertices[opposite] });
    expect(moveProblem(demo, folded, [opposite])).not.toBeNull();
    const fine = moveVertices(demo, { [corner]: { x: 312, y: 56 } });
    expect(moveProblem(demo, fine, [corner])).toBeNull();
  });

  it("checks lines that a dropped vertex was merged into", () => {
    const outer = defined(vertexNear(demo, { x: 0, y: 0 }));
    const target = defined(vertexNear(demo, { x: 320, y: 64 }));
    const merged = moveVertices(demo, { [outer]: demo.vertices[target] });
    expect(moveProblem(demo, merged, [outer])).toBe(
      "That move makes lines cross.",
    );
  });

  it("refuses a corner dropped in the middle of a wall", () => {
    const corner = defined(vertexNear(demo, { x: 320, y: 64 }));
    const touching = moveVertices(demo, { [corner]: { x: 320, y: 0 } });
    expect(moveProblem(demo, touching, [corner])).toBe(
      "That move makes lines cross.",
    );
  });

  it("refuses every vertex-on-vertex drop that tangles the demo", () => {
    const ids = Object.keys(demo.vertices);
    const tangled = (graph: MapGraph) =>
      Object.values(graph.lines).some((line, index, lines) =>
        lines
          .slice(index + 1)
          .some(
            (other) =>
              ![other.from, other.to].some(
                (end) => end === line.from || end === line.to,
              ) &&
              segmentsCross(
                graph.vertices[line.from],
                graph.vertices[line.to],
                graph.vertices[other.from],
                graph.vertices[other.to],
              ),
          ),
      );
    const missed = ids.flatMap((id) =>
      ids
        .filter((target) => target !== id)
        .filter((target) => {
          const after = moveVertices(demo, { [id]: demo.vertices[target] });
          return tangled(after) && moveProblem(demo, after, [id]) === null;
        }),
    );
    expect(missed).toEqual([]);
  });
});

function segmentsCross(a: Point, b: Point, c: Point, d: Point) {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const denominator = r.x * s.y - r.y * s.x;
  if (denominator === 0) return false;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / denominator;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / denominator;
  return t > 0 && t < 1 && u > 0 && u < 1;
}

describe("stitching lines on top of each other", () => {
  it("keeps the line the map lists first, with its special", () => {
    const box = (id: string, left: number): GameMap["sectors"][number] => ({
      ...blankMap.sectors[0],
      id,
      name: id,
      vertices: ["a", "b", "c", "d"].map((corner) => `${corner}${left}`),
    });
    const corners = (left: number) => ({
      [`a${left}`]: { x: left, y: 0 },
      [`b${left}`]: { x: left + 64, y: 0 },
      [`c${left}`]: { x: left + 64, y: 64 },
      [`d${left}`]: { x: left, y: 64 },
    });
    const graph = graphFromRooms({
      vertices: { ...corners(0), ...corners(80) },
      sectors: [box("s1", 0), box("s2", 80)],
      things: [],
      switches: [],
    });
    const at = (x: number, y: number) => defined(vertexNear(graph, { x, y }));
    const [wall] = defined(
      Object.entries(graph.lines).find(([, { from, to }]) =>
        [from, to].every((end) => graph.vertices[end].x === 64),
      ),
    );
    const stitched = moveVertices(updateLine(graph, wall, { special: 11 }), {
      [at(64, 0)]: { x: 80, y: 0 },
      [at(64, 64)]: { x: 80, y: 64 },
    });
    expect(stitched.lines[wall]).toMatchObject({ special: 11 });
    expect(stitched.lines[wall].back).not.toBeNull();
  });
});

describe("strokes beside a corner off the wall", () => {
  it("splits the crossed wall and folds it into the corner", () => {
    let graph = graphFromRooms(blankMap);
    for (const stroke of [
      [
        { x: 192, y: 162 },
        { x: 192, y: 250 },
      ],
      [
        { x: 100, y: 100 },
        { x: 370, y: 280 },
      ],
      [
        { x: 200, y: 172 },
        { x: 152.977, y: 107.279 },
      ],
    ]) {
      graph = drawStroke(graph, stroke).graph;
    }
    const corner = defined(vertexNear(graph, { x: 192, y: 162 }));
    const ends = Object.values(graph.lines).filter(
      (line) => line.from === corner || line.to === corner,
    );
    expect(ends.length).toBeGreaterThanOrEqual(4);
    expect(moveProblem(graph, graph, Object.keys(graph.vertices))).toBeNull();
  });

  it("stops a sector at the edge of the map instead of squashing it", () => {
    const graph = graphFromRooms(blankMap);
    const moved = moveSector(graph, "s1", { x: 40000, y: 0 });
    const xs = Object.values(moved.vertices).map((vertex) => vertex.x);
    expect(new Set(xs).size).toBe(2);
    expect(() => compileGraphLumps(moved)).not.toThrow();
  });
});
