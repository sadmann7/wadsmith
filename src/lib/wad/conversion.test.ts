import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { defined } from "@/lib/defined";

import type { GameFile } from "./inspect";

import { convertMap, leftOutLumps } from "./conversion";
import { importedFrom, importedRows, importLosses } from "./import-losses";
import { readLumps } from "./inspect";
import { readMaps } from "./read-map";
import { packTestWad } from "./test-wad";
import { unzip } from "./zip";

const fixture = (name: string): GameFile => ({
  name,
  data: new Uint8Array(
    readFileSync(resolve(import.meta.dirname, "fixtures", name)),
  ),
});

describe("the MAP07 fixtures", () => {
  for (const [label, files] of [
    ["source.wad", async () => [fixture("source.wad")]],
    ["map.zip", (skipped: string[]) => unzip(fixture("map.zip"), skipped)],
  ] as const) {
    it(`lists every UMAPINFO field and lump ${label} leaves behind`, async () => {
      const skipped: string[] = [];
      const read = await files(skipped);
      const { text } = disclosed(read, skipped);
      for (const field of [
        "partime 42",
        "music D_RUNNIN",
        "skytexture SKY2",
        "next MAP09",
      ]) {
        expect(text).toContain(field);
      }
      const source = defined(read.find((file) => file.name === "source.wad"));
      const mapParts = new Set([
        "MAP07",
        "THINGS",
        "LINEDEFS",
        "SIDEDEFS",
        "VERTEXES",
        "SEGS",
        "SSECTORS",
        "NODES",
        "SECTORS",
        "REJECT",
        "BLOCKMAP",
        "UMAPINFO",
      ]);
      const others = readLumps(source)
        .map((lump) => lump.name)
        .filter((name) => !mapParts.has(name));
      expect(others).toEqual(["CREDITS", "D_RUNNIN"]);
      for (const name of others) expect(text).toContain(name);
      if (label === "map.zip") expect(text).toContain("readme.txt");
    });
  }

  it("stops listing a setting the map is given again", () => {
    const { maps } = disclosed([fixture("source.wad")]);
    const imported = defined(
      importedFrom("source.wad", maps[0], [], "Freedoom") ?? undefined,
    );
    const text = (level: Parameters<typeof importedRows>[1]) =>
      importedRows(imported, level, false)
        .map((row) => row.detail)
        .join("\n");
    expect(text({ par: null })).toContain("partime 42, music D_RUNNIN");
    const restored = text({ par: 42, sky: "SKY2", music: "D_RUNNIN" });
    expect(restored).not.toContain("partime");
    expect(restored).not.toContain("SKY2");
    expect(restored).toContain("MAP07 next MAP09");
  });

  it("keeps only what a build carries from a file kept as a resource", () => {
    const wad = packTestWad(
      ["PNAMES", "TEXTURE1", "DEHACKED", "DSEMBER", "CREDITS", "D_RUNNIN"].map(
        (name) => ({ name, data: new Uint8Array(4) }),
      ),
    );
    const file = { name: "mod.wad", data: wad };
    const [kept] = leftOutLumps([file], () => true);
    expect(kept).toEqual({
      file: "mod.wad",
      lumps: ["CREDITS", "D_RUNNIN"],
      mod: ["DEHACKED", "DSEMBER"],
    });
    const labels = (hasCustomThings: boolean) =>
      importLosses([], [kept], "Freedoom", hasCustomThings).map(
        (row) => row.label,
      );
    expect(labels(true)).toEqual(["2 lumps"]);
    expect(labels(false)).toEqual(["2 lumps", "2 patch lumps"]);
    expect(leftOutLumps([file], () => false)[0].lumps).toEqual([
      "PNAMES",
      "TEXTURE1",
      "DEHACKED",
      "DSEMBER",
      "CREDITS",
      "D_RUNNIN",
    ]);
  });

  it("doesn't list the COMPLVL lump the map keeps", () => {
    const wad = packTestWad(
      ["COMPLVL", "CREDITS"].map((name) => ({
        name,
        data: new TextEncoder().encode("boom"),
      })),
    );
    expect(
      leftOutLumps([{ name: "level.wad", data: wad }], () => false),
    ).toEqual([{ file: "level.wad", lumps: ["CREDITS"] }]);
  });

  it("names a map a later file replaces, even one of the same name", () => {
    const source = fixture("source.wad");
    const [first] = leftOutLumps([source, { ...source }], () => false);
    expect(first).toEqual({
      file: "source.wad",
      lumps: ["CREDITS", "D_RUNNIN"],
      replaced: ["MAP07"],
    });
    expect(
      importLosses([], [first], "Freedoom", false).map((row) => row.label),
    ).toEqual(["2 lumps", "1 replaced map"]);
  });
});

describe("the TEXTMAP fixtures", () => {
  for (const name of ["doom.wad", "zdoom.wad"]) {
    it(`lists the rounded corner of ${name}`, () => {
      const { maps, text } = disclosed([fixture(name)]);
      expect(maps[0].report.roundedPoints).toBe(1);
      expect(maps[0].report.largestShift).toBe(0.25);
      expect(text).toContain("1 position: UDMF corners and things");
      expect(text).toContain("by up to 0.25 units");
    });
  }

  it("lists the rotation the zdoom namespace loses", () => {
    expect(disclosed([fixture("zdoom.wad")]).text).toContain(
      "sector.rotationfloor ×1",
    );
  });

  it("counts corners that round onto each other", () => {
    const { maps, text } = disclosed([
      {
        name: "merged.wad",
        data: textmap([
          [0.25, 0],
          [256, 0],
          [256, 256],
          [0.4, 256.3],
        ]),
      },
    ]);
    expect(maps[0].report.roundedPoints).toBe(3);
    expect(maps[0].report.mergedPoints).toBe(0);
    expect(text).toContain("by up to 0.5 units");
    const merged = disclosed([
      {
        name: "merged.wad",
        data: textmap([
          [0.25, 0],
          [256, 0],
          [256, 256],
          [0.4, 0.1],
        ]),
      },
    ]);
    expect(merged.maps[0].report.mergedPoints).toBe(1);
    expect(merged.text).toContain("1 corner lands on another and becomes one");
  });
});

const freedoom = resolve(
  import.meta.dirname,
  "../../../public/engine/freedoom2.wad",
);

describe.skipIf(!existsSync(freedoom))("rebuilt walls", () => {
  it("lists the door tracks that replace Freedoom MAP12's jambs", () => {
    const [doom] = readMaps([
      { name: "freedoom2.wad", data: new Uint8Array(readFileSync(freedoom)) },
    ]).filter((map) => map.slot === "MAP12");
    const { report } = convertMap(doom);
    expect(report.changedWalls["METAL2 → DOORTRAK"]).toBeGreaterThan(0);
    const text = importLosses(
      [{ slot: "MAP12", report }],
      [],
      "Freedoom",
      false,
    )
      .map((row) => row.detail)
      .join("\n");
    expect(text).toContain("METAL2 → DOORTRAK");
  }, 60_000);
});

function disclosed(files: GameFile[], skipped: string[] = []) {
  const wads = files.filter((file) => file.name.endsWith(".wad"));
  const maps = readMaps(wads).map((doom) => ({
    slot: doom.slot,
    ...convertMap(doom),
  }));
  const leftOut = [
    ...leftOutLumps(wads, () => false),
    ...[
      ...files.filter((file) => !wads.includes(file)).map(({ name }) => name),
      ...skipped,
    ].map((file) => ({ file, lumps: null })),
  ];
  const rows = importLosses(maps, leftOut, "Freedoom", false);
  return {
    maps,
    rows,
    text: rows.map((row) => `${row.label}: ${row.detail}`).join("\n"),
  };
}

const textmap = (vertices: [number, number][]) =>
  packTestWad([
    { name: "MAP01", data: new Uint8Array() },
    {
      name: "TEXTMAP",
      data: new TextEncoder().encode(
        [
          'namespace = "doom";',
          ...vertices.map(([x, y]) => `vertex { x = ${x}; y = ${y}; }`),
          ...[
            [1, 0],
            [2, 1],
            [3, 2],
            [0, 3],
          ].map(
            ([v1, v2], side) =>
              `linedef { v1 = ${v1}; v2 = ${v2}; sidefront = ${side}; blocking = true; }\nsidedef { sector = 0; texturemiddle = "STARTAN3"; }`,
          ),
          'sector { heightceiling = 128; texturefloor = "FLOOR4_8"; textureceiling = "CEIL3_5"; }',
          "thing { x = 128.5; y = 128; type = 1; skill1 = true; skill2 = true; skill3 = true; skill4 = true; skill5 = true; single = true; }",
        ].join("\n"),
      ),
    },
    { name: "ENDMAP", data: new Uint8Array() },
  ]);
