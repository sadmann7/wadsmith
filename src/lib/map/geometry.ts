import { defined } from "@/lib/defined";

import type { GameMap, MapSwitch, Point, Sector } from "./types";

export interface Edge {
  from: string;
  to: string;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Outline {
  polygon: Point[];
  box: Box;
  area: number;
  inside?: Point;
}

interface SectorShape {
  points: (Point | undefined)[];
  isWhole: boolean;
  outline: Outline | null;
}

interface SectorIndex {
  outlines: Map<Sector, Outline>;
  cells: Map<number, Sector[]>;
}

const cellSize = 512;
const cellOffset = 1024;
const cellRow = 4096;
const scanLines = 32;

// Maps are replaced on every edit, never changed in place, so what's worked
// out for one stays right for as long as it's in use.
const containerCache = new WeakMap<GameMap, Map<string, Sector | null>>();
const ownerCache = new WeakMap<GameMap, Map<string, Sector[]>>();
const pointCache = new WeakMap<GameMap, Map<string, Point>>();
const lastContainers = new WeakMap<
  Sector[],
  {
    shapes: Map<Sector, SectorShape>;
    containers: Map<string, Sector | null>;
    deciders: Map<string, Sector | null>;
  }
>();

export function loopEdges(loop: string[]): Edge[] {
  return loop.map((from, index) => ({
    from,
    to: loop[(index + 1) % loop.length],
  }));
}

export function sectorLoops(sector: Sector) {
  return [sector.vertices, ...(sector.holes ?? [])];
}

// Lines drawn inside a room, as open chains of corners.
export function sectorDetails(sector: Sector): Edge[] {
  return (sector.details ?? []).flatMap((chain) =>
    chain.slice(1).map((to, index) => ({ from: chain[index], to })),
  );
}

export function sectorVertices(sector: Sector) {
  return [...sectorLoops(sector).flat(), ...(sector.details ?? []).flat()];
}

export function sectorEdges(sector: Sector): Edge[] {
  return [...sectorLoops(sector).flatMap(loopEdges), ...sectorDetails(sector)];
}

// The signed area records how much a snapped cut missed the wall. Moving
// the room preserves it, but bending the wall makes the corner the user's.
export function switchWall(map: GameMap, item: MapSwitch): Edge | null {
  const split = item.split;
  if (split?.from === undefined && split?.to === undefined) return null;
  const room = map.sectors.find((sector) => sector.id === item.sector);
  if (!room) return null;
  const edges = sectorEdges(room);
  const from =
    split.from === undefined
      ? item.from
      : edges.find((edge) => edge.to === item.from)?.from;
  const to =
    split.to === undefined
      ? item.to
      : edges.find((edge) => edge.from === item.to)?.to;
  if (!from || !to) return null;
  const a = map.vertices[from];
  const b = map.vertices[to];
  for (const end of ["from", "to"] as const) {
    if (split[end] === undefined) continue;
    const point = map.vertices[item[end]];
    if (
      cross(a, b, point) !== split[end] ||
      (split[end] === 0 && !onSegment(a, b, point))
    )
      return null;
  }
  return { from, to };
}

export function wallKey(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function wallTextureOf(sector: Sector, wall: string) {
  return sector.wallOverrides?.[wall] ?? sector.wallTexture;
}

export function wallPartTexture(
  map: GameMap,
  sector: Sector,
  wall: string,
  part: "upper" | "middle" | "lower",
) {
  const side = map.lines?.[wall]?.sides?.[sector.id];
  return (
    (part === "middle" ? undefined : side?.[part]) ??
    wallTextureOf(sector, wall)
  );
}

export function loopPolygon(map: GameMap, loop: string[]): Point[] {
  return loop.map((id) => map.vertices[id]);
}

export function sectorPolygon(map: GameMap, sector: Sector): Point[] {
  return loopPolygon(map, sector.vertices);
}

export function sectorHoles(map: GameMap, sector: Sector): Point[][] {
  return (sector.holes ?? []).map((hole) => loopPolygon(map, hole));
}

export function signedArea(polygon: Point[]) {
  let area = 0;
  polygon.forEach((point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    area += point.x * next.y - next.x * point.y;
  });
  return area / 2;
}

export function boxOf(points: Point[]): Box {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const { x, y } of points) {
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  return { left, right, top, bottom };
}

export function pointInPolygon(point: Point, polygon: Point[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function onSegment(a: Point, b: Point, point: Point) {
  return (
    cross(a, b, point) === 0 &&
    point.x >= Math.min(a.x, b.x) &&
    point.x <= Math.max(a.x, b.x) &&
    point.y >= Math.min(a.y, b.y) &&
    point.y <= Math.max(a.y, b.y)
  );
}

export function segmentsIntersect(a: Point, b: Point, c: Point, d: Point) {
  const d1 = Math.sign(cross(c, d, a));
  const d2 = Math.sign(cross(c, d, b));
  const d3 = Math.sign(cross(a, b, c));
  const d4 = Math.sign(cross(a, b, d));
  if (d1 !== d2 && d3 !== d4 && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0) {
    return true;
  }
  return (
    onSegment(c, d, a) ||
    onSegment(c, d, b) ||
    onSegment(a, b, c) ||
    onSegment(a, b, d)
  );
}

export function pointSegmentDistance(point: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length),
        );
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

// A point strictly inside a simple polygon: the corner furthest left is
// convex, so the middle of its ear is inside unless another corner pokes into
// the ear, and then the way to the corner poking in deepest is.
export function interiorPoint(polygon: Point[]): Point {
  const count = polygon.length;
  let at = 0;
  for (let index = 1; index < count; index += 1) {
    const point = polygon[index];
    const best = polygon[at];
    if (point.x < best.x || (point.x === best.x && point.y < best.y)) {
      at = index;
    }
  }
  const corner = polygon[at];
  const before = polygon[(at + count - 1) % count];
  const after = polygon[(at + 1) % count];
  let deepest: Point | null = null;
  let depth = -1;
  polygon.forEach((point, index) => {
    if (index === at || index === (at + count - 1) % count) return;
    if (index === (at + 1) % count) return;
    if (!inTriangle(before, corner, after, point)) return;
    const reach = Math.abs(cross(before, after, point));
    if (reach > depth) {
      deepest = point;
      depth = reach;
    }
  });
  if (deepest === null) {
    return {
      x: (before.x + corner.x + after.x) / 3,
      y: (before.y + corner.y + after.y) / 3,
    };
  }
  const found: Point = deepest;
  return { x: (corner.x + found.x) / 2, y: (corner.y + found.y) / 2 };
}

// The spot inside a room, clear of its pillars and the rooms drawn inside it,
// that stands furthest from any wall among those on a set of level lines. A
// line between each pair of neighboring corner y values crosses every part
// of the room, so even a thin walkway round a pillar is found.
export function roomPoint(map: GameMap, sector: Sector): Point {
  const cached = pointCache.get(map)?.get(sector.id);
  if (cached) return cached;
  const outline = sectorPolygon(map, sector);
  const loops = roomLoops(map, sector);
  const walls = loopWalls(loops);
  const box = boxOf(outline);
  const corners = new Set(loops.flat().map((point) => point.y));
  const levels = [...corners].toSorted((a, b) => a - b);
  const lines = [
    ...levels.slice(1).map((y, index) => (levels[index] + y) / 2),
    ...Array.from(
      { length: scanLines },
      (_, index) =>
        box.top + ((index + 0.5) * (box.bottom - box.top)) / scanLines,
    ),
  ].filter((y) => !corners.has(y));
  let best: Point | null = null;
  let clearance = -1;
  for (const y of lines) {
    const crossings = walls
      .filter(([a, b]) => a.y <= y !== b.y <= y)
      .map(([a, b]) => a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y))
      .toSorted((a, b) => a - b);
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const point = { x: (crossings[index] + crossings[index + 1]) / 2, y };
      if (sectorAt(map, point)?.id !== sector.id) continue;
      const reach = Math.min(
        ...walls.map(([a, b]) => segmentDistance(a, b, point)),
      );
      if (reach > clearance) {
        best = point;
        clearance = reach;
      }
    }
  }
  const point = best ?? interiorPoint(outline);
  const points = pointCache.get(map) ?? new Map<string, Point>();
  points.set(sector.id, point);
  pointCache.set(map, points);
  return point;
}

// The facing, in degrees snapped to 45, with the furthest view from a spot
// to the room's walls, its pillars and the rooms drawn inside it.
export function clearView(map: GameMap, sector: Sector, at: Point) {
  const walls = loopWalls(roomLoops(map, sector));
  let best = 0;
  let furthest = -1;
  for (let angle = 0; angle < 360; angle += 45) {
    const turn = (angle * Math.PI) / 180;
    const way = { x: Math.cos(turn), y: -Math.sin(turn) };
    const reach = Math.min(
      ...walls.map(([a, b]) => rayDistance(at, way, a, b)),
    );
    if (reach > furthest + 1e-6) {
      best = angle;
      furthest = reach;
    }
  }
  return best;
}

const overlookGap = 48;

// Where to stand to see the most of a room: backed up from its middle,
// against the side opposite its longest clear view, and looking across it.
export function overlook(map: GameMap, sector: Sector) {
  const at = roomPoint(map, sector);
  const angle = clearView(map, sector, at);
  const turn = (angle * Math.PI) / 180;
  const back = { x: -Math.cos(turn), y: Math.sin(turn) };
  const walls = loopWalls(roomLoops(map, sector));
  const behind = Math.min(
    ...walls.map(([a, b]) => rayDistance(at, back, a, b)),
  );
  const step = Number.isFinite(behind) ? Math.max(0, behind - overlookGap) : 0;
  const spot = { x: at.x + back.x * step, y: at.y + back.y * step };
  return {
    ...(sectorAt(map, spot)?.id === sector.id ? spot : at),
    angle,
  };
}

export function pointInSector(map: GameMap, sector: Sector, point: Point) {
  return (
    pointInPolygon(point, sectorPolygon(map, sector)) &&
    !sectorHoles(map, sector).some((hole) => pointInPolygon(point, hole))
  );
}

export function sectorAt(map: GameMap, point: Point) {
  const sector = innermostAt(map, point);
  return sector &&
    !sectorHoles(map, sector).some((hole) => pointInPolygon(point, hole))
    ? sector
    : undefined;
}

export function holeAt(map: GameMap, point: Point) {
  const sector = innermostAt(map, point);
  if (!sector) return null;
  const index = sectorHoles(map, sector).findIndex((hole) =>
    pointInPolygon(point, hole),
  );
  return index < 0 ? null : { sector, index };
}

// The room each room is drawn inside, if any. A room inside a pillar has
// none, because a pillar is empty space.
export function sectorContainers(map: GameMap) {
  const cached = containerCache.get(map);
  if (cached) return cached;
  const { sectors } = map;
  const shapes = new Map(
    sectors.map((sector) => [sector, sectorShape(map, sector)]),
  );
  const index = sectorIndex(map);
  const last = lastContainers.get(sectors);
  const containers = new Map(last?.containers);
  const deciders = new Map(last?.deciders);
  // A map with the same rooms as the last one differs only where corners
  // moved, so only the rooms those reach are placed again.
  let redo: Iterable<Sector> = sectors;
  if (last) {
    const changed = new Set(
      sectors.filter(
        (sector) => shapes.get(sector) !== last.shapes.get(sector),
      ),
    );
    const reached = new Set(changed);
    for (const sector of sectors) {
      const decider = last.deciders.get(sector.id);
      if (decider && changed.has(decider)) reached.add(sector);
    }
    for (const sector of changed) {
      const box = shapes.get(sector)?.outline?.box;
      if (!box) continue;
      for (const other of sectorsInBox(index, box)) {
        const outline = index.outlines.get(other);
        if (outline && inBox(box, insideOf(outline))) reached.add(other);
      }
    }
    redo = reached;
  }
  for (const sector of redo) {
    containers.delete(sector.id);
    deciders.delete(sector.id);
    // A room with a missing corner has no outline, so it is neither inside
    // anything nor around anything.
    if (!shapes.get(sector)?.isWhole) continue;
    const decider = deciderOf(index, shapes, sector);
    deciders.set(sector.id, decider);
    const outline = index.outlines.get(sector);
    containers.set(
      sector.id,
      decider &&
        outline &&
        !sectorHoles(map, decider).some((hole) =>
          pointInPolygon(insideOf(outline), hole),
        )
        ? decider
        : null,
    );
  }
  lastContainers.set(sectors, { shapes, containers, deciders });
  containerCache.set(map, containers);
  return containers;
}

export function containerOf(map: GameMap, sector: Sector) {
  return sectorContainers(map).get(sector.id) ?? null;
}

// The rooms that draw a wall, as a side of their outline, a pillar or a line
// inside them.
export function wallRooms(map: GameMap, wall: string): Sector[] {
  return sectorWalls(map.sectors).owners.get(wall) ?? noRooms;
}

// The rooms on each side of a wall. A room drawn inside another opens onto
// it through every wall no other room shares, unless the wall is kept solid,
// and covers the side of any pillar it is drawn against.
export function wallOwners(map: GameMap) {
  const cached = ownerCache.get(map);
  if (cached) return cached;
  const walls = sectorWalls(map.sectors);
  const owners = new Map(walls.owners);
  const { pillarSides } = walls;
  for (const sector of map.sectors) {
    const container = containerOf(map, sector);
    if (!container) continue;
    for (const { from, to } of loopEdges(sector.vertices)) {
      const key = wallKey(from, to);
      const list = owners.get(key) ?? [];
      if (list.length === 1) {
        if (!map.lines?.[key]?.solid) owners.set(key, [...list, container]);
      } else if (
        list.includes(container) &&
        pillarSides.has(`${container.id}:${key}`)
      ) {
        owners.set(
          key,
          list.filter((item) => item !== container),
        );
      }
    }
  }
  ownerCache.set(map, owners);
  return owners;
}

// The order the engine reads an outline in, with its room on the right: a
// room's outline runs one way round and a pillar's the other.
export function engineOrder(map: GameMap, loop: string[], pillar: boolean) {
  const area = signedArea(loopPolygon(map, loop));
  return (pillar ? area > 0 : area < 0) ? loop.toReversed() : loop;
}

// The corner a room's wall starts at as the engine reads it, where its
// texture begins.
export function wallStart(map: GameMap, sector: Sector, wall: string) {
  for (const [at, loop] of sectorLoops(sector).entries()) {
    const edge = loopEdges(engineOrder(map, loop, at > 0)).find(
      (item) => wallKey(item.from, item.to) === wall,
    );
    if (edge) return edge.from;
  }
  return (
    sectorDetails(sector).find((item) => wallKey(item.from, item.to) === wall)
      ?.from ?? null
  );
}

// Bigger rooms first, so a room drawn inside another paints over it.
export function paintOrder(map: GameMap) {
  return map.sectors
    .map((sector) => ({
      sector,
      area: Math.abs(signedArea(sectorPolygon(map, sector))),
    }))
    .toSorted((a, b) => b.area - a.area)
    .map(({ sector }) => sector);
}

export function loopsPath(loops: Point[][]) {
  return loops
    .filter((loop) => loop.length > 0)
    .map(
      (loop) => `M${loop.map((point) => `${point.x} ${point.y}`).join("L")}Z`,
    )
    .join("");
}

function segmentDistance(a: Point, b: Point, point: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const along =
    length === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length),
        );
  return Math.hypot(a.x + along * dx - point.x, a.y + along * dy - point.y);
}

function inTriangle(a: Point, b: Point, c: Point, point: Point) {
  const first = cross(a, b, point);
  const second = cross(b, c, point);
  const third = cross(c, a, point);
  const negative = first < 0 || second < 0 || third < 0;
  const positive = first > 0 || second > 0 || third > 0;
  return !(negative && positive);
}

// The smallest room whose outline holds the point is the one drawn deepest
// inside the others, and a pillar there is empty space.
function innermostAt(map: GameMap, point: Point) {
  const { outlines, cells } = sectorIndex(map);
  let best: Sector | undefined;
  let bestArea = Infinity;
  for (const sector of cells.get(cellOf(point.x, point.y)) ?? []) {
    const { polygon, box, area } = defined(outlines.get(sector));
    if (!inBox(box, point) || !pointInPolygon(point, polygon)) continue;
    if (area < bestArea) {
      best = sector;
      bestArea = area;
    }
  }
  return best;
}

const indexCache = new WeakMap<GameMap, SectorIndex>();

// Each sector is filed under the grid cells its bounds cover, in map order, so
// a point is tested against the few sectors around it, not every one on the
// map. A sector with a missing corner has no outline and is never found.
function sectorIndex(map: GameMap): SectorIndex {
  const cached = indexCache.get(map);
  if (cached) return cached;
  const outlines = new Map<Sector, Outline>();
  const cells = new Map<number, Sector[]>();
  for (const sector of map.sectors) {
    const { outline } = sectorShape(map, sector);
    if (!outline) continue;
    const { box } = outline;
    outlines.set(sector, outline);
    for (const key of boxCells(box)) {
      const filed = cells.get(key);
      if (filed) filed.push(sector);
      else cells.set(key, [sector]);
    }
  }
  const index = { outlines, cells };
  indexCache.set(map, index);
  return index;
}

function cellOf(x: number, y: number) {
  return (
    (Math.floor(x / cellSize) + cellOffset) * cellRow +
    Math.floor(y / cellSize) +
    cellOffset
  );
}

function inBox(box: Box, point: Point) {
  return (
    point.x >= box.left &&
    point.x <= box.right &&
    point.y >= box.top &&
    point.y <= box.bottom
  );
}

function roomLoops(map: GameMap, sector: Sector) {
  const inner = map.sectors
    .filter((other) => containerOf(map, other)?.id === sector.id)
    .map((other) => sectorPolygon(map, other));
  return [sectorPolygon(map, sector), ...sectorHoles(map, sector), ...inner];
}

function loopWalls(loops: Point[][]) {
  return loops.flatMap((loop) =>
    loop.map((point, index) => [point, loop[(index + 1) % loop.length]]),
  );
}

function rayDistance(from: Point, way: Point, a: Point, b: Point) {
  const side = { x: b.x - a.x, y: b.y - a.y };
  const facing = way.x * side.y - way.y * side.x;
  if (Math.abs(facing) < 1e-9) return Infinity;
  const offset = { x: a.x - from.x, y: a.y - from.y };
  const along = (offset.x * side.y - offset.y * side.x) / facing;
  const across = (offset.x * way.y - offset.y * way.x) / facing;
  return along > 0 && across >= 0 && across <= 1 ? along : Infinity;
}

const noRooms: Sector[] = [];
const wallCache = new WeakMap<
  Sector[],
  { owners: Map<string, Sector[]>; pillarSides: Set<string> }
>();

// Dragging moves corners and keeps the rooms, so the walls the rooms draw
// are worked out once for them and shared by every map that has them.
function sectorWalls(sectors: Sector[]) {
  const cached = wallCache.get(sectors);
  if (cached) return cached;
  const owners = new Map<string, Sector[]>();
  const pillarSides = new Set<string>();
  for (const sector of sectors) {
    sectorLoops(sector).forEach((loop, at) => {
      for (const { from, to } of loopEdges(loop)) {
        const key = wallKey(from, to);
        const list = owners.get(key);
        if (list) list.push(sector);
        else owners.set(key, [sector]);
        if (at > 0) pillarSides.add(`${sector.id}:${key}`);
      }
    });
    // A line drawn inside a room has that room on both of its sides.
    for (const { from, to } of sectorDetails(sector)) {
      const key = wallKey(from, to);
      const list = owners.get(key);
      if (list) list.push(sector, sector);
      else owners.set(key, [sector, sector]);
    }
  }
  const walls = { owners, pillarSides };
  wallCache.set(sectors, walls);
  return walls;
}

const shapeCache = new WeakMap<Sector, SectorShape>();
const cornerCache = new WeakMap<Sector, string[]>();

// A corner keeps its point until it moves, so a room whose corners all hold
// the same points as last time keeps the outline worked out then.
function sectorShape(map: GameMap, sector: Sector): SectorShape {
  let corners = cornerCache.get(sector);
  if (!corners) {
    corners = sectorVertices(sector);
    cornerCache.set(sector, corners);
  }
  const cached = shapeCache.get(sector);
  if (
    cached &&
    corners.every((id, index) => map.vertices[id] === cached.points[index])
  ) {
    return cached;
  }
  const points = corners.map((id): Point | undefined => map.vertices[id]);
  const polygon = sectorPolygon(map, sector);
  const shape = {
    points,
    isWhole: points.every(Boolean),
    outline:
      polygon.length === 0 || polygon.some((point) => !point)
        ? null
        : {
            polygon,
            box: boxOf(polygon),
            area: Math.abs(signedArea(polygon)),
          },
  };
  shapeCache.set(sector, shape);
  return shape;
}

// The smallest room around a room's inside point, which holds the room
// unless the point is in one of its pillars.
function deciderOf(
  index: SectorIndex,
  shapes: Map<Sector, SectorShape>,
  sector: Sector,
) {
  const outline = index.outlines.get(sector);
  if (!outline || outline.polygon.length < 3) return null;
  const inside = insideOf(outline);
  let best: Outline | null = null;
  let decider: Sector | null = null;
  for (const other of index.cells.get(cellOf(inside.x, inside.y)) ?? []) {
    const candidate = index.outlines.get(other);
    if (!candidate || !shapes.get(other)?.isWhole) continue;
    if (candidate.area <= outline.area) continue;
    if (best && candidate.area >= best.area) continue;
    if (!boxContains(candidate.box, outline.box)) continue;
    if (!pointInPolygon(inside, candidate.polygon)) continue;
    best = candidate;
    decider = other;
  }
  return decider;
}

function insideOf(outline: Outline) {
  outline.inside ??= interiorPoint(outline.polygon);
  return outline.inside;
}

function sectorsInBox({ cells }: SectorIndex, box: Box) {
  const found = new Set<Sector>();
  for (const key of boxCells(box)) {
    for (const sector of cells.get(key) ?? []) found.add(sector);
  }
  return found;
}

function boxCells(box: Box) {
  const keys: number[] = [];
  const left = Math.floor(box.left / cellSize);
  const right = Math.floor(box.right / cellSize);
  const top = Math.floor(box.top / cellSize);
  const bottom = Math.floor(box.bottom / cellSize);
  for (let x = left; x <= right; x += 1) {
    for (let y = top; y <= bottom; y += 1) {
      keys.push((x + cellOffset) * cellRow + y + cellOffset);
    }
  }
  return keys;
}

function boxContains(outer: Box, inner: Box) {
  return (
    outer.left <= inner.left &&
    outer.right >= inner.right &&
    outer.top <= inner.top &&
    outer.bottom >= inner.bottom
  );
}
