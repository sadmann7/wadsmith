import type { Point } from "@/lib/map/types";

import { type Box, boxOf } from "@/lib/map/geometry";

import type { MapGraph } from "./types";

interface HalfEdge {
  side: string;
  line: string;
  from: string;
  to: string;
}

export interface Loop {
  points: Point[];
  vertices: string[];
  sides: string[];
  area: number;
  closed: boolean;
}

// One closed piece of a sector's floor: an outline, the holes cut in it, and
// any lines inside it that have the sector on both sides.
export interface Region {
  sector: string;
  outline: Loop;
  holes: Loop[];
  loose: Loop[];
}

// Reads the lines given, or every line, for the sides of some sectors or all.
export function sectorEdges(
  graph: Pick<MapGraph, "lines" | "sides">,
  only?: Set<string>,
  lines: Iterable<string> = Object.keys(graph.lines),
) {
  const edges = new Map<string, HalfEdge[]>();
  const add = (sector: string, edge: HalfEdge) => {
    if (only && !only.has(sector)) return;
    const list = edges.get(sector);
    if (list) list.push(edge);
    else edges.set(sector, [edge]);
  };
  for (const id of lines) {
    const line = graph.lines[id];
    const front = graph.sides[line.front];
    if (front) {
      add(front.sector, {
        side: line.front,
        line: id,
        from: line.from,
        to: line.to,
      });
    }
    const back = line.back === null ? undefined : graph.sides[line.back];
    if (line.back !== null && back) {
      add(back.sector, {
        side: line.back,
        line: id,
        from: line.to,
        to: line.from,
      });
    }
  }
  return edges;
}

export function signedArea(points: Point[]) {
  let total = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    total += a.x * b.y - b.x * a.y;
  }
  return total / 2;
}

export function getIsInside(points: Point[], point: Point) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i];
    const b = points[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

// A point just off the middle of the loop's longest edge, on the sector's
// side of it.
export function insidePoint(loop: Loop): Point {
  let best = 0;
  let longest = -1;
  loop.points.forEach((point, index) => {
    const next = loop.points[(index + 1) % loop.points.length];
    const length = Math.hypot(next.x - point.x, next.y - point.y);
    if (length > longest) {
      longest = length;
      best = index;
    }
  });
  const a = loop.points[best];
  const b = loop.points[(best + 1) % loop.points.length];
  const length = Math.max(longest, 1e-9);
  const nudge = Math.min(0.25, length / 4);
  return {
    x: (a.x + b.x) / 2 - ((b.y - a.y) / length) * nudge,
    y: (a.y + b.y) / 2 + ((b.x - a.x) / length) * nudge,
  };
}

export function regionContains(region: Region, point: Point) {
  const box = loopBox(region.outline);
  return (
    point.x >= box.left &&
    point.x <= box.right &&
    point.y >= box.top &&
    point.y <= box.bottom &&
    getIsInside(region.outline.points, point) &&
    !region.holes.some((hole) => getIsInside(hole.points, point))
  );
}

export function sectorRegions(
  graph: Pick<MapGraph, "vertices" | "lines" | "sides">,
  only?: Set<string>,
  lines?: Iterable<string>,
) {
  const regions = new Map<string, Region[]>();
  for (const [sector, edges] of sectorEdges(graph, only, lines)) {
    regions.set(sector, regionsFromLoops(sector, traceLoops(graph, edges)));
  }
  return regions;
}

export function allRegions(graph: MapGraph) {
  return [...sectorRegions(graph).values()].flat();
}

// The innermost region under the point, so a sector drawn inside another's
// hole wins over it.
export function regionAt(regions: Region[], point: Point) {
  let found: Region | null = null;
  for (const region of regions) {
    if (!regionContains(region, point)) continue;
    if (!found || region.outline.area < found.outline.area) found = region;
  }
  return found;
}

export function sectorAt(graph: MapGraph, point: Point, regions?: Region[]) {
  return regionAt(regions ?? allRegions(graph), point)?.sector ?? null;
}

const boxes = new WeakMap<Loop, Box>();

function loopBox(loop: Loop) {
  let box = boxes.get(loop);
  if (!box) {
    box = boxOf(loop.points);
    boxes.set(loop, box);
  }
  return box;
}

function regionsFromLoops(sector: string, loops: Loop[]): Region[] {
  const tiny = 1e-9;
  const outlines = loops
    .filter((loop) => loop.area > tiny)
    .toSorted((a, b) => a.area - b.area);
  const regions = outlines.map((outline) => ({
    sector,
    outline,
    holes: [] as Loop[],
    loose: [] as Loop[],
  }));
  for (const loop of loops) {
    if (loop.area > tiny) continue;
    const point = loop.area < -tiny ? insidePoint(loop) : midpoint(loop.points);
    const region = regions.find((item) =>
      getIsInside(item.outline.points, point),
    );
    if (!region) continue;
    if (loop.area < -tiny) region.holes.push(loop);
    else region.loose.push(loop);
  }
  return regions;
}

function midpoint(points: Point[]): Point {
  const [a, b = a] = points;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// Walks each face keeping the sector on its left, taking the sharpest left
// turn at every corner, so a sector's outlines wind one way and its holes
// the other.
function traceLoops(
  graph: Pick<MapGraph, "vertices">,
  edges: HalfEdge[],
): Loop[] {
  const outgoing = new Map<string, HalfEdge[]>();
  for (const edge of edges) {
    const list = outgoing.get(edge.from);
    if (list) list.push(edge);
    else outgoing.set(edge.from, [edge]);
  }
  const angle = (from: string, to: string) => {
    const a = graph.vertices[from];
    const b = graph.vertices[to];
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  const visited = new Set<HalfEdge>();
  const loops: Loop[] = [];
  for (const start of edges) {
    if (visited.has(start)) continue;
    const loop: HalfEdge[] = [];
    let edge = start;
    while (!visited.has(edge)) {
      visited.add(edge);
      loop.push(edge);
      const back = angle(edge.to, edge.from);
      let best: HalfEdge | null = null;
      let bestTurn = Infinity;
      for (const next of outgoing.get(edge.to) ?? []) {
        let turn = (back - angle(next.from, next.to)) % (Math.PI * 2);
        if (turn <= 1e-12) turn += Math.PI * 2;
        if (turn < bestTurn) {
          bestTurn = turn;
          best = next;
        }
      }
      if (!best) break;
      edge = best;
    }
    const points = loop.map((item) => graph.vertices[item.from]);
    loops.push({
      points,
      vertices: loop.map((item) => item.from),
      sides: loop.map((item) => item.side),
      area: signedArea(points),
      closed: edge === loop[0],
    });
  }
  return loops;
}
