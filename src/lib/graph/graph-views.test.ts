import { describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { updateLine } from "@/lib/map/edit";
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
});
