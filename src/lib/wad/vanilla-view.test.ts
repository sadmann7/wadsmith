import { describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { testMap } from "@/lib/map/test-map";

import type { Level } from "./vanilla-view";

import { compileLumps } from "./compile";
import { countView, pointOnSide, readLevel } from "./vanilla-view";

const east = 0;
const west = 0x80000000;

type SectorSpec = Partial<Level["sectors"][number]>;
type SegSpec = Level["segs"][number];

describe("vanilla view counter", () => {
  it("puts the right side of a node line on child 0", () => {
    const node = split({}, {}, wall(100, 300, 100, -300, 0, 1)).nodes[0];
    expect(pointOnSide(200, 0, node)).toBe(0);
    expect(pointOnSide(0, 0, node)).toBe(1);
  });

  it("reads sectors, segs and things from compiled lumps", () => {
    const level = readLevel(compileLumps(testMap));
    expect(level.sectors).toHaveLength(testMap.sectors.length);
    expect(level.segs.length).toBeGreaterThan(0);
    expect(level.subsectors.length).toBe(level.nodes.length + 1);
  });

  it("shares a plane between rooms with the same height, flat and light", () => {
    const divider = wall(100, 300, 100, -300, 0, 1);
    const counts = countView(split({}, {}, divider), 0, 0, 0, east);
    expect(counts.visplanes).toBe(2);
    expect(counts.drawsegs).toBe(1);
  });

  it("gives each light level its own plane", () => {
    const divider = wall(100, 300, 100, -300, 0, 1);
    const level = split({ light: 160 }, { light: 96 }, divider);
    expect(countView(level, 0, 0, 0, east).visplanes).toBe(4);
  });

  it("shares one sky plane whatever its height and light", () => {
    const sky = { ceilingFlat: "F_SKY1" };
    const divider = wall(100, 300, 100, -300, 0, 1);
    const level = split(
      { ...sky, ceiling: 128, light: 160 },
      { ...sky, ceiling: 200, light: 96 },
      divider,
    );
    const counts = countView(level, 0, 0, 0, east);
    expect(counts.visplanes).toBe(3);
    expect(counts.drawsegs).toBe(2);
    expect(counts.openings).toBe(320);
  });

  it("draws a line between sky ceilings of different heights", () => {
    const divider = wall(100, 300, 100, -300, 0, 1);
    const level = split(
      { ceilingFlat: "F_SKY1", ceiling: 128 },
      { ceilingFlat: "F_SKY1", ceiling: 200 },
      divider,
    );
    expect(countView(level, 0, 0, 0, east)).toMatchObject({
      visplanes: 2,
      drawsegs: 2,
      openings: 0,
    });
  });

  it("splits a plane when a wall marks columns it already used", () => {
    const level = room(
      [{}, { floor: 16 }],
      [wall(100, 50, 100, -50, 0, 1), wall(300, 300, 300, -300, 0)],
    );
    expect(countView(level, 0, 0, 0, east).visplanes).toBe(3);
  });

  it("extends a plane over columns no flat has used", () => {
    const level = room(
      [{}],
      [wall(100, 300, 100, 20, 0), wall(100, -20, 100, -300, 0)],
    );
    expect(countView(level, 0, 0, 0, east).visplanes).toBe(2);
  });

  it("looks up no floor above the eye and no ceiling below it", () => {
    const high = room([{ floor: 50 }], [wall(100, 300, 100, -300, 0)]);
    expect(countView(high, 0, 0, 0, east).visplanes).toBe(1);
    const low = room([{ ceiling: 30 }], [wall(100, 300, 100, -300, 0)]);
    expect(countView(low, 0, 0, 0, east).visplanes).toBe(1);
  });

  it("blocks everything behind a closed door", () => {
    const level = room(
      [{}, { floor: 0, ceiling: 0 }],
      [wall(100, 300, 100, -300, 0, 1), wall(300, 300, 300, -300, 0)],
    );
    const counts = countView(level, 0, 0, 0, east);
    expect(counts.drawsegs).toBe(1);
    expect(counts.openings).toBe(320 * 2);
  });

  it("draws nothing for a line with the same room on both sides", () => {
    const plain = room([{}], [wall(100, 300, 100, -300, 0, 0)]);
    expect(countView(plain, 0, 0, 0, east)).toMatchObject({
      drawsegs: 0,
      openings: 0,
    });
    const grate = room([{}], [wall(100, 300, 100, -300, 0, 0, true)]);
    expect(countView(grate, 0, 0, 0, east)).toMatchObject({
      drawsegs: 1,
      openings: 320 * 3,
    });
  });

  it("counts one clip range per separate solid wall", () => {
    const pillars = [80, 40, 0, -40, -80].map((y) =>
      wall(100, y + 5, 100, y - 5, 0),
    );
    const counts = countView(room([{}], pillars), 0, 0, 0, east);
    expect(counts.solidsegs).toBe(2 + pillars.length);
    expect(counts.drawsegs).toBe(pillars.length);
  });

  it("skips walls facing away and outside the view", () => {
    const level = room(
      [{}],
      [wall(100, -300, 100, 300, 0), wall(-100, -300, -100, 300, 0)],
    );
    expect(countView(level, 0, 0, 0, east).drawsegs).toBe(0);
  });

  it("skips the subtree whose box lies behind the view", () => {
    const divider = wall(100, 300, 100, -300, 0, 1);
    const level = split({ light: 160 }, { light: 96 }, divider);
    level.sectors[1].things.push({ x: 200, y: 0, radius: 20, skills: 7 });
    expect(countView(level, 0, 0, 0, east).vissprites).toBe(1);
    expect(countView(level, 0, 0, 0, west)).toMatchObject({
      vissprites: 0,
      visplanes: 2,
    });
  });

  it("counts sprites only in front of the eye and on the screen", () => {
    const level = room([{}], [wall(300, 300, 300, -300, 0)]);
    level.sectors[0].things.push(
      { x: 2, y: 0, radius: 20, skills: 7 },
      { x: 100, y: 150, radius: 20, skills: 7 },
      { x: 100, y: 110, radius: 20, skills: 7 },
    );
    expect(countView(level, 0, 0, 0, east).vissprites).toBe(1);
  });

  it("leaves out things that have no sprite", () => {
    const map: GameMap = {
      ...testMap,
      things: [
        { id: "landing", kind: "teleport-destination", x: 96, y: 96, angle: 0 },
      ],
    };
    const level = readLevel(compileLumps(map));
    expect(level.sectors.flatMap((entry) => entry.things)).toEqual([]);
  });
});

function wall(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  front: number,
  back: number | null = null,
  masked = false,
): SegSpec {
  return { x1, y1, x2, y2, front, back, masked };
}

// One subsector holding every seg, in the order given.
function room(sectors: SectorSpec[], segs: SegSpec[]): Level {
  return {
    sectors: sectors.map(sector),
    segs,
    subsectors: [{ first: 0, count: segs.length }],
    nodes: [],
  };
}

// Two subsectors split along x = 100: sector 0 west of it, holding a seg on
// the split line, and sector 1 east of it, closed by a wall at x = 300.
function split(near: SectorSpec, far: SectorSpec, divider: SegSpec): Level {
  const farWall = wall(300, 300, 300, -300, 1);
  return {
    sectors: [sector(near), sector(far)],
    segs: [divider, farWall],
    subsectors: [
      { first: 0, count: 1 },
      { first: 1, count: 1 },
    ],
    nodes: [
      {
        x: 100,
        y: 0,
        dx: 0,
        dy: 1,
        boxes: [
          { top: 300, bottom: -300, left: 100, right: 300 },
          { top: 300, bottom: -300, left: -300, right: 100 },
        ],
        children: [0x8001, 0x8000],
      },
    ],
  };
}

function sector(spec: SectorSpec = {}): Level["sectors"][number] {
  return {
    floor: 0,
    ceiling: 128,
    floorFlat: "FLOOR4_8",
    ceilingFlat: "CEIL3_5",
    light: 160,
    things: [],
    ...spec,
  };
}
