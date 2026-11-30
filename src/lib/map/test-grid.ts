import type { GameMap } from "@/lib/map/types";

// A square of rooms side by side, each `size` units across, with the player
// in the first room facing the map's west wall.
export function denseGrid(
  rooms: number,
  size = 64,
  complevel?: GameMap["complevel"],
): GameMap {
  const vertices: GameMap["vertices"] = {};
  const corner = (column: number, row: number) => {
    const id = `v${column}-${row}`;
    vertices[id] = { x: column * size, y: row * size };
    return id;
  };
  const sectors: GameMap["sectors"] = [];
  for (let row = 0; row < rooms; row += 1) {
    for (let column = 0; column < rooms; column += 1) {
      sectors.push({
        id: `room-${column}-${row}`,
        name: `Room ${column},${row}`,
        vertices: [
          corner(column, row),
          corner(column + 1, row),
          corner(column + 1, row + 1),
          corner(column, row + 1),
        ],
        floor: 0,
        ceiling: 128,
        light: 192,
        floorTexture: "FLOOR4_8",
        ceilingTexture: "CEIL3_5",
        wallTexture: "STARTAN3",
      });
    }
  }
  return {
    name: `Grid ${rooms}`,
    ...(complevel && { complevel }),
    vertices,
    sectors,
    things: [{ id: "player-1", kind: "player", x: 32, y: 32, angle: 180 }],
    switches: [],
  };
}
