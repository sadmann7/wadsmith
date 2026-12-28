import type {
  DoorSettings,
  GameMap,
  LineSettings,
  SectorEffect,
  ThingKind,
  ThingSkill,
} from "@/lib/map/types";

import { wallKey } from "@/lib/map/geometry";

export type Corner = [number, number];

export interface RoomSpec {
  name: string;
  points: Corner[];
  floor: number;
  ceiling: number;
  light: number;
  floorTexture: string;
  ceilingTexture: string;
  wallTexture: string;
  effect?: SectorEffect;
  tag?: number;
  door?: DoorSettings;
  walls?: { wall: [Corner, Corner]; texture: string }[];
  details?: Corner[][];
}

interface ThingSpec {
  kind: ThingKind;
  at: Corner;
  angle?: number;
  skills?: ThingSkill[];
  ambush?: boolean;
}

interface SwitchSpec {
  room: string;
  wall: [Corner, Corner];
  texture: string;
  door?: string;
}

export interface LineSpec {
  wall: [Corner, Corner];
  settings: LineSettings;
}

export interface MapSpec {
  name: string;
  scale?: number;
  rooms: RoomSpec[];
  things: ThingSpec[];
  switches?: SwitchSpec[];
  lines?: LineSpec[];
}

export function rect(
  x: number,
  y: number,
  width: number,
  height: number,
): Corner[] {
  return [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ];
}

// Builds a map from room outlines. Rooms that touch only need matching edges:
// shared corners merge, and a wall gains a corner wherever another room's
// corner lies on it, so every wall between two rooms is one shared line.
export function buildMap(unscaled: MapSpec): GameMap {
  const spec = scaled(unscaled);
  const corners = [
    ...new Map(
      [
        ...spec.rooms.flatMap((room) => room.points),
        ...spec.rooms.flatMap((room) => (room.details ?? []).flat()),
      ].map((corner) => [cornerKey(corner), corner]),
    ).values(),
  ];
  const ids = new Map(
    corners.map((corner, index) => [cornerKey(corner), `v${index + 1}`]),
  );
  const id = (corner: Corner) => {
    const found = ids.get(cornerKey(corner));
    if (!found) throw new Error(`${spec.name}: no corner at ${corner.join()}.`);
    return found;
  };
  const roomIds = new Map(
    spec.rooms.map((room, index) => [room.name, `sector-${index + 1}`]),
  );
  const roomId = (name: string) => {
    const found = roomIds.get(name);
    if (!found) throw new Error(`${spec.name}: no room named ${name}.`);
    return found;
  };
  const counts = new Map<string, number>();
  const nextThingId = (kind: string) => {
    const count = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, count);
    return `${kind}-${count}`;
  };
  const wall = ([a, b]: [Corner, Corner]) => wallKey(id(a), id(b));

  return {
    name: spec.name,
    vertices: Object.fromEntries(
      corners.map((corner) => [id(corner), { x: corner[0], y: corner[1] }]),
    ),
    sectors: spec.rooms.map(({ points, walls, details, ...room }, index) => ({
      id: `sector-${index + 1}`,
      ...room,
      ...(details && { details: details.map((chain) => chain.map(id)) }),
      ...(walls && {
        wallOverrides: Object.fromEntries(
          walls.map((item) => [wall(item.wall), item.texture]),
        ),
      }),
      vertices: points.flatMap((corner, side) => [
        id(corner),
        ...cornersOnWall(
          corner,
          points[(side + 1) % points.length],
          corners,
        ).map(id),
      ]),
    })),
    things: spec.things.map(({ kind, at, angle = 0, ...thing }) => ({
      id: kind === "player" ? "player-1" : nextThingId(kind),
      kind,
      x: at[0],
      y: at[1],
      angle,
      ...thing,
    })),
    switches: (spec.switches ?? []).map((item, index) => ({
      id: `switch-${index + 1}`,
      sector: roomId(item.room),
      from: id(item.wall[0]),
      to: id(item.wall[1]),
      texture: item.texture,
      door: item.door ? roomId(item.door) : null,
    })),
    lines: Object.fromEntries(
      (spec.lines ?? []).map((line) => [wall(line.wall), line.settings]),
    ),
  };
}

// Plans are drawn on a grid, so a map can list corners in grid units.
function scaled(spec: MapSpec): MapSpec {
  const by = spec.scale ?? 1;
  const corner = ([x, y]: Corner): Corner => [x * by, y * by];
  const wall = ([a, b]: [Corner, Corner]): [Corner, Corner] => [
    corner(a),
    corner(b),
  ];
  return {
    ...spec,
    rooms: spec.rooms.map((room) => ({
      ...room,
      points: room.points.map(corner),
      details: room.details?.map((chain) => chain.map(corner)),
      walls: room.walls?.map((item) => ({ ...item, wall: wall(item.wall) })),
    })),
    things: spec.things.map((thing) => ({ ...thing, at: corner(thing.at) })),
    switches: spec.switches?.map((item) => ({
      ...item,
      wall: wall(item.wall),
    })),
    lines: spec.lines?.map((line) => ({ ...line, wall: wall(line.wall) })),
  };
}

function cornerKey([x, y]: Corner) {
  return `${x},${y}`;
}

// Positions along the wall from a to b of every other corner lying on it.
function cornersOnWall(a: Corner, b: Corner, corners: Corner[]) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  return corners
    .filter(([x, y]) => (x - a[0]) * dy === (y - a[1]) * dx)
    .map((corner) => ({
      corner,
      along: ((corner[0] - a[0]) * dx + (corner[1] - a[1]) * dy) / length,
    }))
    .filter(({ along }) => along > 0 && along < 1)
    .toSorted((left, right) => left.along - right.along)
    .map(({ corner }) => corner);
}
