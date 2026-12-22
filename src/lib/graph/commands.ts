import type { Point } from "@/lib/map/types";

import {
  add,
  draftOf,
  drop,
  finishDraft,
  type GraphDraft,
  inMapOrder,
  known,
  linesAt,
  linesNear,
  partAround,
  recordOf,
  verticesNear,
  write,
} from "./graph-draft";
import { areaOf, changedKeys, graphIndex } from "./graph-index";
import {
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
  return draftVertexNear(draftOf(graph), point, within);
}

export function lineNear(graph: MapGraph, point: Point, within = reach) {
  return draftLineNear(draftOf(graph), point, within);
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
  const draft = draftOf(graph);
  for (const [id, point] of Object.entries(moves)) {
    if (recordOf(draft, "vertices", id)) {
      write(draft, "vertices", id, wholePoint(point));
    }
  }
  const moved = new Set(Object.keys(moves));
  for (const id of moved) {
    const point = recordOf(draft, "vertices", id);
    if (!point) continue;
    const target = verticesNear(draft, areaOf(point, point)).find(
      ([other]) => other !== id && !moved.has(other),
    );
    if (target) stitch(draft, id, target[0]);
  }
  return finishDraft(draft);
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
  dropped: string,
  keep: string,
): MapGraph {
  if (dropped === keep || !graph.vertices[keep]) return graph;
  const draft = draftOf(graph);
  stitch(draft, dropped, keep);
  return finishDraft(draft);
}

export function splitLine(
  graph: MapGraph,
  lineId: string,
  point: Point,
): { graph: MapGraph; vertex: string } {
  const draft = draftOf(graph);
  const vertex = split(draft, lineId, point);
  return { graph: finishDraft(draft), vertex };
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
  const draft = draftOf(graph);
  const { regions } = draft.index;
  const chain: string[] = [];
  const visit = (vertex: string) => {
    if (chain.at(-1) !== vertex) chain.push(vertex);
  };
  for (let index = 0; index < points.length; index += 1) {
    const placed = placeVertex(draft, points[index]);
    visit(placed);
    const after = points[index + 1];
    if (!after) continue;
    const start = known(draft, "vertices", placed);
    const area = areaOf(start, after, 1);
    const stops: { t: number; point: Point; line?: string; vertex?: string }[] =
      [];
    for (const { id, a, b } of linesNear(draft, area)) {
      const hit = crossing(start, after, a, b);
      if (hit) stops.push({ ...hit, line: id });
    }
    for (const [id, vertex] of verticesNear(draft, area)) {
      if (id === placed) continue;
      const { distance, t } = distanceToSegment(vertex, start, after);
      if (distance <= reach && t > 0 && t < 1) {
        stops.push({ t, point: vertex, vertex: id });
      }
    }
    stops.sort((a, b) => a.t - b.t);
    for (const stop of stops) {
      if (stop.vertex) {
        visit(stop.vertex);
        continue;
      }
      const lineId = stop.line ?? "";
      const crossed = recordOf(draft, "lines", lineId);
      if (!crossed) continue;
      const point = wholePoint(stop.point);
      const near = draftVertexNear(draft, point);
      if (near && (near === crossed.from || near === crossed.to)) {
        visit(near);
        continue;
      }
      const vertex = split(
        draft,
        lineId,
        near ? known(draft, "vertices", near) : point,
      );
      if (near) stitch(draft, vertex, near);
      visit(near ?? vertex);
    }
  }

  const all = [...regions.values()].flat();
  const added: string[] = [];
  const touched = new Set<string>();
  for (let index = 1; index < chain.length; index += 1) {
    const from = chain[index - 1];
    const to = chain[index];
    if (from === to || connects(draft, from, to)) continue;
    const a = recordOf(draft, "vertices", from);
    const b = recordOf(draft, "vertices", to);
    if (!a || !b) continue;
    const sector = regionAt(all, {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    })?.sector;
    if (!sector) continue;
    const side = {
      sector,
      upper: "-",
      lower: "-",
      middle: "-",
      offsetX: 0,
      offsetY: 0,
    };
    added.push(
      add(draft, "lines", {
        from,
        to,
        front: add(draft, "sides", side),
        back: add(draft, "sides", { ...side }),
        flags: lineTwoSided,
        special: 0,
        tag: 0,
      }),
    );
    touched.add(sector);
  }
  if (added.length === 0) {
    return { graph, effect: "none", added, sectors: [] };
  }
  const sectors = separateRegions(
    draft,
    new Map([...touched].map((id) => [id, regions.get(id) ?? []])),
  );
  return {
    graph: finishDraft(draft),
    effect: sectors.length > 0 ? "cut" : "line",
    added,
    sectors,
  };
}

// Gives the other sectors' sides to the first, keeping every line between
// them, so separate floors move and light as one sector.
export function joinSectors(graph: MapGraph, ids: string[]): MapGraph | null {
  const [keep, ...rest] = [...new Set(ids)];
  if (!keep || rest.length === 0 || !graph.sectors[keep]) return null;
  if (rest.some((id) => !graph.sectors[id])) return null;
  const draft = draftOf(graph);
  joinInto(draft, keep, new Set(rest));
  return finishDraft(draft);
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
  const [keep, ...rest] = members;
  if ([...members].some((id) => !graph.sectors[id])) return null;
  const draft = draftOf(graph);
  joinInto(draft, keep, new Set(rest));
  for (const id of between) removeLine(draft, id);
  const ends = between.flatMap((id) => [
    graph.lines[id].from,
    graph.lines[id].to,
  ]);
  for (const id of new Set(ends)) {
    if (linesAt(draft, id).length === 0) drop(draft, "vertices", id);
  }
  return finishDraft(draft);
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
  const draft = draftOf(after);
  const touched = new Set(moved.flatMap((id) => linesAt(draft, id)));
  for (const id of changedKeys(before.lines, after.lines)) {
    const was = before.lines[id];
    const now = after.lines[id];
    if (now && (was?.from !== now.from || was.to !== now.to)) touched.add(id);
  }
  for (const id of touched) {
    const line = after.lines[id];
    const a = after.vertices[line.from];
    const b = after.vertices[line.to];
    for (const near of linesNear(draft, areaOf(a, b, 1))) {
      if (near.id === id) continue;
      const other = near.line;
      const isApart = [other.from, other.to].every(
        (end) => end !== line.from && end !== line.to,
      );
      if (
        (isApart && crossing(a, b, near.a, near.b)) ||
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
            liesInside(after.vertices[end], near.a, near.b),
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

function draftVertexNear(draft: GraphDraft, point: Point, within = reach) {
  let best: string | null = null;
  let bestDistance = within;
  for (const [id, vertex] of verticesNear(
    draft,
    areaOf(point, point, within),
  )) {
    const distance = Math.hypot(vertex.x - point.x, vertex.y - point.y);
    if (distance <= bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
}

function draftLineNear(draft: GraphDraft, point: Point, within = reach) {
  let best: string | null = null;
  let bestDistance = within;
  for (const { id, a, b } of linesNear(draft, areaOf(point, point, within))) {
    const { distance } = distanceToSegment(point, a, b);
    if (distance <= bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
}

function stitch(draft: GraphDraft, dropped: string, keep: string) {
  const lines = linesAt(draft, dropped);
  drop(draft, "vertices", dropped);
  for (const id of lines) {
    const line = known(draft, "lines", id);
    const moved = {
      ...line,
      from: line.from === dropped ? keep : line.from,
      to: line.to === dropped ? keep : line.to,
    };
    if (moved.from === moved.to) removeLine(draft, id);
    else write(draft, "lines", id, moved);
  }
  const byEnds = new Map<string, string>();
  for (const id of inMapOrder(draft, new Set(linesAt(draft, keep)))) {
    const line = known(draft, "lines", id);
    const other = line.from === keep ? line.to : line.from;
    const first = byEnds.get(other);
    if (first) fuseLines(draft, first, id);
    else byEnds.set(other, id);
  }
}

function split(draft: GraphDraft, lineId: string, point: Point) {
  const line = known(draft, "lines", lineId);
  const a = known(draft, "vertices", line.from);
  const b = known(draft, "vertices", line.to);
  const vertex = add(draft, "vertices", { x: point.x, y: point.y });
  const first = Math.round(Math.hypot(point.x - a.x, point.y - a.y));
  const second = Math.round(Math.hypot(b.x - point.x, b.y - point.y));
  const side = known(draft, "sides", line.front);
  const front = add(draft, "sides", { ...side, offsetX: side.offsetX + first });
  let back: string | null = null;
  if (line.back !== null) {
    const old = known(draft, "sides", line.back);
    back = add(draft, "sides", { ...old });
    write(draft, "sides", line.back, {
      ...old,
      offsetX: old.offsetX + second,
    });
  }
  write(draft, "lines", lineId, { ...line, to: vertex });
  add(draft, "lines", { ...line, from: vertex, front, back });
  return vertex;
}

function joinInto(draft: GraphDraft, keep: string, others: Set<string>) {
  for (const [id, side] of Object.entries(draft.index.graph.sides)) {
    if (others.has(side.sector)) {
      write(draft, "sides", id, { ...side, sector: keep });
    }
  }
  for (const id of others) drop(draft, "sectors", id);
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

function removeLine(draft: GraphDraft, id: string) {
  const line = known(draft, "lines", id);
  drop(draft, "lines", id);
  drop(draft, "sides", line.front);
  if (line.back !== null) drop(draft, "sides", line.back);
}

const lineBlocks = 0x0001;

function fuseLines(draft: GraphDraft, keepId: string, dropId: string) {
  const keep = known(draft, "lines", keepId);
  const other = known(draft, "lines", dropId);
  if (keep.back === null && other.back === null && keep.from === other.to) {
    for (const side of [keep.front, other.front]) {
      write(draft, "sides", side, opened(known(draft, "sides", side)));
    }
    write(draft, "lines", keepId, {
      ...keep,
      back: other.front,
      flags: (keep.flags | lineTwoSided) & ~lineBlocks,
    });
    drop(draft, "lines", dropId);
    return;
  }
  if (keep.back === null && other.back !== null) {
    removeLine(draft, keepId);
    return;
  }
  removeLine(draft, dropId);
}

function opened(side: GraphSide): GraphSide {
  return { ...side, upper: side.middle, lower: side.middle, middle: "-" };
}

function placeVertex(draft: GraphDraft, at: Point) {
  const point = wholePoint(at);
  const near = draftVertexNear(draft, point);
  if (near) return near;
  const line = draftLineNear(draft, point);
  return line ? split(draft, line, point) : add(draft, "vertices", point);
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

function connects(draft: GraphDraft, a: string, b: string) {
  return linesAt(draft, a).some((id) => {
    const line = known(draft, "lines", id);
    return line.from === b || line.to === b;
  });
}

// Gives each newly closed-off part of a sector a sector of its own. The
// largest part of each old region keeps the old sector.
function separateRegions(draft: GraphDraft, before: Map<string, Region[]>) {
  const sectors = new Set(before.keys());
  const after = sectorRegions(partAround(draft, sectors), sectors);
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
    const record = known(draft, "sectors", sector);
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const [, ...rest] = group.toSorted(
        (a, b) => b.outline.area - a.outline.area,
      );
      for (const region of rest) {
        const id = add(draft, "sectors", {
          ...record,
          ...(record.name ? { name: `${record.name} cut` } : {}),
        });
        created.push(id);
        for (const loop of [region.outline, ...region.holes, ...region.loose]) {
          for (const side of loop.sides) {
            write(draft, "sides", side, {
              ...known(draft, "sides", side),
              sector: id,
            });
          }
        }
      }
    }
  }
  return created;
}

function sectorsWithFloor(graph: MapGraph) {
  let count = 0;
  for (const regions of graphIndex(graph).regions.values()) {
    if (regions.length > 0) count += 1;
  }
  return count;
}

// The furthest a span from low to high can move and stay inside the word.
function boundedShift(value: number, low: number, high: number) {
  return Math.min(highest - high, Math.max(lowest - low, value));
}
