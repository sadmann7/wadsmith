import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";
import type { Lump } from "@/lib/wad/compile";

import { defined } from "@/lib/defined";
import { createEditHistory } from "@/lib/editor/edit-history";
import {
  createMapEntry,
  parseEpisodeBackup,
  parseStoredMap,
  serializeEpisode,
} from "@/lib/episodes/episode-data";
import { arenaMap } from "@/lib/map/arena-map";
import { checkMap } from "@/lib/map/checks";
import { updateSector } from "@/lib/map/edit";
import { featuredMaps } from "@/lib/map/featured";
import { starterMap } from "@/lib/map/starter-map";
import { parseMapFile, serializeMap, storedMap } from "@/lib/map/storage";
import { islandMap, pillarMap, testMap } from "@/lib/map/test-map";
import { readWadAssets } from "@/lib/wad/assets";
import { compileLumps } from "@/lib/wad/compile";
import { readMaps } from "@/lib/wad/read-map";

import { compileGraphLumps } from "./compile";
import { graphFromDoom } from "./convert";
import { demoRooms } from "./demo";
import { convertToGraph, roomsBeforeConversion } from "./model";
import { landRoomEdit } from "./room-edits";
import { graphMap, roomsView } from "./rooms-view";

const roomMaps: [string, GameMap][] = [
  ["test map", testMap],
  ["island map", islandMap],
  ["pillar map", pillarMap],
  ["starter map", starterMap],
  ["arena map", arenaMap],
  ["shared floor demo", demoRooms],
  ...featuredMaps.map(({ title, map }): [string, GameMap] => [title, map]),
];

describe("converting a room map to linedefs and sectors", () => {
  it.each(roomMaps)("builds %s to the same bytes", (_, map) => {
    const graph = converted(map);
    expect(graph.graph).toBeDefined();
    expect(bytes(compileLumps(graph))).toEqual(bytes(compileLumps(map)));
  });

  it.each(roomMaps)("gives %s back exactly when going back", (_, map) => {
    expect(roomsBeforeConversion(converted(map))).toBe(map);
    const reopened = parseMapFile(serializeMap(converted(map)));
    expect(roomsBeforeConversion(reopened)).toEqual(map);
  });

  it("leaves a map that doesn't build as rooms and says why", () => {
    const broken: GameMap = {
      ...testMap,
      sectors: testMap.sectors.map((sector, index) =>
        index === 0 ? { ...sector, vertices: ["missing", "v1", "v2"] } : sector,
      ),
    };
    const result = convertToGraph(broken);
    expect(result).toEqual({
      problem: expect.stringMatching(/stays as rooms/),
    });
  });

  it.each(roomMaps)("shows %s as rooms with no new problems", (_, map) => {
    const kinds = (checked: GameMap) =>
      checkMap(checked)
        .map((issue) => `${issue.severity} ${issue.id.split(":")[0]}`)
        .toSorted();
    const before = kinds(map);
    expect(
      kinds(converted(map)).filter((kind) => !before.includes(kind)),
    ).toEqual([]);
  });
});

describe("saving a map's model", () => {
  it("saves a room map as version 1, as before", () => {
    const saved = JSON.parse(serializeMap(starterMap));
    expect(saved).toMatchObject({ format: "wadsmith-map", version: 1 });
    expect(saved.model).toBeUndefined();
    expect(parseMapFile(serializeMap(starterMap))).toEqual(starterMap);
  });

  it("saves a graph map as version 2 with its model, so older readers refuse it", () => {
    const map = converted(starterMap);
    const saved = JSON.parse(serializeMap(map));
    expect(saved).toMatchObject({
      format: "wadsmith-map",
      version: 2,
      model: "graph",
    });
    expect(parseMapFile(serializeMap(map))).toEqual(map);
  });

  it("reads version 2 room maps and refuses unknown models", () => {
    const text = (model: string) =>
      JSON.stringify({
        format: "wadsmith-map",
        version: 2,
        model,
        map: starterMap,
      });
    expect(parseMapFile(text("rooms"))).toEqual(starterMap);
    expect(() => parseMapFile(text("sketch"))).toThrow(/unknown model/);
    expect(() => parseMapFile(text("graph"))).toThrow(/linedefs and sectors/);
  });

  it("saves a graph map without its rooms, and shows them again from its graph", () => {
    const map = converted(demoRooms);
    const saved = JSON.parse(serializeMap(map));
    expect(Object.keys(saved.map).toSorted()).toEqual(["graph", "name"]);
    expect(Object.keys(storedMap(map)).toSorted()).toEqual(["graph", "name"]);
    const reopened = parseMapFile(JSON.stringify(saved));
    expect(reopened.graph).toEqual(map.graph);
    expect(reopened.sectors).toEqual(map.sectors);
  });

  it("keeps a stored map's graph when the episode loads it", () => {
    const entry = createMapEntry("episode", "MAP01", converted(starterMap));
    const loaded = parseStoredMap(structuredClone(entry));
    expect(loaded.broken).toBeUndefined();
    expect(loaded.map).toEqual(entry.map);
  });

  it("writes a version 2 backup only when a map keeps its graph", () => {
    const episode = { id: "e", name: "Episode", createdAt: 0 };
    const rooms = createMapEntry("e", "MAP01", starterMap);
    const graph = createMapEntry("e", "MAP02", converted(demoRooms));
    expect(JSON.parse(serializeEpisode(episode, [rooms])).version).toBe(1);
    const text = serializeEpisode(episode, [rooms, graph]);
    expect(JSON.parse(text).version).toBe(2);
    const { maps } = parseEpisodeBackup(text);
    expect(maps.map((entry) => entry.map)).toEqual([rooms.map, graph.map]);
  });
});

describe("undoing a conversion", () => {
  it("leaves a shared map as rooms, and keeps the step for later", () => {
    const history = createEditHistory({ limit: 10, groupDelay: 0 });
    const graphed = converted(starterMap);
    history.record(starterMap, graphed);
    const rooms = defined(history.undo(graphed));
    const fixed = defined(history.redoStep(rooms, { isModelFixed: true }));
    expect(fixed.isRefused).toBe(true);
    expect(fixed.map).toBe(rooms);
    expect(history.redo(rooms)?.graph).toBe(graphed.graph);
  });

  it("takes the graph away, and redoing brings it back", () => {
    const history = createEditHistory({ limit: 10, groupDelay: 0 });
    const graphed = converted(starterMap);
    history.record(starterMap, graphed);
    const undone = defined(history.undo(graphed));
    expect(undone.graph).toBeUndefined();
    expect(bytes(compileLumps(undone))).toEqual(
      bytes(compileLumps(starterMap)),
    );
    const redone = defined(history.redo(undone));
    expect(redone.graph).toBe(graphed.graph);
  });
});

describe("edits to a graph map's rooms", () => {
  const map = converted(starterMap);

  it("land in the graph", () => {
    const [room] = map.sectors;
    const edited = updateSector(map, room.id, { light: 96 });
    const landed = landRoomEdit(map, edited);
    if ("problem" in landed) throw new Error(landed.problem);
    expect(landed.map.graph?.sectors[room.id].light).toBe(96);
  });

  it("never drop the graph as a side effect", () => {
    const rooms = { ...map };
    delete rooms.graph;
    expect(landRoomEdit(map, rooms)).toEqual({
      problem: expect.stringMatching(/how the map is kept/),
    });
    expect(landRoomEdit(map, rooms, { isModelChange: true })).toEqual({
      map: rooms,
    });
  });

  it("still land on room maps", () => {
    const edited = updateSector(starterMap, starterMap.sectors[0].id, {
      light: 96,
    });
    expect(landRoomEdit(starterMap, edited)).toEqual({ map: edited });
  });
});

describe("Freedoom Phase 2 as rooms over the graph", () => {
  const iwad = resolve(
    import.meta.dirname,
    "../../../public/engine/freedoom2.wad",
  );
  const levels = (() => {
    try {
      return readMaps([{ name: "freedoom2.wad", data: readFileSync(iwad) }]);
    } catch {
      return [];
    }
  })();

  it.skipIf(levels.length === 0)(
    "shows nearly every line of all 32 maps as rooms, with no map errors",
    () => {
      let lines = 0;
      let shown = 0;
      const { names } = readWadAssets(readFileSync(iwad));
      for (const level of levels) {
        const graph = graphFromDoom(level);
        const view = roomsView(graph);
        lines += Object.keys(graph.lines).length;
        shown += view.lines.size;
        const map = graphMap(graph);
        expect(
          checkMap(map, { names }).filter(
            (issue) => issue.severity === "error",
          ),
        ).toEqual([]);
        expect(bytes(compileLumps(map))).toEqual(
          bytes(compileGraphLumps(graph)),
        );
      }
      expect(levels).toHaveLength(32);
      expect(shown / lines).toBeGreaterThan(0.99);
    },
    120_000,
  );
});

function converted(map: GameMap) {
  const result = convertToGraph(map);
  if ("problem" in result) throw new Error(result.problem);
  return result.map;
}

function bytes(lumps: Lump[]) {
  return lumps.map((lump) => [
    lump.name,
    Buffer.from(lump.data).toString("hex"),
  ]);
}
