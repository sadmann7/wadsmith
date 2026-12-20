import { describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { runAgentAction } from "@/lib/editor/agent-actions";
import { checkMap } from "@/lib/map/checks";
import {
  addSwitchInRoom,
  addThing,
  setLineTarget,
  setRoomDoor,
  setRoomLift,
  updateLine,
  updateSwitch,
} from "@/lib/map/edit";
import { featuredMaps } from "@/lib/map/featured";
import { starterMap } from "@/lib/map/starter-map";
import { parseMapFile, serializeMap } from "@/lib/map/storage";
import { testMap } from "@/lib/map/test-map";
import { validateMap } from "@/lib/map/validate";
import { addWallDoor } from "@/lib/map/wall-door";
import { compileLumps } from "@/lib/wad/compile";

import { withoutFeatures } from "./features";
import { convertToGraph } from "./model";
import { landRoomEdit } from "./room-edits";
import { liftMap, twoRooms } from "./test-maps";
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

  it("makes a door in a wall two rooms share", () => {
    const door = { opensBy: "use" as const, closes: true, texture: "BIGDOOR2" };
    const rooms = addWallDoor(twoRooms, "v2|v3", door);
    const base = converted(twoRooms);
    expect(base.sectors.map((sector) => sector.vertices)).toEqual(
      twoRooms.sectors.map((sector) => sector.vertices),
    );
    const edited = addWallDoor(base, "v2|v3", door);
    if (!("map" in rooms) || !("map" in edited)) throw new Error("No door.");
    const after = landed(base, edited.map);
    expect(recordsOf(compileLumps(after))).toEqual(
      recordsOf(compileLumps(rooms.map)),
    );
    expect(validateMap(after)).toEqual([]);
  });

  it("undoes to the graph it had before the door", () => {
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
