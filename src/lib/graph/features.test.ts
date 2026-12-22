import { describe, expect, it } from "vitest";

import type { GameMap, Sector } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { runAgentAction } from "@/lib/editor/agent-actions";
import { checkMap, getHasExit } from "@/lib/map/checks";
import {
  addSwitchInRoom,
  addThing,
  defaultDoor,
  freeTag,
  setLineTarget,
  setRoomDoor,
  setRoomLift,
  updateLine,
  updateSector,
  updateSwitch,
} from "@/lib/map/edit";
import { featuredMaps } from "@/lib/map/featured";
import { wallKey } from "@/lib/map/geometry";
import { starterMap } from "@/lib/map/starter-map";
import { parseMapFile, serializeMap } from "@/lib/map/storage";
import { testMap } from "@/lib/map/test-map";
import { validateMap } from "@/lib/map/validate";
import { addWallDoor } from "@/lib/map/wall-door";
import { compileLumps } from "@/lib/wad/compile";

import { graphFromRooms } from "./convert";
import { withoutFeatures } from "./features";
import { drawOnMap, joinOnMap } from "./graph-edits";
import { convertToGraph } from "./model";
import { landRoomEdit } from "./room-edits";
import { graphMap } from "./rooms-view";
import { liftMap, turnedRooms, twoRooms } from "./test-maps";
import { graphTwin, recordsOf } from "./test-twin";

const maps: [string, GameMap][] = [
  ["the starter map", starterMap],
  ["the test map", testMap],
  ...featuredMaps.map((featured): [string, GameMap] => [
    featured.title,
    featured.map,
  ]),
  [
    "a use door that closes",
    setRoomDoor(testMap, "sector-4", {
      ...defined(testMap.sectors.find((room) => room.id === "sector-4")?.door),
      opensBy: "use",
      closes: true,
    }),
  ],
  [
    "a use lift",
    setRoomLift(liftMap, "lift", { trigger: "use", repeat: true }),
  ],
  [
    "a lift with a low height below its neighbors",
    setRoomLift(liftMap, "lift", { trigger: "use", repeat: true, low: -64 }),
  ],
  [
    "a walk-over lift",
    setRoomLift(liftMap, "lift", { trigger: "walk", repeat: true }),
  ],
  [
    "an exit switch",
    runAgentAction(testMap, "setLineAction", ["v1|v6", "exit"]).map,
  ],
  [
    "a secret exit switch in a room",
    (() => {
      const added = defined(addSwitchInRoom(testMap, "sector-3", null));
      return updateSwitch(added.map, added.id, { exit: "exit-secret" });
    })(),
  ],
  [
    "a teleport line",
    setLineTarget(
      updateLine(
        addThing(testMap, "teleport-destination", { x: 864, y: 32 }).map,
        "v3|v4",
        {
          action: { kind: "teleport", trigger: "walk", repeat: true, tag: 0 },
        },
      ),
      "v3|v4",
      "sector-3",
    ),
  ],
];

describe("doors, lifts and switches on a map that keeps its linedefs and sectors", () => {
  it.each(maps)("builds %s as the room compiler does", (_name, map) => {
    const twin = graphTwin(map);
    expect(twin.graph).toBeDefined();
    expect(twin.switches).toEqual([]);
    expect(twin.sectors.some((room) => room.door || room.lift)).toBe(false);
    expect(recordsOf(compileLumps(twin))).toEqual(recordsOf(compileLumps(map)));
    const reopened = parseMapFile(serializeMap(twin));
    expect(reopened.graph).toEqual(twin.graph);
    expect(compileLumps(reopened)).toEqual(compileLumps(twin));
  });

  it.each(maps)("leaves %s free of errors and playable", (_name, map) => {
    const twin = graphTwin(map);
    expect(validateMap(map)).toEqual([]);
    expect(validateMap(twin)).toEqual([]);
    const kinds = (found: { id: string }[]) =>
      [...new Set(found.map((issue) => issue.id.split(":")[0]))].toSorted();
    const lost = kinds(checkMap(map)).filter((kind) => kind !== "lift-walk");
    expect(kinds(checkMap(twin))).toEqual(lost);
  });

  it("changes only the door's sector, lines and sides", () => {
    const base = converted(withoutFeatures(testMap));
    const door = base.sectors[testMap.sectors.findIndex((room) => room.door)];
    const after = landed(
      base,
      setRoomDoor(base, door.id, {
        opensBy: "use",
        closes: true,
        texture: "BIGDOOR2",
      }),
    );
    const graph = defined(after.graph);
    const was = defined(base.graph);
    expect(graph.sectors[door.id].ceiling).toBe(graph.sectors[door.id].floor);
    const touched = new Set<string>();
    for (const [id, line] of Object.entries(graph.lines)) {
      if (JSON.stringify(line) !== JSON.stringify(was.lines[id])) {
        touched.add(id);
      }
    }
    for (const [id, side] of Object.entries(graph.sides)) {
      if (JSON.stringify(side) === JSON.stringify(was.sides[id])) continue;
      const owner = Object.entries(graph.lines).find(
        ([, line]) => line.front === id || line.back === id,
      );
      touched.add(defined(owner)[0]);
    }
    expect(touched.size).toBeGreaterThan(0);
    for (const id of touched) {
      const line = graph.lines[id];
      const sectors = [line.front, line.back].map((side) =>
        side ? graph.sides[side].sector : null,
      );
      expect(sectors).toContain(door.id);
    }
    for (const [id, sector] of Object.entries(graph.sectors)) {
      if (id !== door.id) expect(sector).toEqual(was.sectors[id]);
    }
    expect(graph.vertices).toEqual(was.vertices);
    expect(graph.things).toEqual(was.things);
  });

  it.each([
    ["door", { door: defaultDoor }],
    ["lift", { lift: { trigger: "walk", repeat: true, low: -64 } as const }],
  ])("makes every room of a joined sector a %s", (_kind, feature) => {
    const strips = [96, 120, 240, 264].reduce(
      (map, x) =>
        defined(
          drawOnMap(map, [
            { x, y: 0 },
            { x, y: 320 },
          ]),
        ).map,
      graphMap(graphFromRooms(twoRooms), twoRooms),
    );
    const isStrip = (room: Sector) => {
      const xs = room.vertices.map((id) => strips.vertices[id].x);
      return Math.max(...xs) - Math.min(...xs) === 24;
    };
    const ids = strips.sectors.filter(isStrip).map((room) => room.id);
    const joined = joinOnMap(strips, ids);
    if ("problem" in joined) throw new Error(joined.problem);
    const [first] = joined.rooms;
    const landed = landRoomEdit(joined.map, {
      ...joined.map,
      sectors: joined.map.sectors.map((room) =>
        room.id === first ? { ...room, ...feature } : room,
      ),
    });
    if ("problem" in landed) throw new Error(landed.problem);
    const now = landed.map.sectors.filter((room) =>
      [first, `${first}_2`].includes(room.id),
    );
    expect(now).toHaveLength(2);
    expect(now[0].ceiling).toBe(now[1].ceiling);
    expect(now[0].tag).toBe(now[1].tag);
    expect(now.map((room) => room.vertices.length)).toEqual([4, 4]);
    const { lines } = defined(landed.map.graph);
    const specials = Object.values(lines).filter(({ special }) => special > 0);
    expect(specials.length).toBeGreaterThanOrEqual(4);
  });

  it("makes touching rooms of a joined sector one door", () => {
    const { map, first, second } = joinedStrips([96, 108, 120]);
    const landed = landRoomEdit(map, setRoomDoor(map, first, defaultDoor));
    if ("problem" in landed) throw new Error(landed.problem);
    const heights = landed.map.sectors
      .filter(({ id }) => id === first || id === second)
      .map(({ floor, ceiling }) => ceiling - floor);
    expect(heights).toEqual([0, 0]);
    const { lines, sides } = defined(landed.map.graph);
    const worked = Object.values(lines).filter(({ special }) => special > 0);
    expect(worked).toHaveLength(2);
    for (const { front, back } of worked) {
      expect(sides[front].sector).not.toBe(sides[defined(back)].sector);
    }
    expect(landed.map.lines?.[wallAt(landed.map, 108)]?.action).toBeUndefined();
  });

  it("scrolls the line between rooms of a joined sector", () => {
    const { map } = joinedStrips([96, 108, 120]);
    const wall = wallAt(map, 108);
    const after = landed(map, updateLine(map, wall, { scrolls: true }));
    const { lines } = defined(after.graph);
    const scrolling = Object.keys(lines).filter(
      (id) => lines[id].special === 48,
    );
    expect(scrolling).toHaveLength(1);
    const { from, to } = lines[scrolling[0]];
    expect(wallKey(from, to)).toBe(wall);
  });

  it("lands a lift when one room of its sector has a lower floor beside it", () => {
    const { map, first, second } = joinedStrips([96, 108, 120], (x) =>
      x < 96 ? 0 : 64,
    );
    for (const id of [first, second]) {
      const lifted = setRoomLift(map, id, { trigger: "walk", repeat: true });
      expect(landRoomEdit(map, lifted)).toHaveProperty("map");
    }
    const { map: level } = joinedStrips([96, 108, 120]);
    const lifted = setRoomLift(level, first, { trigger: "walk", repeat: true });
    expect(landRoomEdit(level, lifted)).toHaveProperty("problem");
  });

  it("gives a lift a tag the graph doesn't use, shown or hidden", () => {
    const base = converted(liftMap);
    const graph = defined(base.graph);
    const [hidden] = Object.keys(graph.sectors);
    const crowded: GameMap = {
      ...base,
      graph: {
        ...graph,
        sectors: {
          ...graph.sectors,
          hidden: { ...graph.sectors[hidden], tag: 1 },
        },
        lines: Object.fromEntries(
          Object.entries(graph.lines).map(([id, line], index) => [
            id,
            index === 0 ? { ...line, tag: 2 } : line,
          ]),
        ),
      },
    };
    const lift = crowded.sectors[1];
    const after = landed(
      crowded,
      setRoomLift(crowded, lift.id, { trigger: "use", repeat: true }),
    );
    expect(after.graph?.sectors[lift.id].tag).toBe(3);
    expect(after.graph?.sectors.hidden.tag).toBe(1);
  });

  it("puts a lift's control sector clear of lines the rooms don't show", () => {
    const base = converted(liftMap);
    const graph = defined(base.graph);
    const far: GameMap = {
      ...base,
      graph: {
        ...graph,
        vertices: { ...graph.vertices, far: { x: 4096, y: 0 } },
      },
    };
    const lift = far.sectors[1];
    const after = landed(
      far,
      setRoomLift(far, lift.id, { trigger: "use", repeat: true, low: -64 }),
    );
    const next = defined(after.graph);
    const added = Object.keys(next.vertices).filter(
      (id) => !Object.hasOwn(graph.vertices, id) && id !== "far",
    );
    expect(added).toHaveLength(4);
    for (const id of added) {
      expect(next.vertices[id].x).toBeGreaterThanOrEqual(4096 + 64);
    }
    const control = Object.entries(next.sectors).find(
      ([id]) => !Object.hasOwn(graph.sectors, id),
    );
    expect(defined(control)[1]).toMatchObject({ floor: -64, tag: 0 });
    expect(
      Object.values(next.sides).filter((side) => side.sector === lift.id)
        .length,
    ).toBeGreaterThan(
      Object.values(graph.sides).filter((side) => side.sector === lift.id)
        .length,
    );
  });

  it("makes a door in a wall two rooms share, facing as the rooms build it", () => {
    const door = { opensBy: "use" as const, closes: true, texture: "BIGDOOR2" };
    for (const map of [twoRooms, turnedRooms]) {
      const rooms = addWallDoor(map, "v2|v3", door);
      const base = converted(map);
      expect(base.sectors.map((sector) => sector.vertices)).toEqual(
        map.sectors.map((sector) => sector.vertices),
      );
      const edited = addWallDoor(base, "v2|v3", door);
      if (!("map" in rooms) || !("map" in edited)) throw new Error("No door.");
      const after = landed(base, edited.map);
      // A cut wall keeps its side's alignment, which the rooms start again.
      const unaligned = (line: string) =>
        line.replaceAll(/"offsetX":-?\d+/g, '"offsetX":0');
      expect(recordsOf(compileLumps(after)).lines.map(unaligned)).toEqual(
        recordsOf(compileLumps(rooms.map)).lines.map(unaligned),
      );
      expect(recordsOf(compileLumps(after)).sectors).toEqual(
        recordsOf(compileLumps(rooms.map)).sectors,
      );
      const faces = Object.values(defined(after.graph).lines).filter(
        (line) => line.special === 1,
      );
      expect(faces).toHaveLength(2);
      for (const line of faces) {
        expect(defined(after.graph).sides[defined(line.back)].sector).toBe(
          edited.id,
        );
        expect(defined(after.graph).sides[line.front].offsetX).toBe(0);
      }
      expect(validateMap(after)).toEqual([]);
    }
  });

  it("builds a door's faces whole when they're cut from a flagged wall", () => {
    const base = converted(twoRooms);
    const graph = defined(base.graph);
    const [id, shared] = defined(
      Object.entries(graph.lines).find(([, line]) => line.back !== null),
    );
    const flagged = graphMap({
      ...graph,
      lines: {
        ...graph.lines,
        [id]: { ...shared, flags: shared.flags | 0x01, special: 88, tag: 6 },
      },
    });
    const door = { opensBy: "use" as const, closes: true, texture: "BIGDOOR2" };
    const edited = addWallDoor(flagged, "v2|v3", door);
    const rooms = addWallDoor(twoRooms, "v2|v3", door);
    if (!("map" in edited) || !("map" in rooms)) throw new Error("No door.");
    const after = landed(flagged, edited.map);
    const faces = (map: GameMap) =>
      recordsOf(compileLumps(map))
        .lines.map((line) => JSON.parse(line) as { special: number })
        .filter((line) => line.special === 1)
        .map((line) => ({ ...line, front: null, back: null }));
    expect(faces(after)).toHaveLength(2);
    expect(faces(after)).toEqual(faces(rooms.map));
  });

  it("keeps a cut wall's flags when the tool that cut it drops them", () => {
    const base = converted(twoRooms);
    const graph = defined(base.graph);
    const [id, wall] = defined(
      Object.entries(graph.lines).find(
        ([, line]) =>
          graph.vertices[line.from].x === 0 && graph.vertices[line.to].x === 0,
      ),
    );
    const flagged = graphMap({
      ...graph,
      lines: { ...graph.lines, [id]: { ...wall, flags: wall.flags | 0x30 } },
    });
    const edited = runAgentAction(flagged, "setLineAction", {
      wall: "v1|v4",
      kind: "exit",
    }).map;
    const after = defined(landed(flagged, edited).graph);
    const pieces = Object.values(after.lines).filter(
      (line) =>
        after.vertices[line.from].x === 0 && after.vertices[line.to].x === 0,
    );
    expect(pieces).toHaveLength(3);
    expect(pieces.filter((line) => line.special === 11)).toHaveLength(1);
    for (const line of pieces) expect(line.flags & 0x30).toBe(0x30);
  });

  it("puts an exit switch on a wall, cutting the wall for it", () => {
    for (const wall of ["v1|v4", "v5|v6"]) {
      const rooms = runAgentAction(twoRooms, "setLineAction", {
        wall,
        kind: "exit",
      }).map;
      const base = converted(twoRooms);
      const after = landed(
        base,
        runAgentAction(base, "setLineAction", { wall, kind: "exit" }).map,
      );
      const unaligned = (line: string) =>
        line.replaceAll(/"offsetX":-?\d+/g, '"offsetX":0');
      expect(recordsOf(compileLumps(after)).lines.map(unaligned)).toEqual(
        recordsOf(compileLumps(rooms)).lines.map(unaligned),
      );
      const graph = defined(after.graph);
      const exits = Object.values(graph.lines).filter(
        (line) => line.special === 11,
      );
      expect(exits).toHaveLength(1);
      expect(graph.sides[exits[0].front]).toMatchObject({
        middle: expect.stringMatching(/^SW/),
        offsetX: 0,
      });
      expect(getHasExit(after)).toBe(true);
      expect(validateMap(after)).toEqual([]);
    }
  });

  it("refuses a lift that couldn't move, and one no wall could call", () => {
    const base = converted(twoRooms);
    const flat = landRoomEdit(
      base,
      setRoomLift(base, "s2", { trigger: "use", repeat: true }),
    );
    expect(flat).toMatchObject({
      problem: expect.stringMatching(
        /^Room 2: .*High height.*Nothing changed\.$/,
      ),
    });

    const door = addWallDoor(base, "v2|v3", {
      opensBy: "use",
      closes: true,
      texture: "BIGDOOR2",
    });
    if (!("map" in door)) throw new Error("No door.");
    const withDoor = landed(base, door.map);
    const raised = landed(
      withDoor,
      updateSector(withDoor, "s2", { floor: 64 }),
    );
    const idle = landRoomEdit(
      raised,
      setRoomLift(raised, "s2", { trigger: "use", repeat: true }),
    );
    expect(idle).toMatchObject({
      problem: expect.stringMatching(
        /^Room 2 would have no wall that can work it/,
      ),
    });
  });

  it("refuses a lift whose only wall already calls another lift", () => {
    const base = converted(liftMap);
    const [room, lift] = base.sectors;
    const first = landed(
      base,
      setRoomLift(base, lift.id, { trigger: "use", repeat: true }),
    );
    const second = landRoomEdit(
      first,
      setRoomLift(first, room.id, { trigger: "use", repeat: true, low: -64 }),
    );
    expect(second).toMatchObject({
      problem: expect.stringMatching(/would have no wall that can work it/),
    });
  });

  it("puts a new lift behind a line that has only a tag", () => {
    const base = converted(liftMap);
    const graph = defined(base.graph);
    const lift = base.sectors[1];
    const [id, line] = defined(
      Object.entries(graph.lines).find(
        ([, item]) =>
          item.back !== null &&
          [item.front, item.back].some(
            (side) => graph.sides[defined(side)].sector === lift.id,
          ),
      ),
    );
    const facing =
      graph.sides[line.front].sector === lift.id
        ? line
        : {
            ...line,
            from: line.to,
            to: line.from,
            front: defined(line.back),
            back: line.front,
          };
    const tagged = graphMap({
      ...graph,
      lines: { ...graph.lines, [id]: { ...facing, tag: 9 } },
    });
    const after = landed(
      tagged,
      setRoomLift(tagged, lift.id, { trigger: "use", repeat: true }),
    );
    const next = defined(after.graph);
    expect(next.lines[id].special).toBeGreaterThan(0);
    expect(next.sides[defined(next.lines[id].back)].sector).toBe(lift.id);
  });

  it("aims a line at a room with a tag the graph doesn't use", () => {
    const base = converted(testMap);
    const graph = defined(base.graph);
    const [hidden] = Object.keys(graph.lines);
    const crowded: GameMap = {
      ...base,
      graph: {
        ...graph,
        lines: { ...graph.lines, [hidden]: { ...graph.lines[hidden], tag: 1 } },
        sectors: {
          ...graph.sectors,
          unseen: { ...Object.values(graph.sectors)[0], tag: 2 },
        },
      },
    };
    expect(freeTag(crowded)).toBe(3);
  });

  it("leaves the map it was given as it was", () => {
    const base = converted(withoutFeatures(testMap));
    const door = base.sectors[testMap.sectors.findIndex((room) => room.door)];
    const after = landed(
      base,
      setRoomDoor(base, door.id, {
        opensBy: "use",
        closes: true,
        texture: "BIGDOOR2",
      }),
    );
    expect(after.graph).not.toEqual(base.graph);
    expect(compileLumps(base)).toEqual(
      compileLumps(converted(withoutFeatures(testMap))),
    );
  });
});

function converted(map: GameMap) {
  const result = convertToGraph(map);
  if ("problem" in result) throw new Error(result.problem);
  return result.map;
}

function landed(before: GameMap, after: GameMap) {
  const result = landRoomEdit(before, after);
  if ("problem" in result) throw new Error(result.problem);
  return result.map;
}

// Two strips of a room, between the cuts given, joined into one sector.
function joinedStrips(
  cuts: [number, number, number],
  floorAt: (x: number) => number = () => 0,
) {
  const cut = cuts.reduce(
    (map, x) =>
      defined(
        drawOnMap(map, [
          { x, y: 0 },
          { x, y: 320 },
        ]),
      ).map,
    graphMap(graphFromRooms(twoRooms), twoRooms),
  );
  const leftOf = (room: Sector) =>
    Math.min(...room.vertices.map((id) => cut.vertices[id].x));
  const floors = Object.fromEntries(
    cut.sectors.map((room) => [
      room.id,
      { ...defined(cut.graph).sectors[room.id], floor: floorAt(leftOf(room)) },
    ]),
  );
  const raised = graphMap({ ...defined(cut.graph), sectors: floors }, cut);
  const strips = raised.sectors.filter((room) =>
    cuts.slice(0, 2).includes(leftOf(room)),
  );
  const joined = joinOnMap(
    raised,
    strips.map((room) => room.id),
  );
  if ("problem" in joined) throw new Error(joined.problem);
  const [first] = joined.rooms;
  return { map: joined.map, first, second: `${first}_2` };
}

function wallAt(map: GameMap, x: number) {
  const ends = Object.keys(map.vertices).filter(
    (id) => map.vertices[id].x === x,
  );
  return wallKey(ends[0], ends[1]);
}
