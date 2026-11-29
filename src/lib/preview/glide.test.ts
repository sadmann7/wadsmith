import { expect, it } from "vitest";

import { cameraBetween, easeOut } from "./glide";

it("starts and ends where the glide does", () => {
  expect(easeOut(0)).toBe(0);
  expect(easeOut(1)).toBe(1);
  expect(easeOut(0.5)).toBeGreaterThan(0.5);
});

it("moves partway along the line between two spots", () => {
  const from = { x: 0, y: 0, angle: 0 };
  const to = { x: 100, y: -40, angle: 90 };
  expect(cameraBetween(from, to, 0.5)).toEqual({ x: 50, y: -20, angle: 45 });
  expect(cameraBetween(from, to, 1)).toEqual(to);
});

it("turns the short way round", () => {
  const from = { x: 0, y: 0, angle: 350 };
  expect(cameraBetween(from, { x: 0, y: 0, angle: 10 }, 0.5).angle).toBe(360);
  expect(
    cameraBetween({ ...from, angle: 10 }, { ...from, angle: 350 }, 0.5).angle,
  ).toBe(0);
  expect(
    cameraBetween({ ...from, angle: -170 }, { ...from, angle: 170 }, 0.5).angle,
  ).toBe(-180);
});

it("keeps the pitch and height it glides to", () => {
  const from = { x: 0, y: 0, angle: 0, pitch: 0.2 };
  const to = { x: 10, y: 0, angle: 0, pitch: 0, lift: 8 };
  expect(cameraBetween(from, to, 0.5)).toMatchObject({ pitch: 0, lift: 8 });
});
