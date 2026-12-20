import { describe, expect, it } from "vitest";

import type { MapGraph } from "@/lib/graph/types";
import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import {
  drawStroke,
  joinSectors,
  mergeSectors,
  moveVertices,
  splitLine,
  updateLine,
  updateSector,
} from "@/lib/graph/commands";
import { convertToGraph } from "@/lib/graph/model";
import { landRoomEdit } from "@/lib/graph/room-edits";
import { parseGraph } from "@/lib/graph/storage";
import { twoRooms } from "@/lib/graph/test-maps";
import {
  addThing,
  setRoomDoor,
  setRoomLift,
  updateSector as updateRoom,
} from "@/lib/map/edit";
import { featuredMaps } from "@/lib/map/featured";
import { starterMap } from "@/lib/map/starter-map";
import { testMap } from "@/lib/map/test-map";
import { addWallDoor } from "@/lib/map/wall-door";

import {
  applyGraphPatch,
  diffGraphs,
  fitGraphPatch,
  graphFaults,
  type GraphPatch,
  type GraphWrites,
  noteGraphWrites,
  parseGraphPatch,
} from "./graph-patch";

const base = graphOf(testMap);
const lineId = (graph: MapGraph, isShared: boolean) =>
  defined(
    Object.entries(graph.lines).find(
      ([, line]) => (line.back !== null) === isShared,
    ),
  )[0];
const shared = lineId(base, true);
const solid = lineId(base, false);
const [sectorA, sectorB] = Object.keys(base.sectors);

const edits: [string, () => readonly [MapGraph, MapGraph]][] = [
  ...[starterMap, testMap, ...featuredMaps.map((item) => item.map)].map(
    (map, at): [string, () => readonly [MapGraph, MapGraph]] => [
      `a moved corner on map ${at + 1}`,
      () =>
        roomEdit(map, (rooms) => {
          const [id, point] = Object.entries(rooms.vertices)[0];
          const moved = { x: point.x + 8, y: point.y - 8 };
          return { ...rooms, vertices: { ...rooms.vertices, [id]: moved } };
        }),
    ],
  ),
  [
    "a room's heights and flats",
    () =>
      roomEdit(testMap, (rooms) =>
        updateRoom(rooms, rooms.sectors[0].id, {
          floor: 16,
          ceilingTexture: "F_SKY1",
        }),
      ),
  ],
  [
    "a new thing",
    () =>
      roomEdit(testMap, (rooms) => addThing(rooms, "imp", { x: 8, y: 8 }).map),
  ],
  [
    "a door in a shared wall",
    () =>
      roomEdit(twoRooms, (rooms) => {
        const made = addWallDoor(rooms, "v2|v3", {
          opensBy: "use",
          closes: true,
          texture: "BIGDOOR2",
        });
        if (!("map" in made)) throw new Error("No door.");
        return made.map;
      }),
  ],
  [
    "a room made a door",
    () =>
      roomEdit(testMap, (rooms) =>
        setRoomDoor(rooms, rooms.sectors[1].id, {
          opensBy: "use",
          closes: true,
          texture: "BIGDOOR2",
        }),
      ),
  ],
  [
    "a room made a lift",
    () =>
      roomEdit(testMap, (rooms) =>
        setRoomLift(rooms, rooms.sectors[1].id, {
          trigger: "use",
          repeat: true,
        }),
      ),
  ],
  [
    "a split line",
    () => {
      const line = base.lines[shared];
      const from = base.vertices[line.from];
      const to = base.vertices[line.to];
      return [
        base,
        splitLine(base, shared, {
          x: Math.round((from.x + to.x) / 2),
          y: Math.round((from.y + to.y) / 2),
        }).graph,
      ];
    },
  ],
  [
    "joined sectors",
    () => [base, defined(joinSectors(base, [sectorA, sectorB]))],
  ],
  [
    "merged sectors",
    () => {
      const line = base.lines[shared];
      const ids = [line.front, defined(line.back)].map(
        (side) => base.sides[side].sector,
      );
      return [base, defined(mergeSectors(base, ids))];
    },
  ],
  [
    "a stroke across a room",
    () => {
      const graph = graphOf(starterMap);
      const xs = Object.values(graph.vertices).map((point) => point.x);
      const ys = Object.values(graph.vertices).map((point) => point.y);
      const middle = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
      const stroke = drawStroke(graph, [
        { x: Math.min(...xs), y: middle },
        { x: Math.max(...xs), y: middle },
      ]);
      return [graph, stroke.graph];
    },
  ],
];

describe("graph patches", () => {
  it.each(edits)("carry %s", (_name, make) => {
    const [from, to] = make();
    const patch = sent(from, to);
    expect(patch).not.toEqual({});
    const landed = land(from, patch);
    expect(landed).toEqual(to);
    const records = { ...landed };
    delete records.rooms;
    expect(() => parseGraph(records)).not.toThrow();
    expect(graphFaults(landed)).toEqual(new Set());
    // Sent again, as after a dropped link, it changes nothing more.
    expect(land(landed, patch)).toEqual(to);
  });

  it("keeps what a graph holds besides its records", () => {
    const graph: MapGraph = {
      ...base,
      rooms: testMap,
      source: [{ name: "LINEDEFS", data: "AAAA" }],
      kept: [{ name: "D_RUNNIN", data: "AAAA" }],
      info: [["music", "D_RUNNIN"]],
    };
    const next = land(graph, sent(graph, updateLine(graph, solid, { tag: 7 })));
    expect(next.lines[solid].tag).toBe(7);
    for (const part of ["rooms", "source", "kept", "info"] as const) {
      expect(next[part]).toBe(graph[part]);
    }
  });

  it("combine when they change different records, in either order", () => {
    const ana = sent(base, updateLine(base, solid, { special: 11 }));
    const bo = sent(base, updateSector(base, sectorA, { light: 96 }));
    const one = land(land(base, ana), bo);
    expect(one).toEqual(land(land(base, bo), ana));
    expect(one.lines[solid].special).toBe(11);
    expect(one.sectors[sectorA].light).toBe(96);
  });

  it("combine when they change different fields of one record", () => {
    const ana = sent(base, updateLine(base, solid, { flags: 0x21 }));
    const bo = sent(base, updateLine(base, solid, { tag: 9 }));
    expect(land(land(base, ana), bo).lines[solid]).toMatchObject({
      flags: 0x21,
      tag: 9,
    });
  });

  it("turn the later of two edits to one field away, naming the record", () => {
    const ana = sent(base, updateSector(base, sectorA, { floor: 8 }));
    const bo = sent(base, updateSector(base, sectorA, { floor: 24 }));
    const first = land(base, ana);
    expect(fitGraphPatch(first, bo)).toEqual({
      error: "clash",
      keys: [`sectors:${sectorA}`],
    });
    // Two people making the same change both land.
    expect(land(first, ana)).toEqual(first);
  });

  it("land whole or not at all", () => {
    const both = updateSector(updateLine(base, solid, { tag: 5 }), sectorA, {
      floor: 24,
    });
    const first = land(
      base,
      sent(base, updateSector(base, sectorA, { floor: 8 })),
    );
    const fit = fitGraphPatch(first, sent(base, both));
    expect(fit).toEqual({ error: "clash", keys: [`sectors:${sectorA}`] });
    expect(first.lines[solid].tag).toBe(base.lines[solid].tag);
  });

  it("don't move a corner someone else moved the other way", () => {
    const [id, point] = Object.entries(base.vertices)[0];
    const ana = sent(
      base,
      moveVertices(base, { [id]: { x: point.x + 8, y: point.y } }),
    );
    const bo = sent(
      base,
      moveVertices(base, { [id]: { x: point.x, y: point.y + 8 } }),
    );
    expect(fitGraphPatch(land(base, ana), bo)).toEqual({
      error: "clash",
      keys: [`vertices:${id}`],
    });
  });

  it("don't split a line someone else split", () => {
    const line = base.lines[shared];
    const from = base.vertices[line.from];
    const to = base.vertices[line.to];
    const at = (part: number) => ({
      x: Math.round(from.x + (to.x - from.x) * part),
      y: Math.round(from.y + (to.y - from.y) * part),
    });
    const ana = sent(base, splitLine(base, shared, at(0.25)).graph);
    const theirs = splitLine(base, shared, at(0.75)).graph;
    // Bo's browser ends its ids with other letters.
    const renamed = JSON.parse(
      JSON.stringify(theirs).replace(
        new RegExp(
          `"(${Object.keys(theirs.vertices)
            .concat(Object.keys(theirs.lines), Object.keys(theirs.sides))
            .filter(
              (id) => !base.vertices[id] && !base.lines[id] && !base.sides[id],
            )
            .join("|")})"`,
          "g",
        ),
        '"$1bo"',
      ),
    ) as MapGraph;
    const fit = fitGraphPatch(land(base, ana), sent(base, renamed));
    expect(fit).toMatchObject({ error: "clash" });
    expect("keys" in fit ? fit.keys : []).toContain(`lines:${shared}`);
  });

  it("turn away a new record under an id someone else took", () => {
    const line = base.lines[solid];
    const from = base.vertices[line.from];
    const to = base.vertices[line.to];
    const split = (part: number) =>
      splitLine(base, solid, {
        x: Math.round(from.x + (to.x - from.x) * part),
        y: Math.round(from.y + (to.y - from.y) * part),
      }).graph;
    const fit = fitGraphPatch(
      land(base, sent(base, split(0.25))),
      sent(base, split(0.75)),
    );
    expect(fit).toMatchObject({ error: "taken" });
  });

  it("don't remove a record someone else changed, or change one removed", () => {
    const joined = defined(joinSectors(base, [sectorA, sectorB]));
    const lit = updateSector(base, sectorB, { light: 64 });
    expect(
      fitGraphPatch(land(base, sent(base, lit)), sent(base, joined)),
    ).toEqual({ error: "clash", keys: [`sectors:${sectorB}`] });
    expect(
      fitGraphPatch(land(base, sent(base, joined)), sent(base, lit)),
    ).toEqual({ error: "clash", keys: [`sectors:${sectorB}`] });
  });

  it("turn away an edit that would leave a side facing a sector that's gone", () => {
    const joined = defined(joinSectors(base, [sectorA, sectorB]));
    const side = defined(
      Object.entries(base.sides).find(([, item]) => item.sector === sectorA),
    );
    const turned: MapGraph = {
      ...base,
      sides: { ...base.sides, [side[0]]: { ...side[1], sector: sectorB } },
    };
    const fit = fitGraphPatch(
      land(base, sent(base, joined)),
      sent(base, turned),
    );
    expect(fit).toEqual({ error: "broken", keys: [`sides:${side[0]}`] });
  });

  it("turn away a line on a missing end, a missing side or another line's side", () => {
    const line = base.lines[solid];
    const other = base.lines[shared];
    const side = base.sides[line.front];
    const added = (id: string, record: object) =>
      fitGraphPatch(base, {
        set: {
          sides: { fresh: { ...side } },
          lines: { [id]: { ...line, front: "fresh", ...record } },
        },
        at: 0,
      });
    expect(added("x1", { from: "nowhere" })).toEqual({
      error: "broken",
      keys: ["lines:x1"],
    });
    expect(added("x2", { front: "nowhere" })).toEqual({
      error: "broken",
      keys: ["lines:x2"],
    });
    expect(added("x3", { to: line.from })).toEqual({
      error: "broken",
      keys: ["lines:x3"],
    });
    const twice = added("x4", { front: other.front, back: null });
    expect(twice).toMatchObject({ error: "broken" });
    expect(new Set("keys" in twice ? twice.keys : [])).toEqual(
      new Set(["lines:x4", `lines:${shared}`]),
    );
  });

  it("turn away a new fault in a line that already had one", () => {
    const line = base.lines[solid];
    const side = base.sides[line.front];
    const looped: MapGraph = {
      ...base,
      vertices: { ...base.vertices, lone: { x: 0, y: 0 } },
      sides: { ...base.sides, fresh: { ...side } },
      lines: {
        ...base.lines,
        loop: { ...line, from: "lone", to: "lone", front: "fresh", back: null },
      },
    };
    expect(() => parseGraph(looped)).not.toThrow();
    const cut: MapGraph = { ...looped, vertices: base.vertices };
    expect(fitGraphPatch(looped, sent(looped, cut))).toEqual({
      error: "broken",
      keys: ["lines:loop"],
    });
    const unsided: MapGraph = { ...looped, sides: base.sides };
    expect(fitGraphPatch(looped, sent(looped, unsided))).toEqual({
      error: "broken",
      keys: ["lines:loop"],
    });
  });

  it("hold a record the edit only read to what it saw", () => {
    const guarded: GraphPatch = {
      ...diffGraphs(base, updateLine(base, solid, { tag: 3 }), 0),
    };
    guarded.base = {
      ...guarded.base,
      sectors: { [sectorA]: { floor: base.sectors[sectorA].floor } },
    };
    expect(parseGraphPatch(guarded)).not.toBeNull();
    const raised = land(
      base,
      sent(base, updateSector(base, sectorA, { floor: 40 })),
    );
    expect(fitGraphPatch(raised, guarded)).toEqual({
      error: "clash",
      keys: [`sectors:${sectorA}`],
    });
    expect("patch" in fitGraphPatch(base, guarded)).toBe(true);
  });

  describe("on a server that has seen who wrote what", () => {
    interface Server {
      graph: MapGraph;
      revision: number;
      writes: GraphWrites;
    }
    const start = (): Server => ({
      graph: base,
      revision: 1,
      writes: { from: 1, paths: new Map() },
    });
    const take = (server: Server, author: string, patch: GraphPatch) => {
      const fit = fitGraphPatch(server.graph, patch, {
        writes: server.writes,
        author,
      });
      if ("error" in fit) return fit;
      server.revision += 1;
      noteGraphWrites(
        server.writes,
        server.graph,
        fit.patch,
        server.revision,
        author,
      );
      server.graph = applyGraphPatch(server.graph, fit.patch);
      return null;
    };
    const lit = updateSector(base, sectorA, { light: 96 });
    const dim = updateSector(base, sectorA, { light: 64 });
    const clash = { error: "clash", keys: [`sectors:${sectorA}`] };

    it("turn away an edit to a field someone else set back to what it held", () => {
      const server = start();
      expect(take(server, "bo", diffGraphs(base, dim, 1))).toBeNull();
      expect(take(server, "bo", diffGraphs(dim, base, 2))).toBeNull();
      // Ana's edit finds the value it was made from, but not as she saw it.
      expect(take(server, "ana", diffGraphs(base, lit, 1))).toEqual(clash);
      expect(take(server, "ana", diffGraphs(base, lit, 3))).toBeNull();
    });

    it("turn away an undo over someone else's write of an equal value", () => {
      const server = start();
      expect(take(server, "ana", diffGraphs(base, lit, 1))).toBeNull();
      expect(take(server, "bo", diffGraphs(lit, dim, 2))).toBeNull();
      expect(take(server, "bo", diffGraphs(dim, lit, 3))).toBeNull();
      const undo: GraphPatch = { ...diffGraphs(lit, base, 2), strict: true };
      expect(take(server, "ana", undo)).toEqual(clash);
      expect(server.graph.sectors[sectorA].light).toBe(96);
    });

    it("let an editor build on edits of their own they haven't heard back", () => {
      const server = start();
      expect(take(server, "ana", diffGraphs(base, lit, 1))).toBeNull();
      expect(take(server, "ana", diffGraphs(lit, dim, 1))).toBeNull();
      const undo: GraphPatch = { ...diffGraphs(dim, lit, 1), strict: true };
      expect(take(server, "ana", undo)).toBeNull();
      expect(server.graph).toEqual(lit);
    });

    it("tell an editor's own write from one before it by someone else", () => {
      const server = start();
      const tagged = updateSector(dim, sectorA, { tag: 4 });
      expect(take(server, "bo", diffGraphs(base, dim, 1))).toBeNull();
      expect(take(server, "ana", diffGraphs(dim, tagged, 2))).toBeNull();
      // Ana removes the sector's name having seen neither, so not Bo's light.
      const gone = { ...base, sectors: { ...base.sectors } };
      delete gone.sectors[sectorA];
      const removal = diffGraphs(tagged, gone, 1);
      expect(take(server, "ana", removal)).toMatchObject({ error: "clash" });
    });

    it("turn away an undo that would bring back a record someone else removed", () => {
      const server = start();
      const joined = defined(joinSectors(base, [sectorA, sectorB]));
      expect(take(server, "bo", diffGraphs(base, joined, 1))).toBeNull();
      // Ana joined them too, which changed nothing, and takes that back.
      expect(take(server, "ana", diffGraphs(base, joined, 1))).toBeNull();
      const undo: GraphPatch = { ...diffGraphs(joined, base, 1), strict: true };
      expect(take(server, "ana", undo)).toMatchObject({ error: "clash" });
      expect(server.graph).toEqual(joined);
      expect(take(server, "bo", { ...undo, at: 2 })).toBeNull();
    });

    it("let two people make the same change", () => {
      const server = start();
      expect(take(server, "ana", diffGraphs(base, lit, 1))).toBeNull();
      expect(take(server, "bo", diffGraphs(base, lit, 1))).toBeNull();
      // Bo's changed nothing, so the field is Ana's to take back.
      const undo: GraphPatch = { ...diffGraphs(lit, base, 1), strict: true };
      expect(take(server, "bo", undo)).toEqual(clash);
      expect(take(server, "ana", { ...undo, at: 3 })).toBeNull();
    });

    it("turn away an undo it can't check, and check other edits by value", () => {
      const server = start();
      server.revision = 5;
      server.writes = { from: 5, paths: new Map() };
      const undo: GraphPatch = { ...diffGraphs(base, lit, 4), strict: true };
      expect(take(server, "ana", undo)).toEqual({ error: "stale", keys: [] });
      expect(take(server, "ana", diffGraphs(base, lit, 4))).toBeNull();
      expect(take(server, "bo", diffGraphs(base, dim, 4))).toEqual(clash);
      const theirs: GraphPatch = { ...diffGraphs(lit, base, 5), strict: true };
      expect(take(server, "bo", theirs)).toEqual(clash);
      // Without a record of writes, as in a browser, the same holds.
      expect(fitGraphPatch(base, undo)).toEqual({ error: "stale", keys: [] });
    });

    it("turn away an undo that would bring a record back as it was before someone else's change", () => {
      const server = start();
      const [id, thing] = Object.entries(base.things)[0];
      const moved: MapGraph = {
        ...base,
        things: { ...base.things, [id]: { ...thing, x: thing.x + 8 } },
      };
      const gone: MapGraph = { ...base, things: { ...base.things } };
      delete gone.things[id];
      expect(take(server, "bo", diffGraphs(base, moved, 1))).toBeNull();
      expect(take(server, "ana", diffGraphs(moved, gone, 2))).toBeNull();
      const old: GraphPatch = { ...diffGraphs(gone, base, 1), strict: true };
      expect(take(server, "ana", old)).toEqual({
        error: "clash",
        keys: [`things:${id}`],
      });
      const undo: GraphPatch = { ...diffGraphs(gone, moved, 3), strict: true };
      expect(take(server, "ana", undo)).toBeNull();
      expect(server.graph).toEqual(moved);
    });

    it("tell a record whose id holds a colon from a field of another", () => {
      const server = start();
      const named: MapGraph = {
        ...lit,
        sectors: {
          ...lit.sectors,
          [`${sectorA}:light`]: base.sectors[sectorA],
          [`${sectorA}:`]: base.sectors[sectorA],
        },
      };
      expect(take(server, "bo", diffGraphs(base, lit, 1))).toBeNull();
      expect(take(server, "ana", diffGraphs(lit, named, 1))).toBeNull();
      expect(server.graph).toEqual(named);
    });

    it("start over once it holds too many writes, and turn away the undos from before", () => {
      const server = start();
      const crowded = (from: number): MapGraph => ({
        ...base,
        vertices: {
          ...base.vertices,
          ...Object.fromEntries(
            Array.from({ length: 30_000 }, (_, at) => [
              `n${from + at}`,
              { x: 0, y: 0 },
            ]),
          ),
        },
      });
      expect(take(server, "bo", diffGraphs(base, crowded(0), 1))).toBeNull();
      expect(server.writes.from).toBe(1);
      expect(take(server, "bo", diffGraphs(crowded(0), base, 2))).toBeNull();
      expect(server.writes).toMatchObject({ from: 3 });
      expect(server.writes.paths.size).toBe(60_000);
      const undo: GraphPatch = { ...diffGraphs(base, lit, 2), strict: true };
      expect(take(server, "ana", undo)).toEqual({ error: "stale", keys: [] });
      expect(take(server, "ana", { ...undo, at: 3 })).toBeNull();
    });

    it("combine edits to different fields of one record", () => {
      const server = start();
      const tagged = updateSector(base, sectorA, { tag: 4 });
      expect(take(server, "ana", diffGraphs(base, lit, 1))).toBeNull();
      expect(take(server, "bo", diffGraphs(base, tagged, 1))).toBeNull();
      expect(server.graph.sectors[sectorA]).toMatchObject({
        light: 96,
        tag: 4,
      });
    });
  });

  it("refuse a graph past what a map can hold", () => {
    const vertices = Object.fromEntries(
      Array.from({ length: 65535 }, (_, at) => [`p${at}`, { x: 0, y: 0 }]),
    );
    const full = { ...base, vertices };
    const one = { set: { vertices: { extra: { x: 1, y: 1 } } }, at: 0 };
    expect(fitGraphPatch(full, one)).toEqual({
      error: "too-big",
      keys: ["vertices"],
    });
  });

  it("parse only records a graph can hold", () => {
    const line = base.lines[solid];
    const bad: unknown[] = [
      null,
      [],
      { extra: {} },
      { set: { rooms: {} } },
      { set: { lines: { ["x".repeat(65)]: line } } },
      { set: { lines: { a: { ...line, color: "red" } } } },
      { set: { lines: { a: { ...line, flags: 65536 } } } },
      { set: { lines: { a: { ...line, flags: 1.5 } } } },
      { set: { lines: { a: { from: line.from } } } },
      {
        set: {
          sides: { a: { ...base.sides[line.front], upper: "TOOLONGNAME" } },
        },
      },
      { set: { vertices: { a: { x: 0, y: 32769 } } } },
      { set: { sectors: { a: { ...base.sectors[sectorA], name: null } } } },
      // A removal says what it removes, and a change what it changes from.
      { set: { lines: { a: null } } },
      { merge: { lines: { a: { tag: 1 } } } },
      { merge: { lines: { a: {} } }, base: { lines: { a: {} } } },
      {
        merge: { vertices: { a: { x: 1 } } },
        base: { vertices: { a: { x: 0 } } },
      },
      {
        merge: { lines: { a: { to: "b" } } },
        base: { lines: { a: { to: "c" } } },
      },
      {
        set: { lines: { a: line } },
        merge: { lines: { a: { tag: 1 } } },
        base: { lines: { a: { tag: 0 } } },
      },
      { set: { lines: { a: line } }, base: { lines: { a: line } } },
    ];
    for (const patch of bad) {
      const made =
        typeof patch === "object" && patch !== null && !Array.isArray(patch)
          ? { ...patch, at: 0 }
          : patch;
      expect(parseGraphPatch(JSON.parse(JSON.stringify(made)))).toBeNull();
    }
    // A patch says the revision it was made at.
    const good = { set: { vertices: { a: { x: 0, y: 0 } } } };
    expect(parseGraphPatch({ ...good, at: 0 })).not.toBeNull();
    expect(parseGraphPatch({ ...good, at: 3, strict: true })).not.toBeNull();
    for (const stamp of [
      {},
      { at: -1 },
      { at: 1.5 },
      { at: 0, strict: false },
    ]) {
      expect(parseGraphPatch({ ...good, ...stamp })).toBeNull();
    }
    expect(
      parseGraphPatch(
        JSON.parse('{"set":{"lines":{"__proto__":null}},"at":0}'),
      ),
    ).toBeNull();
    expect(parseGraphPatch({ at: 0 })).toEqual({ at: 0 });
    expect(
      parseGraphPatch({
        merge: { sectors: { a: { name: null } } },
        base: { sectors: { a: { name: "Hall" } } },
        at: 0,
      }),
    ).not.toBeNull();
  });
});

function graphOf(map: GameMap) {
  const converted = convertToGraph(map);
  if (!("map" in converted)) throw new Error(converted.problem);
  return defined(converted.map.graph);
}

function roomEdit(map: GameMap, edit: (map: GameMap) => GameMap) {
  const converted = convertToGraph(map);
  if (!("map" in converted)) throw new Error(converted.problem);
  const landed = landRoomEdit(converted.map, edit(converted.map));
  if (!("map" in landed)) throw new Error(landed.problem);
  return [defined(converted.map.graph), defined(landed.map.graph)] as const;
}

// A patch as it crosses the wire.
function sent(from: MapGraph, to: MapGraph) {
  const patch = parseGraphPatch(
    JSON.parse(JSON.stringify(diffGraphs(from, to, 0))),
  );
  if (!patch) throw new Error("The patch didn't parse.");
  return patch;
}

function land(graph: MapGraph, patch: GraphPatch) {
  const fit = fitGraphPatch(graph, patch);
  if ("error" in fit) throw new Error(`${fit.error}: ${fit.keys.join(" ")}`);
  return applyGraphPatch(graph, fit.patch);
}
