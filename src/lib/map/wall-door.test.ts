import { describe, expect, it } from "vitest";

import { defined } from "@/lib/defined";
import { compileMap } from "@/lib/wad/compile";
import { readMaps } from "@/lib/wad/read-map";

import type { GameMap, Point } from "./types";

import {
  addSwitch,
  addThing,
  defaultDoor,
  freeWallAt,
  updateLine,
  updateSector,
} from "./edit";
import { wallKey, wallOwners } from "./geometry";
import { drawRoom } from "./reshape";
import { validateMap } from "./validate";
import { addWallDoor, wallDoor } from "./wall-door";

const blank: GameMap = { vertices: {}, sectors: [], things: [], switches: [] };

const sideBySide = rooms(box(0, 0, 384, 384), box(384, 0, 768, 384));
const shared = wallAt(sideBySide, [384, 0], [384, 384]);

describe("a door in the wall two rooms share", () => {
  it("thickens the wall on one side and puts a thin door in its middle", () => {
    const { map, id, door } = made(sideBySide, shared);
    expect(map.sectors.map((sector) => sector.name)).toEqual([
      "Room 1",
      "Room 2",
      "Door 1",
    ]);
    expect(door.id).toBe(id);
    expect(door.door).toEqual(defaultDoor);
    expect(outline(map, id).toSorted()).toEqual(
      ["368,128", "368,256", "384,128", "384,256"].toSorted(),
    );
    expect(outline(map, "sector-1").toSorted()).toEqual(
      ["0,0", "368,0", "368,128", "368,256", "368,384", "0,384"].toSorted(),
    );
    expect(outline(map, "sector-2").toSorted()).toEqual(
      ["384,0", "768,0", "768,384", "384,384", "384,256", "384,128"].toSorted(),
    );
    expect(validateMap(map)).toEqual([]);
  });

  it("leaves both rooms their looks and gives the door the lower ceiling and higher floor", () => {
    const stepped = updateSector(
      updateSector(sideBySide, "sector-1", { ceiling: 160, light: 96 }),
      "sector-2",
      { floor: 16, ceiling: 200, wallTexture: "BROWN1" },
    );
    const { map, door } = made(stepped, shared);
    expect({ ...map.sectors[0], vertices: [] }).toEqual({
      ...stepped.sectors[0],
      vertices: [],
    });
    expect(map.sectors[1]).toMatchObject({
      name: "Room 2",
      floor: 16,
      wallTexture: "BROWN1",
    });
    expect(door).toMatchObject({ floor: 16, ceiling: 160, light: 96 });
  });

  it("opens only through the door, with solid wall on both sides of it", () => {
    const { map, id } = made(sideBySide, shared);
    expect(ownersAt(map, [384, 128], [384, 256])).toEqual(["sector-2", id]);
    expect(ownersAt(map, [368, 128], [368, 256])).toEqual(["sector-1", id]);
    expect(ownersAt(map, [368, 128], [384, 128])).toEqual([id]);
    expect(ownersAt(map, [368, 256], [384, 256])).toEqual([id]);
    expect(ownersAt(map, [384, 0], [384, 128])).toEqual(["sector-2"]);
    expect(ownersAt(map, [384, 256], [384, 384])).toEqual(["sector-2"]);
    expect(ownersAt(map, [368, 0], [368, 128])).toEqual(["sector-1"]);
    expect(ownersAt(map, [368, 256], [368, 384])).toEqual(["sector-1"]);
  });

  it("compiles to a door the engine opens from either room", () => {
    const { map } = made(sideBySide, shared);
    const [level] = readMaps([{ name: "door.wad", data: compileMap(map) }]);
    const at = (x: number, y: number) =>
      level.vertices.findIndex((point) => point.x === x && point.y === -y);
    const between = (a: [number, number], b: [number, number]) =>
      defined(
        level.lines.find(
          (line) =>
            (line.start === at(...a) && line.end === at(...b)) ||
            (line.start === at(...b) && line.end === at(...a)),
        ),
      );
    const side = (index: number | null) => level.sides[defined(index)];
    const doorSector = 2;
    expect(level.sectors[doorSector]).toMatchObject({
      floor: 0,
      ceiling: 0,
      tag: 0,
    });
    for (const face of [
      between([384, 128], [384, 256]),
      between([368, 128], [368, 256]),
    ]) {
      expect(face.special).toBe(1);
      expect(face.tag).toBe(0);
      expect(side(face.back).sector).toBe(doorSector);
      expect(side(face.front)).toMatchObject({
        upper: defaultDoor.texture,
        middle: "-",
      });
      expect(side(face.front).sector).not.toBe(doorSector);
    }
    for (const track of [
      between([368, 128], [384, 128]),
      between([368, 256], [384, 256]),
    ]) {
      expect(track.back).toBeNull();
      expect(track.special).toBe(0);
      expect(side(track.front)).toMatchObject({
        sector: doorSector,
        middle: "DOORTRAK",
      });
    }
    for (const solid of [
      between([384, 0], [384, 128]),
      between([384, 256], [384, 384]),
      between([368, 0], [368, 128]),
      between([368, 256], [368, 384]),
    ]) {
      expect(solid.back).toBeNull();
      expect(side(solid.front).middle).toBe("STARTAN3");
    }
  });

  it("fills a short wall, and shortens the room whose whole side it is", () => {
    const hall = rooms(box(0, 0, 384, 384), box(384, 128, 640, 224));
    const { map, id } = made(hall, wallAt(hall, [384, 128], [384, 224]));
    expect(outline(map, id).toSorted()).toEqual(
      ["384,128", "384,224", "400,128", "400,224"].toSorted(),
    );
    expect(outline(map, "sector-2").toSorted()).toEqual(
      ["400,128", "640,128", "640,224", "400,224"].toSorted(),
    );
    expect(ownersAt(map, [384, 128], [400, 128])).toEqual([id]);
    expect(ownersAt(map, [384, 128], [384, 224])).toEqual(["sector-1", id]);
    expect(validateMap(map)).toEqual([]);
  });

  it("steps the wall in where the only room with space runs on past it", () => {
    const hall = rooms(box(0, 0, 384, 384), box(384, 128, 392, 320));
    const { map, id } = made(hall, wallAt(hall, [384, 128], [384, 320]));
    expect(outline(map, id).toSorted()).toEqual(
      ["368,144", "368,304", "384,144", "384,304"].toSorted(),
    );
    expect(ownersAt(map, [368, 128], [384, 128])).toEqual(["sector-1"]);
    expect(ownersAt(map, [368, 144], [384, 144])).toEqual([id]);
    expect(validateMap(map)).toEqual([]);
  });

  it("slides back along a slanted side wall", () => {
    const slanted = rooms(
      [
        { x: 0, y: 0 },
        { x: 256, y: 0 },
        { x: 384, y: 128 },
        { x: 384, y: 224 },
        { x: 256, y: 352 },
        { x: 0, y: 352 },
      ],
      box(384, 128, 640, 224),
    );
    const wall = wallAt(slanted, [384, 128], [384, 224]);
    const { map, id } = made(slanted, wall);
    expect(outline(map, "sector-1").toSorted()).toEqual(
      ["0,0", "256,0", "368,112", "368,240", "256,352", "0,352"].toSorted(),
    );
    expect(outline(map, id).toSorted()).toEqual(
      ["368,112", "368,240", "384,128", "384,224"].toSorted(),
    );
    expect(validateMap(map)).toEqual([]);
  });

  it("uses the other room when a side wall leaves the corner too sharply", () => {
    const sharp = rooms(
      [
        { x: 384, y: 0 },
        { x: 384, y: 168 },
        { x: -400, y: 168 },
        { x: -400, y: 60 },
        { x: 344, y: 60 },
      ],
      box(384, 0, 768, 168),
    );
    const { map, id } = made(sharp, wallAt(sharp, [384, 0], [384, 168]));
    expect(outline(map, id).toSorted()).toEqual(
      ["384,16", "384,144", "400,16", "400,144"].toSorted(),
    );
    expect(validateMap(map)).toEqual([]);
  });

  it("takes a door where both side walls open out from the wall", () => {
    const wide = rooms(
      [
        { x: 384, y: 100 },
        { x: 384, y: 268 },
        { x: 284, y: 368 },
        { x: 0, y: 368 },
        { x: 0, y: 0 },
        { x: 284, y: 0 },
      ],
      [
        { x: 384, y: 100 },
        { x: 384, y: 268 },
        { x: 484, y: 368 },
        { x: 768, y: 368 },
        { x: 768, y: 0 },
        { x: 484, y: 0 },
      ],
    );
    const { map, id } = made(wide, wallAt(wide, [384, 100], [384, 268]));
    expect(outline(map, id)).toHaveLength(4);
    expect(validateMap(map)).toEqual([]);
  });

  it("keeps the paint on the wall that moved back, and drops the old wall's settings", () => {
    const painted: GameMap = {
      ...updateLine(sideBySide, shared, { blocksEnemies: true }),
      sectors: sideBySide.sectors.map((sector) =>
        sector.id === "sector-1"
          ? { ...sector, wallOverrides: { [shared]: "BROWN1" } }
          : sector,
      ),
    };
    const { map } = made(painted, shared);
    expect(map.lines).toBeUndefined();
    expect(map.sectors[0].wallOverrides).toEqual({
      [wallAt(map, [368, 0], [368, 128])]: "BROWN1",
      [wallAt(map, [368, 128], [368, 256])]: "BROWN1",
      [wallAt(map, [368, 256], [368, 384])]: "BROWN1",
    });
  });

  it("refuses a wall with one room, a door beside it, or no space", () => {
    const outer = wallAt(sideBySide, [0, 0], [0, 384]);
    expect(addWallDoor(sideBySide, outer, defaultDoor)).toMatchObject({
      reason: "A door goes in a wall that two rooms share.",
    });
    const { map, id } = made(sideBySide, shared);
    const face = wallAt(map, [384, 128], [384, 256]);
    expect(
      wallOwners(map)
        .get(face)
        ?.some((room) => room.id === id),
    ).toBe(true);
    expect(addWallDoor(map, face, defaultDoor)).toMatchObject({
      reason: "A door can't touch another door.",
    });
    const tiny = rooms(box(0, 0, 384, 384), box(384, 0, 640, 32));
    expect(
      addWallDoor(tiny, wallAt(tiny, [384, 0], [384, 32]), defaultDoor),
    ).toMatchObject({ reason: "The wall is too short for a door." });
  });

  it("uses the other room when things or a switch are in the way, and refuses when both are", () => {
    const crowded = addThing(sideBySide, "imp", { x: 376, y: 192 }).map;
    const other = made(crowded, shared);
    expect(outline(other.map, other.id).toSorted()).toEqual(
      ["384,128", "384,256", "400,128", "400,256"].toSorted(),
    );
    const both = addThing(crowded, "imp", { x: 392, y: 192 }).map;
    expect(addWallDoor(both, shared, defaultDoor)).toMatchObject({
      reason:
        "Things stand where the door would go. Move them back from the wall first.",
    });
    const north = defined(
      freeWallAt(sideBySide, wallAt(sideBySide, [0, 0], [384, 0])),
    );
    const switched = addSwitch(sideBySide, north, { x: 352, y: 0 }, null).map;
    const past = made(switched, shared);
    expect(outline(past.map, past.id).toSorted()).toEqual(
      ["384,128", "384,256", "400,128", "400,256"].toSorted(),
    );
  });

  it("sizes the door from the wall", () => {
    expect(wallDoor).toMatchObject({ width: 128, depth: 16 });
    const snug = rooms(box(0, 0, 384, 160), box(384, 0, 768, 160));
    const { map, id } = made(snug, wallAt(snug, [384, 0], [384, 160]));
    expect(outline(map, id).toSorted()).toEqual(
      ["368,0", "368,160", "384,0", "384,160"].toSorted(),
    );
  });
});

function made(map: GameMap, wall: string) {
  const added = addWallDoor(map, wall, defaultDoor);
  if ("reason" in added) throw new Error(added.reason);
  return { ...added, door: defined(added.map.sectors.at(-1)) };
}

function ownersAt(map: GameMap, a: [number, number], b: [number, number]) {
  return (wallOwners(map).get(wallAt(map, a, b)) ?? []).map(({ id }) => id);
}

function outline(map: GameMap, id: string) {
  return defined(map.sectors.find((sector) => sector.id === id)).vertices.map(
    (vertex) => `${map.vertices[vertex].x},${map.vertices[vertex].y}`,
  );
}

function rooms(...outlines: Point[][]) {
  const built = outlines.reduce(
    (map, corners) => drawRoom(map, corners, {}, 1).map,
    blank,
  );
  return addThing(built, "player", { x: 64, y: 64 }).map;
}

function box(left: number, top: number, right: number, bottom: number) {
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

function wallAt(map: GameMap, a: [number, number], b: [number, number]) {
  return wallKey(cornerAt(map, ...a), cornerAt(map, ...b));
}

function cornerAt(map: GameMap, x: number, y: number) {
  return defined(
    Object.entries(map.vertices).find(
      ([, point]) => point.x === x && point.y === y,
    ),
  )[0];
}
