import type { Camera } from "./render";

export const glideMs = 260;

export function easeOut(t: number) {
  return 1 - (1 - t) ** 3;
}

// Turns the short way round, so a glide from 350° to 10° turns 20°.
export function cameraBetween(from: Camera, to: Camera, t: number): Camera {
  const turn = ((((to.angle - from.angle) % 360) + 540) % 360) - 180;
  return {
    ...to,
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    angle: t >= 1 ? to.angle : from.angle + turn * t,
  };
}
