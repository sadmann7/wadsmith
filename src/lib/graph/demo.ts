import type { GameMap, Sector } from "@/lib/map/types";

import { wallKey } from "@/lib/map/geometry";

const looks = {
  light: 176,
  floorTexture: "FLOOR4_8",
  ceilingTexture: "CEIL3_5",
  wallTexture: "STARTAN3",
} satisfies Partial<Sector>;

// Two raised platforms share a tag, a walk-over line lowers them, and a
// closed control sector inside the far one sets how low they go. Saved as
// rooms, each platform is its own sector and stops at its own lowest
// neighbor; joined in the graph, both regions drop to the control sector.
export const demoRooms: GameMap = {
  name: "Shared floor",
  vertices: {
    v1: { x: 0, y: 0 },
    v2: { x: 768, y: 0 },
    v3: { x: 768, y: 384 },
    v4: { x: 0, y: 384 },
    v5: { x: 320, y: 64 },
    v6: { x: 384, y: 64 },
    v7: { x: 384, y: 128 },
    v8: { x: 320, y: 128 },
    v9: { x: 576, y: 224 },
    v10: { x: 640, y: 224 },
    v11: { x: 640, y: 288 },
    v12: { x: 576, y: 288 },
    v13: { x: 600, y: 248 },
    v14: { x: 616, y: 248 },
    v15: { x: 616, y: 264 },
    v16: { x: 600, y: 264 },
    v17: { x: 160, y: 96 },
    v18: { x: 160, y: 288 },
  },
  sectors: [
    {
      id: "yard",
      name: "Yard",
      vertices: ["v1", "v2", "v3", "v4"],
      details: [["v17", "v18"]],
      floor: 0,
      ceiling: 128,
      ...looks,
    },
    {
      id: "platform-west",
      name: "West platform",
      vertices: ["v5", "v6", "v7", "v8"],
      floor: 64,
      ceiling: 128,
      tag: 1,
      ...looks,
      floorTexture: "FLAT20",
    },
    {
      id: "platform-east",
      name: "East platform",
      vertices: ["v9", "v10", "v11", "v12"],
      floor: 64,
      ceiling: 128,
      tag: 1,
      ...looks,
      floorTexture: "FLAT20",
    },
    {
      id: "control",
      name: "Control",
      vertices: ["v13", "v14", "v15", "v16"],
      floor: -96,
      ceiling: -96,
      ...looks,
      floorTexture: "FLOOR7_1",
    },
  ],
  things: [{ id: "player-1", kind: "player", x: 64, y: 192, angle: 0 }],
  switches: [],
  lines: {
    [wallKey("v17", "v18")]: {
      action: { kind: "floor-lower", trigger: "walk", repeat: false, tag: 1 },
    },
  },
};
