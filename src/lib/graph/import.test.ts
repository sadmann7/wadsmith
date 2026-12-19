import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { Lump } from "@/lib/wad/compile";

import { defined } from "@/lib/defined";
import { starterMap } from "@/lib/map/starter-map";
import { parseMapFile, serializeMap } from "@/lib/map/storage";
import { compileLumps, compileMap } from "@/lib/wad/compile";
import { type GameFile, readLumps } from "@/lib/wad/inspect";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import { graphFromDoom } from "./from-doom";
import { importGraphMap } from "./import";

const latin1 = (text: string) =>
  Uint8Array.from(text, (char) => char.charCodeAt(0));
const fixture = (name: string): GameFile => ({
  name,
  data: readFileSync(resolve(import.meta.dirname, "../wad/fixtures", name)),
});
const records = (lumps: Lump[]) => {
  const [doom] = readMaps([{ name: "built.wad", data: packWad(lumps) }]);
  return graphFromDoom(doom);
};
const freedoom = (() => {
  try {
    return [fixture("../../../../public/engine/freedoom2.wad")];
  } catch {
    return [];
  }
})();

describe("importing maps as linedefs and sectors", () => {
  for (const name of [
    "doom.wad",
    "freedoom1-e1m8-e3m3.wad",
    "mbf.wad",
    "source.wad",
    "zdoom.wad",
  ]) {
    it(`keeps every record of ${name}'s maps through save and reopen`, () => {
      const files = [fixture(name)];
      const found = readMaps(files);
      expect(found.length).toBeGreaterThan(0);
      for (const doom of found) {
        const { map } = importGraphMap(doom, files);
        const reopened = parseMapFile(serializeMap(map));
        expect(records(compileLumps(reopened, doom.slot))).toEqual(
          records(compileLumps(map, doom.slot)),
        );
        if (!doom.udmf) {
          const graph = graphFromDoom(doom);
          expect(records(compileLumps(reopened, doom.slot))).toEqual(graph);
        }
      }
    });
  }

  it("builds each untouched classic map from the lumps it came with", () => {
    let classic = 0;
    for (const name of ["mbf.wad", "source.wad", "freedoom1-e1m8-e3m3.wad"]) {
      const files = [fixture(name)];
      const lumps = readLumps(files[0]);
      for (const doom of readMaps(files)) {
        if (doom.udmf) continue;
        classic += 1;
        const { map } = importGraphMap(doom, files);
        const built = compileLumps(parseMapFile(serializeMap(map)), doom.slot);
        const at = lumps.findLastIndex((lump) => lump.name === doom.slot);
        expect(built.slice(1)).toEqual(
          lumps.slice(at + 1, at + built.length).map(({ name, data }) => ({
            name,
            data: new Uint8Array(data),
          })),
        );
      }
    }
    expect(classic).toBeGreaterThan(0);
  });

  it("keeps a map's level settings, UMAPINFO fields and lumps", () => {
    const umapinfo = [
      "MAP MAP07",
      "{",
      '  levelname = "Dead Simple" partime = 42',
      '  skytexture = "SKY2" // The sky.',
      '  music = "D_RUNNIN"',
      '  author = "Someone"',
      '  next = "MAP09"',
      "}",
      "MAP MAP08",
      "{",
      '  music = "D_OTHER"',
      "}",
    ].join("\n");
    const credits = latin1("Made by someone");
    const music = Uint8Array.from([0x4d, 0x55, 0x53, 0x1a, 1, 2, 3]);
    const wad: GameFile = {
      name: "map07.wad",
      data: packWad([
        ...compileLumps(starterMap, "MAP07"),
        { name: "UMAPINFO", data: latin1(umapinfo) },
        { name: "CREDITS", data: credits },
        { name: "D_RUNNIN", data: music },
        { name: "D_OTHER", data: music },
        { name: "PLAYPAL", data: new Uint8Array(768) },
      ]),
    };
    const [doom] = readMaps([wad]);
    const imported = importGraphMap(doom, [wad]);
    expect(imported.map.name).toBe("Dead Simple");
    expect(imported.level).toEqual({ par: 42, music: "D_RUNNIN", sky: "SKY2" });
    expect(imported.kept.map((lump) => lump.name)).toEqual([
      "CREDITS",
      "D_RUNNIN",
    ]);
    expect(imported.report.mapInfo).toEqual([["next", "MAP09"]]);

    const map = parseMapFile(serializeMap(imported.map));
    const built = readLumps({
      name: "built.wad",
      data: compileMap(map, "MAP07", imported.level),
    });
    const lump = (name: string) =>
      built.find((item) => item.name === name)?.data;
    expect(lump("CREDITS")).toEqual(credits);
    expect(lump("D_RUNNIN")).toEqual(music);
    const info = new TextDecoder("latin1").decode(lump("UMAPINFO"));
    expect(info).toContain('levelname = "Dead Simple"');
    expect(info).toContain("partime = 42");
    expect(info).toContain('skytexture = "SKY2"');
    expect(info).toContain('music = "D_RUNNIN"');
    expect(info).toContain('author = "Someone"');
    expect(info).not.toContain("MAP09");
    expect(lump("PLAYPAL")).toBeUndefined();
  });

  it("opens again a map whose lines share sidedefs, and builds it untouched", () => {
    const lumps = compileLumps(starterMap, "MAP01").map((lump) =>
      lump.name === "LINEDEFS"
        ? { ...lump, data: packedSides(lump.data) }
        : lump,
    );
    const wad: GameFile = { name: "packed.wad", data: packWad(lumps) };
    const [doom] = readMaps([wad]);
    const { map } = importGraphMap(doom, [wad]);
    const reopened = parseMapFile(serializeMap(map));
    expect(compileLumps(reopened, "MAP01").slice(1)).toEqual(lumps.slice(1));
  });

  it("builds nodes for a map whose WAD has none", () => {
    const lumps = compileLumps(starterMap, "MAP01").filter(
      (lump) => !["SEGS", "SSECTORS", "NODES"].includes(lump.name),
    );
    const wad: GameFile = { name: "nodeless.wad", data: packWad(lumps) };
    const [doom] = readMaps([wad]);
    const { map } = importGraphMap(doom, [wad]);
    const built = compileLumps(parseMapFile(serializeMap(map)), "MAP01");
    expect(
      built.find((lump) => lump.name === "NODES")?.data.length,
    ).toBeGreaterThan(0);
  });

  it("refuses a map file whose kept lumps or UMAPINFO fields would break a build", () => {
    const wad: GameFile = {
      name: "map01.wad",
      data: packWad(compileLumps(starterMap, "MAP01")),
    };
    const [doom] = readMaps([wad]);
    const { map } = importGraphMap(doom, [wad]);
    const graph = defined(map.graph);
    for (const changed of [
      { ...graph, info: [["intertext", '"x"\n}\nMAP MAP02\n{']] },
      { ...graph, info: [["author", ""]] },
      { ...graph, kept: [{ name: "F_END", data: "" }] },
      { ...graph, kept: [{ name: "MAP02", data: "" }] },
    ]) {
      expect(() =>
        parseMapFile(serializeMap({ ...map, graph: changed as typeof graph })),
      ).toThrow();
    }
  });

  it.skipIf(freedoom.length === 0)(
    "keeps no lumps from a game's own WAD",
    () => {
      const [doom] = readMaps(freedoom);
      expect(importGraphMap(doom, freedoom).kept).toEqual([]);
    },
  );

  it.skipIf(freedoom.length === 0)(
    "keeps every record of all 32 Freedoom Phase 2 maps, and builds each untouched",
    () => {
      const levels = readMaps(freedoom);
      expect(levels).toHaveLength(32);
      const lumps = readLumps(freedoom[0]);
      for (const doom of levels) {
        const { map } = importGraphMap(doom, freedoom);
        const reopened = parseMapFile(serializeMap(map));
        const built = compileLumps(reopened, doom.slot);
        const graph = graphFromDoom(doom);
        expect(records(built)).toEqual(graph);
        const at = lumps.findIndex((lump) => lump.name === doom.slot);
        expect(built.slice(1).map((lump) => lump.data)).toEqual(
          lumps
            .slice(at + 1, at + built.length)
            .map((lump) => new Uint8Array(lump.data)),
        );
      }
    },
    120_000,
  );

  it.skipIf(freedoom.length === 0)(
    "keeps MAP12's wall textures, METAL2 by the door included",
    () => {
      const doom = readMaps(freedoom).find((level) => level.slot === "MAP12");
      if (!doom) throw new Error("No MAP12.");
      const { map } = importGraphMap(doom, freedoom);
      const [built] = readMaps([
        {
          name: "built.wad",
          data: compileMap(parseMapFile(serializeMap(map)), "MAP12"),
        },
      ]);
      expect(built.sides).toEqual(doom.sides);
      const wall = built.lines.find((line) => {
        const ends = [built.vertices[line.start], built.vertices[line.end]];
        return (
          ends.every((end) => end.y === 1088) &&
          ends.some((end) => end.x === -3680) &&
          ends.some((end) => end.x === -3648)
        );
      });
      const sides = [wall?.front, wall?.back].flatMap((side) =>
        side === null || side === undefined ? [] : [built.sides[side]],
      );
      expect(
        sides.some((side) =>
          [side.upper, side.lower, side.middle].includes("METAL2"),
        ),
      ).toBe(true);
    },
  );
});

function packedSides(data: Uint8Array) {
  const packed = new Uint8Array(data);
  const view = new DataView(packed.buffer);
  view.setUint16(14 + 10, view.getUint16(10, true), true);
  return packed;
}
