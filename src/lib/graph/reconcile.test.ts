import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { GameMap, KeyColor } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { createEditHistory } from "@/lib/editor/edit-history";
import { splitWall, updateLine, updateSector } from "@/lib/map/edit";
import { wallKey } from "@/lib/map/geometry";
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
import { graphMap, roomsView } from "./rooms-view";
import { twoRooms } from "./test-maps";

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

  it("undoes a light change in the sector it changed", () => {
    const history = createEditHistory({ limit: 10, groupDelay: 0 });
    const after = landed(map, updateSector(map, room.id, { light: 96 }));
    history.record(map, after);
    const undone = defined(history.undo(after));
    expect(undone.graph?.sectors[room.id].light).toBe(
      map.graph?.sectors[room.id].light,
    );
    expect(defined(history.redo(undone)).graph?.sectors[room.id].light).toBe(
      96,
    );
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

  it("changes the key a line's action needs", () => {
    const wall = "v2|v3";
    const plain = converted({
      ...twoRooms,
      lines: {
        [wall]: {
          action: { kind: "door-raise", trigger: "door", repeat: true, tag: 0 },
        },
      },
    });
    const withKey = (before: GameMap, key?: KeyColor) => {
      const action = defined(before.lines?.[wall].action);
      return landed(
        before,
        updateLine(before, wall, { action: { ...action, key } }),
      );
    };
    const specialOf = ({ graph }: GameMap) =>
      Object.values(defined(graph).lines).find((line) => line.special)?.special;
    const locked = withKey(plain, "blue");
    expect(specialOf(locked)).toBe(26);
    expect(specialOf(withKey(locked, "red"))).toBe(28);
    expect(specialOf(withKey(locked))).toBe(1);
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

  it("refuses an edit that would leave the map unable to open", () => {
    const moved = {
      ...map,
      vertices: Object.fromEntries(
        Object.entries(map.vertices).map(([id, point]) => [
          id,
          { ...point, x: point.x + 33_000 },
        ]),
      ),
    };
    expect("problem" in landRoomEdit(map, moved)).toBe(true);
  });

  it("keeps the lumps a map came with through an edit that changes no records", () => {
    const wad = {
      name: "map01.wad",
      data: packWad(compileLumps(starterMap, "MAP01")),
    };
    const [doom] = readMaps([wad]);
    const { map: imported } = importGraphMap(doom, [wad]);
    const after = landed(imported, { ...imported, notes: [] });
    expect(after.graph?.source).toEqual(imported.graph?.source);
  });

  it("measures the back of a cut two-sided wall from its own start", () => {
    const graph = defined(map.graph);
    const [parentId, parent] = defined(
      Object.entries(graph.lines).find(([, line]) => line.back !== null),
    );
    const back = defined(parent.back);
    const shifted = graphMap(
      {
        ...graph,
        sides: { ...graph.sides, [back]: { ...graph.sides[back], offsetX: 5 } },
      },
      map,
    );
    const a = graph.vertices[parent.from];
    const b = graph.vertices[parent.to];
    const cut = defined(
      splitWall(
        shifted,
        wallKey(parent.from, parent.to),
        { x: a.x + (b.x - a.x) / 4, y: a.y + (b.y - a.y) / 4 },
        1,
        true,
      ),
    );
    const edited = defined(landed(shifted, cut.map).graph);
    expect(edited.lines[parentId]).toBeUndefined();
    const offsets = Object.values(edited.lines)
      .filter((line) => line.back && [line.from, line.to].includes(parent.to))
      .filter((line) => [line.from, line.to].includes(cut.id))
      .map((line) => edited.sides[defined(line.back)].offsetX);
    expect(offsets).toEqual([5]);
  });

  it("gives a new corner an id no hidden vertex has", () => {
    const graph = defined(map.graph);
    const numbers = Object.keys(map.vertices).map((id) =>
      Number(/^v(\d+)$/.exec(id)?.[1] ?? 0),
    );
    const hidden = `v${Math.max(...numbers) + 1}`;
    const before = graphMap(
      {
        ...graph,
        vertices: { ...graph.vertices, [hidden]: { x: 9999, y: 9999 } },
      },
      map,
    );
    const [first] = Object.values(graph.lines);
    const a = graph.vertices[first.from];
    const b = graph.vertices[first.to];
    const cut = defined(
      splitWall(
        before,
        wallKey(first.from, first.to),
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        1,
        true,
      ),
    );
    expect(cut.id).toBe(hidden);
    const edited = defined(landed(before, cut.map).graph);
    expect(edited.vertices[hidden]).toEqual({ x: 9999, y: 9999 });
  });

  it.skipIf(freedoom.length === 0).each(["MAP12", "MAP20", "MAP24"])(
    "keeps every line the rooms can't show through an edit to Freedoom's %s",
    (slot) => {
      const [doom] = readMaps(freedoom).filter((level) => level.slot === slot);
      const { map: imported } = importGraphMap(doom, freedoom);
      const graph = defined(imported.graph);
      const view = roomsView(graph);
      const target = imported.sectors[3];
      const after = landed(
        imported,
        updateSector(imported, target.id, { light: 200 }),
      );
      const changed = changedRecords(imported, after);
      const edited = defined(after.graph);
      expect(
        changed.filter(
          (id) =>
            !id.startsWith("sectors:") &&
            !(
              id.startsWith("sides:") &&
              JSON.stringify({ ...edited.sides[id.slice(6)], sector: "" }) ===
                JSON.stringify({ ...graph.sides[id.slice(6)], sector: "" })
            ),
        ),
      ).toEqual([]);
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
