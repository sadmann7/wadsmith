import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { defined } from "@/lib/defined";
import { compileMap } from "@/lib/wad/compile";
import { decompileMap } from "@/lib/wad/decompile";
import { readMaps } from "@/lib/wad/read-map";

import {
  freeTag,
  setLinesTarget,
  shiftRooms,
  updateLine,
  updateLineSide,
  updateSector,
} from "./edit";
import { sectorEdges, wallKey } from "./geometry";
import {
  describeWalls,
  paintWalls,
  setWallsAction,
  setWallsTag,
  updateWalls,
  updateWallSides,
} from "./many-lines";
import { drawRoom } from "./reshape";
import {
  countReplace,
  findChoices,
  findKeys,
  findWallSurfaces,
  replaceFound,
} from "./similar";
import { testMap } from "./test-map";

const walls = ["v1|v15", "v5|v6"];

describe("editing several walls", () => {
  it("shows what they agree on", () => {
    const look = describeWalls(testMap, walls);
    expect(look.texture).toBe("STARTAN3");
    expect(look.action).toBe("none");
    const offset = updateWallSides(testMap, ["v1|v15"], () => ({
      offsetX: 8,
    }));
    expect(describeWalls(offset, walls).offsetX).toBeNull();
  });

  it("paints, offsets and flags them all", () => {
    const painted = paintWalls(testMap, walls, "BROWN1");
    expect(describeWalls(painted, walls).texture).toBe("BROWN1");
    const moved = updateWallSides(painted, walls, (side) => ({
      offsetY: (side.offsetY ?? 0) + 4,
    }));
    expect(describeWalls(moved, walls).offsetY).toBe(4);
  });

  it("gives them one action and one tag", () => {
    const acting = setWallsAction(testMap, walls, "floor-lower");
    expect(describeWalls(acting, walls).action).toBe("floor-lower");
    const tagged = setWallsTag(acting, walls, 5);
    expect(describeWalls(tagged, walls).tag).toBe(5);
    expect(
      describeWalls(setWallsAction(tagged, walls, null), walls).action,
    ).toBe("none");
  });
});

describe("actions on several walls", () => {
  it("keeps a wall's trigger, key and repeat when the kind changes", () => {
    const door = updateLine(testMap, "v1|v15", {
      action: {
        kind: "door-open",
        trigger: "switch",
        repeat: false,
        key: "blue",
        tag: 4,
      },
    });
    const changed = setWallsAction(door, walls, "door-open");
    expect(changed.lines?.["v1|v15"]?.action).toMatchObject({
      trigger: "switch",
      repeat: false,
      key: "blue",
      tag: 4,
    });
  });

  it("lets go of a trigger the new kind can't use on that wall", () => {
    const pressed = updateLine(testMap, "v1|v15", {
      action: { kind: "door-raise", trigger: "door", repeat: true, tag: 0 },
    });
    const changed = setWallsAction(pressed, walls, "door-open");
    expect(changed.lines?.["v1|v15"]?.action?.trigger).not.toBe("door");
  });

  it("shows a special set by number, and clears it with Nothing", () => {
    const raw = updateLine(testMap, "v1|v15", { raw: { special: 48, tag: 0 } });
    expect(describeWalls(raw, ["v1|v15"]).action).toBe("raw");
    const cleared = setWallsAction(raw, ["v1|v15"], null);
    expect(cleared.lines?.["v1|v15"]?.raw).toBeUndefined();
  });
});

describe("aiming several walls", () => {
  const empty = { vertices: {}, sectors: [], things: [], switches: [] };
  const hall = drawRoom(empty, box(0, 256), { name: "Hall" }, 1);
  const pad = drawRoom(hall.map, box(96, 64), { name: "Pad" }, 1);
  const landing = drawRoom(pad.map, box(512, 128), { name: "Landing" }, 1);
  const padWalls = sectorEdges(
    defined(landing.map.sectors.find((sector) => sector.id === pad.id)),
  ).map((edge) => wallKey(edge.from, edge.to));
  const teleporters = setWallsAction(landing.map, padWalls, "teleport");

  it("sends every wall to one room with one tag", () => {
    const aimed = setLinesTarget(teleporters, padWalls, landing.id);
    const tag = aimed.sectors.find((sector) => sector.id === landing.id)?.tag;
    expect(tag).toBeGreaterThan(0);
    expect(padWalls.map((wall) => aimed.lines?.[wall]?.action?.tag)).toEqual(
      padWalls.map(() => tag),
    );
    expect(describeWalls(aimed, padWalls).tag).toBe(tag);
    expect(
      aimed.things.filter((thing) => thing.kind === "teleport-destination"),
    ).toHaveLength(1);
  });

  it("keeps a room's tag when walls already aim at it", () => {
    const [first, ...rest] = padWalls;
    const one = setLinesTarget(teleporters, [first], landing.id);
    const all = setLinesTarget(one, rest, landing.id);
    const tags = new Set(
      padWalls.map((wall) => all.lines?.[wall]?.action?.tag),
    );
    expect(tags.size).toBe(1);
    expect(describeWalls(all, padWalls).tag).toBe(
      one.lines?.[first]?.action?.tag,
    );
  });

  it("gives an untagged room the tag its walls already share", () => {
    const stray = setWallsTag(teleporters, padWalls, 7);
    const one = setLinesTarget(stray, [padWalls[0]], landing.id);
    expect(one.sectors.find((sector) => sector.id === landing.id)?.tag).toBe(7);
    expect(describeWalls(one, padWalls).tag).toBe(7);
  });

  it("takes a free tag where another kind of line has the walls' tag", () => {
    const stray = setWallsTag(teleporters, padWalls, 7);
    const landingWall = sectorEdges(
      defined(stray.sectors.find((sector) => sector.id === landing.id)),
    ).map((edge) => wallKey(edge.from, edge.to))[0];
    const lift = updateLine(stray, landingWall, {
      action: { kind: "lift", trigger: "switch", repeat: true, tag: 7 },
    });
    const one = setLinesTarget(lift, [padWalls[0]], landing.id);
    expect(
      one.sectors.find((sector) => sector.id === landing.id)?.tag,
    ).not.toBe(7);
  });

  it("shows the side they work from, and Mixed where they differ", () => {
    const look = describeWalls(teleporters, padWalls);
    expect(look.sides?.map((sector) => sector.name).sort()).toEqual([
      "Hall",
      "Pad",
    ]);
    const fromHall = updateWalls(teleporters, padWalls, { front: hall.id });
    expect(describeWalls(fromHall, padWalls).front).toBe(hall.id);
    const turned = updateWalls(fromHall, [padWalls[0]], { front: pad.id });
    expect(describeWalls(turned, padWalls).front).toBeNull();
  });

  it("offers no side for walls between different rooms", () => {
    const hallWall = sectorEdges(
      defined(teleporters.sectors.find((sector) => sector.id === hall.id)),
    ).map((edge) => wallKey(edge.from, edge.to))[0];
    const mixedRooms = setWallsAction(teleporters, [hallWall], "teleport");
    expect(describeWalls(mixedRooms, [...padWalls, hallWall]).sides).toBeNull();
  });

  it("leaves walls whose action takes no tag alone", () => {
    const exits = setWallsAction(landing.map, padWalls, "exit");
    expect(describeWalls(exits, padWalls).action).toBe("exit");
    expect(setLinesTarget(exits, padWalls, landing.id)).toBe(exits);
  });

  it("puts an exit switch on each solid wall that ends the level", () => {
    const exits = setWallsAction(testMap, walls, "exit");
    const added = exits.switches.slice(testMap.switches.length);
    expect(added.map((item) => item.texture)).toEqual(["SW1EXIT", "SW1EXIT"]);
    expect(Object.keys(defined(exits.lines)).toSorted()).toEqual(
      added.map((item) => wallKey(item.from, item.to)).toSorted(),
    );
  });
});

describe("room numbers and tags", () => {
  it("moves each room from where it is, within the limits", () => {
    const moved = shiftRooms(testMap, ["sector-1", "sector-2"], "floor", 8);
    expect(moved.sectors[0].floor).toBe(8);
    expect(moved.sectors[1].floor).toBe(-8);
    const dark = shiftRooms(testMap, ["sector-1"], "light", -1000);
    expect(dark.sectors[0].light).toBe(0);
    // A door has no ceiling of its own.
    expect(shiftRooms(testMap, ["sector-4"], "ceiling", 8)).toBe(testMap);
  });

  it("finds the lowest tag nothing uses, skipping a wired door's own tag", () => {
    expect(freeTag(testMap)).toBe(2);
    const used = updateLine(
      updateSector(testMap, "sector-1", { tag: 1 }),
      "v1|v15",
      {
        action: { kind: "floor-lower", trigger: "walk", repeat: false, tag: 2 },
      },
    );
    expect(freeTag(used)).toBe(4);
  });
});

describe("finding and selecting", () => {
  it("lists what the map uses and selects where", () => {
    expect(findChoices(testMap, "floor").map((item) => item.value)).toContain(
      "FLAT5_4",
    );
    expect(findKeys(testMap, "floor", "FLAT5_4")).toEqual([
      "room:sector-2",
      "room:sector-4",
    ]);
    expect(findKeys(testMap, "thing", "imp")).toEqual(["thing:imp-1"]);
    expect(findKeys(testMap, "wall", "METAL")).toContain("wall:v13|v3");
    // An opening between rooms of the same heights shows no texture.
    const empty = { vertices: {}, sectors: [], things: [], switches: [] };
    const left = drawRoom(empty, square(0), {}, 1).map;
    const both = drawRoom(left, square(128), {}, 1).map;
    const opening = findKeys(both, "wall", "STARTAN3");
    expect(opening).toHaveLength(6);
    expect(findKeys(testMap, "action", "switch")).toEqual(["wall:v15|v16"]);
  });

  it("finds floors apart from ceilings", () => {
    const [first, second] = testMap.sectors;
    const crossed = {
      ...testMap,
      sectors: [
        { ...first, floorTexture: "FLOOR5_1", ceilingTexture: "CEIL3_5" },
        { ...second, floorTexture: "CEIL3_5", ceilingTexture: "FLOOR5_1" },
        ...testMap.sectors.slice(2),
      ],
    };
    expect(findKeys(crossed, "floor", "FLOOR5_1")).toEqual([
      `room:${first.id}`,
      ...testMap.sectors
        .slice(2)
        .filter((sector) => sector.floorTexture === "FLOOR5_1")
        .map((sector) => `room:${sector.id}`),
    ]);
    expect(findKeys(crossed, "ceiling", "FLOOR5_1")).toEqual([
      `room:${second.id}`,
    ]);
    const floors = findChoices(crossed, "floor");
    expect(floors.find((item) => item.value === "CEIL3_5")?.count).toBe(1);
  });

  it("replaces only the matching wall parts and leaves other textures alone", () => {
    const shared = wallKey("v3", "v4");
    const setup = updateLineSide(
      updateLineSide(testMap, shared, "sector-1", { upper: "TEKGREN2" }),
      shared,
      "sector-2",
      { lower: "STEP1" },
    );
    const counted = countReplace(setup, "wall", "TEKGREN2", "BRICK7");
    expect(counted).toEqual({ surfaces: 1, items: 1 });
    const replaced = replaceFound(setup, "wall", "TEKGREN2", "BRICK7");
    expect(replaced.surfaces).toBe(1);
    expect(replaced.map.lines?.[shared]?.sides?.["sector-1"]?.upper).toBe(
      "BRICK7",
    );
    expect(replaced.map.lines?.[shared]?.sides?.["sector-2"]?.lower).toBe(
      "STEP1",
    );
  });

  it("replaces hidden moving-sector wall textures along with visible ones", () => {
    const level = updateSector(testMap, "sector-2", {
      floor: 0,
      ceiling: 128,
      wallTexture: "STARTAN3",
    });
    const replaced = replaceFound(level, "wall", "STARTAN3", "BRICK7");
    expect(replaced.map.sectors[0].wallTexture).toBe("BRICK7");
    expect(replaced.map.sectors[1].wallTexture).toBe("BRICK7");
    const compiled = readMaps([
      { name: "level.wad", data: compileMap(replaced.map, "MAP01") },
    ])[0];
    for (const side of compiled.sides) {
      expect(side.upper).not.toBe("STARTAN3");
      expect(side.lower).not.toBe("STARTAN3");
      expect(side.middle).not.toBe("STARTAN3");
    }
  });

  it("paints scoped surfaces or one wall part without touching other parts", () => {
    const shared = wallKey("v3", "v4");
    const setup = updateLineSide(
      updateLineSide(testMap, shared, "sector-1", { upper: "TEKGREN2" }),
      shared,
      "sector-2",
      { lower: "STEP1" },
    );
    const surfaces = findWallSurfaces(setup, "TEKGREN2");
    expect(surfaces).toHaveLength(1);
    const scoped = paintWalls(setup, [shared, "v1|v15"], "BRICK7", {
      only: surfaces,
    });
    expect(scoped.lines?.[shared]?.sides?.["sector-1"]?.upper).toBe("BRICK7");
    expect(scoped.lines?.[shared]?.sides?.["sector-2"]?.lower).toBe("STEP1");
    expect(describeWalls(scoped, ["v1|v15"]).texture).toBe("STARTAN3");

    const upperOnly = paintWalls(setup, [shared, "v1|v15"], "METAL", {
      part: "upper",
    });
    expect(upperOnly.lines?.[shared]?.sides?.["sector-1"]?.upper).toBe("METAL");
    expect(upperOnly.lines?.[shared]?.sides?.["sector-2"]?.lower).toBe("STEP1");
    expect(describeWalls(upperOnly, ["v1|v15"]).texture).toBe("STARTAN3");
  });

  it("replaces flats, thing kinds and line actions with accurate counts", () => {
    expect(countReplace(testMap, "floor", "FLAT5_4", "FLOOR0_1")).toEqual({
      surfaces: 2,
      items: 2,
    });
    const floored = replaceFound(testMap, "floor", "FLAT5_4", "FLOOR0_1");
    expect(floored.surfaces).toBe(2);
    expect(findKeys(floored.map, "floor", "FLAT5_4")).toEqual([]);
    expect(findKeys(floored.map, "floor", "FLOOR0_1")).toEqual([
      "room:sector-2",
      "room:sector-4",
    ]);

    expect(countReplace(testMap, "thing", "imp", "demon")).toEqual({
      surfaces: 1,
      items: 1,
    });
    const swappedThings = replaceFound(testMap, "thing", "imp", "demon");
    expect(swappedThings.items).toBe(1);
    expect(
      swappedThings.map.things.find((thing) => thing.id === "imp-1")?.kind,
    ).toBe("demon");
    expect(countReplace(testMap, "thing", "player", "demon")).toEqual({
      surfaces: 0,
      items: 0,
    });

    const withActions = setWallsAction(testMap, walls, "floor-lower");
    expect(
      countReplace(withActions, "action", "floor-lower", "door-open"),
    ).toEqual({ surfaces: 2, items: 2 });
    const swappedActions = replaceFound(
      withActions,
      "action",
      "floor-lower",
      "door-open",
    );
    expect(describeWalls(swappedActions.map, walls).action).toBe("door-open");
    const cleared = replaceFound(
      swappedActions.map,
      "action",
      "door-open",
      "none",
    );
    expect(describeWalls(cleared.map, walls).action).toBe("none");
  });
});

const freedoom = resolve(
  import.meta.dirname,
  "../../../public/engine/freedoom2.wad",
);

describe.skipIf(!existsSync(freedoom))("Freedoom MAP12 BROWN1 replace", () => {
  it("changes only the matching BROWN1 slots in compiled SIDEDEFS", () => {
    const maps = readMaps([
      { name: "freedoom2.wad", data: new Uint8Array(readFileSync(freedoom)) },
    ]);
    const map12 = defined(maps.find((item) => item.slot === "MAP12"));
    const { map } = decompileMap(map12);

    const beforeWad = compileMap(map, "MAP12");
    const before = readMaps([{ name: "before.wad", data: beforeWad }])[0];

    const counted = countReplace(map, "wall", "BROWN1", "BRICK7");
    const started = performance.now();
    const replaced = replaceFound(map, "wall", "BROWN1", "BRICK7");
    const elapsedMs = performance.now() - started;

    expect(replaced.surfaces).toBe(counted.surfaces);
    expect(replaced.items).toBe(counted.items);
    expect(elapsedMs).toBeLessThan(500);

    const afterWad = compileMap(replaced.map, "MAP12");
    const after = readMaps([{ name: "after.wad", data: afterWad }])[0];
    expect(after.sides).toHaveLength(before.sides.length);

    let brownToBrick = 0;
    let remainingBrown = 0;
    let otherChanges = 0;
    for (let index = 0; index < before.sides.length; index += 1) {
      const a = before.sides[index];
      const b = after.sides[index];
      for (const part of ["upper", "lower", "middle"] as const) {
        if (b[part] === "BROWN1") remainingBrown += 1;
        if (a[part] === b[part]) continue;
        if (a[part] === "BROWN1" && b[part] === "BRICK7") brownToBrick += 1;
        else otherChanges += 1;
      }
    }
    expect(otherChanges).toBe(0);
    expect(remainingBrown).toBe(0);
    expect(brownToBrick).toBeGreaterThanOrEqual(counted.surfaces);

    const foundWalls = findKeys(map, "wall", "BROWN1").map((key) =>
      key.slice("wall:".length),
    );
    const surfaces = findWallSurfaces(map, "BROWN1");
    const viaInspector = paintWalls(map, foundWalls, "BRICK7", {
      only: surfaces,
    });
    const inspector = readMaps([
      { name: "inspector.wad", data: compileMap(viaInspector, "MAP12") },
    ])[0];
    let inspectorBrownToBrick = 0;
    let inspectorOtherChanges = 0;
    for (let index = 0; index < before.sides.length; index += 1) {
      const a = before.sides[index];
      const b = inspector.sides[index];
      for (const part of ["upper", "lower", "middle"] as const) {
        if (a[part] === b[part]) continue;
        if (a[part] === "BROWN1" && b[part] === "BRICK7") {
          inspectorBrownToBrick += 1;
        } else {
          inspectorOtherChanges += 1;
        }
      }
    }
    expect(inspectorOtherChanges).toBe(0);
    expect(inspectorBrownToBrick).toBe(counted.surfaces);
  }, 30_000);
});

function square(left: number) {
  return [
    { x: left, y: 0 },
    { x: left + 128, y: 0 },
    { x: left + 128, y: 128 },
    { x: left, y: 128 },
  ];
}

function box(left: number, size: number) {
  return [
    { x: left, y: left },
    { x: left + size, y: left },
    { x: left + size, y: left + size },
    { x: left, y: left + size },
  ];
}
