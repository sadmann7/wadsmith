import type { DoorSettings, GameMap, Point, Sector } from "./types";

import {
  nextId,
  nextSectorNumber,
  snap,
  splitWall,
  updateSector,
} from "./edit";
import {
  loopEdges,
  pointInPolygon,
  sectorEdges,
  sectorPolygon,
  signedArea,
  wallKey,
  wallOwners,
  wallRooms,
} from "./geometry";
import { newProblems } from "./validate";

// A door put in a wall is this wide where the wall has the length, and the
// wall grows this thick to hold it. A stretch of wall at least `frame` long
// stays beside the door wherever the room carries on past the wall's end.
export const wallDoor = { width: 128, depth: 16, frame: 16, narrowest: 48 };

// Why a wall can't take a door, in full and as a menu shows it.
export interface WallDoorRefusal {
  reason: string;
  brief: string;
}

export type WallDoor = { map: GameMap; id: string } | WallDoorRefusal;

const refusals = {
  alone: {
    reason: "A door goes in a wall that two rooms share.",
    brief: "Needs a room on each side",
  },
  door: {
    reason: "A door can't touch another door.",
    brief: "Next to a door",
  },
  short: {
    reason: "The wall is too short for a door.",
    brief: "Wall is too short",
  },
  things: {
    reason:
      "Things stand where the door would go. Move them back from the wall first.",
    brief: "Things in the way",
  },
  crowded: {
    reason: "There's no room for a door in this wall.",
    brief: "No room for a door",
  },
} satisfies Record<string, WallDoorRefusal>;

interface End {
  corner: string;
  neighbor: string;
  slides: boolean;
  point: Point;
}

interface Plan {
  room: Sector;
  other: Sector;
  from: End;
  to: End;
  span: [number, number];
  length: number;
  along: Point;
  inward: Point;
  area: number;
}

// Two rooms that share a wall have no space between them for a door, so the
// wall thickens on one room's side and a thin door room fills the gap. That
// room's wall moves back along the walls beside it, or steps in where the
// room runs on past the wall's end. Both rooms stay as they are otherwise.
export function addWallDoor(
  map: GameMap,
  wall: string,
  door: DoorSettings,
): WallDoor {
  if (!getIsSharedWall(map, wall)) return refusals.alone;
  const rooms = wallRooms(map, wall);
  if (rooms.some((room) => room.door)) {
    return refusals.door;
  }
  const refused: WallDoorRefusal[] = [];
  const plans = [
    planFor(map, wall, rooms[0], rooms[1], refused),
    planFor(map, wall, rooms[1], rooms[0], refused),
  ]
    .filter((plan) => plan !== null)
    .toSorted((a, b) => slidesOf(b) - slidesOf(a) || b.area - a.area || 0);
  // A key or a switch the door still waits for is the caller's to finish, so
  // the shape is checked with a door that needs neither.
  const plain: DoorSettings = {
    opensBy: "use",
    closes: true,
    texture: door.texture,
  };
  for (const plan of plans) {
    const built = build(map, wall, plan, plain);
    if (!built || newProblems(map, built.map).length > 0) continue;
    return { id: built.id, map: updateSector(built.map, built.id, { door }) };
  }
  return refused[0] ?? refusals.crowded;
}

// Whether two rooms each draw this wall as a side of their own.
export function getIsSharedWall(map: GameMap, wall: string) {
  const rooms = wallRooms(map, wall);
  const sides = wallOwners(map).get(wall) ?? [];
  return rooms.length === 2 && rooms[0] !== rooms[1] && sides.length === 2;
}

function slidesOf({ from, to }: Plan) {
  return Number(from.slides) + Number(to.slides);
}

function planFor(
  map: GameMap,
  wall: string,
  room: Sector,
  other: Sector,
  refused: WallDoorRefusal[],
): Plan | null {
  const loop = room.vertices;
  const at = loopEdges(loop).findIndex(
    (edge) => wallKey(edge.from, edge.to) === wall,
  );
  if (at < 0 || loop.length < 3) return null;
  const pick = (offset: number) =>
    loop[(at + offset + loop.length) % loop.length];
  const [before, a, b, after] = [pick(-1), pick(0), pick(1), pick(2)];
  const start = map.vertices[a];
  const end = map.vertices[b];
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (length === 0) return null;
  const along = {
    x: (end.x - start.x) / length,
    y: (end.y - start.y) / length,
  };
  const polygon = sectorPolygon(map, room);
  const left = { x: -along.y, y: along.x };
  const probe = {
    x: (start.x + end.x) / 2 + left.x / 2,
    y: (start.y + end.y) / 2 + left.y / 2,
  };
  const inward = pointInPolygon(probe, polygon)
    ? left
    : { x: -left.x, y: -left.y };
  const from = endAt(map, a, before, inward);
  const to = endAt(map, b, after, inward);
  if (!from || !to) return null;
  const low = from.slides ? 0 : wallDoor.frame;
  const high = length - (to.slides ? 0 : wallDoor.frame);
  if (high - low < wallDoor.narrowest) {
    refused.push(refusals.short);
    return null;
  }
  const centered = snap((length - wallDoor.width) / 2);
  const span: [number, number] =
    high - low <= wallDoor.width + 2 * wallDoor.frame
      ? [low, high]
      : [centered, centered + wallDoor.width];
  const reach = (point: Point, corner: Point) =>
    Math.abs((point.x - corner.x) * along.x + (point.y - corner.y) * along.y);
  if (
    (span[0] > 0 && reach(from.point, start) >= span[0]) ||
    (span[1] < length && reach(to.point, end) >= length - span[1])
  ) {
    return null;
  }
  const strip = [start, end, to.point, from.point];
  if (map.things.some((thing) => getIsWithin(thing, strip))) {
    refused.unshift(refusals.things);
    return null;
  }
  const crowded = Object.entries(map.vertices).some(
    ([id, point]) => id !== a && id !== b && getIsWithin(point, strip),
  );
  if (crowded) return null;
  return {
    room,
    other,
    from,
    to,
    span,
    length,
    along,
    inward,
    area: Math.abs(signedArea(polygon)),
  };
}

const steepest = 0.5;
const flattest = 0.01;

// Where the thickened wall's back ends. Along a wall that heads into the
// room it lands on that wall. Where the room carries straight on or opens
// out, it steps in from the corner.
function endAt(
  map: GameMap,
  corner: string,
  neighbor: string,
  inward: Point,
): End | null {
  const at = map.vertices[corner];
  const next = map.vertices[neighbor];
  const length = Math.hypot(next.x - at.x, next.y - at.y);
  if (length === 0) return null;
  const way = { x: (next.x - at.x) / length, y: (next.y - at.y) / length };
  const rise = way.x * inward.x + way.y * inward.y;
  if (rise >= steepest) {
    const reach = wallDoor.depth / rise;
    if (reach > length - 1) return null;
    return {
      corner,
      neighbor,
      slides: true,
      point: rounded({ x: at.x + way.x * reach, y: at.y + way.y * reach }),
    };
  }
  if (rise > flattest) return null;
  return {
    corner,
    neighbor,
    slides: false,
    point: rounded({
      x: at.x + inward.x * wallDoor.depth,
      y: at.y + inward.y * wallDoor.depth,
    }),
  };
}

function build(
  map: GameMap,
  wall: string,
  plan: Plan,
  door: DoorSettings,
): { map: GameMap; id: string } | null {
  const { room, other, from, to, span, length, along, inward } = plan;
  const start = map.vertices[from.corner];
  const painted = room.wallOverrides?.[wall];
  const lines = without(map.lines ?? {}, wall);
  let next: GameMap = map.lines?.[wall]
    ? { ...map, lines: Object.keys(lines).length > 0 ? lines : undefined }
    : map;
  const corner = (point: Point) => {
    const id = nextId("v", Object.keys(next.vertices));
    next = { ...next, vertices: { ...next.vertices, [id]: point } };
    return id;
  };
  const back: Record<"from" | "to", string> = { from: "", to: "" };
  for (const side of ["from", "to"] as const) {
    const end = plan[side];
    if (!end.slides) {
      back[side] = corner(end.point);
      continue;
    }
    const split = splitWall(
      next,
      wallKey(end.neighbor, end.corner),
      end.point,
      1,
      true,
    );
    if (!split) return null;
    next = split.map;
    back[side] = split.id;
  }
  const onWall = (distance: number) =>
    rounded({
      x: start.x + along.x * distance,
      y: start.y + along.y * distance,
    });
  const behind = (point: Point) =>
    rounded({
      x: point.x + inward.x * wallDoor.depth,
      y: point.y + inward.y * wallDoor.depth,
    });
  let face = { from: from.corner, to: to.corner };
  let rear = { ...back };
  let rest = wall;
  if (span[0] > 0) {
    const split = splitWall(next, rest, onWall(span[0]), 1, true);
    if (!split) return null;
    next = split.map;
    face = { ...face, from: split.id };
    rear = { ...rear, from: corner(behind(next.vertices[split.id])) };
    rest = wallKey(split.id, to.corner);
  }
  if (span[1] < length) {
    const split = splitWall(next, rest, onWall(span[1]), 1, true);
    if (!split) return null;
    next = split.map;
    face = { ...face, to: split.id };
    rear = { ...rear, to: corner(behind(next.vertices[split.id])) };
  }

  const run = [
    ...(from.slides ? [] : [from.corner]),
    back.from,
    ...(rear.from === back.from ? [] : [rear.from]),
    ...(rear.to === back.to ? [] : [rear.to]),
    back.to,
    ...(to.slides ? [] : [to.corner]),
  ];
  const split = next.sectors.find((sector) => sector.id === room.id);
  if (!split) return null;
  const first = split.vertices.indexOf(from.slides ? back.from : from.corner);
  if (first < 0) return null;
  const turned = [
    ...split.vertices.slice(first),
    ...split.vertices.slice(0, first),
  ];
  const last = turned.indexOf(to.slides ? back.to : to.corner);
  if (last < 0) return null;
  const outline = [...run, ...turned.slice(last + 1)];
  const id = nextId(
    "sector-",
    next.sectors.map((sector) => sector.id),
  );
  const floor = Math.max(room.floor, other.floor);
  const reshaped: Sector = { ...split, vertices: outline };
  const own = new Set(
    sectorEdges(reshaped).map((edge) => wallKey(edge.from, edge.to)),
  );
  const overrides = Object.fromEntries([
    ...Object.entries(split.wallOverrides ?? {}).filter(([key]) =>
      own.has(key),
    ),
    ...(painted
      ? run
          .slice(1)
          .map((vertex, index) => [wallKey(run[index], vertex), painted])
      : []),
  ]);
  const sectors = next.sectors.map((sector) =>
    sector.id !== room.id
      ? sector
      : Object.keys(overrides).length > 0
        ? { ...reshaped, wallOverrides: overrides }
        : reshaped,
  );
  const made: Sector = {
    id,
    name: `Door ${nextSectorNumber(next.sectors, "Door")}`,
    vertices: [face.from, face.to, rear.to, rear.from],
    floor,
    ceiling: Math.max(floor, Math.min(room.ceiling, other.ceiling)),
    light: room.light,
    floorTexture: room.floorTexture,
    ceilingTexture: room.ceilingTexture,
    wallTexture: room.wallTexture,
    door,
  };
  const leftBehind = (["from", "to"] as const).flatMap((side) =>
    plan[side].slides ? [wallKey(back[side], plan[side].corner)] : [],
  );
  const result: GameMap = { ...next, sectors: [...sectors, made] };
  return { id, map: withoutSides(result, leftBehind, room.id) };
}

// The stretch of a side wall the room moved off keeps what its other room
// set on it, and loses what this room did.
function withoutSides(map: GameMap, walls: string[], room: string): GameMap {
  if (!map.lines) return map;
  const owners = wallOwners(map);
  const lines = { ...map.lines };
  for (const wall of walls) {
    const line = lines[wall];
    if (!line) continue;
    if (!owners.has(wall)) {
      delete lines[wall];
      continue;
    }
    const sides = without(line.sides ?? {}, room);
    const kept = compact({
      ...line,
      sides: Object.keys(sides).length > 0 ? sides : undefined,
      front: line.front === room ? undefined : line.front,
    });
    if (Object.keys(kept).length > 0) lines[wall] = kept;
    else delete lines[wall];
  }
  return {
    ...map,
    lines: Object.keys(lines).length > 0 ? lines : undefined,
  };
}

function without<T>(record: Record<string, T>, key: string) {
  return Object.fromEntries(
    Object.entries(record).filter(([name]) => name !== key),
  );
}

function compact<T extends object>(value: T) {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;
}

function rounded(point: Point): Point {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

const tolerance = 1e-6;

function getIsWithin(point: Point, quad: Point[]) {
  let sign = 0;
  for (const [index, a] of quad.entries()) {
    const b = quad[(index + 1) % quad.length];
    const side = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    if (Math.abs(side) <= tolerance) continue;
    if (sign !== 0 && Math.sign(side) !== sign) return false;
    sign = Math.sign(side);
  }
  return true;
}
