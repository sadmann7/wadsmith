import { expect, it } from "vitest";

import { doomKeys } from "./runtime";
import { clampStick, keysForStick, stickRadius } from "./touch-stick";

it.each([
  ["nothing for a resting thumb", 4, -4, []],
  ["forward", 0, -30, [doomKeys.up]],
  ["back", 5, 30, [doomKeys.down]],
  ["left", -30, 5, [doomKeys.strafeLeft]],
  ["right", 30, -5, [doomKeys.strafeRight]],
  ["forward and right", 20, -20, [doomKeys.up, doomKeys.strafeRight]],
  ["a run at the rim", 0, -44, [doomKeys.up, doomKeys.run]],
])("holds %s", (_, x, y, keys) => {
  expect(keysForStick({ x, y })).toEqual(keys);
});

it("keeps the knob inside the stick", () => {
  expect(clampStick({ x: 0, y: -200 })).toEqual({ x: 0, y: -stickRadius });
  expect(clampStick({ x: 12, y: 5 })).toEqual({ x: 12, y: 5 });
});
