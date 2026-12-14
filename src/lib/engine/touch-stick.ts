import type { Point } from "@/lib/map/types";

import { doomKeys } from "./runtime";

export const stickRadius = 48;
const deadZone = 10;
const runFrom = 40;
// Eight directions: a key counts once the drag leans 22.5° its way.
const leanPart = Math.sin(Math.PI / 8);

export const stickKeys = [
  doomKeys.up,
  doomKeys.down,
  doomKeys.strafeLeft,
  doomKeys.strafeRight,
  doomKeys.run,
];

/** The movement keys a drag of the touch stick holds down. */
export function keysForStick({ x, y }: Point) {
  const distance = Math.hypot(x, y);
  if (distance < deadZone) return [];
  const lean = distance * leanPart;
  const keys: number[] = [];
  if (y < -lean) keys.push(doomKeys.up);
  if (y > lean) keys.push(doomKeys.down);
  if (x < -lean) keys.push(doomKeys.strafeLeft);
  if (x > lean) keys.push(doomKeys.strafeRight);
  if (distance >= runFrom) keys.push(doomKeys.run);
  return keys;
}

export function clampStick({ x, y }: Point): Point {
  const scale = Math.min(1, stickRadius / (Math.hypot(x, y) || 1));
  return { x: x * scale, y: y * scale };
}
