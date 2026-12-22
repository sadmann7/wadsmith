import { describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { defaultDoor, updateLine } from "@/lib/map/edit";
import { wallKey } from "@/lib/map/geometry";
import { findUnreachable } from "@/lib/map/reach";
import { soundReach } from "@/lib/map/sound";
import { testMap } from "@/lib/map/test-map";
import {
  getOpensAsDoor,
  movedRooms,
  moverAt,
  withMovers,
} from "@/lib/preview/movers";
import { readWadAssets } from "@/lib/wad/assets";
import { fakeIwad } from "@/lib/wad/test-wad";

import type { GraphLine } from "./types";

import { graphFromRooms } from "./convert";
import { demoRooms } from "./demo";
import { joinOnMap } from "./graph-edits";
import { graphMap } from "./rooms-view";
import { twoRooms } from "./test-maps";

const kept = (map: GameMap) => graphMap(graphFromRooms(map), map);
const assets = readWadAssets(fakeIwad(), []);
const floorOf = (map: GameMap, id: string) =>
  defined(map.sectors.find((room) => room.id === id)).floor;

const joined = joinOnMap(kept(demoRooms), ["s2", "s3"]);
if ("problem" in joined) throw new Error(joined.problem);
const yard = joined.map;

describe("the views of a map that keeps its linedefs and sectors", () => {
  it("stops every floor of a sector where the game does", () => {
    for (const opened of ["s2", "s2_2"]) {
      const shown = withMovers(yard, [opened]);
      expect([floorOf(shown, "s2"), floorOf(shown, "s2_2")]).toEqual([
        -96, -96,
      ]);
      expect([...movedRooms(yard, [opened])]).toEqual(["s2", "s2_2"]);
    }
    const apart = kept(demoRooms);
    expect(floorOf(withMovers(apart, ["s2"]), "s2")).toBe(0);
  });

  it("opens a door kept as a line's special", () => {
    const door = defined(testMap.sectors.find((room) => room.door)).id;
    const rooms = testMap;
    const map = kept(rooms);
    const index = rooms.sectors.findIndex((room) => room.id === door);
    const room = map.sectors[index];
    expect(getOpensAsDoor(map, room.id)).toBe(true);
    expect(moverAt(map, `floor:${room.id}`)).toBe(room.id);
    const ceiling = (shown: GameMap) => shown.sectors[index].ceiling;
    expect(ceiling(withMovers(map, []))).toBe(room.floor);
    expect(ceiling(withMovers(map, [room.id]))).toBe(
      ceiling(withMovers(rooms, [door])),
    );
    const from = map.sectors[index === 0 ? 1 : 0].id;
    const heard = (doorsOpen: boolean) =>
      soundReach(map, from, assets, { doorsOpen }).rooms.size;
    const heardInRooms = (doorsOpen: boolean) =>
      soundReach(rooms, rooms.sectors[index === 0 ? 1 : 0].id, assets, {
        doorsOpen,
      }).rooms.size;
    expect([heard(false), heard(true)]).toEqual([
      heardInRooms(false),
      heardInRooms(true),
    ]);
    expect(findUnreachable(map)?.things.length).toBe(
      findUnreachable(rooms)?.things.length,
    );
  });

  it("carries a noise to every floor of a sector", () => {
    const far = {
      ...twoRooms.sectors[1],
      id: "s3",
      name: "Room 3",
      vertices: ["v7", "v8", "v9", "v10"],
    };
    const apart = kept({
      ...twoRooms,
      vertices: {
        ...twoRooms.vertices,
        v7: { x: 800, y: 0 },
        v8: { x: 928, y: 0 },
        v9: { x: 928, y: 128 },
        v10: { x: 800, y: 128 },
      },
      sectors: [...twoRooms.sectors, far],
    });
    expect([...soundReach(apart, "s1", assets).rooms.keys()]).toEqual([
      "s1",
      "s2",
    ]);
    const one = joinOnMap(apart, ["s2", "s3"]);
    if ("problem" in one) throw new Error(one.problem);
    expect([...soundReach(one.map, "s1", assets).rooms.keys()]).toEqual([
      "s1",
      "s2",
      "s2_2",
    ]);
  });

  it("muffles a noise past a line that blocks sound", () => {
    const map = kept(
      updateLine(twoRooms, wallKey("v2", "v3"), { soundBlock: true }),
    );
    expect([...soundReach(map, "s1", assets).rooms]).toEqual([
      ["s1", "heard"],
      ["s2", "muffled"],
    ]);
  });

  it.each(["use", "switch"] as const)(
    "opens a Boom door set off by %s, and leaves one that only shuts alone",
    (opensBy) => {
      const rooms: GameMap = {
        ...testMap,
        complevel: "boom",
        sectors: testMap.sectors.map((room) =>
          room.door ? { ...room, door: { ...room.door, opensBy } } : room,
        ),
        switches: opensBy === "use" ? [] : testMap.switches,
      };
      const index = rooms.sectors.findIndex((room) => room.door);
      const map = kept(rooms);
      const { id, floor } = map.sectors[index];
      const trigger = opensBy === "use" ? 7 : 3;
      const withSpecial = (special: number) => {
        const graph = defined(map.graph);
        const lines = Object.fromEntries(
          Object.entries(graph.lines).map(([key, line]) => [
            key,
            line.special > 0 ? { ...line, special: special | trigger } : line,
          ]),
        );
        return graphMap({ ...graph, lines }, map);
      };
      const height = (shown: GameMap) => shown.sectors[index].ceiling;
      const open = height(withMovers(map, [id]));
      expect(open).toBeGreaterThan(floor);
      for (const special of [0x3c00, 0x3a50]) {
        const boom = withSpecial(special);
        expect(getOpensAsDoor(boom, id)).toBe(true);
        expect(height(withMovers(boom, [id]))).toBe(open);
      }
      expect(getOpensAsDoor(withSpecial(0x3c60), id)).toBe(false);
    },
  );

  it("reaches over a gap beside a shut door", () => {
    const xs = [0, 128, 144, 152, 280];
    const vertices = Object.fromEntries(
      xs.flatMap((x, index) => [
        [`t${index}`, { x, y: 0 }],
        [`b${index}`, { x, y: 128 }],
      ]),
    );
    const [plain] = twoRooms.sectors;
    const rooms: GameMap = {
      vertices,
      sectors: xs.slice(1).map((_, index) => ({
        ...plain,
        id: `r${index}`,
        name: `r${index}`,
        vertices: [`t${index}`, `t${index + 1}`, `b${index + 1}`, `b${index}`],
        ...(index === 1 ? { door: defaultDoor } : {}),
        ...(index === 2 ? { floor: -64 } : {}),
      })),
      things: [
        { id: "start", kind: "player", x: 64, y: 64, angle: 0 },
        { id: "far", kind: "blue-armor", x: 216, y: 64, angle: 0 },
      ],
      switches: [],
    };
    expect(findUnreachable(rooms)?.things).toEqual([]);
    // A switch opens the door, so no line beside the gap has an action.
    const map = kept(rooms);
    const graph = defined(map.graph);
    const [first] = Object.keys(graph.lines);
    const switched = graphMap(
      {
        ...graph,
        sectors: { ...graph.sectors, s2: { ...graph.sectors.s2, tag: 1 } },
        lines: Object.fromEntries(
          Object.entries(graph.lines).map(([id, line]) => [
            id,
            {
              ...line,
              special: id === first ? 103 : 0,
              tag: id === first ? 1 : 0,
            },
          ]),
        ),
      },
      map,
    );
    expect(findUnreachable(switched)?.things).toEqual([]);
  });

  it("works a sector from any of its floors", () => {
    expect(moverAt(yard, "floor:s2")).toBe("s2");
    expect(moverAt(yard, "floor:s2_2")).toBe("s2");
  });

  it("works a sector from a line no room shows", () => {
    const graph = defined(yard.graph);
    const [id, line] = defined(
      Object.entries(graph.lines).find(([, { special }]) => special > 0),
    );
    const extra = "l999";
    const hidden = graphMap(
      {
        ...graph,
        lines: {
          ...graph.lines,
          [id]: { ...line, special: 0, tag: 0 },
          [extra]: { ...line, front: "d998", back: "d999" },
        },
        sides: {
          ...graph.sides,
          d998: graph.sides[line.front],
          d999: graph.sides[defined(line.back)],
        },
      },
      yard,
    );
    const shown = Object.values(hidden.lines ?? {});
    expect(shown.some(({ action, raw }) => action || raw?.special)).toBe(false);
    expect(floorOf(withMovers(hidden, ["s2"]), "s2")).toBe(-96);
  });

  it("builds a stair from whichever floor of a sector is beside the next step", () => {
    const rooms = row(4);
    const apart = kept({
      ...rooms,
      sectors: rooms.sectors.map((room, index) =>
        index === 1 ? { ...room, floorTexture: "FLAT20" } : room,
      ),
    });
    const one = joinOnMap(apart, ["s1", "s3"]);
    if ("problem" in one) throw new Error(one.problem);
    const map = withLine(one.map, "s1", { special: 7 });
    const step = defined(moverAt(map, "floor:s4"));
    const shown = withMovers(map, [step]);
    expect(shown.sectors.map(({ id, floor }) => [id, floor])).toEqual([
      ["s1", 8],
      ["s1_2", 8],
      ["s2", 0],
      ["s4", 16],
    ]);
  });

  it.each([
    ["s1", -16],
    ["s3", 32],
  ])(
    "reads a donut's first line in the order linedefs are saved, from %s",
    (first, floor) => {
      const rooms = row(3);
      const pillar = { l: 176, r: 208, t: 48, b: 80 };
      const map = kept({
        ...rooms,
        vertices: {
          ...rooms.vertices,
          p1: { x: pillar.l, y: pillar.t },
          p2: { x: pillar.r, y: pillar.t },
          p3: { x: pillar.r, y: pillar.b },
          p4: { x: pillar.l, y: pillar.b },
        },
        sectors: [
          ...rooms.sectors.map((room, index) => ({
            ...room,
            floor: [0, -16, 32][index],
          })),
          {
            ...rooms.sectors[1],
            id: "r4",
            name: "r4",
            floor: 16,
            vertices: ["p1", "p2", "p3", "p4"],
          },
        ],
      });
      const worked = withLine(map, "s4", { special: 9 });
      const graph = defined(worked.graph);
      const joins = ([, { front, back }]: [string, GraphLine]) =>
        [front, back].some(
          (side) => side !== null && graph.sides[side].sector === first,
        ) && back !== null;
      const lines = Object.entries(graph.lines);
      const sorted = graphMap(
        {
          ...graph,
          lines: Object.fromEntries([
            ...lines.filter(joins),
            ...lines.filter((line) => !joins(line)),
          ]),
        },
        worked,
      );
      const shown = withMovers(sorted, ["s4"]);
      expect([floorOf(shown, "s2"), floorOf(shown, "s4")]).toEqual([
        floor,
        floor,
      ]);
    },
  );

  it("takes the flat in front of a line no room shows", () => {
    const rooms = row(3);
    const map = kept({
      ...rooms,
      sectors: rooms.sectors.map((room, index) =>
        index === 0 ? { ...room, floorTexture: "FLAT20" } : room,
      ),
    });
    const raised = withLine(map, "s3", { special: 59, hidden: true });
    const { floor, floorTexture } = withMovers(raised, ["s3"]).sectors[2];
    expect([floor, floorTexture]).toEqual([24, "FLAT20"]);
  });

  it("reaches a room through a teleporter on a line no room shows", () => {
    const rooms = row(4);
    const map = kept({ ...rooms, sectors: rooms.sectors.toSpliced(2, 1) });
    expect(findUnreachable(map)?.things).toHaveLength(1);
    const linked = withLine(map, "s3", { special: 97, hidden: true });
    expect(findUnreachable(linked)?.things).toEqual([]);
  });
});

// Rooms side by side, with the player in the first and armor in the last.
function row(count: number): GameMap {
  const [plain] = twoRooms.sectors;
  const corners = Array.from({ length: count + 1 }, (_, index) => index);
  return {
    vertices: Object.fromEntries(
      corners.flatMap((index) => [
        [`t${index}`, { x: index * 128, y: 0 }],
        [`b${index}`, { x: index * 128, y: 128 }],
      ]),
    ),
    sectors: corners.slice(1).map((right) => ({
      ...plain,
      id: `r${right}`,
      name: `r${right}`,
      vertices: [`t${right - 1}`, `t${right}`, `b${right}`, `b${right - 1}`],
    })),
    things: [
      { id: "start", kind: "player", x: 64, y: 64, angle: 0 },
      {
        id: "far",
        kind: "blue-armor",
        x: count * 128 - 64,
        y: 64,
        angle: 0,
      },
    ],
    switches: [],
  };
}

// Tags a sector and gives the wall between the first two rooms a special for
// it, or a line over that wall which no room shows.
function withLine(
  map: GameMap,
  sector: string,
  { special, hidden = false }: { special: number; hidden?: boolean },
) {
  const graph = defined(map.graph);
  const [id, line] = defined(
    Object.entries(graph.lines).find(([, { front, back }]) => {
      const sides = [front, defined(back ?? front)];
      const ids = sides.map((side) => graph.sides[side].sector);
      return ids.includes("s1") && ids.includes("s2");
    }),
  );
  const worked = { ...line, special, tag: 9 };
  return graphMap(
    {
      ...graph,
      sectors: {
        ...graph.sectors,
        [sector]: { ...graph.sectors[sector], tag: 9 },
      },
      lines: {
        ...graph.lines,
        ...(hidden
          ? { l999: { ...worked, front: "d998", back: "d999" } }
          : { [id]: worked }),
      },
      sides: {
        ...graph.sides,
        ...(hidden && {
          d998: graph.sides[line.front],
          d999: graph.sides[defined(line.back)],
        }),
      },
    },
    map,
  );
}
