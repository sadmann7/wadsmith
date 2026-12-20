import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { defined } from "@/lib/defined";
import { importGraphMap } from "@/lib/graph/import";
import { storeLump } from "@/lib/graph/lump-data";
import { starterMap } from "@/lib/map/starter-map";
import { compileLumps, compileMap } from "@/lib/wad/compile";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import {
  backUpEpisode,
  createMapEntry,
  type EpisodeMap,
  mapSlots,
  maxBackupBytes,
  parseEpisodeBackup,
  serializeEpisode,
} from "./episode-data";

const episode = { id: "e", name: "Megawad", createdAt: 0 };
const fixture = (name: string) =>
  readFileSync(resolve(import.meta.dirname, "fixtures", name), "utf8");

interface BackupFile {
  version: number;
  lumps: unknown[];
  maps: {
    slot: string;
    map: { graph: { kept: { name: string; ref?: unknown; data?: string }[] } };
  }[];
}

const mapsOf = (entries: EpisodeMap[]) => entries.map((entry) => entry.map);
const wads = (entries: EpisodeMap[]) =>
  entries.map((entry) => compileMap(entry.map, entry.slot, entry));

describe("backing up an episode of imported maps", () => {
  it("reads back the backup of 32 maps that each keep the same 3.9 MB lump", () => {
    const maps = megawad(mapSlots.slice(0, 32), noise(3.9 * 1024 * 1024));
    expect(maps).toHaveLength(32);
    const text = serializeEpisode(episode, maps);
    expect(new Blob([text]).size).toBeLessThan(maxBackupBytes);
    const restored = parseEpisodeBackup(text);
    expect(mapsOf(restored.maps)).toEqual(mapsOf(maps));
  }, 120_000);

  it("writes shared lump data once, and only data that repeats", () => {
    const maps = megawad(mapSlots.slice(0, 3), noise(4096));
    const [extra] = defined(maps[0].map.graph?.kept);
    const file = JSON.parse(serializeEpisode(episode, maps));
    expect(file.version).toBe(3);
    expect(file.lumps).toContain(extra.data);
    expect(new Set(file.lumps).size).toBe(file.lumps.length);
    for (const { map } of file.maps) {
      expect(map.graph.kept).toEqual([
        { name: "EXTRA", ref: file.lumps.indexOf(extra.data) },
      ]);
    }
    const restored = parseEpisodeBackup(JSON.stringify(file));
    expect(mapsOf(restored.maps)).toEqual(mapsOf(maps));
    expect(wads(restored.maps)).toEqual(wads(maps));
  });

  it("keeps the older versions for episodes with nothing to share", () => {
    const [alone] = megawad(mapSlots.slice(0, 1), noise(4096));
    const rooms = createMapEntry("e", "MAP02", starterMap);
    expect(JSON.parse(serializeEpisode(episode, [rooms])).version).toBe(1);
    const file = JSON.parse(serializeEpisode(episode, [alone, rooms]));
    expect(file.version).toBe(2);
    expect(file.lumps).toBeUndefined();
  });

  it("refuses a backup whose maps name shared lumps it doesn't hold", () => {
    const maps = megawad(mapSlots.slice(0, 2), noise(4096));
    const file: BackupFile = JSON.parse(serializeEpisode(episode, maps));
    const broken = (change: (file: BackupFile) => void) => {
      const copy = structuredClone(file);
      change(copy);
      return () => parseEpisodeBackup(JSON.stringify(copy));
    };
    expect(broken(() => {})).not.toThrow();
    for (const ref of [file.lumps.length, -1, 0.5, "0", null]) {
      expect(
        broken((copy) => {
          copy.maps[0].map.graph.kept[0].ref = ref;
        }),
      ).toThrow("share");
    }
    expect(
      broken((copy) => {
        copy.maps[0].map.graph.kept[0].data = "";
      }),
    ).toThrow("share");
    expect(
      broken((copy) => {
        Object.assign(copy, { lumps: { 0: "AAAA" } });
      }),
    ).toThrow("shared lumps");
    expect(
      broken((copy) => {
        copy.lumps[0] = "not base64!";
      }),
    ).toThrow("lump");
    expect(
      broken((copy) => {
        copy.version = 2;
      }),
    ).toThrow();
  });

  it("refuses a backup whose maps name shared data past what an episode holds", () => {
    const maps = megawad(mapSlots.slice(0, 2), noise(3 * 1024 * 1024));
    const file: BackupFile = JSON.parse(serializeEpisode(episode, maps));
    const [lump] = file.maps[0].map.graph.kept;
    const [first] = file.maps;
    const repeat = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        name: `EXTRA${index}`,
        ref: lump.ref,
      }));
    const crafted = (perMap: number) =>
      JSON.stringify({
        ...file,
        maps: mapSlots.map((slot) => ({
          ...first,
          slot,
          map: {
            ...first.map,
            graph: { ...first.map.graph, kept: repeat(perMap) },
          },
        })),
      });
    expect(crafted(2).length).toBeLessThan(8 * 1024 * 1024);
    expect(() => parseEpisodeBackup(crafted(2))).toThrow(
      "more lump data than a backup can restore",
    );
    expect(parseEpisodeBackup(crafted(1)).maps).toHaveLength(36);
  }, 120_000);

  it("names the map a backup can't read", () => {
    const maps = megawad(mapSlots.slice(0, 2), noise(16));
    const file: BackupFile = JSON.parse(serializeEpisode(episode, maps));
    file.maps[1].map.graph.kept[0].data = "not base64!";
    expect(() => parseEpisodeBackup(JSON.stringify(file))).toThrow(
      "MAP02 can't be read. A lump kept with the map is not valid.",
    );
  });

  it("hands out no backup that is too big to restore", () => {
    const [entry] = megawad(mapSlots.slice(0, 1), noise(16));
    const graph = defined(entry.map.graph);
    const maps = mapSlots.slice(0, 18).map((slot, index) => ({
      ...entry,
      slot,
      map: {
        ...entry.map,
        graph: {
          ...graph,
          kept: [storeLump("EXTRA", noise(3 * 1024 * 1024, index + 1))],
        },
      },
    }));
    const backup = backUpEpisode(episode, maps);
    expect(backup).toEqual({
      problem: expect.stringMatching(
        /^This episode is too big for one backup, so nothing was downloaded\. It comes to 7[2-4] MB, and a backup holds 64 MB\./,
      ),
    });
    const fits = backUpEpisode(episode, maps.slice(0, 15));
    expect("text" in fits && new Blob([fits.text]).size).toBeLessThan(
      maxBackupBytes,
    );
  }, 120_000);

  it("counts a backup's size in bytes, as the file it becomes", () => {
    const rooms = createMapEntry("e", "MAP01", starterMap);
    const wide = { ...episode, name: "é".repeat(80) };
    const backup = backUpEpisode(wide, [rooms]);
    expect("text" in backup).toBe(true);
    const padded = {
      ...rooms,
      intertext: "é".repeat(maxBackupBytes / 2),
    };
    expect(backUpEpisode(episode, [padded])).toEqual({
      problem: expect.stringContaining("too big for one backup"),
    });
  }, 120_000);

  it("hands out no backup that doesn't read back", () => {
    const rooms = createMapEntry("e", "MAP01", starterMap);
    expect(backUpEpisode(episode, [{ ...rooms, music: "not a lump" }])).toEqual(
      {
        problem:
          "The backup couldn't be read back, so nothing was downloaded. The episode names a lump that can't exist.",
      },
    );
  });
});

describe("backups made before maps shared lumps", () => {
  it("opens a version 1 backup of room maps", () => {
    const { episode: restored, maps } = parseEpisodeBackup(
      fixture("rooms-backup.json"),
    );
    expect(restored.name).toBe("Made on main");
    expect(maps.map((entry) => [entry.slot, entry.map.name])).toEqual([
      ["MAP01", "First Light"],
      ["MAP02", "Slag Channel"],
    ]);
    expect(maps.every((entry) => !entry.map.graph)).toBe(true);
    const again = parseEpisodeBackup(serializeEpisode(restored, maps));
    expect(mapsOf(again.maps)).toEqual(mapsOf(maps));
    expect(JSON.parse(serializeEpisode(restored, maps))).toEqual(
      JSON.parse(fixture("rooms-backup.json")),
    );
  });

  it("opens a version 2 backup, and writes the same maps with their lumps shared", () => {
    const text = fixture("graph-backup.json");
    const old = JSON.parse(text);
    expect(old.version).toBe(2);
    const { episode: restored, maps } = parseEpisodeBackup(text);
    expect(maps.map((entry) => [entry.slot, entry.map.name])).toEqual([
      ["MAP01", "Shared One"],
      ["MAP02", "Shared Two"],
      ["MAP03", "mbf"],
      ["MAP04", "Furnace Ring"],
      ["MAP05", "First Light"],
    ]);
    maps.forEach((entry, index) => {
      expect(entry.map.graph).toEqual(old.maps[index].map.graph);
      expect(entry.imported).toEqual(old.maps[index].imported);
    });
    expect(maps[0]).toMatchObject({ par: 42, music: "D_RUNNIN" });
    expect(maps[1].sky).toBe("SKY2");

    const shared = serializeEpisode(restored, maps);
    expect(JSON.parse(shared).version).toBe(3);
    expect(shared.length).toBeLessThan(text.length);
    const again = parseEpisodeBackup(shared);
    expect(mapsOf(again.maps)).toEqual(mapsOf(maps));
    expect(wads(again.maps)).toEqual(wads(maps));
  });
});

function megawad(slots: string[], extra: Uint8Array) {
  const wad = {
    name: "megawad.wad",
    data: packWad([
      ...slots.flatMap((slot) => compileLumps(starterMap, slot)),
      { name: "EXTRA", data: extra },
    ]),
  };
  return readMaps([wad]).map((doom) => {
    const imported = importGraphMap(doom, [wad]);
    return createMapEntry("e", doom.slot, imported.map, imported.level);
  });
}

function noise(length: number, seed = 1) {
  const bytes = new Uint8Array(length);
  let next = seed;
  for (let at = 0; at < length; at += 1) {
    next = (next * 1103515245 + 12345) & 0x7fffffff;
    bytes[at] = next >> 16;
  }
  return bytes;
}
