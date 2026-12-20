import type { GameInfo } from "@/lib/engine/game";
import type { MapGraph } from "@/lib/graph/types";

import { defined } from "@/lib/defined";
import { graphTargets, graphWarnings } from "@/lib/graph/checks";
import { type CustomThings, thingLabel } from "@/lib/wad/custom-things";

import type { TextureNames } from "./textures";
import type {
  Complevel,
  GameMap,
  KeyColor,
  LineActionKind,
  Point,
  Sector,
  ThingSkill,
} from "./types";

import { appearsOn } from "./balance";
import {
  fieldValue,
  generalizedKind,
  generalizedTrigger,
  getIsDoorClass,
  getIsGeneralized,
} from "./boom";
import {
  getIsPlayerStart,
  keyThings,
  thingCatalog,
  thingKinds,
} from "./catalog";
import {
  atLeast,
  complevelLabels,
  getBlocksPlayer,
  lineBlocksPlayers,
  lineBlocksWalkers,
  lineLevel,
  linePassUse,
  sectorLevel,
  thingFlagsLevel,
} from "./complevel";
import { formatLimitIssues } from "./format-limits";
import {
  type Box,
  boxOf,
  containerOf,
  loopEdges,
  loopPolygon,
  onSegment,
  pointInPolygon,
  pointInSector,
  pointSegmentDistance,
  sectorAt,
  sectorDetails,
  sectorEdges,
  sectorHoles,
  sectorLoops,
  sectorPolygon,
  sectorVertices,
  segmentsIntersect,
  signedArea,
  wallKey,
  wallOwners,
} from "./geometry";
import { findTouches, type Touch } from "./join";
import {
  actionForSpecial,
  describeLine,
  getIsTeleport,
  lineActions,
  lineName,
  lineUsesTag,
  movesSector,
  opensDoor,
} from "./lines";
import {
  findUnreachable,
  getIsApart,
  getIsRoomy,
  joinedGroups,
  teleportTags,
} from "./reach";

// What the browser plays on, which a map can outgrow after it was saved.
export interface CheckContext {
  game?: GameInfo;
  names?: TextureNames;
  custom?: CustomThings;
}

export interface MapIssue {
  id: string;
  message: string;
  detail?: string;
  target?: string;
  // What the button that fixes it says, when that isn't plain "Fix".
  fixLabel?: string;
  // Where the 3D view stands to see it, in degrees counterclockwise from east.
  view?: { x: number; y: number; angle: number };
}

interface Wall {
  from: string;
  to: string;
}

export const doorDepth = { min: 16, max: 32 };

export function activeLineActions(map: GameMap) {
  const owners = wallOwners(map);
  return Object.entries(map.lines ?? {}).flatMap(([wall, { action }]) => {
    const owner = owners.get(wall)?.[0];
    if (!action || !owner) return [];
    const line = describeLine(map, wall, owner.id);
    return line.wiredSwitch ? [] : [{ wall, action, line }];
  });
}

type LineActions = ReturnType<typeof activeLineActions>;

export function doorKey({ door }: Sector) {
  return door?.opensBy === "use" ? door.key : undefined;
}

export function lockedKeys(map: GameMap) {
  return new Set<KeyColor>([
    ...activeLineActions(map).flatMap(({ action }) => action.key ?? []),
    ...map.sectors.flatMap((sector) => doorKey(sector) ?? []),
  ]);
}

interface Inspection {
  errors: MapIssue[];
  warnings: MapIssue[];
  layers: { rooms: string[] | null; things: string[] | null };
}

const noContext: CheckContext = {};
const inspections = new WeakMap<GameMap, WeakMap<CheckContext, Inspection>>();

// Warnings are legal in Doom but likely mistakes, so they don't block a build.
// Maps and contexts are never changed in place, so a map is inspected once per
// context, and callers only read what comes back.
export function inspectMap(map: GameMap, context: CheckContext = noContext) {
  let byContext = inspections.get(map);
  const known = byContext?.get(context);
  if (known) return known;
  const found = inspectAnew(map, context);
  if (!byContext) {
    byContext = new WeakMap();
    inspections.set(map, byContext);
  }
  byContext.set(context, found);
  return found;
}

export function validateMap(map: GameMap, context?: CheckContext): MapIssue[] {
  return inspectMap(map, context).errors;
}

// Problems are counted by kind, since an edit can rename walls and rooms.
// An old problem that keeps its id uses up its count first.
export function newProblems(before: GameMap, after: GameMap): MapIssue[] {
  return freshIssues(validateMap(before), validateMap(after));
}

export function issuesSince(before: GameMap, context: CheckContext = {}) {
  const old = inspectStanding(before, context);
  return (after: GameMap) => {
    const found = inspectStanding(after, context);
    return {
      errors: freshIssues(old.errors, found.errors),
      warnings: freshIssues(old.warnings, found.warnings),
    };
  };
}

// Where things stand is still checked on a map whose only errors leave its
// rooms sound, such as one with no player start yet.
export function inspectStanding(map: GameMap, context: CheckContext) {
  const found = inspectMap(map, context);
  if (found.layers.things || found.layers.rooms?.length !== 0) return found;
  const errors: MapIssue[] = [];
  const warnings = [...found.warnings];
  validateStanding(map, errors, warnings, context.custom);
  return { errors: [...found.errors, ...errors], warnings };
}

const coordinateLimit = 32000;
const maxWallLength = 32767;

function inspectAnew(map: GameMap, context: CheckContext): Inspection {
  const issues: MapIssue[] = [];
  const warnings: MapIssue[] = [];
  if (map.sectors.length === 0) {
    issues.push({ id: "empty", message: "Draw at least one room." });
  }
  let actions: LineActions | undefined;
  const lineActions = () => (actions ??= activeLineActions(map));
  let opened: Set<number> | undefined;
  // A raw special with a tag may move its sector too, so it counts as opening.
  const openedTags = () =>
    (opened ??= new Set([
      ...lineActions()
        .filter(
          ({ action }) =>
            movesSector(action.kind) && lineUsesTag(action) && action.tag > 0,
        )
        .map(({ action }) => action.tag),
      ...Object.values(map.lines ?? {}).flatMap((line) =>
        line.raw?.special && line.raw.tag > 0 && !line.action
          ? [line.raw.tag]
          : [],
      ),
    ]));
  for (const sector of map.sectors) {
    validateSector(map, sector, issues, openedTags);
  }
  // The checks between rooms wait until every room is sound, and the checks
  // of where things stand until nothing else is wrong. Each layer lists the
  // errors it found, or is null when it never ran.
  const layers: { rooms: string[] | null; things: string[] | null } = {
    rooms: null,
    things: null,
  };
  if (issues.length === 0) {
    validateNeighbors(map, issues);
    validateDoors(map, issues, warnings, lineActions(), openedTags());
    validateLines(map, issues, warnings, lineActions());
    validateLifts(map, issues, warnings, lineActions());
    layers.rooms = issues.map((issue) => issue.id);
  }
  warnings.push(...graphWarnings(map));
  validateLevels(map, issues, warnings, issues.length === 0);
  validateGame(map, issues, context);
  for (const [id, point] of Object.entries(map.vertices)) {
    if (
      Math.abs(point.x) > coordinateLimit ||
      Math.abs(point.y) > coordinateLimit
    ) {
      issues.push({
        id: `range:${id}`,
        message: "A corner is too far from the map center.",
        detail: `${id} is at (${point.x}, ${point.y}), past ±${coordinateLimit}.`,
      });
    }
  }

  const checkedWalls = new Set<string>();
  for (const sector of map.sectors) {
    for (const edge of sectorEdges(sector)) {
      const key = edgeKey(edge.from, edge.to);
      if (checkedWalls.has(key)) continue;
      checkedWalls.add(key);
      const a = map.vertices[edge.from];
      const b = map.vertices[edge.to];
      if (!a || !b) continue;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length > maxWallLength) {
        issues.push({
          id: `line-range:${key}`,
          message: `${sector.name}: a wall is ${Math.ceil(length)} units long, over the ${maxWallLength}-unit limit.`,
          detail: "Split the wall or move its corners closer.",
          target: key,
        });
      }
    }
  }

  issues.push(...formatLimitIssues(map));

  const players = map.things.filter((thing) => thing.kind === "player");
  if (players.length === 0) {
    issues.push({ id: "no-player", message: "Place a player start." });
    if (layers.rooms?.length === 0) validateCorners(map, warnings);
  }
  for (const kind of thingKinds) {
    if (!getIsPlayerStart(kind)) continue;
    const starts = map.things.filter((thing) => thing.kind === kind);
    if (starts.length < 2) continue;
    issues.push({
      id: kind === "player" ? "many-players" : `many-players:${kind}`,
      message: `Keep only one ${thingCatalog[kind].label.toLowerCase()}.`,
      target: starts[1].id,
    });
  }
  if (issues.length === 0) {
    validateStanding(map, issues, warnings, context.custom);
    layers.things = issues.map((issue) => issue.id);
  }
  return { errors: issues, warnings, layers };
}

function validateStanding(
  map: GameMap,
  issues: MapIssue[],
  warnings: MapIssue[],
  custom?: CustomThings,
) {
  for (const thing of map.things) {
    const room = sectorAt(map, thing);
    if (room?.door) {
      (getIsPlayerStart(thing.kind) ? issues : warnings).push({
        id: `in-door:${thing.id}`,
        message: `${thing.id} is inside a closed door.`,
        target: thing.id,
      });
    }
    if (!room) {
      issues.push({
        id: `outside:${thing.id}`,
        message: `${thing.id} is outside every room.`,
        target: thing.id,
      });
    }
  }
  if (issues.length === 0) validateReach(map, warnings, custom);
}

function freshIssues(old: MapIssue[], found: MapIssue[]): MapIssue[] {
  const oldIds = new Set(old.map((issue) => issue.id));
  const counts = new Map<string, number>();
  for (const issue of old) {
    const kind = issueKind(issue);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return [
    ...found.filter((issue) => oldIds.has(issue.id)),
    ...found.filter((issue) => !oldIds.has(issue.id)),
  ].filter((issue) => {
    const kind = issueKind(issue);
    const left = counts.get(kind) ?? 0;
    counts.set(kind, left - 1);
    return left <= 0;
  });
}

function issueKind(issue: MapIssue) {
  return issue.id.split(":")[0];
}

const heightLimit = 32767;

function validateSector(
  map: GameMap,
  sector: Sector,
  issues: MapIssue[],
  openedTags: () => Set<number>,
) {
  const add = (kind: string, message: string) =>
    issues.push({
      id: `${kind}:${sector.id}`,
      message: `${sector.name}: ${message}`,
      target: sector.id,
    });

  const loops = sectorLoops(sector);
  if (loops.some((loop) => new Set(loop).size !== loop.length)) {
    add("repeat", "uses the same corner twice.");
    return;
  }
  if (loops.some((loop) => loop.length < 3)) {
    add("corners", "needs at least 3 corners.");
    return;
  }
  if (sectorVertices(sector).some((id) => !map.vertices[id])) {
    add("missing", "references a corner that no longer exists.");
    return;
  }
  const polygon = sectorPolygon(map, sector);
  if (Math.abs(signedArea(polygon)) < 1) {
    add("area", "has no area.");
  }
  // A closed room is fine when a line action opens it, like a lowering pillar.
  // A map that keeps its linedefs opens sectors the room view can't follow,
  // such as a door opened from its own wall.
  const opens =
    map.graph !== undefined ||
    (sector.ceiling === sector.floor &&
      sector.tag !== undefined &&
      openedTags().has(sector.tag));
  if (!sector.door && sector.ceiling <= sector.floor && !opens) {
    add("height", "ceiling must be above the floor.");
  }
  if (
    !Number.isInteger(sector.floor) ||
    !Number.isInteger(sector.ceiling) ||
    Math.abs(sector.floor) > heightLimit ||
    Math.abs(sector.ceiling) > heightLimit ||
    sector.ceiling - sector.floor > heightLimit
  ) {
    add("height-range", "floor and ceiling must be whole numbers in range.");
  }
  const edges = sectorEdges(sector);
  const lines = new Set(
    sectorDetails(sector).map(({ from, to }) => edgeKey(from, to)),
  );
  for (let i = 0; i < edges.length; i += 1) {
    for (let j = i + 1; j < edges.length; j += 1) {
      const keys = [edges[i], edges[j]].map(({ from, to }) =>
        edgeKey(from, to),
      );
      if (keys[0] === keys[1] || !wallsMeet(map, edges[i], edges[j])) continue;
      const line = keys.find((key) => lines.has(key));
      if (line && !lines.has(keys[0] === line ? keys[1] : keys[0])) {
        issues.push({
          id: `line-wall:${line}`,
          message: `${sector.name} has a line running along one of its walls.`,
          target: line,
        });
        return;
      }
      add("twist", "has walls that cross or run along each other.");
      return;
    }
  }

  const holes = sectorHoles(map, sector);
  if (holes.some((hole) => Math.abs(signedArea(hole)) < 1)) {
    add("pillar-area", "has a pillar with no area.");
  }
  const details = sector.details ?? [];
  if (details.length > 0 && sector.door) {
    add("line-door-room", "a door can't hold a line.");
    return;
  }
  if (details.some((chain) => chain.length < 2)) {
    add("line-short", "has a line with only one end.");
    return;
  }
  if (sectorDetails(sector).some(({ from, to }) => from === to)) {
    add("line-length", "has a line with no length.");
    return;
  }
  const outerWalls = new Set(
    loopEdges(sector.vertices).map(({ from, to }) => edgeKey(from, to)),
  );
  const corners = new Set(sector.vertices);
  const pillars = sector.holes ?? [];
  for (const [index, hole] of pillars.entries()) {
    if (
      loopEdges(hole).some(({ from, to }) => outerWalls.has(edgeKey(from, to)))
    ) {
      add("pillar-wall", "has a pillar on one of its walls.");
      return;
    }
    if (
      hole.some(
        (id) => !corners.has(id) && !pointInPolygon(map.vertices[id], polygon),
      )
    ) {
      add("pillar-outside", "has a pillar outside its walls.");
      return;
    }
    const shared = new Set(hole);
    for (const other of pillars.slice(index + 1)) {
      if (
        other.some(
          (id) =>
            !shared.has(id) && pointInPolygon(map.vertices[id], holes[index]),
        )
      ) {
        add("pillar-overlap", "has pillars that overlap.");
        return;
      }
    }
  }
}

function edgeKey(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

// Two walls from one corner can still run along each other, which a crossing
// test on their other corners misses.
function wallsMeet(map: GameMap, a: Wall, b: Wall) {
  if (!sharesCorner(a, b)) {
    return segmentsIntersect(
      map.vertices[a.from],
      map.vertices[a.to],
      map.vertices[b.from],
      map.vertices[b.to],
    );
  }
  const shared = a.from === b.from || a.from === b.to ? a.from : a.to;
  const free = (wall: Wall) =>
    map.vertices[wall.from === shared ? wall.to : wall.from];
  return (
    onSegment(map.vertices[b.from], map.vertices[b.to], free(a)) ||
    onSegment(map.vertices[a.from], map.vertices[a.to], free(b))
  );
}

function sharesCorner(a: Wall, b: Wall) {
  return (
    a.from === b.from || a.from === b.to || a.to === b.from || a.to === b.to
  );
}

function validateNeighbors(map: GameMap, issues: MapIssue[]) {
  const usage = new Map<string, Sector[]>();
  for (const sector of map.sectors) {
    for (const edge of sectorEdges(sector)) {
      const key = edgeKey(edge.from, edge.to);
      usage.set(key, [...(usage.get(key) ?? []), sector]);
    }
  }
  for (const [key, sectors] of usage) {
    if (sectors.length > 2) {
      issues.push({
        id: `shared:${key}`,
        message: `${sectors.map((sector) => sector.name).join(", ")} all share one wall.`,
        target: sectors[0].id,
      });
    }
  }

  const walls = [...usage.keys()].map((key) => {
    const [from, to] = key.split("|");
    return { key, from, to };
  });
  const nearWalls = nearby(
    walls.map((wall) =>
      boxOf([map.vertices[wall.from], map.vertices[wall.to]]),
    ),
  );
  for (let i = 0; i < walls.length; i += 1) {
    for (const j of nearWalls(i)) {
      if (j <= i) continue;
      const a = walls[i];
      const b = walls[j];
      if (wallsMeet(map, a, b)) {
        const sector = defined(usage.get(a.key))[0];
        issues.push({
          id: `cross:${a.key}:${b.key}`,
          message: `${sector.name}: a wall touches, crosses or runs along another wall.`,
          target: sector.id,
        });
      }
    }
  }

  // A line drawn inside a room lies on no wall and stays inside its room. It
  // may end on a corner of the room, of a pillar or of a room drawn inside.
  const loopWalls = new Map<string, Sector>();
  const nestedCorners = new Map<string, Set<string>>();
  for (const sector of map.sectors) {
    for (const { from, to } of sectorLoops(sector).flatMap(loopEdges)) {
      loopWalls.set(edgeKey(from, to), sector);
    }
    const container = containerOf(map, sector);
    if (!container) continue;
    const corners = nestedCorners.get(container.id) ?? new Set<string>();
    for (const id of sector.vertices) corners.add(id);
    nestedCorners.set(container.id, corners);
  }
  const detailOwners = new Map<string, Sector[]>();
  for (const sector of map.sectors) {
    const corners = new Set(sectorLoops(sector).flat());
    const inside = (id: string, point: Point) =>
      corners.has(id) ||
      nestedCorners.get(sector.id)?.has(id) ||
      sectorAt(map, point) === sector;
    for (const { from, to } of sectorDetails(sector)) {
      const key = edgeKey(from, to);
      detailOwners.set(key, [...(detailOwners.get(key) ?? []), sector]);
      const other = loopWalls.get(key);
      if (other) {
        issues.push({
          id: `line-wall:${key}`,
          message: `${sector.name} has a line on a wall of ${other.name}.`,
          target: key,
        });
        continue;
      }
      const a = map.vertices[from];
      const b = map.vertices[to];
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (
        !inside(from, a) ||
        !inside(to, b) ||
        sectorAt(map, middle) !== sector
      ) {
        issues.push({
          id: `line-outside:${key}`,
          message: `${sector.name} has a line outside its walls.`,
          target: key,
        });
      }
    }
  }
  for (const [key, owners] of detailOwners) {
    if (owners.length < 2) continue;
    issues.push({
      id: `line-shared:${key}`,
      message: `${owners.map((sector) => sector.name).join(", ")} all draw the same line.`,
      target: key,
    });
  }

  // Two rooms on the same side of one wall both claim the floor beside it,
  // unless one is drawn against a pillar in the other and covers that side.
  const facing = new Map<
    string,
    { sector: Sector; from: string; pillar: boolean }[]
  >();
  for (const sector of map.sectors) {
    sectorLoops(sector).forEach((loop, at) => {
      const clockwise = signedArea(loopPolygon(map, loop)) < 0;
      const oriented = (at > 0 ? clockwise : !clockwise)
        ? loop.toReversed()
        : loop;
      for (const { from, to } of loopEdges(oriented)) {
        const key = edgeKey(from, to);
        facing.set(key, [
          ...(facing.get(key) ?? []),
          { sector, from, pillar: at > 0 },
        ]);
      }
    });
  }
  for (const [key, sides] of facing) {
    const [a, b] = sides;
    if (!b || a.from !== b.from) continue;
    const covered = (room: typeof a, pillar: typeof a) =>
      pillar.pillar && containerOf(map, room.sector) === pillar.sector;
    if (covered(a, b) || covered(b, a)) continue;
    const [inner, outer] =
      containerOf(map, b.sector) === a.sector
        ? [b.sector, a.sector]
        : [a.sector, b.sector];
    issues.push({
      id: `same-side:${key}`,
      message: `${inner.name} and ${outer.name} are on the same side of one wall. Move ${inner.name} off that wall, or remove it and draw it again so it cuts ${outer.name}${outer.holes?.length ? " without lying over its pillars" : ""}.`,
      target: inner.id,
    });
  }

  // A room drawn wholly inside another is fine, and so is one inside a
  // pillar, which is empty space. Anything in between is two rooms fighting
  // over the same floor.
  const nearSectors = nearby(
    map.sectors.map((sector) => boxOf(sectorPolygon(map, sector))),
  );
  const overlapping = new Set<string>();
  const names = new Map<string, number>();
  for (const { name } of map.sectors) {
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  const roomName = (sector: Sector) =>
    (names.get(sector.name) ?? 0) > 1
      ? `${sector.name} (${sector.id})`
      : sector.name;
  for (const [index, sector] of map.sectors.entries()) {
    const polygon = sectorPolygon(map, sector);
    const holes = sectorHoles(map, sector);
    const corners = new Set(sectorVertices(sector));
    const own = new Set(
      sectorLoops(sector)
        .flatMap(loopEdges)
        .map(({ from, to }) => edgeKey(from, to)),
    );
    for (const other of nearSectors(index).map((near) => map.sectors[near])) {
      const overlap = () => {
        if (overlapping.has(`${other.id}:${sector.id}`)) return;
        overlapping.add(`${sector.id}:${other.id}`);
        issues.push({
          id: `overlap:${sector.id}:${other.id}`,
          message: `${roomName(other)} overlaps ${roomName(sector)}.`,
          target: other.id,
        });
      };
      // Two rooms can share every corner where their walls cross and still
      // lie over each other: then some of the other room's walls run through
      // this room's floor and some don't.
      const loose = loopEdges(other.vertices).filter(
        ({ from, to }) => !own.has(edgeKey(from, to)),
      );
      const through = loose.filter(({ from, to }) => {
        const a = map.vertices[from];
        const b = map.vertices[to];
        return pointInSector(map, sector, {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        });
      });
      if (through.length > 0 && through.length < loose.length) {
        overlap();
        continue;
      }
      const free = other.vertices
        .filter((id) => !corners.has(id))
        .map((id) => map.vertices[id]);
      const inside = free.filter((point) => pointInPolygon(point, polygon));
      if (inside.length === 0) continue;
      if (inside.length < free.length) {
        overlap();
        continue;
      }
      const inHoles = free.filter((point) =>
        holes.some((hole) => pointInPolygon(point, hole)),
      );
      if (inHoles.length === free.length) continue;
      if (inHoles.length > 0) {
        overlap();
        continue;
      }
      const otherCorners = new Set(sectorVertices(other));
      const otherPolygon = sectorPolygon(map, other);
      if (
        (sector.holes ?? []).some((hole) =>
          hole.some(
            (id) =>
              !otherCorners.has(id) &&
              pointInPolygon(map.vertices[id], otherPolygon),
          ),
        )
      ) {
        issues.push({
          id: `pillar-inside:${sector.id}:${other.id}`,
          message: `A pillar in ${sector.name} is inside ${other.name}.`,
          target: sector.id,
        });
      }
    }
  }
}

// Imported maps have thousands of walls, so each wall or room is only
// compared with the ones whose bounds meet its own.
function nearby(boxes: Box[]) {
  const cells = new Map<string, number[]>();
  const wideBoxes: number[] = [];
  boxes.forEach((box, index) => {
    if (wide(box)) {
      wideBoxes.push(index);
      return;
    }
    for (const key of cellsOf(box)) {
      cells.set(key, [...(cells.get(key) ?? []), index]);
    }
  });
  return (index: number) => {
    const box = boxes[index];
    const candidates = wide(box)
      ? boxes.keys()
      : [...cellsOf(box).flatMap((key) => cells.get(key) ?? []), ...wideBoxes];
    const found = new Set<number>();
    for (const other of candidates) {
      if (other !== index && meets(boxes[other], box)) found.add(other);
    }
    return [...found].toSorted((a, b) => a - b);
  };
}

const maxCells = 4096;

// A box over too many cells, like a far-off corner's wall, meets every box.
function wide(box: Box) {
  const cells = span(box);
  return (
    (cells.right - cells.left + 1) * (cells.bottom - cells.top + 1) > maxCells
  );
}

const gridSize = 256;

function span(box: Box) {
  return {
    left: Math.floor(box.left / gridSize),
    right: Math.floor(box.right / gridSize),
    top: Math.floor(box.top / gridSize),
    bottom: Math.floor(box.bottom / gridSize),
  };
}

function cellsOf(box: Box) {
  const cells = span(box);
  const keys: string[] = [];
  for (let x = cells.left; x <= cells.right; x += 1) {
    for (let y = cells.top; y <= cells.bottom; y += 1) keys.push(`${x},${y}`);
  }
  return keys;
}

function meets(a: Box, b: Box) {
  return (
    a.left <= b.right &&
    a.right >= b.left &&
    a.top <= b.bottom &&
    a.bottom >= b.top
  );
}

const playerHeight = 56;
const doorClearance = 4;

// Hand-made maps, Doom's own among them, build doors up to 80 deep on purpose.
const deepDoor = 96;

function validateDoors(
  map: GameMap,
  issues: MapIssue[],
  warnings: MapIssue[],
  actions: LineActions,
  opened: Set<number>,
) {
  const owners = wallOwners(map);
  let sides: ((id: string) => string) | undefined;
  for (const sector of map.sectors) {
    if (!sector.door) continue;
    const add = (kind: string, message: string, list = issues) =>
      list.push({
        id: `${kind}:${sector.id}`,
        message: `${sector.name}: ${message}`,
        target: sector.id,
      });
    const neighbors = sectorEdges(sector).flatMap(({ from, to }) =>
      (owners.get(wallKey(from, to)) ?? []).filter((item) => item !== sector),
    );
    if (neighbors.length === 0) {
      add("door-alone", "a door must share a wall with a room.");
      continue;
    }
    if (neighbors.some((neighbor) => neighbor.door)) {
      add("door-pair", "a door can't touch another door.");
      continue;
    }
    const depth = measureDoorDepth(map, sector, owners);
    if (depth > deepDoor) {
      add(
        "door-deep",
        `the door is ${Math.ceil(depth)} deep. A door is usually ${doorDepth.min} to ${doorDepth.max}, and no more than ${deepDoor}.`,
        warnings,
      );
    }
    const opening =
      Math.min(...neighbors.map((neighbor) => neighbor.ceiling)) -
      doorClearance -
      sector.floor;
    if (opening < playerHeight) {
      add(
        "door-low",
        "the rooms beside it are too low for the door to open.",
        warnings,
      );
    }
    if (
      sector.door.opensBy === "switch" &&
      !map.switches.some((item) => item.door === sector.id) &&
      !actions.some((entry) => lineOpensDoor(map, entry, sector))
    ) {
      add("door-unwired", "connect a switch to open this door.");
    }
    const switchRooms = map.switches.flatMap((item) =>
      item.door === sector.id ? [item.sector] : [],
    );
    if (
      sector.door.opensBy === "switch" &&
      sector.door.closes &&
      switchRooms.length > 0 &&
      getHasFarSide(
        neighbors.map((neighbor) => neighbor.id),
        switchRooms,
        (sides ??= openSides(owners)),
      ) &&
      !actions.some((entry) => lineOpensDoor(map, entry, sector)) &&
      !(sector.tag && opened.has(sector.tag))
    ) {
      add(
        "door-trap",
        "it shuts behind the player, and no switch on the far side opens it. Turn off Closes again, or add a switch there.",
        warnings,
      );
    }
    // A door shut on every side still opens when something else moves it. A
    // line with its own action or special gives up the door's, unless that
    // special is a Boom door pressed from the front.
    const fromLines = sectorEdges(sector).some(({ from, to }) => {
      const key = wallKey(from, to);
      const line = map.lines?.[key];
      if ((owners.get(key)?.length ?? 0) < 2 || line?.shut || line?.action) {
        return false;
      }
      return (
        !line?.raw?.special ||
        (getIsGeneralized(line.raw.special) &&
          generalizedTrigger(line.raw.special).trigger === "door")
      );
    });
    if (
      sector.door.opensBy === "use" &&
      !fromLines &&
      !map.switches.some((item) => item.door === sector.id) &&
      !actions.some((entry) => lineOpensDoor(map, entry, sector)) &&
      !(sector.tag && opened.has(sector.tag))
    ) {
      add("door-shut", "no line opens it from any side.", warnings);
    }
    const key = doorKey(sector);
    if (key && !getHasKey(map, key)) {
      add("door-key", `place the ${key} key on every difficulty.`);
    }
    if (
      key &&
      sector.door.fast &&
      !atLeast(map.complevel ?? "vanilla", "boom")
    ) {
      add(
        "door-slow",
        "Vanilla has no fast locked door, so it opens at normal speed. Set the map to Boom for a fast one.",
        warnings,
      );
    }
  }

  for (const item of map.switches) {
    const add = (kind: string, message: string) =>
      issues.push({
        id: `${kind}:${item.id}`,
        message: `Switch ${item.id}: ${message}`,
        target: item.id,
      });
    const wall = owners.get(wallKey(item.from, item.to));
    if (!wall?.some((sector) => sector.id === item.sector)) {
      add("switch-wall", "its wall no longer exists.");
    } else if (wall.length > 1) {
      add("switch-open", "it must sit on a solid wall.");
    }
    if (!item.door) {
      if (!map.lines?.[wallKey(item.from, item.to)]?.action) {
        add(
          "switch-unwired",
          "under Opens, choose End the level, a door, or a lift.",
        );
      }
    } else {
      const target = map.sectors.find((sector) => sector.id === item.door);
      if (!target?.door && !target?.lift) {
        add("switch-target", "the room it opens is not a door or lift.");
      }
    }
  }
}

// For each pair of rooms on different faces of a door, the furthest a corner
// on one side is from the other side's walls, taken from the side that gives
// less. Walls on opposite faces run opposite ways around the door's loop.
function measureDoorDepth(
  map: GameMap,
  sector: Sector,
  owners: Map<string, Sector[]>,
) {
  const sides = new Map<Sector, [Point, Point][]>();
  for (const { from, to } of sectorEdges(sector)) {
    for (const owner of owners.get(wallKey(from, to)) ?? []) {
      if (owner === sector) continue;
      const walls = sides.get(owner) ?? [];
      walls.push([map.vertices[from], map.vertices[to]]);
      sides.set(owner, walls);
    }
  }
  const rooms = [...sides.values()];
  let depth = 0;
  let faced = false;
  for (let first = 0; first < rooms.length; first += 1) {
    for (let second = first + 1; second < rooms.length; second += 1) {
      if (!facesApart(rooms[first], rooms[second])) continue;
      faced = true;
      const gap = Math.min(
        wallReach(rooms[first], rooms[second]),
        wallReach(rooms[second], rooms[first]),
      );
      depth = Math.max(depth, gap);
    }
  }
  if (faced || rooms.length === 0) return depth;
  // With no room on its far side, a door is as deep as it reaches back from
  // the walls it shares.
  const outline = loopEdges(sector.vertices).map(
    ({ from, to }): [Point, Point] => [map.vertices[from], map.vertices[to]],
  );
  return wallReach(outline, rooms.flat());
}

// How deep a room is when that is too deep for it to work as a door.
export function tooDeepForDoor(map: GameMap, sector: Sector) {
  const depth = measureDoorDepth(map, sector, wallOwners(map));
  return depth > deepDoor ? Math.ceil(depth) : null;
}

function facesApart(first: [Point, Point][], second: [Point, Point][]) {
  return first.some(([a, b]) =>
    second.some(
      ([c, d]) => (b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y) < 0,
    ),
  );
}

function wallReach(from: [Point, Point][], to: [Point, Point][]) {
  return Math.max(
    ...from
      .flat()
      .map((point) =>
        Math.min(...to.map(([a, b]) => pointSegmentDistance(point, a, b))),
      ),
  );
}

function openSides(owners: Map<string, Sector[]>) {
  const parent = new Map<string, string>();
  const root = (id: string): string => {
    const up = parent.get(id);
    if (!up || up === id) return id;
    const top = root(up);
    parent.set(id, top);
    return top;
  };
  for (const list of owners.values()) {
    const [first, ...rest] = list.filter(
      ({ door }) => !(door?.opensBy === "switch" && door.closes),
    );
    for (const other of rest) parent.set(root(other.id), root(first.id));
  }
  return root;
}

function getHasFarSide(
  sides: string[],
  switchRooms: string[],
  root: (id: string) => string,
) {
  const reached = new Set(switchRooms.map(root));
  return sides.some((id) => !reached.has(root(id)));
}

// A closed door can't be crossed, and its track walls are out of reach.
function lineOpensDoor(
  map: GameMap,
  { action, line }: ReturnType<typeof activeLineActions>[number],
  door: Sector,
) {
  if (!opensDoor(action.kind)) return false;
  const behind = line.back?.id === door.id;
  if (action.trigger === "door") return behind;
  return (
    action.tag === door.tag &&
    line.front.id !== door.id &&
    !(
      action.trigger === "walk" &&
      (behind || getBlocksPlayer(map, line.settings))
    )
  );
}

function validateReach(
  map: GameMap,
  warnings: MapIssue[],
  custom: CustomThings = new Map(),
) {
  const found = findUnreachable(map, custom);
  if (!found) return;
  for (const group of found.islands) {
    const members = new Set(group);
    let touch: Touch | undefined;
    for (const item of group) {
      touch = findTouches(map, item).find(({ other }) => !members.has(other));
      if (touch) break;
    }
    warnings.push(islandIssue(touch?.room ?? group[0], group.length, touch));
  }
  for (const sector of found.rooms) {
    warnings.push({
      id: `unreachable:${sector.id}`,
      message: `${sector.name}: the player can't get here from the start.`,
      target: sector.id,
    });
  }
  for (const { thing, room } of found.things) {
    warnings.push({
      id: `unreachable-thing:${thing.id}`,
      message: `${room.name}: the player can't reach the ${thingLabel(thing, custom).toLowerCase()} here.`,
      target: thing.id,
    });
  }
  const owners = wallOwners(map);
  for (const { wall } of found.exits) {
    const owner = owners.get(wall)?.[0];
    if (!owner) continue;
    warnings.push({
      id: `unreachable-exit:${wall}`,
      message: `${lineName(describeLine(map, wall, owner.id))}: the player can't reach this exit.`,
      target: wall,
    });
  }
}

// With no player start there's nothing to reach from, so only rooms that
// look joined but meet another group only at a corner are named. The smaller
// group is the loose one, or the one drawn last when both are the same size.
function validateCorners(map: GameMap, warnings: MapIssue[]) {
  const groups = joinedGroups(map);
  if (groups.length < 2) return;
  const groupOf = new Map<Sector, Sector[]>();
  for (const group of groups) {
    for (const sector of group) groupOf.set(sector, group);
  }
  // A touch is found from either room, so the largest group needs no pass.
  const largest = groups.reduce((a, b) => (b.length > a.length ? b : a));
  const order = new Map(map.sectors.map((sector, index) => [sector, index]));
  const last = (group: Sector[]) =>
    Math.max(...group.map((sector) => order.get(sector) ?? 0));
  const apart = getIsApart(map);
  const roomy = getIsRoomy(map);
  const named = new Set<Sector[]>();
  for (const room of map.sectors) {
    if (groupOf.get(room) === largest) continue;
    for (const touch of findTouches(map, room)) {
      const mine = defined(groupOf.get(room));
      const theirs = defined(groupOf.get(touch.other));
      if (mine === theirs) continue;
      const isMineLoose =
        mine.length < theirs.length ||
        (mine.length === theirs.length && last(mine) > last(theirs));
      const group = isMineLoose ? mine : theirs;
      if (named.has(group) || apart(group) || !roomy(group)) continue;
      named.add(group);
      warnings.push(
        islandIssue(
          isMineLoose ? room : touch.other,
          group.length,
          isMineLoose
            ? touch
            : { room: touch.other, other: room, at: touch.at },
        ),
      );
    }
  }
}

function islandIssue(room: Sector, size: number, touch?: Touch): MapIssue {
  const others = size - 1;
  return {
    id: `unreachable-island:${room.id}${touch ? `:${touch.other.id}` : ""}`,
    message:
      others === 0
        ? `${room.name} isn't joined to the rest of the map`
        : `${room.name} and ${others} ${others === 1 ? "room" : "rooms"} beside it aren't joined to the rest of the map`,
    detail: touch
      ? `It touches ${touch.other.name} only at a corner. Rooms join where they share a wall.`
      : "The player can't get there from the start. Rooms join where they share a wall.",
    target: room.id,
    ...(touch ? { fixLabel: "Join" } : {}),
  };
}

const skills: ThingSkill[] = ["easy", "medium", "hard"];

function getHasKey(map: GameMap, color: KeyColor) {
  const kinds = keyThings[color];
  const keys = map.things.filter((thing) => kinds.includes(thing.kind));
  return skills.every((skill) =>
    keys.some((key) => appearsOn(key.skills, skill)),
  );
}

function validateLines(
  map: GameMap,
  issues: MapIssue[],
  warnings: MapIssue[],
  actions: LineActions,
) {
  const graph = map.graph ? graphTargets(map, map.graph) : null;
  for (const { wall, action, line } of actions) {
    const add = (kind: string, message: string, list = issues) =>
      list.push({
        id: `${kind}:${wall}`,
        message: `${lineName(line)}: ${message}`,
        target: wall,
      });
    if (!line.twoSided && action.trigger === "door") {
      add("line-door", "a press-to-open door needs a sector behind the line.");
    } else if (!line.twoSided && action.trigger === "walk") {
      add("line-walk", "nothing can walk over a solid wall.");
    } else if (action.trigger === "door" && !line.doorBehind && !map.graph) {
      // A map that keeps its linedefs opens the sector behind the line,
      // whether or not the room view calls it a door.
      add("line-doorless", doorlessMessage(line), warnings);
    }
    if (action.key && !getHasKey(map, action.key)) {
      add("line-key", `place the ${action.key} key on every difficulty.`);
    }
    if (!lineUsesTag(action)) continue;
    if (!action.tag) {
      add("line-target", missingTargetMessage(action.kind));
    } else if (
      !map.sectors.some((sector) => sector.tag === action.tag) &&
      !graph?.hasTag(action.tag)
    ) {
      add("line-tag", lostTagMessage(action.kind));
    } else if (action.kind === "floor-raise") {
      const stuck = map.sectors.flatMap((sector) =>
        sector.tag === action.tag ? stuckFloor(map, sector) : [],
      );
      if (stuck.length > 0) add("line-stuck", stuck.join(" "), warnings);
    } else if (
      getIsTeleport(action.kind) &&
      // An edit not yet landed in the graph shows its tag and destination
      // only in the rooms, so either one having them is enough.
      (!graph || graph.landsIn(action.tag) === false) &&
      !map.sectors.some(
        (sector) =>
          sector.tag === action.tag &&
          map.things.some(
            (thing) =>
              thing.kind === "teleport-destination" &&
              sectorAt(map, thing) === sector,
          ),
      )
    ) {
      add(
        "line-teleport",
        "place a teleport destination in the sector it teleports to.",
      );
    }
  }
}

function missingTargetMessage(kind: LineActionKind) {
  if (getIsTeleport(kind)) return "choose where it teleports to.";
  if (lineActions[kind].group === "Lights") {
    return "choose the sector whose light it changes.";
  }
  return "choose the sector this action moves.";
}

function lostTagMessage(kind: LineActionKind) {
  if (getIsTeleport(kind)) return "no room is this teleporter's destination.";
  if (lineActions[kind].group === "Lights") {
    return "the sector whose light it changes no longer has its tag.";
  }
  return "the sector this action moves no longer has its tag.";
}

// A floor raise goes to the lowest ceiling around the sector, or its own if
// lower, and a door counts at its closed height, which is its floor. The
// engine moves the floor there even when that's below it.
function stuckFloor(map: GameMap, sector: Sector) {
  const [lowest] = [...neighbours(map, sector), sector]
    .map((other) => ({
      other,
      height: other.door ? other.floor : other.ceiling,
    }))
    .sort((a, b) => a.height - b.height);
  if (lowest.height > sector.floor) return [];
  const { other, height } = lowest;
  const at = `${other.door ? "closed " : ""}at ${height}`;
  const where =
    other === sector
      ? `its own ceiling, ${at}`
      : `the lowest ceiling next to it, ${other.name}, ${at}`;
  return [
    height === sector.floor
      ? `the floor of ${sector.name} can't rise: it stops at ${where}.`
      : `the floor of ${sector.name} drops instead of rising: it goes to ${where}.`,
  ];
}

function neighbours(map: GameMap, sector: Sector) {
  const found = new Set<Sector>();
  for (const owners of wallOwners(map).values()) {
    if (!owners.includes(sector)) continue;
    for (const other of owners) if (other !== sector) found.add(other);
  }
  return [...found];
}

interface LiftTrigger {
  wall: string;
  trigger: "door" | "switch" | "walk" | "shoot";
  repeat: boolean;
  perpetual: boolean;
  targetMode: "lowest-floor" | "next-floor" | "lowest-ceiling" | "perpetual";
  tag: number;
  front: Sector;
  back: Sector | null;
  settings?: GameMap["lines"] extends Record<string, infer T> | undefined
    ? T
    : never;
}

const maxStep = 24;

function validateLifts(
  map: GameMap,
  issues: MapIssue[],
  warnings: MapIssue[],
  actions: LineActions,
) {
  const owners = wallOwners(map);
  const triggers = collectLiftTriggers(map, actions, owners);
  const hasLiftRooms = map.sectors.some((sector) => sector.lift);
  if (triggers.length === 0 && !hasLiftRooms) return;

  const byTag = new Map<number, LiftTrigger[]>();
  const direct = new Map<Sector, LiftTrigger[]>();
  for (const item of triggers) {
    if (item.trigger === "door") {
      if (item.back && item.back !== item.front) {
        direct.set(item.back, [...(direct.get(item.back) ?? []), item]);
      }
      continue;
    }
    if (item.tag > 0) {
      byTag.set(item.tag, [...(byTag.get(item.tag) ?? []), item]);
    }
  }

  const adjacent = buildAdjacency(owners);
  const roomTriggers = collectLiftRoomTriggers(map, adjacent);
  const teleports = collectTeleports(map, owners);
  const tagged = new Map<number, Sector[]>();
  for (const sector of map.sectors) {
    if (sector.tag) {
      tagged.set(sector.tag, [...(tagged.get(sector.tag) ?? []), sector]);
    }
  }
  const moving = movingSectors(map, actions, tagged);
  const openCeiling = (sector: Sector) => {
    if (!sector.door) return sector.ceiling;
    const around = adjacent.get(sector) ?? [];
    if (around.length === 0) return sector.floor;
    return (
      Math.min(...around.map(({ other }) => other.ceiling)) - doorClearance
    );
  };

  for (const sector of map.sectors) {
    if (sector.door || sector.ceiling <= sector.floor) continue;
    const sectorTriggers = [
      ...(sector.tag ? (byTag.get(sector.tag) ?? []) : []),
      ...(direct.get(sector) ?? []),
      ...(roomTriggers.get(sector) ?? []),
    ];
    const add = (kind: string, message: string, list: MapIssue[] = warnings) =>
      list.push({
        id: `${kind}:${sector.id}`,
        message: `${sector.name}: ${message}`,
        target: sector.id,
      });

    if (sector.lift?.trigger === "switch" && sectorTriggers.length === 0) {
      add("lift-unwired", "connect a switch to lower this lift.", issues);
    }

    if (sectorTriggers.length === 0 && !sector.lift) continue;

    const allNeighbors = [
      ...new Set((adjacent.get(sector) ?? []).map(({ other }) => other)),
    ];
    const lowestNeighbor =
      allNeighbors.length > 0
        ? Math.min(...allNeighbors.map((other) => other.floor))
        : null;
    if (
      sector.lift?.low !== undefined &&
      lowestNeighbor !== null &&
      sector.lift.low > lowestNeighbor
    ) {
      add(
        "lift-low",
        `lowers to the lowest room beside it (${lowestNeighbor}), not ${sector.lift.low}. Lower Low or raise the rooms beside it.`,
      );
    }

    const links = (adjacent.get(sector) ?? []).filter(
      ({ wall }) => !getBlocksPlayer(map, map.lines?.[wall]),
    );
    const neighborSectors = [...new Set(links.map(({ other }) => other))];
    if (neighborSectors.length === 0) continue;

    const perpetual =
      sectorTriggers.length > 0 &&
      sectorTriggers.every((item) => item.perpetual);
    const { low, high } = liftRange(sector, allNeighbors, sectorTriggers);
    if (high <= low) {
      if (sector.lift) {
        add(
          "lift-flat",
          "its High height must be above its Low height for the lift to move.",
        );
      }
      continue;
    }

    if (sectorTriggers.length === 0 && sector.lift?.trigger !== "walk") {
      continue;
    }

    if (sector.ceiling - high < playerHeight) {
      add(
        "lift-headroom",
        `its ceiling leaves less than ${playerHeight} units of headroom when raised. Raise the ceiling or lower the lift.`,
      );
      continue;
    }

    const floorOf = (room: Sector) => (room === sector ? high : room.floor);
    const canStep = (from: Sector, to: Sector, wall: string) => {
      if (getBlocksPlayer(map, map.lines?.[wall])) return false;
      if (
        from !== sector &&
        to !== sector &&
        (moving.has(from) || moving.has(to))
      ) {
        return true;
      }
      const floorFrom = floorOf(from);
      const floorTo = floorOf(to);
      return (
        floorTo - floorFrom <= maxStep &&
        Math.min(openCeiling(from), openCeiling(to)) -
          Math.max(floorFrom, floorTo) >=
          playerHeight
      );
    };

    const upperNeighbors = neighborSectors.filter(
      (other) =>
        !other.door &&
        other.floor > low &&
        other.floor >= high - maxStep &&
        other.floor <= high + maxStep,
    );
    const passableUpper = upperNeighbors.some((other) =>
      links.some(
        (link) => link.other === other && canStep(sector, other, link.wall),
      ),
    );
    const lowUpper = upperNeighbors.find((other) => {
      const hasOpening = links.some(
        (link) => link.other === other && canStep(sector, other, link.wall),
      );
      if (hasOpening) return false;
      const standable = other.ceiling - other.floor >= playerHeight;
      return standable || !passableUpper;
    });
    if (lowUpper) {
      const limiter =
        sector.ceiling <= openCeiling(lowUpper) ? sector : lowUpper;
      add(
        "lift-headroom",
        `${limiter === sector ? "its" : `${limiter.name}'s`} ceiling leaves less than ${playerHeight} units of headroom to step off. Raise it or lower the lift.`,
      );
    }

    const topReached = new Set<Sector>([sector]);
    const queue = [sector];
    for (const current of queue) {
      for (const { wall, other } of adjacent.get(current) ?? []) {
        if (!topReached.has(other) && canStep(current, other, wall)) {
          topReached.add(other);
          queue.push(other);
        }
      }
      for (const tag of teleports.get(current) ?? []) {
        for (const dest of tagged.get(tag) ?? []) {
          if (!topReached.has(dest)) {
            topReached.add(dest);
            queue.push(dest);
          }
        }
      }
    }

    const lowerNeighbors = neighborSectors.filter(
      (other) => other.floor < high,
    );
    const steepLowers = lowerNeighbors.filter(
      (other) => other.floor < high - maxStep,
    );
    if (
      sector.lift?.trigger === "walk" &&
      steepLowers.length > 0 &&
      !getHasLowerLiftTrigger(
        map,
        sector,
        steepLowers,
        sectorTriggers,
        adjacent,
        teleports,
        tagged,
        canStep,
      )
    ) {
      add(
        "lift-walk",
        "players below can't walk onto it to call it. Use Use or a switch.",
      );
    }
    if (sectorTriggers.length === 0) continue;
    const canDropBack = lowerNeighbors.some((other) => topReached.has(other));
    const hasTopTrigger =
      perpetual || getHasTopTrigger(map, sectorTriggers, topReached, canStep);

    if (!canDropBack && !hasTopTrigger) {
      if (!lowUpper) {
        const blocked = findHeadroomBlocker(
          map,
          sector,
          lowerNeighbors,
          topReached,
          adjacent,
          floorOf,
          openCeiling,
        );
        if (blocked) {
          add(
            "lift-headroom",
            `${blocked === sector ? "its" : `${blocked.name}'s`} ceiling leaves less than ${playerHeight} units of headroom when the lift is up. Raise it or add a trigger at the top.`,
          );
        }
      }
      add(
        "lift-trap",
        "its trigger can't be reached from the top. Add a trigger at the top, or leave a way back down.",
      );
    }
  }
}

function collectLiftTriggers(
  map: GameMap,
  actions: LineActions,
  owners: Map<string, Sector[]>,
): LiftTrigger[] {
  const found: LiftTrigger[] = [];
  for (const { wall, action, line } of actions) {
    if (
      action.kind !== "lift" &&
      action.kind !== "lift-fast" &&
      action.kind !== "platform"
    ) {
      continue;
    }
    found.push({
      wall,
      trigger: action.trigger,
      repeat: action.repeat,
      perpetual: action.kind === "platform",
      targetMode: action.kind === "platform" ? "perpetual" : "lowest-floor",
      tag: action.tag,
      front: line.front,
      back: line.back,
      settings: line.settings,
    });
  }
  for (const [wall, settings] of Object.entries(map.lines ?? {})) {
    if (settings.action || !settings.raw?.special) continue;
    const owner = owners.get(wall)?.[0];
    if (!owner) continue;
    const line = describeLine(map, wall, owner.id);
    if (line.wiredSwitch) continue;
    const { special, tag } = settings.raw;
    const decoded = actionForSpecial(special, tag);
    if (
      decoded &&
      (decoded.kind === "lift" ||
        decoded.kind === "lift-fast" ||
        decoded.kind === "platform")
    ) {
      found.push({
        wall,
        trigger: decoded.trigger,
        repeat: decoded.repeat,
        perpetual: decoded.kind === "platform",
        targetMode: decoded.kind === "platform" ? "perpetual" : "lowest-floor",
        tag: decoded.tag,
        front: line.front,
        back: line.back,
        settings,
      });
      continue;
    }
    const kind = generalizedKind(special);
    if (kind?.class !== "lift") continue;
    const { trigger, repeat } = generalizedTrigger(special);
    const targetField = kind.fields.find((field) => field.id === "target");
    const targetIndex = targetField ? fieldValue(special, targetField) : 0;
    const modes = [
      "lowest-floor",
      "next-floor",
      "lowest-ceiling",
      "perpetual",
    ] as const;
    const targetMode = modes[targetIndex] ?? "lowest-floor";
    found.push({
      wall,
      trigger,
      repeat,
      perpetual: targetMode === "perpetual",
      targetMode,
      tag,
      front: line.front,
      back: line.back,
      settings,
    });
  }
  return found;
}

function liftRange(
  sector: Sector,
  neighbors: Sector[],
  triggers: LiftTrigger[],
) {
  let low = sector.floor;
  let high = sector.floor;
  for (const item of triggers) {
    if (item.targetMode === "perpetual") {
      low = Math.min(low, ...neighbors.map((other) => other.floor));
      high = Math.max(high, ...neighbors.map((other) => other.floor));
    } else if (item.targetMode === "lowest-floor") {
      low = Math.min(low, ...neighbors.map((other) => other.floor));
    } else if (item.targetMode === "next-floor") {
      const below = neighbors
        .map((other) => other.floor)
        .filter((height) => height < sector.floor);
      if (below.length > 0) low = Math.min(low, Math.max(...below));
    } else if (item.targetMode === "lowest-ceiling") {
      low = Math.min(low, ...neighbors.map((other) => other.ceiling));
    }
  }
  if (sector.lift) {
    low = Math.min(low, ...neighbors.map((other) => other.floor));
    if (sector.lift.low !== undefined) {
      low = Math.min(low, sector.lift.low);
    }
  }
  return { low, high };
}

function collectLiftRoomTriggers(
  map: GameMap,
  adjacent: Map<Sector, { wall: string; other: Sector }[]>,
) {
  const bySector = new Map<Sector, LiftTrigger[]>();
  const sectorsById = new Map(map.sectors.map((sector) => [sector.id, sector]));
  for (const sector of map.sectors) {
    const { lift } = sector;
    if (!lift || sector.door) continue;
    const found: LiftTrigger[] = [];
    if (lift.trigger === "use" || lift.trigger === "walk") {
      for (const { wall, other } of adjacent.get(sector) ?? []) {
        if (other.door) continue;
        const settings = map.lines?.[wall];
        if (settings?.shut || settings?.action || settings?.raw?.special) {
          continue;
        }
        if (lift.trigger === "use") {
          if (other.lift?.trigger === "use" && settings?.front !== sector.id) {
            continue;
          }
          const front = settings?.front === sector.id ? sector : other;
          const back = front === sector ? other : sector;
          found.push({
            wall,
            trigger: "switch",
            repeat: lift.repeat,
            perpetual: false,
            targetMode: "lowest-floor",
            tag: 0,
            front,
            back,
            settings,
          });
        } else if (
          !getBlocksPlayer(map, settings) &&
          other.floor >= sector.floor - maxStep
        ) {
          found.push({
            wall,
            trigger: "walk",
            repeat: lift.repeat,
            perpetual: false,
            targetMode: "lowest-floor",
            tag: 0,
            front: other,
            back: sector,
            settings,
          });
        }
      }
    }
    for (const item of map.switches) {
      if (item.door !== sector.id) continue;
      const front = sectorsById.get(item.sector);
      if (!front) continue;
      const wall = wallKey(item.from, item.to);
      found.push({
        wall,
        trigger: "switch",
        repeat: lift.repeat,
        perpetual: false,
        targetMode: "lowest-floor",
        tag: 0,
        front,
        back: null,
        settings: map.lines?.[wall],
      });
    }
    if (found.length > 0) bySector.set(sector, found);
  }
  return bySector;
}

function getHasLowerLiftTrigger(
  map: GameMap,
  lift: Sector,
  steepLowers: Sector[],
  triggers: LiftTrigger[],
  adjacent: Map<Sector, { wall: string; other: Sector }[]>,
  teleports: Map<Sector, number[]>,
  tagged: Map<number, Sector[]>,
  canStep: (from: Sector, to: Sector, wall: string) => boolean,
) {
  const reached = new Set<Sector>(steepLowers);
  const queue = [...steepLowers];
  for (const current of queue) {
    for (const { wall, other } of adjacent.get(current) ?? []) {
      if (
        other !== lift &&
        !reached.has(other) &&
        canStep(current, other, wall)
      ) {
        reached.add(other);
        queue.push(other);
      }
    }
    for (const tag of teleports.get(current) ?? []) {
      for (const dest of tagged.get(tag) ?? []) {
        if (dest !== lift && !reached.has(dest)) {
          reached.add(dest);
          queue.push(dest);
        }
      }
    }
  }
  return triggers.some((item) => {
    if (item.trigger === "switch" || item.trigger === "door") {
      return reached.has(item.front);
    }
    if (item.trigger === "walk") {
      if (!item.back || getBlocksPlayer(map, item.settings)) return false;
      if (item.front === item.back) return reached.has(item.front);
      return (
        reached.has(item.front) &&
        reached.has(item.back) &&
        (canStep(item.front, item.back, item.wall) ||
          canStep(item.back, item.front, item.wall))
      );
    }
    return (
      reached.has(item.front) || (item.back !== null && reached.has(item.back))
    );
  });
}

function buildAdjacency(owners: Map<string, Sector[]>) {
  const adjacent = new Map<Sector, { wall: string; other: Sector }[]>();
  for (const [wall, list] of owners) {
    const [a, b] = list;
    if (!a || !b || a === b) continue;
    adjacent.set(a, [...(adjacent.get(a) ?? []), { wall, other: b }]);
    adjacent.set(b, [...(adjacent.get(b) ?? []), { wall, other: a }]);
  }
  return adjacent;
}

function collectTeleports(map: GameMap, owners: Map<string, Sector[]>) {
  const leads = new Map<Sector, number[]>();
  for (const [wall, list] of owners) {
    const tags = teleportTags(map.lines?.[wall]);
    if (tags.length === 0) continue;
    for (const room of list) {
      leads.set(room, [...(leads.get(room) ?? []), ...tags]);
    }
  }
  return leads;
}

function movingSectors(
  map: GameMap,
  actions: LineActions,
  tagged: Map<number, Sector[]>,
) {
  const moving = new Set<Sector>();
  for (const { action } of actions) {
    if (!movesSector(action.kind) || !lineUsesTag(action) || action.tag <= 0) {
      continue;
    }
    for (const sector of tagged.get(action.tag) ?? []) moving.add(sector);
  }
  for (const line of Object.values(map.lines ?? {})) {
    if (line.action || !line.raw?.special || line.raw.tag <= 0) continue;
    for (const sector of tagged.get(line.raw.tag) ?? []) moving.add(sector);
  }
  for (const sector of map.sectors) {
    if (sector.lift) moving.add(sector);
  }
  return moving;
}

function getHasTopTrigger(
  map: GameMap,
  triggers: LiftTrigger[],
  topReached: Set<Sector>,
  canStep: (from: Sector, to: Sector, wall: string) => boolean,
) {
  const isReachableFromTop = (item: LiftTrigger) => {
    if (item.trigger === "switch" || item.trigger === "door") {
      return topReached.has(item.front);
    }
    if (item.trigger === "walk") {
      if (!item.back || getBlocksPlayer(map, item.settings)) return false;
      if (item.front === item.back) return topReached.has(item.front);
      return (
        topReached.has(item.front) &&
        topReached.has(item.back) &&
        (canStep(item.front, item.back, item.wall) ||
          canStep(item.back, item.front, item.wall))
      );
    }
    return (
      topReached.has(item.front) ||
      (item.back !== null && topReached.has(item.back))
    );
  };
  const bottomRepeatable = triggers.some(
    (item) => !isReachableFromTop(item) && item.repeat,
  );
  const bottomAny = triggers.some((item) => !isReachableFromTop(item));
  return triggers.some((item) => {
    if (!isReachableFromTop(item)) return false;
    if (item.repeat) return true;
    // A one-time walk line is spent stepping off the lift, and a one-time
    // top switch leaves the player stuck on a second trip up a repeatable lift.
    return item.trigger !== "walk" && bottomAny && !bottomRepeatable;
  });
}

function findHeadroomBlocker(
  map: GameMap,
  lift: Sector,
  lowerNeighbors: Sector[],
  topReached: Set<Sector>,
  adjacent: Map<Sector, { wall: string; other: Sector }[]>,
  floorOf: (room: Sector) => number,
  openCeiling: (room: Sector) => number,
) {
  const isBlockedByHeadroom = (from: Sector, to: Sector, wall: string) => {
    if (getBlocksPlayer(map, map.lines?.[wall])) return false;
    const floorFrom = floorOf(from);
    const floorTo = floorOf(to);
    return (
      openCeiling(to) - floorTo >= playerHeight &&
      floorTo - floorFrom <= maxStep &&
      Math.min(openCeiling(from), openCeiling(to)) -
        Math.max(floorFrom, floorTo) <
        playerHeight
    );
  };
  for (const { wall, other } of adjacent.get(lift) ?? []) {
    if (
      lowerNeighbors.includes(other) &&
      !topReached.has(other) &&
      isBlockedByHeadroom(lift, other, wall)
    ) {
      return openCeiling(lift) <= openCeiling(other) ? lift : other;
    }
  }
  for (const room of topReached) {
    for (const { wall, other } of adjacent.get(room) ?? []) {
      if (!topReached.has(other) && isBlockedByHeadroom(room, other, wall)) {
        return openCeiling(room) <= openCeiling(other) ? room : other;
      }
    }
  }
  return null;
}

// The engine moves the ceiling of whatever is behind a pressed door line, and
// a WAD made elsewhere may mean it to: a door that starts open is one.
function doorlessMessage({ front, back }: ReturnType<typeof describeLine>) {
  const room = back === front ? "this room" : (back?.name ?? "the room behind");
  return `pressing it moves the ceiling of ${room} like a door. If that isn't meant, ${
    back === front ? "" : `make ${room} a door or `
  }choose another trigger.`;
}

// A map set to one engine's compatibility can't use what a later one added,
// and a Boom special on a wall nothing can cross or press from behind does
// nothing. Lines are named by their rooms only once every room is whole, since
// naming reads the walls.
function validateLevels(
  map: GameMap,
  issues: MapIssue[],
  warnings: MapIssue[],
  whole: boolean,
) {
  const level = map.complevel ?? "vanilla";
  const needs = (
    id: string,
    name: string,
    target: string,
    needed: Complevel,
  ) => {
    if (atLeast(level, needed)) return;
    issues.push({
      id,
      message: `${name}: needs ${complevelLabels[needed]} compatibility, but the map is set to ${complevelLabels[level]}.`,
      target,
    });
  };
  const owners = whole ? wallOwners(map) : null;
  for (const [wall, line] of Object.entries(map.lines ?? {})) {
    const special = line.raw?.special ?? 0;
    const flags =
      (line.passUse ? linePassUse : 0) |
      (line.blocksPlayers ? lineBlocksPlayers : 0) |
      (line.blocksWalkers ? lineBlocksWalkers : 0);
    const owner = owners?.get(wall)?.[0];
    const info = owner ? describeLine(map, wall, owner.id) : null;
    const name = info ? lineName(info) : `Line ${wall}`;
    needs(`line-level:${wall}`, name, wall, lineLevel(special, flags));
    const kind = generalizedKind(special);
    if (!info || !kind) continue;
    const { trigger } = generalizedTrigger(special);
    if (!info.twoSided && (trigger === "door" || trigger === "walk")) {
      issues.push({
        id: `line-${trigger}:${wall}`,
        message: `${name}: ${
          trigger === "door"
            ? "a press-to-open door needs a sector behind the line."
            : "nothing can walk over a solid wall."
        }`,
        target: wall,
      });
    } else if (
      trigger === "door" &&
      getIsDoorClass(kind) &&
      !info.doorBehind &&
      !line.action &&
      !map.graph
    ) {
      warnings.push({
        id: `line-doorless:${wall}`,
        message: `${name}: ${doorlessMessage(info)}`,
        target: wall,
      });
    } else if (trigger !== "door" && !line.raw?.tag && !line.action) {
      // Boom works a switch, a walk-over or a shot only on tagged sectors.
      warnings.push({
        id: `line-target:${wall}`,
        message: `${name}: it does nothing until it has a sector to act on.`,
        target: wall,
      });
    }
  }
  for (const sector of map.sectors) {
    if (sector.rawEffect === undefined) continue;
    needs(
      `sector-level:${sector.id}`,
      sector.name,
      sector.id,
      sectorLevel(sector.rawEffect),
    );
  }
  for (const thing of map.things) {
    needs(
      `thing-level:${thing.id}`,
      thing.id,
      thing.id,
      thingFlagsLevel(thing),
    );
  }
}

// The engine stops on a texture or thing the game's IWAD doesn't have.
function validateGame(
  map: GameMap,
  issues: MapIssue[],
  { game, names }: CheckContext,
) {
  if (names) {
    const walls = new Set(names.textures);
    const flats = new Set(names.flats);
    const where = game ? game.label : "the game";
    const missing = (
      id: string,
      name: string,
      texture: string,
      target: string,
    ) =>
      issues.push({
        id,
        message: `${name}: ${where} has no texture called ${texture}.`,
        target,
      });
    if (map.graph) {
      graphTextures(map.graph, walls, flats, missing);
    }
    for (const sector of map.graph ? [] : map.sectors) {
      const flat = [sector.floorTexture, sector.ceilingTexture].find(
        (texture) => !flats.has(texture),
      );
      const wall = [
        sector.wallTexture,
        ...Object.values(sector.wallOverrides ?? {}),
        ...(sector.door ? [sector.door.texture] : []),
      ].find((texture) => !walls.has(texture));
      const texture = flat ?? wall;
      if (texture) {
        missing(
          `texture-missing:${sector.id}`,
          sector.name,
          texture,
          sector.id,
        );
      }
    }
    for (const [wall, line] of Object.entries(
      map.graph ? {} : (map.lines ?? {}),
    )) {
      const texture = Object.values(line.sides ?? {})
        .flatMap((side) => [side.upper, side.lower, side.middle])
        .find((name) => name !== undefined && !walls.has(name));
      if (texture) missing(`texture-missing:${wall}`, "A line", texture, wall);
    }
    for (const item of map.switches) {
      if (!walls.has(item.texture)) {
        missing(
          `texture-missing:${item.id}`,
          `Switch ${item.id}`,
          item.texture,
          item.id,
        );
      }
    }
  }
  if (game && !game.doom2) {
    for (const thing of map.things) {
      if (!thingCatalog[thing.kind].doom2) continue;
      issues.push({
        id: `thing-game:${thing.id}`,
        message: `${thingCatalog[thing.kind].label} isn't in ${game.label}.`,
        target: thing.id,
      });
    }
  }
}

// A map that keeps its graph builds from the graph, where "-" is no texture.
function graphTextures(
  graph: MapGraph,
  walls: Set<string>,
  flats: Set<string>,
  missing: (id: string, name: string, texture: string, target: string) => void,
) {
  for (const [id, line] of Object.entries(graph.lines)) {
    const texture = [line.front, line.back]
      .flatMap((side) => {
        const found = side ? graph.sides[side] : undefined;
        return found ? [found.upper, found.lower, found.middle] : [];
      })
      .find((name) => name !== "-" && !walls.has(name));
    if (texture) {
      missing(
        `texture-missing:${id}`,
        "A line",
        texture,
        wallKey(line.from, line.to),
      );
    }
  }
  for (const [id, sector] of Object.entries(graph.sectors)) {
    const texture = [sector.floorTexture, sector.ceilingTexture].find(
      (name) => !flats.has(name),
    );
    if (texture) {
      missing(`texture-missing:${id}`, sector.name ?? "A sector", texture, id);
    }
  }
}
