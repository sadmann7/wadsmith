import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { defined } from "@/lib/defined";
import { targetForIssue } from "@/lib/editor/map-target";
import {
  createEpisode,
  createMapEntry,
  mapStatus,
  parseEpisodeBackup,
  serializeEpisode,
} from "@/lib/episodes/episode-data";
import { buildChecks } from "@/lib/map/checks";

import type { GameFile } from "./inspect";

import { convertMap } from "./conversion";
import { importedFrom, importLosses, lossIssues } from "./import-losses";
import { readLumps } from "./inspect";
import { readMapinfo } from "./mapinfo";
import { readMaps } from "./read-map";
import { packTestWad } from "./test-wad";

const fixture = (name: string): GameFile => ({
  name,
  data: new Uint8Array(
    readFileSync(resolve(import.meta.dirname, "fixtures", name)),
  ),
});

const encode = (text: string) => new TextEncoder().encode(text);

describe("MAPINFO settings", () => {
  const lumps = [
    [
      "MAPINFO",
      [
        "// Old syntax, one setting a line.",
        'map MAP07 "Dry Run"',
        "par 42",
        "sky1 SKY2 0",
        "music D_RUNNIN",
        "next MAP09",
        "cluster 1",
        "",
        "clusterdef 1",
        "exittext Done",
      ].join("\n"),
    ],
    [
      "ZMAPINFO",
      [
        'map MAP07 "Dry Run"',
        "{",
        "  par = 42",
        '  sky1 = "SKY2", 0',
        '  music = "D_RUNNIN" /* a comment */',
        '  next = "MAP09"',
        "}",
        'map MAP08 "Elsewhere" { par = 99 }',
      ].join("\n"),
    ],
  ] as const;
  for (const [lump, source] of lumps) {
    it(`lists the par, sky, music and next map ${lump} sets`, () => {
      const maps = convert([withMapinfo(lump, source)]);
      expect(maps[0].title).toBe("Dry Run");
      expect(maps[0].report.mapInfo).toEqual([
        ["partime", "42"],
        ["skytexture", "SKY2"],
        ["music", "D_RUNNIN"],
        ["next", "MAP09"],
        ...(lump === "MAPINFO" ? [["cluster", "1"]] : []),
      ]);
      const text = lossText(maps);
      for (const field of [
        "partime 42",
        "skytexture SKY2",
        "music D_RUNNIN",
        "next MAP09",
      ]) {
        expect(text).toContain(field);
      }
    });
  }

  it("reads lookup titles and several settings on one line", () => {
    expect(
      readMapinfo(
        [
          "map MAP01 lookup HUSTR_1",
          "next MAP02",
          'map MAP02 "A /* not a comment */ title" { next = "MAP03" sky1 = "SKY1", 0 }',
        ].join("\n"),
      ),
    ).toEqual([
      { slot: "MAP01", title: null, fields: [["next", "MAP02"]] },
      {
        slot: "MAP02",
        title: "A /* not a comment */ title",
        fields: [
          ["next", "MAP03"],
          ["skytexture", "SKY1"],
        ],
      },
    ]);
  });

  it("takes a setting UMAPINFO also has from UMAPINFO", () => {
    const source = fixture("source.wad");
    const both = packTestWad([
      ...readLumps(source),
      {
        name: "MAPINFO",
        data: encode('map MAP07 "Other"\npar 7\nauthor Someone'),
      },
    ]);
    const [map] = convert([{ name: "both.wad", data: both }]);
    expect(map.title).toBe("Dry Run");
    expect(map.report.mapInfo).toContainEqual(["partime", "42"]);
    expect(map.report.mapInfo).not.toContainEqual(["partime", "7"]);
    expect(map.report.mapInfo).toContainEqual(["author", "Someone"]);
  });
});

describe("objects a conversion changes", () => {
  it("lists the corner each TEXTMAP fixture rounds, linked to its wall", () => {
    for (const name of ["doom.wad", "zdoom.wad"]) {
      const [converted] = convert([fixture(name)]);
      const row = defined(
        importLosses([converted], [], "Freedoom", false).find((entry) =>
          entry.label.endsWith("position"),
        ),
      );
      const [item] = defined(row.items);
      expect(item.label).toBe("Corner 0 at (0.25, 0) moves to (0, 0)");
      expect(targetForIssue(converted.map, defined(item.target))).toMatchObject(
        { kind: "wall" },
      );
    }
  });

  it("warns in the build checks and the map's status until nothing is lost", () => {
    const [converted] = convert([fixture("source.wad")]);
    const imported = defined(
      importedFrom("source.wad", converted, [], "Freedoom") ?? undefined,
    );
    const checks = buildChecks(
      converted.map,
      undefined,
      undefined,
      lossIssues("source.wad", [
        {
          label: "5 map settings",
          detail: "From UMAPINFO or MAPINFO: MAP07 partime 42.",
        },
      ]),
    );
    const group = defined(
      checks.find((check) => check.name === "Imported data"),
    );
    expect(group.issues).toHaveLength(1);
    expect(group.issues[0]).toMatchObject({
      severity: "warning",
      message: "5 map settings from source.wad left out or changed",
    });
    expect(
      buildChecks(converted.map, undefined, undefined, []).find(
        (check) => check.name === "Imported data",
      )?.issues,
    ).toEqual([]);
    expect(
      buildChecks(converted.map).some(
        (check) => check.name === "Imported data",
      ),
    ).toBe(false);
    const entry = {
      ...createMapEntry("p", "MAP02", converted.map),
      imported,
    };
    const plain = mapStatus({ ...entry, imported: undefined }, null);
    const status = mapStatus(entry, null);
    expect(status.kind).toBe("warning");
    expect(status.label).not.toBe(plain.label);
    const restored = {
      ...entry,
      par: 42,
      music: "D_RUNNIN",
      sky: "SKY2",
      imported: { ...imported, settings: [] },
    };
    expect(mapStatus(restored, null).label).toBe(plain.label);
  });

  it("keeps the listed objects through a backup", () => {
    const [converted] = convert([fixture("doom.wad")]);
    const imported = defined(
      importedFrom("doom.wad", converted, [], "Freedoom") ?? undefined,
    );
    const episode = createEpisode("Backup");
    const entry = {
      ...createMapEntry(episode.id, "MAP01", converted.map),
      imported,
    };
    const { maps } = parseEpisodeBackup(serializeEpisode(episode, [entry]));
    const items = maps[0].imported?.losses.flatMap((row) => row.items ?? []);
    expect(items?.[0]).toEqual({
      label: "Corner 0 at (0.25, 0) moves to (0, 0)",
      target: imported.losses.flatMap((row) => row.items ?? [])[0].target,
    });
  });
});

const freedoom = resolve(
  import.meta.dirname,
  "../../../public/engine/freedoom2.wad",
);

describe.skipIf(!existsSync(freedoom))("Freedoom MAP12", () => {
  it("lists each wall whose texture changes, linked to the wall", () => {
    const [doom] = readMaps([
      { name: "freedoom2.wad", data: new Uint8Array(readFileSync(freedoom)) },
    ]).filter((map) => map.slot === "MAP12");
    const converted = { slot: "MAP12", title: undefined, ...convertMap(doom) };
    const row = defined(
      importLosses([converted], [], "Freedoom", false).find((entry) =>
        entry.label.endsWith("wall textures"),
      ),
    );
    const items = defined(row.items);
    expect(items).toHaveLength(Number.parseInt(row.label, 10));
    const jamb = defined(
      items.find(
        (item) =>
          item.label.startsWith("METAL2 → DOORTRAK") &&
          item.label.includes("(-3680, 1088)") &&
          item.label.includes("(-3648, 1088)"),
      ),
    );
    expect(targetForIssue(converted.map, defined(jamb.target))).toMatchObject({
      kind: "wall",
    });
    const issues = lossIssues("freedoom2.wad", [row]);
    expect(issues[0].target).toBe(items[0].target);
  }, 60_000);
});

// source.wad's MAP07 with its settings moved from UMAPINFO into a ZDoom lump.
function withMapinfo(lump: string, text: string): GameFile {
  const mapOnly = readLumps(fixture("source.wad")).filter(
    (entry) => !["UMAPINFO", "CREDITS", "D_RUNNIN"].includes(entry.name),
  );
  return {
    name: "zdoom-info.wad",
    data: packTestWad([...mapOnly, { name: lump, data: encode(text) }]),
  };
}

function convert(files: GameFile[]) {
  return readMaps(files).map((doom) => ({
    slot: doom.slot,
    title: doom.title,
    ...convertMap(doom),
  }));
}

function lossText(maps: ReturnType<typeof convert>) {
  return importLosses(maps, [], "Freedoom", false)
    .map((row) => `${row.label}: ${row.detail}`)
    .join("\n");
}
