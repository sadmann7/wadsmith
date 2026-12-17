import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { Complevel, GameMap } from "@/lib/map/types";

import { createMcpServer } from "@/lib/editor/mcp-server";
import { parseMapFile, serializeMap } from "@/lib/map/storage";
import { validateMap } from "@/lib/map/validate";

import { compileMap } from "./compile";
import { decompileMap } from "./decompile";
import { readLumps, WadFileError } from "./inspect";
import { type DoomMap, readMaps } from "./read-map";
import { packTestWad } from "./test-wad";

const fixture = (name: string) =>
  new Uint8Array(readFileSync(resolve(import.meta.dirname, "fixtures", name)));

const mbfWad = fixture("mbf.wad");
const mbfJson = new TextDecoder().decode(fixture("mbf.json"));
const freedoom = fixture("freedoom1-e1m8-e3m3.wad");

const hard = 0x0004;
const ambush = 0x0008;
const notDeathmatch = 0x0020;
const notCoop = 0x0040;
const friendly = 0x0080;

const levelIssue = /^(thing|line|sector)-level:/;

function read(data: Uint8Array, name = "map.wad") {
  return readMaps([{ name, data }]);
}

function complevelOf(wad: Uint8Array) {
  const lump = readLumps({ name: "out.wad", data: wad }).find(
    (entry) => entry.name === "COMPLVL",
  );
  return lump && new TextDecoder().decode(lump.data);
}

function withComplevelLump(wad: Uint8Array, level: string | null) {
  const lumps = readLumps({ name: "map.wad", data: wad }).filter(
    (lump) => lump.name !== "COMPLVL",
  );
  if (level === null) return packTestWad(lumps);
  return packTestWad([
    ...lumps,
    { name: "COMPLVL", data: new TextEncoder().encode(level) },
  ]);
}

function rebuildThroughMcp(map: GameMap) {
  const disk = new Map<string, string | Uint8Array>([
    ["in.json", serializeMap(map)],
  ]);
  const server = createMcpServer({
    files: {
      read: (path) => {
        const data = disk.get(path);
        if (typeof data !== "string") throw new Error(`No file ${path}.`);
        return data;
      },
      write: (path, data) => disk.set(path, data),
    },
  });
  const call = (name: string, args: object) => {
    const answer = server.handle({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }) as { result: { content: { text: string }[]; isError?: boolean } };
    expect(answer.result.isError, answer.result.content[0].text).not.toBe(true);
  };
  call("openMap", { path: "in.json" });
  call("exportWad", { path: "out.wad" });
  return disk.get("out.wad") as Uint8Array;
}

// The editor keeps ambush only on monsters, where it means something.
function expectFlagsKept(source: DoomMap, map: GameMap, wad: Uint8Array) {
  const [rebuilt] = read(wad);
  const mask = notDeathmatch | notCoop | friendly | ambush | 0x0007;
  expect(rebuilt.things.map(({ flags }) => flags & mask)).toEqual(
    map.things.map((thing) => {
      const { flags } = source.things[Number(thing.id.slice(1))];
      return flags & mask & (thing.ambush ? mask : ~ambush);
    }),
  );
}

describe("compatibility levels of the supplied files", () => {
  it("keeps the MBF map's COMPLVL and its friendly hard-only ambusher", () => {
    const [doom] = read(mbfWad, "mbf.wad");
    expect(doom.complevel).toBe("mbf");
    expect(doom.things[1].flags).toBe(hard | ambush | friendly);

    const { map, levelProblem } = decompileMap(doom);
    expect(levelProblem).toBeUndefined();
    expect(map.complevel).toBe("mbf");
    expect(map.things[1]).toMatchObject({
      kind: "imp",
      skills: ["hard"],
      ambush: true,
      friendly: true,
    });
    expect(validateMap(map)).toEqual([]);

    const wad = compileMap(map);
    expect(complevelOf(wad)).toBe("mbf");
    expectFlagsKept(doom, map, wad);
    const throughMcp = rebuildThroughMcp(map);
    expect(complevelOf(throughMcp)).toBe("mbf");
    expectFlagsKept(doom, map, throughMcp);
  });

  it("builds the MBF map file through MCP with its flags", () => {
    const map = parseMapFile(mbfJson);
    expect(map.complevel).toBe("mbf");
    const wad = rebuildThroughMcp(map);
    expect(complevelOf(wad)).toBe("mbf");
    const [doom] = read(wad);
    expect(doom.things.map((thing) => thing.flags)).toEqual([
      0x0007,
      hard | ambush | friendly,
    ]);
    expect(decompileMap(doom).map.complevel).toBe("mbf");
  });

  it("opens Freedoom's E1M8 and E3M3 as Boom maps that build", () => {
    const maps = read(freedoom, "freedoom1.wad");
    expect(maps.map((doom) => doom.slot)).toEqual(["E1M8", "E3M3"]);
    const coopOnly = { E1M8: [51, 0], E3M3: [5, 5] };
    for (const doom of maps) {
      expect(doom.complevel).toBeUndefined();
      const { map, levelProblem } = decompileMap(doom);
      expect(levelProblem).toBeUndefined();
      expect(map.complevel, doom.slot).toBe("boom");
      expect(
        validateMap(map).filter((issue) => levelIssue.test(issue.id)),
      ).toEqual([]);
      const [notInCoop, notInDeathmatch] =
        coopOnly[doom.slot as keyof typeof coopOnly];
      expect(map.things.filter((thing) => thing.notCoop)).toHaveLength(
        notInCoop,
      );
      expect(map.things.filter((thing) => thing.notDeathmatch)).toHaveLength(
        notInDeathmatch,
      );

      const wad = compileMap(map);
      expect(complevelOf(wad)).toBe("boom");
      expectFlagsKept(doom, map, wad);
      const throughMcp = rebuildThroughMcp(map);
      expect(complevelOf(throughMcp)).toBe("boom");
      expectFlagsKept(doom, map, throughMcp);
    }
  });

  it.each<[string | null, Complevel]>([
    [null, "mbf"],
    ["mbf", "mbf"],
    ["MBF21\n", "mbf21"],
  ])("opens the MBF map with COMPLVL %j as %s", (declared, expected) => {
    const [doom] = read(withComplevelLump(mbfWad, declared));
    const { map, levelProblem } = decompileMap(doom);
    expect(levelProblem).toBeUndefined();
    expect(map.complevel).toBe(expected);
    expect(complevelOf(compileMap(map))).toBe(expected);
  });

  it.each(["vanilla", "boom"])(
    "refuses the MBF map when COMPLVL asks for %s",
    (declared) => {
      const [doom] = read(withComplevelLump(mbfWad, declared));
      const { map, levelProblem } = decompileMap(doom);
      expect(map.complevel).toBe("mbf");
      expect(levelProblem).toBe(
        `Its COMPLVL lump asks for ${declared === "boom" ? "Boom" : "Vanilla"}, but thing 1 needs MBF. Set COMPLVL to mbf and import it again.`,
      );
    },
  );

  it("refuses a COMPLVL that names no compatibility level", () => {
    expect(() => read(withComplevelLump(mbfWad, "prboom+"))).toThrow(
      new WadFileError(
        'map.wad has a COMPLVL lump that asks for "prboom+", which isn\'t a compatibility level. Change it to vanilla, boom, mbf or mbf21.',
      ),
    );
  });

  it("ignores Boom's thing flags on a thing with the reserved bit", () => {
    const [doom] = read(mbfWad);
    const junk = {
      ...doom,
      complevel: undefined,
      things: doom.things.map((thing, index) =>
        index === 1
          ? { ...thing, flags: thing.flags | 0x0100 | 0x0060 }
          : thing,
      ),
    };
    const { map } = decompileMap(junk);
    expect(map.complevel).toBeUndefined();
    expect(map.things[1]).not.toHaveProperty("friendly");
    expect(map.things[1]).not.toHaveProperty("notCoop");
    expect(map.things[1]).toMatchObject({ skills: ["hard"], ambush: true });
  });
});
