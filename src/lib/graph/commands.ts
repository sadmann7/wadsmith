import type { Point } from "@/lib/map/types";

import { defined } from "@/lib/defined";

import { draftOpensFloor } from "./floors";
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
const lineBlocks = 0x0001;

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
  moveOn(draft, moves);
  return finishDraft(draft);
}

// Moves vertices without joining any that end up on the same spot.
export function placeVertices(
  graph: MapGraph,
  moves: Record<string, Point>,
): MapGraph {
  const draft = draftOf(graph);
  place(draft, moves);
  return finishDraft(draft);
}

// Moves vertices and joins what they land on: a vertex dropped on a line
// splits it, and so does a line dragged onto a vertex. Null when it would put
// two different actions on one line.
export function dropVertices(
  graph: MapGraph,
  moves: Record<string, Point>,
  onto: "walls" | "corners" = "walls",
): MapGraph | null {
  const draft = draftOf(graph);
  const dragged = Object.keys(moves).flatMap((id) => linesAt(draft, id));
  moveOn(draft, moves);
  if (onto === "walls") joinToWalls(draft, Object.keys(moves), dragged);
  return draft.isClashing ? null : finishDraft(draft);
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

// What a stroke does: cuts a sector in two, closes a room off from empty
// space, joins lines without closing anything, or draws a line on its own. One
// that would leave a room open is blocked, and changes nothing.
export type StrokeEffect =
  | "cut"
  | "room"
  | "join"
  | "line"
  | "none"
  | "blocked";

export interface StrokeResult {
  graph: MapGraph;
  effect: StrokeEffect;
  added: string[];
  // The sectors it made.
  sectors: string[];
}

export interface StrokeLooks {
  floorTexture: string;
  ceilingTexture: string;
  wallTexture: string;
}

export const newRoomTextures: StrokeLooks = {
  floorTexture: "FLOOR4_8",
  ceilingTexture: "CEIL3_5",
  wallTexture: "STARTAN3",
};

export function drawStroke(
  graph: MapGraph,
  points: Point[],
  looks?: Partial<StrokeLooks>,
): StrokeResult {
  const draft = draftOf(graph);
  const stroke = drawOn(draft, points, looks);
  return {
    ...stroke,
    graph: stroke.added.length > 0 ? finishDraft(draft) : graph,
  };
}

// What a stroke would do, for showing while it is drawn.
export function strokeEffect(graph: MapGraph, points: Point[]) {
  return drawOn(draftOf(graph), points).effect;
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

// Joins sectors that share lines and takes those lines out, or gives null when
// one of them is apart from the rest.
export function mergeSectors(graph: MapGraph, ids: string[]): MapGraph | null {
  const members = new Set(ids);
  if ([...members].some((id) => !graph.sectors[id])) return null;
  const between: string[] = [];
  const beside = new Map<string, string[]>();
  for (const [id, line] of Object.entries(graph.lines)) {
    if (line.back === null) continue;
    const front = graph.sides[line.front].sector;
    const back = graph.sides[line.back].sector;
    if (front === back || !members.has(front) || !members.has(back)) continue;
    between.push(id);
    beside.set(front, [...(beside.get(front) ?? []), back]);
    beside.set(back, [...(beside.get(back) ?? []), front]);
  }
  const [keep, ...rest] = members;
  const joined = new Set([keep]);
  for (const id of joined) {
    for (const other of beside.get(id) ?? []) joined.add(other);
  }
  if (rest.length === 0 || joined.size < members.size) return null;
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

// Faces a two-sided line the other way, so a special it takes is worked from
// its other side.
export function turnLine(graph: MapGraph, id: string): MapGraph {
  const line = graph.lines[id];
  if (!line || line.back === null) return graph;
  const { from, to, front, back } = line;
  return {
    ...graph,
    lines: {
      ...graph.lines,
      [id]: { ...line, from: to, to: from, front: back, back: front },
    },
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

function place(draft: GraphDraft, moves: Record<string, Point>) {
  for (const [id, point] of Object.entries(moves)) {
    if (recordOf(draft, "vertices", id)) {
      write(draft, "vertices", id, wholePoint(point));
    }
  }
}

function moveOn(draft: GraphDraft, moves: Record<string, Point>) {
  place(draft, moves);
  const moved = new Set(Object.keys(moves));
  for (const id of moved) {
    const point = recordOf(draft, "vertices", id);
    if (!point) continue;
    const target = verticesNear(draft, areaOf(point, point)).find(
      ([other]) => other !== id && !moved.has(other),
    );
    if (target) stitch(draft, id, target[0]);
  }
}

function joinToWalls(draft: GraphDraft, vertices: string[], dragged: string[]) {
  for (const id of vertices) {
    const vertex = recordOf(draft, "vertices", id);
    if (!vertex) continue;
    const under = linesNear(draft, areaOf(vertex, vertex, reach)).find(
      ({ line, a, b }) =>
        line.from !== id && line.to !== id && getIsOn(vertex, a, b),
    );
    if (under) stitch(draft, split(draft, under.id, vertex), id);
  }
  const { lines } = draft.index.graph;
  const added = [...draft.changes.lines.keys()].filter(
    (id) => !Object.hasOwn(lines, id),
  );
  const waiting = [...new Set([...dragged, ...added])];
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    const line = recordOf(draft, "lines", id);
    if (!line) continue;
    const a = known(draft, "vertices", line.from);
    const b = known(draft, "vertices", line.to);
    const on = verticesNear(draft, areaOf(a, b, reach)).find(
      ([other, vertex]) =>
        other !== line.from &&
        other !== line.to &&
        linesAt(draft, other).length > 0 &&
        getIsOn(vertex, a, b),
    );
    if (!on) continue;
    const [vertex, point] = on;
    const before = new Set(draft.changes.lines.keys());
    stitch(draft, split(draft, id, point), vertex);
    waiting.push(
      id,
      ...[...draft.changes.lines.keys()].filter((item) => !before.has(item)),
    );
  }
}

// Whether a point lies along a line, clear of its ends.
function getIsOn(point: Point, a: Point, b: Point) {
  const { distance, t } = distanceToSegment(point, a, b);
  return distance <= reach && t > 0 && t < 1;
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
    const kept = first ? fuseLines(draft, first, id) : id;
    if (kept) byEnds.set(other, kept);
    else byEnds.delete(other);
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

// Lines crossed by the stroke meet it at new vertices. A part of a sector it
// closes off becomes a new sector with the same properties, and a stroke
// that closes nothing stays a line with the sector on both sides.
function drawOn(
  draft: GraphDraft,
  points: Point[],
  looks: Partial<StrokeLooks> = {},
): Omit<StrokeResult, "graph"> {
  const { regions } = draft.index;
  const chain = placeStroke(draft, crossedAtPoints(points));
  const all = [...regions.values()].flat();
  const added: string[] = [];
  const outside: [string, string][] = [];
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
    if (!sector) {
      if (!outside.some((ends) => ends.includes(from) && ends.includes(to))) {
        outside.push([from, to]);
      }
      continue;
    }
    added.push(
      add(draft, "lines", {
        from,
        to,
        front: add(draft, "sides", bareSide(sector)),
        back: add(draft, "sides", bareSide(sector)),
        flags: lineTwoSided,
        special: 0,
        tag: 0,
      }),
    );
    touched.add(sector);
  }
  const inner = new Set(added);
  const isJoining = [chain[0], chain.at(-1) ?? ""].every((end) =>
    linesAt(draft, end).some((id) => !inner.has(id)),
  );
  const closed = closeRooms(draft, outside, looks);
  added.push(...closed.lines);
  if (added.length === 0) return { effect: "none", added, sectors: [] };
  const inside = bareLinesInside(draft, touched);
  const cut = separateRegions(
    draft,
    new Map([...touched].map((id) => [id, regions.get(id) ?? []])),
  );
  if (draft.isClashing || draftOpensFloor(draft)) {
    return { effect: "blocked", added: [], sectors: [] };
  }
  if (cut.length > 0) paintDividers(draft, inside, looks);
  return {
    effect:
      closed.sectors.length > 0
        ? "room"
        : cut.length > 0
          ? "cut"
          : isJoining
            ? "join"
            : "line",
    added,
    sectors: [...closed.sectors, ...cut],
  };
}

// The lines without textures that have one of the sectors on both sides, with
// that sector.
function bareLinesInside(draft: GraphDraft, sectors: Set<string>) {
  const { regions, sideLines } = draft.index;
  const lines = new Set(draft.changes.lines.keys());
  for (const sector of sectors) {
    for (const { outline, holes, loose } of regions.get(sector) ?? []) {
      for (const loop of [outline, ...holes, ...loose]) {
        for (const side of loop.sides) {
          const line = sideLines.get(side);
          if (line) lines.add(line);
        }
      }
    }
  }
  const inside = new Map<string, string>();
  for (const id of lines) {
    const line = recordOf(draft, "lines", id);
    if (!line || line.back === null) continue;
    const front = known(draft, "sides", line.front);
    const back = known(draft, "sides", line.back);
    if (front.sector === back.sector && getIsBare(front) && getIsBare(back)) {
      inside.set(id, front.sector);
    }
  }
  return inside;
}

// Gives lines that now divide two sectors the walls of the one they cut, so a
// step made there later has a face.
function paintDividers(
  draft: GraphDraft,
  inside: Map<string, string>,
  { wallTexture = newRoomTextures.wallTexture }: Partial<StrokeLooks>,
) {
  const walls = new Map<string, string>();
  for (const [id, sector] of inside) {
    const line = known(draft, "lines", id);
    const sides = [line.front, defined(line.back)];
    const [front, back] = sides.map((side) => known(draft, "sides", side));
    if (front.sector === back.sector) continue;
    const wall = walls.get(sector) ?? wallOf(draft, sector) ?? wallTexture;
    walls.set(sector, wall);
    for (const side of sides) {
      const looks = known(draft, "sides", side);
      write(draft, "sides", side, { ...looks, upper: wall, lower: wall });
    }
  }
}

function getIsBare({ upper, lower, middle }: GraphSide) {
  return upper === "-" && lower === "-" && middle === "-";
}

// The texture a sector had most on its walls before the edit, or on its steps
// when it has no walls.
function wallOf(draft: GraphDraft, sector: string) {
  const { graph, sideLines } = draft.index;
  const walls = new Map<string, number>();
  const steps = new Map<string, number>();
  for (const { outline, holes } of draft.index.regions.get(sector) ?? []) {
    for (const id of [outline, ...holes].flatMap((loop) => loop.sides)) {
      const { middle, lower } = graph.sides[id];
      const line = graph.lines[sideLines.get(id) ?? ""];
      if (line?.back === null) countTexture(walls, middle);
      else countTexture(steps, lower);
    }
  }
  const [most] = [...(walls.size > 0 ? walls : steps)].toSorted(
    (a, b) => b[1] - a[1],
  );
  return most?.[0];
}

function countTexture(names: Map<string, number>, name: string) {
  if (name !== "-") names.set(name, (names.get(name) ?? 0) + 1);
}

// The stroke with a point wherever it crosses or touches itself.
function crossedAtPoints(points: Point[]) {
  return points.flatMap((from, index) => {
    const to = points[index + 1];
    if (!to) return [from];
    const stops: { t: number; point: Point }[] = [];
    for (let other = 0; other < points.length - 1; other += 1) {
      if (other === index) continue;
      const hit = crossing(from, to, points[other], points[other + 1]);
      if (hit) stops.push({ t: hit.t, point: wholePoint(hit.point) });
    }
    for (const point of points) {
      const { distance, t } = distanceToSegment(point, from, to);
      if (distance <= reach && t > 0 && t < 1) stops.push({ t, point });
    }
    return [
      from,
      ...stops.toSorted((a, b) => a.t - b.t).map((stop) => stop.point),
    ];
  });
}

// The vertices a stroke passes, with every line it crosses split.
function placeStroke(draft: GraphDraft, points: Point[]) {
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
  return chain;
}

const outer = "outer";
const skyFlat = "F_SKY1";

// Makes a sector of each part of empty space that lines drawn there close
// off, on their own or with walls already around it. A new room looks like
// the one it shares a wall with. Lines that close nothing are left out.
function closeRooms(
  draft: GraphDraft,
  ends: [string, string][],
  looks: Partial<StrokeLooks>,
) {
  const { floorTexture, ceilingTexture, wallTexture } = {
    ...newRoomTextures,
    ...looks,
  };
  const newRoom: GraphSector = {
    floor: 0,
    ceiling: 128,
    light: 160,
    floorTexture,
    ceilingTexture,
    special: 0,
    tag: 0,
  };
  const sectors: string[] = [];
  const lines: string[] = [];
  if (ends.length === 0) return { sectors, lines };
  // Every line with empty space beside it, as if that space were a sector.
  const space: Pick<MapGraph, "vertices" | "lines" | "sides"> = {
    vertices: {},
    lines: {},
    sides: { outer: bareSide(outer) },
  };
  const plain = { flags: 0, special: 0, tag: 0 };
  const walls = new Set([
    ...Object.keys(draft.index.graph.lines),
    ...draft.changes.lines.keys(),
  ]);
  const hold = (id: string) => {
    space.vertices[id] = known(draft, "vertices", id);
  };
  for (const id of walls) {
    const line = recordOf(draft, "lines", id);
    if (!line || line.back !== null) continue;
    space.lines[id] = { ...line, front: "", back: `${id} back` };
    space.sides[`${id} back`] = space.sides.outer;
    hold(line.from);
    hold(line.to);
  }
  const drawn = ends.map(([from, to], index) => {
    const id = `new ${index}`;
    space.lines[id] = {
      ...plain,
      from,
      to,
      front: `${id} front`,
      back: `${id} back`,
    };
    space.sides[`${id} front`] = space.sides.outer;
    space.sides[`${id} back`] = space.sides.outer;
    hold(from);
    hold(to);
    return { id, from, to };
  });
  const sectorOf = new Map<string, string>();
  const wallTextures = new Map<string, string>();
  for (const region of sectorRegions(space).get(outer) ?? []) {
    if (!region.outline.closed || !region.outline.sides.some(isDrawn)) continue;
    const loops = [region.outline, ...region.holes, ...region.loose];
    const sides = loops.flatMap((loop) => loop.sides);
    const beside = sides.find((side) => !isDrawn(side));
    const wall = beside
      ? known(draft, "lines", beside.slice(0, -" back".length))
      : null;
    const side = wall ? known(draft, "sides", wall.front) : null;
    const look = side ? known(draft, "sectors", side.sector) : newRoom;
    const record: GraphSector = {
      ...look,
      special: 0,
      tag: 0,
    };
    delete record.name;
    // A door under a sky ceiling between two sky rooms shows sky.
    if (record.ceilingTexture === skyFlat) {
      record.ceilingTexture = ceilingTexture;
    }
    const sector = add(draft, "sectors", record);
    wallTextures.set(
      sector,
      side && side.middle !== "-" ? side.middle : wallTexture,
    );
    for (const id of sides) sectorOf.set(id, sector);
    sectors.push(sector);
  }
  for (const id of walls) {
    const sector = sectorOf.get(`${id} back`);
    const line = recordOf(draft, "lines", id);
    if (!sector || !line) continue;
    const front = opened(known(draft, "sides", line.front));
    write(draft, "sides", line.front, front);
    write(draft, "lines", id, {
      ...line,
      back: add(draft, "sides", { ...front, sector, offsetX: 0, offsetY: 0 }),
      flags: (line.flags | lineTwoSided) & ~lineBlocks,
    });
  }
  for (const { id, from, to } of drawn) {
    const front = sectorOf.get(`${id} front`);
    const back = sectorOf.get(`${id} back`);
    const facing = front ?? back;
    if (facing === undefined) continue;
    const isTwoSided = front !== undefined && back !== undefined;
    const faced = (sector: string): GraphSide => {
      const wall = wallTextures.get(sector) ?? wallTexture;
      return {
        ...bareSide(sector),
        ...(isTwoSided ? { upper: wall, lower: wall } : { middle: wall }),
      };
    };
    lines.push(
      add(draft, "lines", {
        ...plain,
        ...(front === undefined ? { from: to, to: from } : { from, to }),
        front: add(draft, "sides", faced(facing)),
        back: isTwoSided ? add(draft, "sides", faced(back)) : null,
        flags: isTwoSided ? lineTwoSided : lineBlocks,
      }),
    );
  }
  for (const vertex of new Set(ends.flat())) {
    const isNew = !Object.hasOwn(draft.index.graph.vertices, vertex);
    if (isNew && linesAt(draft, vertex).length === 0) {
      drop(draft, "vertices", vertex);
    }
  }
  return { sectors, lines };
}

function isDrawn(side: string) {
  return side.startsWith("new ");
}

function bareSide(sector: string): GraphSide {
  return {
    sector,
    upper: "-",
    lower: "-",
    middle: "-",
    offsetX: 0,
    offsetY: 0,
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

function removeLine(draft: GraphDraft, id: string) {
  const line = known(draft, "lines", id);
  drop(draft, "lines", id);
  drop(draft, "sides", line.front);
  if (line.back !== null) drop(draft, "sides", line.back);
}

// The flags a line takes from one joined to it: all but the ones for its sides,
// blocking and how its special works.
const sharedFlags = 0x31fa;

// Makes two lines between the same corners one, and gives its id, or null when
// neither is left. A line holds one special, so the one with an action stays.
function fuseLines(draft: GraphDraft, first: string, second: string) {
  const [a, b] = [first, second].map((id) => known(draft, "lines", id));
  const isSecondKept = !getIsActive(a) && getIsActive(b);
  const [keepId, dropId] = isSecondKept ? [second, first] : [first, second];
  const [kept, other] = isSecondKept ? [b, a] : [a, b];
  if (
    getIsActive(other) &&
    (kept.special !== other.special || kept.tag !== other.tag)
  ) {
    draft.isClashing = true;
  }
  const keep = { ...kept, flags: kept.flags | (other.flags & sharedFlags) };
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
    return keepId;
  }
  // The floor between the two lines is gone, so the side of each that faced it
  // goes, and the side facing away stays.
  const turned = keep.from === other.to;
  const [front, back] = turned
    ? [other.back, other.front]
    : [other.front, other.back];
  const sectorOf = (side: string | null) =>
    side === null ? null : known(draft, "sides", side).sector;
  const isBehind = sectorOf(keep.back) === sectorOf(front);
  const isAhead = sectorOf(keep.front) === sectorOf(back);
  if (isBehind === isAhead) {
    if (keep.back !== null || other.back === null) {
      write(draft, "lines", keepId, keep);
      removeLine(draft, dropId);
      return keepId;
    }
    write(draft, "lines", dropId, {
      ...other,
      ...(turned ? turnedLine(other, other.back) : {}),
      special: keep.special,
      tag: keep.tag,
      flags: other.flags | (keep.flags & ~lineBlocks),
    });
    removeLine(draft, keepId);
    return dropId;
  }
  const outer = isBehind ? [keep.front, back] : [front, keep.back];
  const inner = isBehind ? [keep.back, front] : [keep.front, back];
  for (const side of inner) if (side !== null) drop(draft, "sides", side);
  drop(draft, "lines", dropId);
  const [ahead, behind] = outer;
  if (ahead === null && behind === null) {
    drop(draft, "lines", keepId);
    return null;
  }
  const isTwoSided = ahead !== null && behind !== null;
  for (const side of outer) {
    if (side === null) continue;
    const isKept = side === keep.front || side === keep.back;
    if (((isKept ? keep : other).back !== null) === isTwoSided) continue;
    const looks = known(draft, "sides", side);
    if (isTwoSided && looks.middle !== "-") {
      write(draft, "sides", side, opened(looks));
    } else if (!isTwoSided && looks.middle === "-") {
      write(draft, "sides", side, closed(looks));
    }
  }
  const isBlocking =
    !isTwoSided ||
    [keep, other].some((line) => line.back !== null && line.flags & lineBlocks);
  write(draft, "lines", keepId, {
    ...keep,
    ...(ahead === null ? { from: keep.to, to: keep.from } : {}),
    front: ahead ?? behind ?? keep.front,
    back: ahead === null ? null : behind,
    flags:
      (keep.flags & ~(lineTwoSided | lineBlocks)) |
      (isTwoSided ? lineTwoSided : 0) |
      (isBlocking ? lineBlocks : 0),
  });
  return keepId;
}

function getIsActive({ special, tag }: GraphLine) {
  return special !== 0 || tag !== 0;
}

function turnedLine({ from, to, front }: GraphLine, back: string) {
  return { from: to, to: from, front: back, back: front };
}

function opened(side: GraphSide): GraphSide {
  return { ...side, upper: side.middle, lower: side.middle, middle: "-" };
}

function closed(side: GraphSide): GraphSide {
  const middle = [side.lower, side.upper].find((name) => name !== "-");
  return {
    ...side,
    upper: "-",
    lower: "-",
    middle: middle ?? newRoomTextures.wallTexture,
  };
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
