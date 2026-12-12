import { expect, it } from "vitest";

import type { GameMap, LineSettings } from "./types";

import { updateSector } from "./edit";
import { rebaseEdit } from "./rebase-edit";
import { testMap } from "./test-map";

const [room, other] = testMap.sectors;

it("returns the edit when nothing else changed", () => {
  const edited = updateSector(testMap, room.id, { ceiling: 200 });
  expect(rebaseEdit(testMap, edited, testMap)).toBe(edited);
});

it("keeps two fields of one room set from the same map", () => {
  const first = updateSector(testMap, room.id, { ceiling: 200 });
  const second = updateSector(testMap, room.id, { floor: 8 });
  const [merged] = rebaseEdit(testMap, second, first).sectors;
  expect(merged).toEqual({ ...room, ceiling: 200, floor: 8 });
  expect(rebaseEdit(testMap, second, first).sectors[1]).toBe(other);
});

it("lets the later edit win a field both set", () => {
  const first = updateSector(testMap, room.id, { light: 200 });
  const second = updateSector(testMap, room.id, { light: 16 });
  expect(rebaseEdit(testMap, second, first).sectors[0].light).toBe(16);
});

it("keeps two settings of one wall side, on a wall with none yet", () => {
  const base: GameMap = { ...testMap, lines: {} };
  const first: GameMap = {
    ...base,
    lines: { w: { sides: { r1: { offsetX: 32 } } } },
  };
  const second: GameMap = {
    ...base,
    lines: { w: { sides: { r1: { offsetY: 1 } } } },
  };
  expect(rebaseEdit(base, second, first).lines).toEqual({
    w: { sides: { r1: { offsetX: 32, offsetY: 1 } } },
  });
});

it("keeps a wall's offset when its special is set from the same map", () => {
  const base: GameMap = { ...testMap, lines: { w: { blocksAll: true } } };
  const first: GameMap = {
    ...base,
    lines: { w: { blocksAll: true, sides: { r1: { offsetX: 40 } } } },
  };
  const second: GameMap = {
    ...base,
    lines: { w: { blocksAll: true, raw: { special: 1, tag: 0 } } },
  };
  expect(rebaseEdit(base, second, first).lines?.w).toEqual({
    blocksAll: true,
    sides: { r1: { offsetX: 40 } },
    raw: { special: 1, tag: 0 },
  });
});

it("keeps two settings of a lift set from the same map", () => {
  const lift = { trigger: "use", repeat: true } as const;
  const base = updateSector(testMap, room.id, { lift });
  const first = updateSector(base, room.id, { lift: { ...lift, low: -64 } });
  const second = updateSector(base, room.id, { lift: { ...lift, fast: true } });
  expect(rebaseEdit(base, second, first).sectors[0].lift).toEqual({
    ...lift,
    low: -64,
    fast: true,
  });
});

it("drops a field the edit cleared and keeps one the other edit added", () => {
  const base = updateSector(testMap, room.id, { tag: 4 });
  const first = updateSector(base, room.id, { name: "Hall" });
  const second = updateSector(base, room.id, { tag: undefined });
  const [merged] = rebaseEdit(base, second, first).sectors;
  expect(merged.name).toBe("Hall");
  expect(merged.tag).toBeUndefined();
});

it("removes and adds things by id without losing the other edit", () => {
  const [gone, kept] = testMap.things;
  const added = { ...kept, id: "thing-new", x: kept.x + 64 };
  const first: GameMap = {
    ...testMap,
    things: testMap.things.map((thing) =>
      thing.id === kept.id ? { ...thing, angle: 90 } : thing,
    ),
  };
  const second: GameMap = {
    ...testMap,
    things: [...testMap.things.filter((thing) => thing !== gone), added],
  };
  const merged = rebaseEdit(testMap, second, first).things;
  expect(merged.some((thing) => thing.id === gone.id)).toBe(false);
  expect(merged.find((thing) => thing.id === kept.id)?.angle).toBe(90);
  expect(merged.at(-1)).toEqual(added);
});

it("takes a room's outline whole from the edit that changed it", () => {
  const outline = room.vertices.toReversed();
  const first = updateSector(testMap, room.id, { ceiling: 200 });
  const second: GameMap = {
    ...testMap,
    sectors: testMap.sectors.map((sector) =>
      sector === room ? { ...room, vertices: outline } : sector,
    ),
  };
  const [merged] = rebaseEdit(testMap, second, first).sectors;
  expect(merged.vertices).toEqual(outline);
  expect(merged.ceiling).toBe(200);
});

it("keeps a wall offset typed to nothing when the other offset is stepped", () => {
  const base = walled({ sides: { r1: { offsetX: 32 } } });
  const first = walled(undefined);
  const second = walled({ sides: { r1: { offsetX: 32, offsetY: 1 } } });
  expect(rebaseEdit(base, second, first).lines).toEqual({
    w: { sides: { r1: { offsetY: 1 } } },
  });
});

it("keeps a typed wall offset when the other is stepped to nothing", () => {
  const base = walled({ blocksAll: true, sides: { r1: { offsetX: 1 } } });
  const first = walled({
    blocksAll: true,
    sides: { r1: { offsetX: 1, offsetY: 5 } },
  });
  const second = walled({ blocksAll: true });
  expect(rebaseEdit(base, second, first).lines).toEqual({
    w: { blocksAll: true, sides: { r1: { offsetY: 5 } } },
  });
});

it("drops wall settings that both edits leave empty", () => {
  const base = walled({ sides: { r1: { offsetX: 1, offsetY: 5 } } });
  const first = walled({ sides: { r1: { offsetY: 5 } } });
  const second = walled({ sides: { r1: { offsetX: 1 } } });
  expect(rebaseEdit(base, second, first)).not.toHaveProperty("lines");
});

it("takes the edit alone when joining would name a missing corner", () => {
  const [corner] = room.vertices;
  const others = Object.fromEntries(
    Object.entries(testMap.vertices).filter(([id]) => id !== corner),
  );
  const first: GameMap = {
    ...testMap,
    vertices: others,
    sectors: testMap.sectors.map((sector) =>
      sector === room
        ? { ...room, vertices: room.vertices.filter((id) => id !== corner) }
        : sector,
    ),
  };
  const second: GameMap = {
    ...testMap,
    sectors: testMap.sectors.map((sector) =>
      sector === room
        ? { ...room, vertices: room.vertices.toReversed() }
        : sector,
    ),
  };
  expect(rebaseEdit(testMap, second, first)).toBe(second);
});

function walled(settings: LineSettings | undefined): GameMap {
  const map = { ...testMap };
  if (settings) map.lines = { w: settings };
  else delete map.lines;
  return map;
}
