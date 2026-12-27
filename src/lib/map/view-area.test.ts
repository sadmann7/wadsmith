import { expect, it } from "vitest";

import { buildMap, rect } from "./featured/build-map";
import { viewArea } from "./view-area";

const room = {
  floor: 0,
  ceiling: 128,
  light: 160,
  floorTexture: "FLOOR4_8",
  ceilingTexture: "CEIL3_5",
  wallTexture: "STARTAN3",
};

const map = buildMap({
  name: "Hall",
  rooms: [
    { name: "South", points: rect(0, 0, 128, 128), ...room },
    { name: "North", points: rect(0, -128, 128, 128), ...room },
    {
      name: "Door",
      points: rect(0, -144, 128, 16),
      ...room,
      door: { opensBy: "use", closes: true, texture: "DOOR3" },
    },
  ],
  things: [],
});

it("sees through an opening and stops at a closed door", () => {
  const view = viewArea(map, { x: 64, y: 100, angle: 90 }, 90);
  expect(view[0]).toEqual({ x: 64, y: 100 });
  const ys = view.map((point) => point.y);
  expect(Math.min(...ys)).toBeCloseTo(-128);
  expect(Math.max(...ys)).toBe(100);
  expect(Math.min(...view.map((point) => point.x))).toBeCloseTo(0);
});
