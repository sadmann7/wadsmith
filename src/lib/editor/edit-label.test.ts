import { diffMaps } from "@rooms/map-patch";
import { describe, expect, it } from "vitest";

import {
  addRoom,
  addThing,
  defaultDoor,
  removeThing,
  setRoomDoor,
  setRoomWalls,
  updateLineSide,
  updateSector,
  updateThing,
} from "@/lib/map/edit";
import { testMap } from "@/lib/map/test-map";
import { addWallDoor } from "@/lib/map/wall-door";

import { describeEdit } from "./edit-label";

describe("describeEdit", () => {
  it("names texture, height, alignment, door, room and thing edits", () => {
    const labelOf = (next: typeof testMap) =>
      describeEdit(testMap, next, diffMaps(testMap, next));

    expect(labelOf(setRoomWalls(testMap, "sector-1", "BRICK7"))).toBe(
      "wall texture",
    );
    expect(
      labelOf(
        updateLineSide(testMap, "v1|v2", "sector-1", { middle: "STONE" }),
      ),
    ).toBe("wall texture");
    expect(
      labelOf(updateLineSide(testMap, "v1|v2", "sector-1", { offsetX: 32 })),
    ).toBe("wall alignment");
    expect(
      labelOf(updateSector(testMap, "sector-1", { floorTexture: "FLAT10" })),
    ).toBe("floor texture");
    expect(
      labelOf(updateSector(testMap, "sector-1", { ceilingTexture: "F_SKY1" })),
    ).toBe("ceiling texture");
    expect(labelOf(updateSector(testMap, "sector-1", { floor: 16 }))).toBe(
      "floor height",
    );
    expect(labelOf(updateSector(testMap, "sector-1", { light: 200 }))).toBe(
      "light level",
    );
    expect(
      labelOf(
        setRoomDoor(testMap, "sector-3", {
          opensBy: "use",
          closes: true,
          texture: "BIGDOOR2",
        }),
      ),
    ).toBe("door");
    expect(
      labelOf(
        addRoom(testMap, [
          { x: 0, y: -256 },
          { x: 128, y: -256 },
          { x: 128, y: -128 },
          { x: 0, y: -128 },
        ]).map,
      ),
    ).toBe("draw room");
    const withDoor = addWallDoor(testMap, "v3|v4", defaultDoor);
    expect("map" in withDoor && labelOf(withDoor.map)).toBe("add door");
    expect(labelOf(addThing(testMap, "imp", { x: 64, y: 64 }).map)).toBe(
      "place thing",
    );
    expect(labelOf(updateThing(testMap, "imp-1", { x: 800 }))).toBe(
      "move thing",
    );
    expect(labelOf(removeThing(testMap, "imp-1"))).toBe("delete thing");
  });
});
