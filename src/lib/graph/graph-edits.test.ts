import { describe, expect, it } from "vitest";

import type { GameMap, Point } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import {
  addRoom,
  applyPositions,
  positionsOf,
  removeSector,
  updateSector,
} from "@/lib/map/edit";
import { copyParts, pasteParts } from "@/lib/map/fragment";
import { rebaseEdit } from "@/lib/map/rebase-edit";
import { blankMap } from "@/lib/map/starter-map";
import { testMap } from "@/lib/map/test-map";
import { validateMap } from "@/lib/map/validate";

import { vertexNear } from "./commands";
import { compileGraphLumps } from "./compile";
import { graphFromRooms } from "./convert";
import { demoRooms } from "./demo";
import {
  drawOnMap,
  dropOnMap,
  joinOnMap,
  mergeOnMap,
  strokeOnMap,
} from "./graph-edits";
import { sectorRegions } from "./regions";
import { landRoomEdit } from "./room-edits";
import { graphMap, roomsView } from "./rooms-view";
import { liftMap, twoRooms } from "./test-maps";

const at = (x: number, y: number): Point => ({ x, y });
const kept = (map: GameMap) => graphMap(graphFromRooms(map), map);
const one = kept(blankMap);

describe("what a stroke does", () => {
  it.each([
    ["cut", [at(192, 0), at(192, 320)]],
    ["line", [at(100, 100), at(200, 100)]],
    ["room", [at(384, 0), at(512, 0), at(512, 320), at(384, 320)]],
    ["room", [at(600, 0), at(700, 0), at(700, 100), at(600, 0)]],
    ["none", [at(600, 0), at(700, 0), at(700, 100)]],
    ["none", [at(384, 100), at(500, 100)]],
  ])("is a %s", (effect, points) => {
    expect(strokeOnMap(one, points)).toBe(effect);
    const drawn = drawOnMap(one, points);
    expect(drawn?.effect ?? "none").toBe(effect);
  });

  it("joins a pillar to a wall without closing anything", () => {
    const pillar = defined(
      drawOnMap(one, [
        at(100, 100),
        at(200, 100),
        at(200, 200),
        at(100, 200),
        at(100, 100),
      ]),
    );
    expect(pillar.effect).toBe("cut");
    expect(strokeOnMap(pillar.map, [at(0, 100), at(100, 100)])).toBe("join");
  });

  it("textures a cut like the room's walls, so a step there has a face", () => {
    const looks = (map: GameMap) =>
      Object.values(defined(map.graph).lines).flatMap(({ front, back }) => {
        const { sides } = defined(map.graph);
        return back === null || sides[front].sector === sides[back].sector
          ? []
          : [front, back].map((id) => [sides[id].upper, sides[id].lower]);
      });
    const wall = [one.sectors[0].wallTexture, one.sectors[0].wallTexture];
    const cut = defined(drawOnMap(one, [at(192, 0), at(192, 320)])).map;
    expect(looks(cut)).toEqual([wall, wall]);
    // A line that stops short divides nothing until another finishes it.
    const part = defined(drawOnMap(one, [at(192, 0), at(192, 160)])).map;
    expect(looks(part)).toEqual([]);
    const whole = defined(drawOnMap(part, [at(192, 160), at(192, 320)])).map;
    expect(looks(whole)).toEqual([wall, wall, wall, wall]);
  });

  it("textures a trigger line once it divides the room", () => {
    const { map: part } = defined(drawOnMap(one, [at(192, 0), at(192, 160)]));
    const { lines } = defined(part.graph);
    const [id] = Object.keys(lines).filter(
      (line) => !(line in defined(one.graph).lines) && lines[line].back,
    );
    const special = 88;
    const trigger = { ...lines[id], special };
    const triggered = graphMap(
      { ...defined(part.graph), lines: { ...lines, [id]: trigger } },
      part,
    );
    const { map } = defined(drawOnMap(triggered, [at(192, 160), at(192, 320)]));
    const after = defined(map.graph);
    expect(after.lines[id].special).toBe(special);
    for (const side of [after.lines[id].front, defined(after.lines[id].back)]) {
      expect(after.sides[side]).toMatchObject({
        upper: "STARTAN3",
        lower: "STARTAN3",
      });
    }
  });

  it("shows the line that leads to a loop", () => {
    const { map } = defined(
      drawOnMap(one, [
        at(0, 64),
        at(200, 64),
        at(200, 200),
        at(96, 200),
        at(96, 16),
      ]),
    );
    const graph = defined(map.graph);
    expect([...roomsView(graph).lines].toSorted()).toEqual(
      Object.keys(graph.lines).toSorted(),
    );
  });

  it("leaves a map kept as rooms alone", () => {
    expect(drawOnMap(blankMap, [at(192, 0), at(192, 320)])).toBeNull();
    expect(strokeOnMap(blankMap, [at(192, 0), at(192, 320)])).toBeNull();
    expect(dropOnMap(blankMap, {})).toBeNull();
  });
});

describe("closing a room in empty space", () => {
  it("shares the walls it is drawn against and looks like that room", () => {
    const { map, rooms } = defined(
      drawOnMap(one, [at(384, 0), at(512, 0), at(512, 320), at(384, 320)]),
    );
    const graph = defined(map.graph);
    expect(map.sectors).toHaveLength(2);
    const [room] = map.sectors;
    const drawn = defined(map.sectors.find((item) => item.id === rooms[0]));
    expect(drawn.floorTexture).toBe(room.floorTexture);
    expect(drawn.wallTexture).toBe(room.wallTexture);
    const shared = Object.values(graph.lines).filter((line) => line.back);
    expect(shared).toHaveLength(1);
    expect(shared[0].flags & 5).toBe(4);
    expect(Object.keys(graph.lines)).toHaveLength(7);
    expect(validateMap(map)).toEqual([]);
    expect(() => compileGraphLumps(graph)).not.toThrow();
  });

  it("faces a room of its own inward whichever way it is drawn", () => {
    const corners = [at(600, 0), at(700, 0), at(700, 100), at(600, 100)];
    for (const loop of [corners, corners.toReversed()]) {
      const { map } = defined(drawOnMap(one, [...loop, loop[0]]));
      expect(map.sectors).toHaveLength(2);
      expect(validateMap(map)).toEqual([]);
    }
  });

  it("closes round rooms already there and opens onto them", () => {
    const { map, effect } = defined(
      drawOnMap(one, [
        at(-64, -64),
        at(448, -64),
        at(448, 384),
        at(-64, 384),
        at(-64, -64),
      ]),
    );
    expect(effect).toBe("room");
    expect(map.sectors).toHaveLength(2);
    const lines = Object.values(defined(map.graph).lines);
    expect(lines.filter((line) => line.back)).toHaveLength(4);
    expect(validateMap(map)).toEqual([]);
  });
});

describe("dropping corners", () => {
  const map = kept(twoRooms);
  const drop = (moves: Record<string, Point>, join?: "corners" | "nothing") =>
    dropOnMap(map, { ...positionsOf(map), ...moves }, { join });

  it("moves a corner as the rooms would", () => {
    const moved = defined(drop({ v1: at(-64, -64) }));
    const rooms = landRoomEdit(map, applyPositions(map, { v1: at(-64, -64) }));
    expect("map" in rooms && rooms.map).toEqual(moved);
  });

  it("splits a wall a corner lands on and joins it there", () => {
    const more = defined(
      drawOnMap(map, [at(100, 100), at(200, 100), at(200, 200), at(100, 100)]),
    ).map;
    const id = defined(
      Object.entries(more.vertices).find(([, v]) => v.x === 200 && v.y === 100),
    )[0];
    const joined = defined(
      dropOnMap(more, { ...positionsOf(more), [id]: at(200, 0) }),
    );
    const ends = Object.values(defined(joined.graph).lines).filter(
      (line) => line.from === id || line.to === id,
    );
    expect(ends).toHaveLength(4);
    expect(validateMap(joined)).toEqual([]);
  });

  it("only moves a corner onto another when told not to join", () => {
    const apart = defined(drop({ v1: at(0, 320) }, "nothing"));
    expect(Object.keys(defined(apart.graph).vertices)).toHaveLength(6);
    const joined = defined(drop({ v1: at(0, 320) }));
    expect(Object.keys(defined(joined.graph).vertices)).toHaveLength(5);
  });

  it("leaves whole rooms, things and lost floors to the rooms", () => {
    const [thing] = map.things;
    expect(drop({ [`thing:${thing.id}`]: at(1, 1) })).toBeNull();
    const [first] = map.sectors;
    expect(
      drop(
        Object.fromEntries(
          first.vertices.map((id) => [
            id,
            at(map.vertices[id].x + 8, map.vertices[id].y),
          ]),
        ),
      ),
    ).toBeNull();
  });
});

describe("joining and merging rooms", () => {
  it("joins rooms apart from each other and keeps every line", () => {
    const map = kept(demoRooms);
    const joined = joinOnMap(map, ["s2", "s3"]);
    if ("problem" in joined) throw new Error(joined.problem);
    expect(joined.rooms).toEqual(["s2"]);
    expect(Object.keys(defined(joined.map.graph).lines)).toEqual(
      Object.keys(defined(map.graph).lines),
    );
    expect(joined.map.sectors.map((room) => room.id)).toContain("s2_2");
    expect(mergeOnMap(map, ["s2", "s3"])).toHaveProperty("problem");
  });

  it("merges rooms side by side into one", () => {
    const merged = mergeOnMap(kept(twoRooms), ["s1", "s2"]);
    if ("problem" in merged) throw new Error(merged.problem);
    expect(merged.map.sectors).toHaveLength(1);
    expect(validateMap(merged.map)).toEqual([]);
  });

  it("keeps the one tag they have and refuses two", () => {
    const tagged = (first: number, second: number) =>
      kept({
        ...twoRooms,
        sectors: [
          { ...twoRooms.sectors[0], tag: first || undefined },
          { ...twoRooms.sectors[1], tag: second || undefined },
        ],
      });
    const merged = mergeOnMap(tagged(0, 5), ["s1", "s2"]);
    if ("problem" in merged) throw new Error(merged.problem);
    expect(merged.map.sectors[0].tag).toBe(5);
    expect(mergeOnMap(tagged(3, 5), ["s1", "s2"])).toHaveProperty("problem");
  });
});

describe("landing an edit made on the graph", () => {
  it("takes it as it is, with the rooms read again", () => {
    const drawn = defined(drawOnMap(one, [at(192, 0), at(192, 320)]));
    const landed = landRoomEdit(one, { ...one, graph: drawn.map.graph });
    expect("map" in landed && landed.map).toEqual(drawn.map);
  });
});

describe("placing a prefab", () => {
  it("lands a copied room as a sector of its own", () => {
    const map = kept(twoRooms);
    const piece = defined(copyParts(map, { sectors: ["s1"], things: [] }));
    const pasted = defined(pasteParts(map, piece, at(1000, 160), 8));
    const landed = landRoomEdit(map, pasted.map);
    if ("problem" in landed) throw new Error(landed.problem);
    const graph = defined(landed.map.graph);
    expect(Object.keys(graph.sectors)).toHaveLength(3);
    expect(validateMap(landed.map)).toEqual([]);
    for (const [id, line] of Object.entries(defined(map.graph).lines)) {
      expect(graph.lines[id]).toEqual(line);
    }
  });
});

describe("editing one floor of a joined sector", () => {
  const joined = joinOnMap(kept(demoRooms), ["s2", "s3"]);
  if ("problem" in joined) throw new Error(joined.problem);
  const { map } = joined;
  const land = (after: GameMap) => {
    const landed = landRoomEdit(map, after);
    if ("problem" in landed) throw new Error(landed.problem);
    return landed.map;
  };

  it.each(["s2", "s2_2"])("changes them all from %s", (room) => {
    const next = land(updateSector(map, room, { floor: 48, light: 96 }));
    const { sectors } = defined(next.graph);
    expect(Object.keys(sectors)).toEqual(
      Object.keys(defined(map.graph).sectors),
    );
    expect(sectors.s2).toMatchObject({ floor: 48, light: 96, tag: 1 });
    expect(
      next.sectors.filter((item) => item.floor === 48).map((item) => item.id),
    ).toEqual(["s2", "s2_2"]);
  });

  it("parts them when the edit gives them different heights", () => {
    const next = land(
      updateSector(updateSector(map, "s2", { floor: 48 }), "s2_2", {
        floor: 32,
      }),
    );
    expect(Object.keys(defined(next.graph).sectors)).toHaveLength(
      Object.keys(defined(map.graph).sectors).length + 1,
    );
  });
});

describe("edits the graph has to refuse or repair", () => {
  it.each([
    ["a corner across its room", twoRooms, "v6", at(384, 0)],
    ["a corner over the main room", demoRooms, "v6", at(256, 0)],
    ["a corner that leaves a wall sticking out", twoRooms, "v3", at(576, 128)],
  ])("leaves %s to the rooms", (_name, rooms, id, to) => {
    const map = kept(rooms);
    const spot = rooms.vertices[id];
    const key = defined(
      Object.keys(map.vertices).find(
        (item) =>
          map.vertices[item].x === spot.x && map.vertices[item].y === spot.y,
      ),
    );
    expect(dropOnMap(map, { ...positionsOf(map), [key]: to })).toBeNull();
  });

  it("keeps the outer sides of walls dropped on each other", () => {
    for (const [rooms, from, to] of [
      [twoRooms, at(384, 320), at(416, 0)],
      [testMap, at(512, -64), at(512, 224)],
      [twoRooms, at(576, 320), at(384, 64)],
      [liftMap, at(0, 0), at(160, 0)],
    ] as const) {
      const map = kept(rooms);
      const key = defined(vertexNear(defined(map.graph), from));
      const dropped = dropOnMap(map, { ...positionsOf(map), [key]: to });
      if (dropped) expectWhole(dropped);
    }
    let map = kept(twoRooms);
    for (const stroke of [
      [at(296, 344), at(392, 152)],
      [at(160, -48), at(560, 336)],
    ]) {
      const next = drawOnMap(map, stroke)?.map ?? map;
      expectWhole(next);
      map = next;
    }
  });

  it("blocks a stroke that would leave a room open, and says so first", () => {
    let map = kept(twoRooms);
    let blocked = 0;
    for (const stroke of [
      [at(256, 128), at(-64, 200), at(408, 96)],
      [at(400, 56), at(-16, 192)],
    ]) {
      const effect = strokeOnMap(map, stroke);
      const drawn = drawOnMap(map, stroke);
      expect(drawn === null).toBe(effect === "blocked" || effect === "none");
      if (effect === "blocked") blocked += 1;
      if (!drawn) continue;
      expectWhole(drawn.map);
      map = drawn.map;
    }
    expect(blocked).toBe(1);
  });

  it("refuses an edit that someone else's change leaves a room open", () => {
    const base = kept(twoRooms);
    const theirs = defined(drawOnMap(base, [at(96, 0), at(96, 320)])).map;
    const mine = suffixed(
      base,
      defined(drawOnMap(base, [at(0, 160), at(384, 160)])).map,
    );
    const merged = rebaseEdit(base, mine, theirs);
    expect(landRoomEdit(theirs, merged)).toEqual({
      problem: expect.stringContaining("left a room open"),
    });
    const apart = suffixed(
      base,
      defined(drawOnMap(base, [at(384, 160), at(576, 160)])).map,
    );
    const landed = landRoomEdit(theirs, rebaseEdit(base, apart, theirs));
    if ("problem" in landed) throw new Error(landed.problem);
    expect(landed.map.sectors).toHaveLength(4);
    expectWhole(landed.map);
  });

  it("splits a stroke where it crosses itself", () => {
    const map = kept(twoRooms);
    const drawn = defined(
      drawOnMap(map, [at(0, 64), at(256, 256), at(256, 64), at(0, 256)]),
    );
    expect(drawn.effect).toBe("cut");
    expect(drawn.map.sectors).toHaveLength(4);
    expect(validateMap(drawn.map)).toEqual([]);
  });

  it("merges only rooms that are all side by side", () => {
    const map = kept({
      ...twoRooms,
      vertices: {
        ...twoRooms.vertices,
        v7: at(1000, 0),
        v8: at(1128, 0),
        v9: at(1128, 128),
        v10: at(1000, 128),
      },
      sectors: [
        ...twoRooms.sectors,
        {
          ...twoRooms.sectors[1],
          id: "s3",
          vertices: ["v7", "v8", "v9", "v10"],
        },
      ],
    });
    expect(mergeOnMap(map, ["s1", "s2", "s3"])).toHaveProperty("problem");
    expect(joinOnMap(map, ["s1", "s2", "s3"])).toHaveProperty("map");
  });

  it("keeps doors apart from rooms", () => {
    const map = kept(testMap);
    const door = testMap.sectors.findIndex((room) => room.door);
    const rooms = [door, door - 1].map((index) => map.sectors[index].id);
    for (const combine of [joinOnMap, mergeOnMap]) {
      expect(combine(map, rooms)).toEqual({
        problem: "One of those rooms is a door, so they can't join.",
      });
    }
  });

  it("doesn't bring back a room someone else removed", () => {
    const map = kept(twoRooms);
    const removed = landRoomEdit(map, removeSector(map, "s2"));
    if ("problem" in removed) throw new Error(removed.problem);
    const added = addRoom(map, [
      at(576, 0),
      at(704, 0),
      at(704, 320),
      at(576, 320),
    ]);
    const landed = landRoomEdit(
      removed.map,
      rebaseEdit(map, defined(added).map, removed.map),
    );
    if ("map" in landed) {
      expect(landed.map.graph).not.toEqual(map.graph);
      expect(landed.map.sectors.map((room) => room.id)).not.toEqual([
        "s1",
        "s2",
      ]);
    }
  });

  it("keeps every floor closed through random strokes and drops", () => {
    let seed = 7;
    const random = (below: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % below;
    };
    const spot = () => at(random(80) * 8 - 32, random(48) * 8 - 32);
    for (let run = 0; run < 60; run += 1) {
      let map = kept(run % 2 ? twoRooms : demoRooms);
      for (let step = 0; step < 6; step += 1) {
        const ids = Object.keys(map.vertices);
        const next = random(2)
          ? drawOnMap(
              map,
              Array.from({ length: 2 + random(4) }, () => spot()),
            )?.map
          : dropOnMap(map, {
              ...positionsOf(map),
              [ids[random(ids.length)]]: spot(),
            });
        if (!next) continue;
        expectWhole(next);
        expect(() => compileGraphLumps(defined(next.graph))).not.toThrow();
        map = next;
      }
    }
  }, 30_000);
});

// Every sector has floors, every wall is part of one that closes, and none
// facing nothing is left without a texture.
function expectWhole(map: GameMap) {
  const graph = defined(map.graph);
  const regions = sectorRegions(graph);
  const loops = [...regions.values()]
    .flat()
    .flatMap((floor) => [floor.outline, ...floor.holes, ...floor.loose]);
  expect(loops.filter((loop) => !loop.closed)).toEqual([]);
  const walls = new Set(loops.flatMap((loop) => loop.sides));
  expect(Object.keys(graph.sides).filter((id) => !walls.has(id))).toEqual([]);
  expect(Object.keys(graph.sectors).filter((id) => !regions.has(id))).toEqual(
    [],
  );
  const bare = Object.values(graph.lines).filter(
    ({ front, back }) => back === null && graph.sides[front].middle === "-",
  );
  expect(bare).toEqual([]);
}

// The ids an edit adds in one editor, made unlike the ones another adds.
function suffixed(base: GameMap, edited: GameMap): GameMap {
  const from = defined(base.graph);
  const old = new Set(
    [from.vertices, from.lines, from.sides, from.sectors].flatMap(Object.keys),
  );
  const text = JSON.stringify(edited.graph);
  const graph = JSON.parse(
    text.replace(/"([vlds]\d+)"/g, (all, id) =>
      old.has(id) ? all : `"${id}m"`,
    ),
  );
  const same = (now: unknown, was: unknown) =>
    JSON.stringify(now) === JSON.stringify(was);
  for (const name of ["vertices", "lines", "sides", "sectors"] as const) {
    for (const [id, record] of Object.entries(from[name])) {
      if (same(graph[name][id], record)) graph[name][id] = record;
    }
  }
  return graphMap(graph, edited);
}
