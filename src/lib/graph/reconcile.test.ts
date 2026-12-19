import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { setRoomDoor, updateSector } from "@/lib/map/edit";
import { drawLines, joinRooms } from "@/lib/map/reshape";
import { starterMap } from "@/lib/map/starter-map";
import { parseMapFile, serializeMap } from "@/lib/map/storage";
import { compileLumps } from "@/lib/wad/compile";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import { graphFromDoom } from "./from-doom";
import { importGraphMap } from "./import";
import { convertToGraph } from "./model";
import { landRoomEdit } from "./room-edits";
import { roomsView } from "./rooms-view";

const freedoom = (() => {
  try {
    const data = readFileSync(
      resolve(import.meta.dirname, "../../../public/engine/freedoom2.wad"),
    );
    return [{ name: "freedoom2.wad", data }];
  } catch {
    return [];
  }
})();

describe("room edits on a map that keeps its linedefs and sectors", () => {
  const map = converted(starterMap);
  const room = map.sectors[0];

  it("changes only the sector whose light changed", () => {
    const after = landed(map, updateSector(map, room.id, { light: 96 }));
    expect(changedRecords(map, after)).toEqual([`sectors:${room.id}`]);
    expect(after.sectors.find((item) => item.id === room.id)?.light).toBe(96);
    const reopened = parseMapFile(serializeMap(after));
    expect(built(reopened).sectors.map((sector) => sector.light)).toContain(96);
  });

  it("changes only the sides whose texture changed", () => {
    const after = landed(
      map,
      updateSector(map, room.id, { wallTexture: "BROWN1" }),
    );
    const changed = changedRecords(map, after);
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.every((id) => id.startsWith("sides:"))).toBe(true);
    expect(
      Object.values(after.graph?.sides ?? {}).some(
        (side) => side.middle === "BROWN1",
      ),
    ).toBe(true);
  });

  it("splits and joins rooms in the graph", () => {
    const [a, b, c] = room.vertices.map((id) => map.vertices[id]);
    const cut = drawLines(
      map,
      [
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 },
      ],
      1,
      "split",
    );
    expect(cut).not.toBeNull();
    const split = landed(map, cut?.map ?? map);
    expect(split.sectors.length).toBe(map.sectors.length + 1);
    expect(built(split).sectors.length).toBe(
      Object.keys(split.graph?.sectors ?? {}).length,
    );
    const ids = split.sectors
      .filter((item) => !map.sectors.some((old) => old.id === item.id))
      .map((item) => item.id);
    const joined = joinRooms(split, [room.id, ...ids]);
    expect(joined).not.toBeNull();
    const back = landed(split, joined?.map ?? split);
    expect(back.sectors.length).toBe(map.sectors.length);
  });

  it("refuses a door", () => {
    const after = setRoomDoor(map, room.id, {} as never);
    expect("problem" in landRoomEdit(map, after)).toBe(true);
  });

  it.skipIf(freedoom.length === 0)(
    "keeps every line the rooms can't show through an edit to a Freedoom map",
    () => {
      const [doom] = readMaps(freedoom).filter(
        (level) => level.slot === "MAP12",
      );
      const { map: imported } = importGraphMap(doom, freedoom);
      const graph = defined(imported.graph);
      const view = roomsView(graph);
      const target = imported.sectors[3];
      const after = landed(
        imported,
        updateSector(imported, target.id, { light: 200 }),
      );
      const changed = changedRecords(imported, after);
      expect(changed.filter((id) => !id.startsWith("sectors:"))).toEqual([]);
      const edited = defined(after.graph);
      for (const [id, line] of Object.entries(graph.lines)) {
        if (!view.lines.has(id)) expect(edited.lines[id]).toEqual(line);
      }
      expect(Object.keys(graphFromDoom(built(after)).lines)).toHaveLength(
        Object.keys(edited.lines).length,
      );
    },
    120_000,
  );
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

function changedRecords(before: GameMap, after: GameMap) {
  const changed: string[] = [];
  for (const kind of [
    "vertices",
    "lines",
    "sides",
    "sectors",
    "things",
  ] as const) {
    const a = before.graph?.[kind] ?? {};
    const b = after.graph?.[kind] ?? {};
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (JSON.stringify(a[id]) !== JSON.stringify(b[id])) {
        changed.push(`${kind}:${id}`);
      }
    }
  }
  return changed;
}

function built(map: GameMap) {
  const [doom] = readMaps([
    { name: "built.wad", data: packWad(compileLumps(map, "MAP01")) },
  ]);
  return doom;
}
