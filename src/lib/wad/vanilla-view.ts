// Counts how much of Doom 1.9's fixed renderer tables one 320-column view
// fills: planes, wall pieces, clip ranges, openings and sprites. The model
// and where each rule comes from are in docs/sources/vanilla-view.md.

import { vanillaThings } from "@/lib/map/doom-info";

import type { Lump } from "./compile";

export const visplaneLimit = 128;
export const drawsegLimit = 256;
export const solidsegLimit = 32;
export const openingLimit = 320 * 64;
export const vispriteLimit = 128;

const columns = 320;
const rows = 168;
const middleColumn = columns / 2;
const middleRow = rows / 2;
const focalLength = columns / 2;
const halfField = Math.PI / 4;
const eyeHeight = 41;
const nearestSprite = 4;
const largestScale = 64;
const skyFlat = "F_SKY1";
const noSide = 0xffff;
const subsectorChild = 0x8000;
const skillFlags = [0x0001, 0x0002, 0x0004];
const multiplayerOnly = 0x0010;

const spriteRadius = new Map(
  vanillaThings
    .filter(([type, firstState]) => type > 0 && firstState !== 0)
    .map(([type, , radius]) => [type, radius]),
);

interface LevelThing {
  x: number;
  y: number;
  radius: number;
  skills: number;
}

interface LevelSector {
  floor: number;
  ceiling: number;
  floorFlat: string;
  ceilingFlat: string;
  light: number;
  things: LevelThing[];
}

interface LevelSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  front: number;
  back: number | null;
  masked: boolean;
}

interface LevelBox {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface LevelNode {
  x: number;
  y: number;
  dx: number;
  dy: number;
  boxes: [LevelBox, LevelBox];
  children: [number, number];
}

export interface Level {
  sectors: LevelSector[];
  segs: LevelSeg[];
  subsectors: { first: number; count: number }[];
  nodes: LevelNode[];
}

export interface ViewCounts {
  visplanes: number;
  drawsegs: number;
  solidsegs: number;
  openings: number;
  vissprites: number;
}

export function readLevel(lumps: Lump[]): Level {
  const vertices = records(lumps, "VERTEXES", 4, (at) => ({
    x: at.int16(0),
    y: at.int16(2),
  }));
  const sides = records(lumps, "SIDEDEFS", 30, (at) => ({
    middle: at.name(20),
    sector: at.uint16(28),
  }));
  const lines = records(lumps, "LINEDEFS", 14, (at) => [
    at.uint16(10),
    at.uint16(12),
  ]);
  const sectors = records(lumps, "SECTORS", 26, (at) => ({
    floor: at.int16(0),
    ceiling: at.int16(2),
    floorFlat: at.name(4),
    ceilingFlat: at.name(12),
    light: at.int16(20),
    things: [] as LevelThing[],
  }));
  const segs = records(lumps, "SEGS", 12, (at): LevelSeg => {
    const start = vertices[at.uint16(0)];
    const end = vertices[at.uint16(2)];
    const [right, left] = lines[at.uint16(6)];
    const [own, other] = at.uint16(8) === 0 ? [right, left] : [left, right];
    const middle = sides[own].middle;
    return {
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      front: sides[own].sector,
      back: other === noSide ? null : sides[other].sector,
      masked: other !== noSide && middle !== "" && middle !== "-",
    };
  });
  const subsectors = records(lumps, "SSECTORS", 4, (at) => ({
    count: at.uint16(0),
    first: at.uint16(2),
  }));
  const nodes = records(lumps, "NODES", 28, (at): LevelNode => {
    const box = (offset: number) => ({
      top: at.int16(offset),
      bottom: at.int16(offset + 2),
      left: at.int16(offset + 4),
      right: at.int16(offset + 6),
    });
    return {
      x: at.int16(0),
      y: at.int16(2),
      dx: at.int16(4),
      dy: at.int16(6),
      boxes: [box(8), box(16)],
      children: [at.uint16(24), at.uint16(26)],
    };
  });
  const level = { sectors, segs, subsectors, nodes };

  const things = records(lumps, "THINGS", 10, (at) => ({
    x: at.int16(0),
    y: at.int16(2),
    type: at.uint16(6),
    flags: at.uint16(8),
  }));
  for (const thing of things) {
    const radius = spriteRadius.get(thing.type);
    const skills = thing.flags & 0x0007;
    if (radius === undefined || !skills || thing.flags & multiplayerOnly) {
      continue;
    }
    const sector = sectorAt(level, thing.x, thing.y);
    sector?.things.push({ x: thing.x, y: thing.y, radius, skills });
  }
  return level;
}

export function pointOnSide(x: number, y: number, node: LevelNode) {
  return node.dx * (y - node.y) - node.dy * (x - node.x) > 0 ? 1 : 0;
}

interface Plane {
  key: string;
  minX: number;
  maxX: number;
  used: Uint8Array;
}

interface Range {
  first: number;
  last: number;
}

export function countView(
  level: Level,
  viewX: number,
  viewY: number,
  floor: number,
  viewAngle: number,
): ViewCounts {
  const eyeZ = floor + eyeHeight;
  const turn = (viewAngle / 0x100000000) * 2 * Math.PI;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const forwardOf = (x: number, y: number) =>
    (x - viewX) * cos + (y - viewY) * sin;
  const leftOf = (x: number, y: number) =>
    (y - viewY) * cos - (x - viewX) * sin;

  const solid: Range[] = [
    { first: -Infinity, last: -1 },
    { first: columns, last: Infinity },
  ];
  const ceilingClip = new Int16Array(columns).fill(-1);
  const floorClip = new Int16Array(columns).fill(rows);
  const planes: Plane[] = [];
  const reached = new Set<LevelSector>();
  const sprites = skillFlags.map(() => 0);
  let drawsegs = 0;
  let solidsegs = solid.length;
  let openings = 0;
  let floorPlane: Plane | null = null;
  let ceilingPlane: Plane | null = null;

  const findPlane = (key: string) => {
    const known = planes.find((plane) => plane.key === key);
    if (known) return known;
    const plane = {
      key,
      minX: columns,
      maxX: -1,
      used: new Uint8Array(columns),
    };
    planes.push(plane);
    return plane;
  };

  const checkPlane = (plane: Plane, first: number, last: number) => {
    const from = Math.max(first, plane.minX);
    const to = Math.min(last, plane.maxX);
    for (let x = from; x <= to; x += 1) {
      if (plane.used[x]) {
        const split = {
          key: plane.key,
          minX: first,
          maxX: last,
          used: new Uint8Array(columns),
        };
        planes.push(split);
        return split;
      }
    }
    plane.minX = Math.min(plane.minX, first);
    plane.maxX = Math.max(plane.maxX, last);
    return plane;
  };

  const columnsBetween = (left: number, right: number): Range | null => {
    if (right >= halfField || left <= -halfField) return null;
    const first = Math.ceil(screenX(Math.min(left, halfField)) - 0.5);
    const last = Math.ceil(screenX(Math.max(right, -halfField)) - 0.5) - 1;
    const range = {
      first: Math.max(first, 0),
      last: Math.min(last, columns - 1),
    };
    return range.first > range.last ? null : range;
  };

  const spanOf = (points: { x: number; y: number }[]) => {
    const middle = points.reduce(
      (sum, point) => ({
        x: sum.x + point.x / points.length,
        y: sum.y + point.y / points.length,
      }),
      { x: 0, y: 0 },
    );
    const toward = Math.atan2(
      leftOf(middle.x, middle.y),
      forwardOf(middle.x, middle.y),
    );
    return points.map(
      (point) =>
        toward +
        wrap(
          Math.atan2(leftOf(point.x, point.y), forwardOf(point.x, point.y)) -
            toward,
        ),
    );
  };

  const boxVisible = (box: LevelBox) => {
    if (
      viewX >= box.left &&
      viewX <= box.right &&
      viewY >= box.bottom &&
      viewY <= box.top
    ) {
      return true;
    }
    const angles = spanOf([
      { x: box.left, y: box.top },
      { x: box.right, y: box.top },
      { x: box.right, y: box.bottom },
      { x: box.left, y: box.bottom },
    ]);
    const range = columnsBetween(Math.max(...angles), Math.min(...angles));
    if (!range) return false;
    return !solid.some(
      (covered) => covered.first <= range.first && covered.last >= range.last,
    );
  };

  const uncovered = (first: number, last: number) => {
    const gaps: Range[] = [];
    let cursor = first;
    for (const covered of solid) {
      if (covered.last < cursor) continue;
      if (covered.first > last) break;
      if (covered.first > cursor) {
        gaps.push({ first: cursor, last: covered.first - 1 });
      }
      cursor = Math.max(cursor, covered.last + 1);
      if (cursor > last) break;
    }
    if (cursor <= last) gaps.push({ first: cursor, last });
    return gaps;
  };

  const coverColumns = (first: number, last: number) => {
    const merged = { first, last };
    const kept = solid.filter((covered) => {
      if (covered.last < first - 1 || covered.first > last + 1) return true;
      merged.first = Math.min(merged.first, covered.first);
      merged.last = Math.max(merged.last, covered.last);
      return false;
    });
    kept.push(merged);
    kept.sort((a, b) => a.first - b.first);
    solid.splice(0, solid.length, ...kept);
    solidsegs = Math.max(solidsegs, solid.length);
  };

  const addLine = (seg: LevelSeg) => {
    const facing =
      (seg.x2 - seg.x1) * (viewY - seg.y1) -
      (seg.y2 - seg.y1) * (viewX - seg.x1);
    if (facing >= 0) return;
    const [startAngle, endAngle] = spanOf([
      { x: seg.x1, y: seg.y1 },
      { x: seg.x2, y: seg.y2 },
    ]);
    const range = columnsBetween(startAngle, endAngle);
    if (!range) return;

    const front = level.sectors[seg.front];
    const back = seg.back === null ? null : level.sectors[seg.back];
    const closed =
      !back || back.ceiling <= front.floor || back.floor >= front.ceiling;
    const frontKeys = planeKeys(front);
    const backKeys = back && planeKeys(back);
    let markCeiling =
      !backKeys || closed || frontKeys.ceiling !== backKeys.ceiling;
    let markFloor = !backKeys || closed || frontKeys.floor !== backKeys.floor;
    const masked = seg.masked;
    const sameHeights =
      back !== null &&
      back.ceiling === front.ceiling &&
      back.floor === front.floor;
    if (sameHeights && !markCeiling && !markFloor && !masked) return;
    if (front.floor >= eyeZ) markFloor = false;
    if (front.ceiling <= eyeZ && front.ceilingFlat !== skyFlat) {
      markCeiling = false;
    }
    const skyBoth =
      back !== null &&
      front.ceilingFlat === skyFlat &&
      back.ceilingFlat === skyFlat;
    const backCeiling = back?.ceiling ?? front.ceiling;
    const backFloor = back?.floor ?? front.floor;
    const upper = !closed && !skyBoth && backCeiling < front.ceiling;
    const lower = !closed && backFloor > front.floor;
    const keepsTop = masked || markCeiling || upper;
    const keepsBottom = masked || markFloor || lower;
    const openingsPerColumn = back
      ? Number(masked) + Number(keepsTop) + Number(keepsBottom)
      : 0;

    const startForward = forwardOf(seg.x1, seg.y1);
    const startLeft = leftOf(seg.x1, seg.y1);
    const endForward = forwardOf(seg.x2, seg.y2);
    const endLeft = leftOf(seg.x2, seg.y2);
    const across = startLeft * endForward - startForward * endLeft;
    const deeper = endForward - startForward;
    const leftward = endLeft - startLeft;
    const ceilingAbove = front.ceiling - eyeZ;
    const floorAbove = front.floor - eyeZ;

    const storeWall = (first: number, last: number) => {
      drawsegs += 1;
      if (drawsegs > drawsegLimit) return;
      openings += openingsPerColumn * (last - first + 1);
      if (markCeiling && ceilingPlane) {
        ceilingPlane = checkPlane(ceilingPlane, first, last);
      }
      if (markFloor && floorPlane) {
        floorPlane = checkPlane(floorPlane, first, last);
      }
      for (let x = first; x <= last; x += 1) {
        const slope = (middleColumn - (x + 0.5)) / focalLength;
        const depth = across / (slope * deeper - leftward);
        const scale =
          depth > 0
            ? Math.min(focalLength / depth, largestScale)
            : largestScale;
        const top = ceilingClip[x] + 1;
        const bottom = floorClip[x] - 1;
        const ceilingEnd = Math.min(
          Math.ceil(middleRow - ceilingAbove * scale) - 1,
          bottom,
        );
        const floorStart = Math.max(
          Math.floor(middleRow - floorAbove * scale) + 1,
          top,
        );
        if (markCeiling && ceilingPlane && top <= ceilingEnd) {
          ceilingPlane.used[x] = 1;
        }
        if (markFloor && floorPlane && floorStart <= bottom) {
          floorPlane.used[x] = 1;
        }
        if (closed) {
          ceilingClip[x] = rows;
          floorClip[x] = -1;
          continue;
        }
        if (upper) {
          const upperEnd = Math.min(
            Math.ceil(middleRow - (backCeiling - eyeZ) * scale) - 1,
            bottom,
          );
          ceilingClip[x] = Math.max(ceilingClip[x], upperEnd);
        } else if (markCeiling) {
          ceilingClip[x] = Math.max(ceilingClip[x], ceilingEnd);
        }
        if (lower) {
          const lowerStart = Math.max(
            Math.floor(middleRow - (backFloor - eyeZ) * scale) + 1,
            top,
          );
          floorClip[x] = Math.min(floorClip[x], lowerStart);
        } else if (markFloor) {
          floorClip[x] = Math.min(floorClip[x], floorStart);
        }
      }
    };

    for (const gap of uncovered(range.first, range.last)) {
      storeWall(gap.first, gap.last);
    }
    if (closed) coverColumns(range.first, range.last);
  };

  const addSprites = (sector: LevelSector) => {
    if (reached.has(sector)) return;
    reached.add(sector);
    for (const thing of sector.things) {
      const forward = forwardOf(thing.x, thing.y);
      if (forward < nearestSprite) continue;
      const center =
        middleColumn - (leftOf(thing.x, thing.y) * focalLength) / forward;
      const half = (thing.radius * focalLength) / forward;
      if (center + half <= 0 || center - half >= columns) continue;
      skillFlags.forEach((flag, skill) => {
        if (thing.skills & flag) sprites[skill] += 1;
      });
    }
  };

  const visitSubsector = (index: number) => {
    const subsector = level.subsectors[index];
    if (!subsector || subsector.count === 0) return;
    const sector = level.sectors[level.segs[subsector.first].front];
    const keys = planeKeys(sector);
    floorPlane = sector.floor < eyeZ ? findPlane(keys.floor) : null;
    ceilingPlane =
      sector.ceiling > eyeZ || sector.ceilingFlat === skyFlat
        ? findPlane(keys.ceiling)
        : null;
    addSprites(sector);
    for (let seg = 0; seg < subsector.count; seg += 1) {
      addLine(level.segs[subsector.first + seg]);
    }
  };

  const visit = (child: number) => {
    if (child & subsectorChild) {
      visitSubsector(child & ~subsectorChild);
      return;
    }
    const node = level.nodes[child];
    const side = pointOnSide(viewX, viewY, node);
    visit(node.children[side]);
    if (boxVisible(node.boxes[side ^ 1])) visit(node.children[side ^ 1]);
  };

  if (level.nodes.length > 0) visit(level.nodes.length - 1);
  else visitSubsector(0);

  return {
    visplanes: planes.length,
    drawsegs,
    solidsegs,
    openings,
    vissprites: Math.max(...sprites),
  };
}

function sectorAt(level: Level, x: number, y: number) {
  let child = level.nodes.length - 1;
  if (child < 0) child = subsectorChild;
  while (!(child & subsectorChild)) {
    const node = level.nodes[child];
    child = node.children[pointOnSide(x, y, node)];
  }
  const subsector = level.subsectors[child & ~subsectorChild];
  const seg = subsector && level.segs[subsector.first];
  return seg ? level.sectors[seg.front] : undefined;
}

const knownKeys = new WeakMap<
  LevelSector,
  { floor: string; ceiling: string }
>();

function planeKeys(sector: LevelSector) {
  let keys = knownKeys.get(sector);
  if (!keys) {
    keys = {
      floor: planeKey(sector.floor, sector.floorFlat, sector.light),
      ceiling: planeKey(sector.ceiling, sector.ceilingFlat, sector.light),
    };
    knownKeys.set(sector, keys);
  }
  return keys;
}

function planeKey(height: number, flat: string, light: number) {
  return flat === skyFlat ? skyFlat : `${height}:${flat}:${light}`;
}

function screenX(angle: number) {
  return middleColumn - focalLength * Math.tan(angle);
}

function wrap(angle: number) {
  if (angle > Math.PI) return angle - 2 * Math.PI;
  if (angle <= -Math.PI) return angle + 2 * Math.PI;
  return angle;
}

interface Reader {
  int16(offset: number): number;
  uint16(offset: number): number;
  name(offset: number): string;
}

function records<T>(
  lumps: Lump[],
  name: string,
  size: number,
  read: (at: Reader) => T,
): T[] {
  const data = lumps.find((lump) => lump.name === name)?.data;
  if (!data) return [];
  const bytes = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return Array.from({ length: Math.floor(data.byteLength / size) }, (_, i) => {
    const base = i * size;
    return read({
      int16: (offset) => bytes.getInt16(base + offset, true),
      uint16: (offset) => bytes.getUint16(base + offset, true),
      name: (offset) => {
        let text = "";
        for (let index = 0; index < 8; index += 1) {
          const code = bytes.getUint8(base + offset + index);
          if (code === 0) break;
          text += String.fromCharCode(code);
        }
        return text.toUpperCase();
      },
    });
  });
}
