import type { Point } from "@/lib/map/types";

import { nextId } from "@/lib/map/edit";

import {
  allRegions,
  getIsInside,
  insidePoint,
  type Region,
  regionAt,
  sectorRegions,
} from "./regions";
import {
  type GraphLine,
  type GraphSector,
  type GraphSide,
  lineTwoSided,
  type MapGraph,
} from "./types";

const reach = 0.5;

export function vertexNear(graph: MapGraph, point: Point, within = reach) {
  let best: string | null = null;
  let bestDistance = within;
  for (const [id, vertex] of Object.entries(graph.vertices)) {
    const distance = Math.hypot(vertex.x - point.x, vertex.y - point.y);
    if (distance <= bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
}

export function lineNear(graph: MapGraph, point: Point, within = reach) {
  let best: string | null = null;
  let bestDistance = within;
  for (const [id, line] of Object.entries(graph.lines)) {
    const { distance } = distanceToSegment(
      point,
      graph.vertices[line.from],
      graph.vertices[line.to],
    );
    if (distance <= bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
}

export function linesOfSector(graph: MapGraph, sector: string) {
  return Object.entries(graph.lines).filter(
    ([, line]) =>
      graph.sides[line.front]?.sector === sector ||
      (line.back !== null && graph.sides[line.back]?.sector === sector),
  );
}

export function moveVertices(
  graph: MapGraph,
  moves: Record<string, Point>,
): MapGraph {
  let next = clone(graph);
  for (const [id, point] of Object.entries(moves)) {
    if (next.vertices[id]) next.vertices[id] = wholePoint(point);
  }
  const moved = new Set(Object.keys(moves));
  for (const id of moved) {
    if (!next.vertices[id]) continue;
    const point = next.vertices[id];
    const target = Object.entries(next.vertices).find(
      ([other, vertex]) =>
        other !== id &&
        !moved.has(other) &&
        vertex.x === point.x &&
        vertex.y === point.y,
    );
    if (target) next = stitchVertices(next, id, target[0]);
  }
  return next;
}

export function moveSector(
  graph: MapGraph,
  sector: string,
  offset: Point,
): MapGraph {
  const ids = new Set(
    linesOfSector(graph, sector).flatMap(([, line]) => [line.from, line.to]),
  );
  const points = [...ids].map((id) => graph.vertices[id]);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const step = {
    x: boundedShift(offset.x, Math.min(...xs), Math.max(...xs)),
    y: boundedShift(offset.y, Math.min(...ys), Math.max(...ys)),
  };
  return moveVertices(
    graph,
    Object.fromEntries(
      [...ids].map((id) => {
        const vertex = graph.vertices[id];
        return [id, { x: vertex.x + step.x, y: vertex.y + step.y }];
      }),
    ),
  );
}

// Folds one vertex into another. Lines that end up on top of each other
// become one line with a side for each sector they faced.
export function stitchVertices(
  graph: MapGraph,
  drop: string,
  keep: string,
): MapGraph {
  if (drop === keep || !graph.vertices[keep]) return graph;
  const next = clone(graph);
  delete next.vertices[drop];
  for (const [id, line] of Object.entries(next.lines)) {
    if (line.from !== drop && line.to !== drop) continue;
    const moved = {
      ...line,
      from: line.from === drop ? keep : line.from,
      to: line.to === drop ? keep : line.to,
    };
    if (moved.from === moved.to) removeLine(next, id);
    else next.lines[id] = moved;
  }
  const byEnds = new Map<string, string>();
  for (const [id, line] of Object.entries(next.lines)) {
    if (line.from !== keep && line.to !== keep) continue;
    const key = [line.from, line.to].toSorted().join(" ");
    const first = byEnds.get(key);
    if (!first) {
      byEnds.set(key, id);
      continue;
    }
    fuseLines(next, first, id);
  }
  return next;
}

export function splitLine(
  graph: MapGraph,
  lineId: string,
  point: Point,
): { graph: MapGraph; vertex: string } {
  const next = clone(graph);
  const line = next.lines[lineId];
  const vertex = nextId("v", Object.keys(next.vertices));
  next.vertices[vertex] = { x: point.x, y: point.y };
  const a = next.vertices[line.from];
  const b = next.vertices[line.to];
  const first = Math.round(Math.hypot(point.x - a.x, point.y - a.y));
  const second = Math.round(Math.hypot(b.x - point.x, b.y - point.y));
  const copySide = (id: string, shift: number) => {
    const side = next.sides[id];
    const copy = nextId("d", Object.keys(next.sides));
    next.sides[copy] = { ...side, offsetX: side.offsetX + shift };
    return copy;
  };
  const front = copySide(line.front, first);
  let back: string | null = null;
  if (line.back !== null) {
    back = copySide(line.back, 0);
    const old = next.sides[line.back];
    next.sides[line.back] = { ...old, offsetX: old.offsetX + second };
  }
  next.lines[lineId] = { ...line, to: vertex };
  next.lines[nextId("l", Object.keys(next.lines))] = {
    ...line,
    from: vertex,
    front,
    back,
  };
  return { graph: next, vertex };
}

export type StrokeEffect = "cut" | "line" | "none";

export interface StrokeResult {
  graph: MapGraph;
  effect: StrokeEffect;
  added: string[];
  sectors: string[];
}

// Lines crossed by the stroke meet it at new vertices. A part of a sector it
// closes off becomes a new sector with the same properties, and a stroke
// that closes nothing stays a line with the sector on both sides.
export function drawStroke(graph: MapGraph, points: Point[]): StrokeResult {
  const regions = allRegions(graph);
  let next = graph;
  const chain: string[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const placed = placeVertex(next, points[index]);
    next = placed.graph;
    if (chain.at(-1) !== placed.vertex) chain.push(placed.vertex);
    const after = points[index + 1];
    if (!after) continue;
    const start = next.vertices[placed.vertex];
    const stops: { t: number; point: Point; line?: string; vertex?: string }[] =
      [];
    for (const [id, line] of Object.entries(next.lines)) {
      const hit = crossing(
        start,
        after,
        next.vertices[line.from],
        next.vertices[line.to],
      );
      if (hit) stops.push({ ...hit, line: id });
    }
    for (const [id, vertex] of Object.entries(next.vertices)) {
      if (id === placed.vertex) continue;
      const { distance, t } = distanceToSegment(vertex, start, after);
      if (distance <= reach && t > 0 && t < 1) {
        stops.push({ t, point: vertex, vertex: id });
      }
    }
    stops.sort((a, b) => a.t - b.t);
    for (const stop of stops) {
      if (stop.vertex) {
        if (chain.at(-1) !== stop.vertex) chain.push(stop.vertex);
        continue;
      }
      const crossed = next.lines[stop.line ?? ""];
      const point = wholePoint(stop.point);
      const near = vertexNear(next, point);
      if (near && (near === crossed.from || near === crossed.to)) {
        if (chain.at(-1) !== near) chain.push(near);
        continue;
      }
      const split = splitLine(
        next,
        stop.line ?? "",
        near ? next.vertices[near] : point,
      );
      next = near
        ? stitchVertices(split.graph, split.vertex, near)
        : split.graph;
      const vertex = near ?? split.vertex;
      if (chain.at(-1) !== vertex) chain.push(vertex);
    }
  }

  const added: string[] = [];
  const touched = new Set<string>();
  for (let index = 1; index < chain.length; index += 1) {
    const from = chain[index - 1];
    const to = chain[index];
    if (from === to || connects(next, from, to)) continue;
    const a = next.vertices[from];
    const b = next.vertices[to];
    const sector = regionAt(regions, {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    })?.sector;
    if (!sector) continue;
    next = clone(next);
    const sideOf = (): string => {
      const id = nextId("d", Object.keys(next.sides));
      next.sides[id] = {
        sector,
        upper: "-",
        lower: "-",
        middle: "-",
        offsetX: 0,
        offsetY: 0,
      };
      return id;
    };
    const front = sideOf();
    const back = sideOf();
    const id = nextId("l", Object.keys(next.lines));
    next.lines[id] = {
      from,
      to,
      front,
      back,
      flags: lineTwoSided,
      special: 0,
      tag: 0,
    };
    added.push(id);
    touched.add(sector);
  }
  if (added.length === 0) {
    return { graph, effect: "none", added, sectors: [] };
  }
  const before = new Map<string, Region[]>();
  for (const region of regions) {
    if (!touched.has(region.sector)) continue;
    before.set(region.sector, [...(before.get(region.sector) ?? []), region]);
  }
  const split = separateRegions(next, before);
  return {
    graph: split.graph,
    effect: split.sectors.length > 0 ? "cut" : "line",
    added,
    sectors: split.sectors,
  };
}

// Gives the other sectors' sides to the first, keeping every line between
// them, so separate floors move and light as one sector.
export function joinSectors(graph: MapGraph, ids: string[]): MapGraph | null {
  const [keep, ...rest] = [...new Set(ids)];
  if (!keep || rest.length === 0 || !graph.sectors[keep]) return null;
  if (rest.some((id) => !graph.sectors[id])) return null;
  const others = new Set(rest);
  const next = clone(graph);
  for (const [id, side] of Object.entries(next.sides)) {
    if (others.has(side.sector)) next.sides[id] = { ...side, sector: keep };
  }
  for (const id of others) delete next.sectors[id];
  return next;
}

// Joins the sectors and takes out the lines between them.
export function mergeSectors(graph: MapGraph, ids: string[]): MapGraph | null {
  const members = new Set(ids);
  const between = Object.entries(graph.lines)
    .filter(([, line]) => {
      if (line.back === null) return false;
      const front = graph.sides[line.front]?.sector;
      const back = graph.sides[line.back]?.sector;
      return front !== back && members.has(front) && members.has(back);
    })
    .map(([id]) => id);
  if (between.length === 0) return null;
  const joined = joinSectors(graph, ids);
  if (!joined) return null;
  const next = clone(joined);
  for (const id of between) removeLine(next, id);
  const used = new Set(
    Object.values(next.lines).flatMap((line) => [line.from, line.to]),
  );
  for (const id of Object.keys(next.vertices)) {
    if (!used.has(id)) delete next.vertices[id];
  }
  return next;
}

export function updateSector(
  graph: MapGraph,
  id: string,
  patch: Partial<GraphSector>,
): MapGraph {
  if (!graph.sectors[id]) return graph;
  return {
    ...graph,
    sectors: { ...graph.sectors, [id]: { ...graph.sectors[id], ...patch } },
  };
}

export function updateLine(
  graph: MapGraph,
  id: string,
  patch: Partial<Pick<GraphLine, "flags" | "special" | "tag">>,
): MapGraph {
  if (!graph.lines[id]) return graph;
  return {
    ...graph,
    lines: { ...graph.lines, [id]: { ...graph.lines[id], ...patch } },
  };
}

// Why a move would leave geometry the game can't build, or null. Only the
// lines at the moved vertices are tested against the rest.
export function moveProblem(
  before: MapGraph,
  after: MapGraph,
  moved: string[],
): string | null {
  const ids = new Set(moved);
  const touched = Object.entries(after.lines).filter(
    ([id, line]) =>
      ids.has(line.from) ||
      ids.has(line.to) ||
      before.lines[id]?.from !== line.from ||
      before.lines[id]?.to !== line.to,
  );
  for (const [id, line] of touched) {
    const a = after.vertices[line.from];
    const b = after.vertices[line.to];
    for (const [otherId, other] of Object.entries(after.lines)) {
      if (otherId === id) continue;
      const c = after.vertices[other.from];
      const d = after.vertices[other.to];
      const isApart = [other.from, other.to].every(
        (end) => end !== line.from && end !== line.to,
      );
      if (
        (isApart && crossing(a, b, c, d)) ||
        [other.from, other.to].some(
          (end) =>
            end !== line.from &&
            end !== line.to &&
            liesInside(after.vertices[end], a, b),
        ) ||
        [line.from, line.to].some(
          (end) =>
            end !== other.from &&
            end !== other.to &&
            liesInside(after.vertices[end], c, d),
        )
      ) {
        return "That move makes lines cross.";
      }
    }
  }
  if (sectorsWithFloor(after) < sectorsWithFloor(before)) {
    return "That move leaves a sector with no floor.";
  }
  return null;
}

function liesInside(point: Point, a: Point, b: Point) {
  const { distance, t } = distanceToSegment(point, a, b);
  return distance < 1e-9 && t > 0 && t < 1;
}

function distanceToSegment(point: Point, a: Point, b: Point) {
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
  return {
    distance: Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy)),
    t,
  };
}

function clone(graph: MapGraph): MapGraph {
  return {
    ...graph,
    vertices: { ...graph.vertices },
    lines: { ...graph.lines },
    sides: { ...graph.sides },
    sectors: { ...graph.sectors },
    things: { ...graph.things },
  };
}

// WAD vertices are whole numbers in a signed word.
function wholePoint(point: Point): Point {
  return { x: wholeCoordinate(point.x), y: wholeCoordinate(point.y) };
}

const lowest = -32767;
const highest = 32767;

function wholeCoordinate(value: number) {
  return Math.min(highest, Math.max(lowest, Math.round(value) || 0));
}

function removeLine(graph: MapGraph, id: string) {
  const line = graph.lines[id];
  delete graph.lines[id];
  delete graph.sides[line.front];
  if (line.back !== null) delete graph.sides[line.back];
}

const lineBlocks = 0x0001;

function fuseLines(graph: MapGraph, keepId: string, dropId: string) {
  const keep = graph.lines[keepId];
  const drop = graph.lines[dropId];
  if (keep.back === null && drop.back === null && keep.from === drop.to) {
    graph.sides[keep.front] = opened(graph.sides[keep.front]);
    graph.sides[drop.front] = opened(graph.sides[drop.front]);
    graph.lines[keepId] = {
      ...keep,
      back: drop.front,
      flags: (keep.flags | lineTwoSided) & ~lineBlocks,
    };
    delete graph.lines[dropId];
    return;
  }
  if (keep.back === null && drop.back !== null) {
    removeLine(graph, keepId);
    return;
  }
  removeLine(graph, dropId);
}

function opened(side: GraphSide): GraphSide {
  return { ...side, upper: side.middle, lower: side.middle, middle: "-" };
}

function placeVertex(graph: MapGraph, at: Point) {
  const point = wholePoint(at);
  const near = vertexNear(graph, point);
  if (near) return { graph, vertex: near };
  const line = lineNear(graph, point);
  if (line) return splitLine(graph, line, point);
  const vertex = nextId("v", Object.keys(graph.vertices));
  return {
    graph: { ...graph, vertices: { ...graph.vertices, [vertex]: point } },
    vertex,
  };
}

function crossing(a: Point, b: Point, c: Point, d: Point) {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const denominator = r.x * s.y - r.y * s.x;
  if (denominator === 0) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / denominator;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / denominator;
  const margin = 1e-9;
  if (t <= margin || t >= 1 - margin || u <= margin || u >= 1 - margin) {
    return null;
  }
  return { t, point: { x: a.x + t * r.x, y: a.y + t * r.y } };
}

function connects(graph: MapGraph, a: string, b: string) {
  return Object.values(graph.lines).some(
    (line) =>
      (line.from === a && line.to === b) || (line.from === b && line.to === a),
  );
}

// Gives each newly closed-off part of a sector a sector of its own. The
// largest part of each old region keeps the old sector.
function separateRegions(graph: MapGraph, before: Map<string, Region[]>) {
  const after = sectorRegions(graph, new Set(before.keys()));
  const next = clone(graph);
  const created: string[] = [];
  for (const [sector, regions] of after) {
    const old = before.get(sector) ?? [];
    const groups = new Map<number, Region[]>();
    for (const region of regions) {
      const point = insidePoint(region.outline);
      const at = old.findIndex((item) =>
        getIsInside(item.outline.points, point),
      );
      groups.set(at, [...(groups.get(at) ?? []), region]);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const [, ...rest] = group.toSorted(
        (a, b) => b.outline.area - a.outline.area,
      );
      for (const region of rest) {
        const id = nextId("s", Object.keys(next.sectors));
        next.sectors[id] = {
          ...next.sectors[sector],
          ...(next.sectors[sector].name
            ? { name: `${next.sectors[sector].name} cut` }
            : {}),
        };
        created.push(id);
        const sides = [
          ...region.outline.sides,
          ...region.holes.flatMap((hole) => hole.sides),
          ...region.loose.flatMap((loop) => loop.sides),
        ];
        for (const side of sides) {
          next.sides[side] = { ...next.sides[side], sector: id };
        }
      }
    }
  }
  return { graph: next, sectors: created };
}

function sectorsWithFloor(graph: MapGraph) {
  return new Set(allRegions(graph).map((region) => region.sector)).size;
}

// The furthest a span from low to high can move and stay inside the word.
function boundedShift(value: number, low: number, high: number) {
  return Math.min(highest - high, Math.max(lowest - low, value));
}
