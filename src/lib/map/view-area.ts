import type { GameMap, Point } from "./types";

import { wallOwners } from "./geometry";

const nudge = 0.0001;

// The floor a player sees from a spot, in map coordinates. Solid walls and
// closed doors end the view; heights don't.
export function viewArea(
  map: GameMap,
  { x, y, angle }: Point & { angle: number },
  fieldOfView: number,
): Point[] {
  const walls = [...wallOwners(map)]
    .filter(
      ([, owners]) => owners.length === 1 || owners.some((item) => item.door),
    )
    .map(([key]) => key.split("|").map((id) => map.vertices[id]));
  const facing = (-angle * Math.PI) / 180;
  const half = (fieldOfView * Math.PI) / 360;
  const turns = Object.values(map.vertices)
    .map((corner) => {
      const turn = Math.atan2(corner.y - y, corner.x - x) - facing;
      return Math.atan2(Math.sin(turn), Math.cos(turn));
    })
    .flatMap((turn) => [turn - nudge, turn, turn + nudge])
    .filter((turn) => Math.abs(turn) < half);
  const edges = [-half, ...turns, half].toSorted((a, b) => a - b);
  return [
    { x, y },
    ...edges.flatMap((turn) => {
      const direction = {
        x: Math.cos(facing + turn),
        y: Math.sin(facing + turn),
      };
      const distance = Math.min(
        ...walls.map(([from, to]) => distanceTo({ x, y }, direction, from, to)),
      );
      return Number.isFinite(distance)
        ? [{ x: x + direction.x * distance, y: y + direction.y * distance }]
        : [];
    }),
  ];
}

function distanceTo(eye: Point, direction: Point, from: Point, to: Point) {
  const wall = { x: to.x - from.x, y: to.y - from.y };
  const offset = { x: from.x - eye.x, y: from.y - eye.y };
  const cross = direction.x * wall.y - direction.y * wall.x;
  if (cross === 0) return Infinity;
  const distance = (offset.x * wall.y - offset.y * wall.x) / cross;
  const along = (offset.x * direction.y - offset.y * direction.x) / cross;
  return distance > 0 && along >= 0 && along <= 1 ? distance : Infinity;
}
