import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { freedoomNames } from "@/lib/map/textures";
import { customThingsOf } from "@/lib/wad/custom-things";
import { packWad } from "@/lib/wad/pack";
import { buildTextureWad } from "@/lib/wad/resources";
import { fakeIwad, solid } from "@/lib/wad/test-wad";

import { dependenciesOf, missingDependencies } from "./dependencies";
import { parseEpisodeBackup, serializeEpisode } from "./episode-data";

const fixtures = resolve(import.meta.dirname, "../wad/fixtures");
const backup = readFileSync(resolve(fixtures, "episode.json"), "utf8");
const jade = {
  id: "jade",
  name: "JADE.png",
  data: buildTextureWad([
    { name: "JADE", image: solid(64, 64, 120) },
    { name: "STARTAN3", image: solid(16, 32, 100) },
  ]),
};
const ember = {
  id: "ember",
  name: "ember.deh",
  data: packWad([
    {
      name: "DEHACKED",
      data: new Uint8Array(readFileSync(resolve(fixtures, "ember.deh"))),
    },
  ]),
};

describe("the JADE episode", () => {
  const { maps } = parseEpisodeBackup(backup);

  it("names each added file its maps take something from", () => {
    expect(dependenciesOf(maps, [jade, ember], fakeIwad())).toEqual([
      { file: "JADE.png", kind: "textures", names: ["JADE"], slots: ["MAP02"] },
      {
        file: "ember.deh",
        kind: "patch",
        names: ["thing 3333"],
        slots: ["MAP02"],
      },
    ]);
  });

  it("leaves out files no map uses", () => {
    expect(
      dependenciesOf(
        maps.filter((entry) => entry.slot === "MAP01"),
        [jade, ember],
        fakeIwad(),
      ),
    ).toEqual([]);
  });

  it("names what a restore is missing", () => {
    const names = freedoomNames;
    const missing = missingDependencies(maps, { names, custom: new Map() });
    expect(missing).toEqual([
      { slot: "MAP02", textures: ["JADE"], things: [3333] },
    ]);
    expect(
      missingDependencies(maps, {
        names: {
          ...names,
          textures: [...names.textures, "JADE"],
          flats: [...names.flats, "JADE"],
        },
        custom: customThingsOf([ember.data]),
      }),
    ).toEqual([]);
  });

  it("keeps what an import left out through a backup", () => {
    const imported = {
      file: "source.wad",
      slot: "MAP07",
      settings: [["partime", "42"]] as [string, string][],
      losses: [{ label: "1 lump", detail: "source.wad CREDITS." }],
      mod: [],
    };
    const { episode, maps: restored } = parseEpisodeBackup(
      serializeEpisode(
        { id: "e", name: "Episode 1", createdAt: 0 },
        maps.map((entry) => ({ ...entry, imported })),
      ),
    );
    expect(episode.name).toBe("Episode 1");
    expect(restored.map((entry) => entry.imported)).toEqual([
      imported,
      imported,
    ]);
  });
});
