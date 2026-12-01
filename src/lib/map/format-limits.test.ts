import { describe, expect, it } from "vitest";

import { compileLumps } from "@/lib/wad/compile";
import { buildForChecks } from "@/lib/wad/vanilla-check";

import type { GameMap, Sector } from "./types";

import { buildChecks, checkMap } from "./checks";
import { featuredMaps } from "./featured";
import { formatCounts, formatLimitIssues, formatLimits } from "./format-limits";
import { starterMap } from "./starter-map";
import { denseGrid } from "./test-grid";
import { validateMap } from "./validate";

const tooBig = denseGrid(129);

const outer = ["o0", "o1", "o2", "o3"];
const inner = ["i0", "i1", "i2", "i3"];
const shapeMaps = [
  shapes("Pillar", [room("outer", outer, { holes: [inner] })]),
  shapes("Filled pillar", [
    room("outer", outer, { holes: [inner] }),
    room("inner", inner),
  ]),
  shapes("Room inside a room", [room("outer", outer), room("inner", inner)]),
  shapes("Detail line", [
    room("outer", outer, { details: [["d0", "d1", "d2"]] }),
  ]),
];

describe("format limits", () => {
  it("counts what the compiler writes, never more", () => {
    const maps = [
      starterMap,
      denseGrid(6),
      ...shapeMaps,
      ...featuredMaps.map((featured) => featured.map),
    ];
    for (const map of maps) {
      const lumps = compileLumps(map);
      const counts = formatCounts(map);
      for (const { lump, size } of formatLimits) {
        const count = counts[lump];
        if (count === undefined) continue;
        const written =
          (lumps.find((item) => item.name === lump)?.data.length ?? 0) / size;
        expect(count, `${map.name} ${lump}`).toBeLessThanOrEqual(written);
        if (lump === "LINEDEFS" || lump === "SECTORS") {
          expect(count).toBe(written);
        }
      }
    }
  });

  it("counts every wall side of a grid", () => {
    expect(formatCounts(denseGrid(6))).toEqual({
      VERTEXES: 49,
      LINEDEFS: 84,
      SIDEDEFS: 144,
      SECTORS: 36,
    });
  });

  it("refuses a map with more wall sides than a Doom map can hold", () => {
    const issues = validateMap(tooBig);
    expect(issues).toContainEqual(
      expect.objectContaining({
        id: "format-limit:sidedefs",
        message:
          "The map needs 66,564 wall sides, more than the 65,535 a Doom map can hold. Split it into smaller maps.",
      }),
    );
  }, 60_000);

  it("leaves a map that builds alone", () => {
    expect(formatLimitIssues(denseGrid(127))).toEqual([]);
    expect(validateMap(starterMap)).toEqual([]);
  });

  it("lists the error under format limits and blocks the build", () => {
    const issues = checkMap(tooBig).filter((issue) =>
      issue.id.startsWith("format-limit"),
    );
    expect(issues.map((issue) => issue.severity)).toEqual(["error"]);
    const group = buildChecks(tooBig).find(
      (item) => item.name === "Format limits",
    );
    expect(group?.issues.map((issue) => issue.id)).toEqual([
      "format-limit:sidedefs",
    ]);
  }, 60_000);

  it("skips the build without listing its failure again", () => {
    expect(buildForChecks(tooBig)).toEqual({
      lumps: null,
      problem:
        "The map needs 66,564 wall sides, more than the 65,535 a Doom map can hold. Split it into smaller maps.",
      issues: [],
    });
  });
});

function shapes(name: string, sectors: Sector[]): GameMap {
  return {
    name,
    vertices: {
      ...square("o", 0, 512),
      ...square("i", 192, 320),
      d0: { x: 64, y: 64 },
      d1: { x: 128, y: 64 },
      d2: { x: 128, y: 128 },
    },
    sectors,
    things: [],
    switches: [],
  };
}

function room(id: string, vertices: string[], extra: Partial<Sector> = {}) {
  return {
    id,
    name: id,
    vertices,
    floor: 0,
    ceiling: 128,
    light: 160,
    floorTexture: "FLOOR4_8",
    ceilingTexture: "CEIL3_5",
    wallTexture: "STARTAN3",
    ...extra,
  };
}

function square(prefix: string, from: number, to: number) {
  return Object.fromEntries(
    [
      [from, from],
      [to, from],
      [to, to],
      [from, to],
    ].map(([x, y], index) => [`${prefix}${index}`, { x, y }]),
  );
}
