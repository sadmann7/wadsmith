import type { GameMap } from "@/lib/map/types";

// A room, a ledge above it and a room between them to make a lift of.
export const liftMap: GameMap = {
  name: "Room lift",
  vertices: {
    v1: { x: 0, y: 0 },
    v2: { x: 96, y: 0 },
    v3: { x: 160, y: 0 },
    v4: { x: 256, y: 0 },
    v5: { x: 256, y: 192 },
    v6: { x: 0, y: 192 },
    v7: { x: 96, y: -64 },
    v8: { x: 160, y: -64 },
    v9: { x: 0, y: -192 },
    v10: { x: 256, y: -192 },
    v11: { x: 256, y: -64 },
    v12: { x: 0, y: -64 },
  },
  sectors: [
    {
      id: "room-1",
      name: "Room 1",
      vertices: ["v1", "v2", "v3", "v4", "v5", "v6"],
      floor: 0,
      ceiling: 256,
      light: 176,
      floorTexture: "FLOOR4_8",
      ceilingTexture: "CEIL3_5",
      wallTexture: "STARTAN3",
    },
    {
      id: "lift",
      name: "Room 4",
      vertices: ["v7", "v8", "v3", "v2"],
      floor: 128,
      ceiling: 256,
      light: 176,
      floorTexture: "FLAT20",
      ceilingTexture: "CEIL3_5",
      wallTexture: "PLAT1",
    },
    {
      id: "ledge",
      name: "Room 5",
      vertices: ["v9", "v10", "v11", "v8", "v7", "v12"],
      floor: 128,
      ceiling: 256,
      light: 176,
      floorTexture: "FLOOR4_8",
      ceilingTexture: "CEIL3_5",
      wallTexture: "STARTAN3",
    },
  ],
  things: [{ id: "player-1", kind: "player", x: 128, y: 36, angle: 90 }],
  switches: [],
};

const room = {
  floor: 0,
  ceiling: 128,
  light: 160,
  floorTexture: "FLOOR4_8",
  ceilingTexture: "CEIL3_5",
  wallTexture: "STARTAN3",
};

// Two rooms that share a wall, with ids as converting to a graph gives them.
export const twoRooms: GameMap = {
  name: "Two rooms",
  vertices: {
    v1: { x: 0, y: 0 },
    v2: { x: 384, y: 0 },
    v3: { x: 384, y: 320 },
    v4: { x: 0, y: 320 },
    v5: { x: 576, y: 0 },
    v6: { x: 576, y: 320 },
  },
  sectors: [
    { ...room, id: "s1", name: "Room 1", vertices: ["v1", "v2", "v3", "v4"] },
    { ...room, id: "s2", name: "Room 2", vertices: ["v3", "v2", "v5", "v6"] },
  ],
  things: [{ id: "player-1", kind: "player", x: 96, y: 160, angle: 0 }],
  switches: [],
};

// The same rooms with the shared wall facing the other way.
export const turnedRooms: GameMap = {
  ...twoRooms,
  lines: { "v2|v3": { front: "s2" } },
};
