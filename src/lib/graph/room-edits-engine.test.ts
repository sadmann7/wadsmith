import { afterEach, describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { keysByCode } from "@/lib/engine/runtime";
import {
  launch,
  play,
  ready,
  stopGames,
  waitForPlay,
} from "@/lib/engine/test-engine";
import { updateSector } from "@/lib/map/edit";
import { drawLines, joinRooms } from "@/lib/map/reshape";
import { starterMap } from "@/lib/map/starter-map";
import { parseMapFile, serializeMap } from "@/lib/map/storage";
import { compileLumps, compileMap } from "@/lib/wad/compile";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import { convertToGraph } from "./model";
import { landRoomEdit } from "./room-edits";

afterEach(stopGames);

describe.skipIf(!ready)(
  "room edits on linedefs and sectors in the engine",
  () => {
    it("keeps light, textures, a split and a join through save, reopen and play", async () => {
      const converted = convertToGraph(starterMap);
      if ("problem" in converted) throw new Error(converted.problem);
      let map = converted.map;
      const landing = defined(
        map.sectors.find((room) => room.name === "Landing"),
      );
      const control = defined(
        map.sectors.find((room) => room.name === "Control room"),
      );

      map = edit(map, updateSector(map, landing.id, { light: 96 }));
      map = edit(map, updateSector(map, landing.id, { wallTexture: "BROWN1" }));
      map = edit(map, updateSector(map, control.id, { floor: -16 }));

      const corners = control.vertices.map((id) => map.vertices[id]);
      const west = Math.min(...corners.map((point) => point.x));
      const north = Math.min(...corners.map((point) => point.y));
      const south = Math.max(...corners.map((point) => point.y));
      const cut = drawLines(
        map,
        [
          { x: west + 48, y: north },
          { x: west + 48, y: south },
        ],
        1,
        "split",
      );
      const split = edit(map, cut?.map);
      expect(split.sectors).toHaveLength(map.sectors.length + 1);
      const halves = split.sectors.filter(
        (room) =>
          room.id === control.id ||
          !map.sectors.some((old) => old.id === room.id),
      );
      expect(halves).toHaveLength(2);
      map = edit(
        split,
        joinRooms(
          split,
          halves.map((room) => room.id),
        )?.map,
      );
      expect(map.sectors).toHaveLength(split.sectors.length - 1);

      const reopened = parseMapFile(serializeMap(map));
      expect(reopened.graph).toEqual(map.graph);
      const [built] = readMaps([
        { name: "built.wad", data: packWad(compileLumps(reopened, "MAP01")) },
      ]);
      expect(built.sectors.some((sector) => sector.light === 96)).toBe(true);
      expect(built.sides.some((side) => side.middle === "BROWN1")).toBe(true);
      const controlIndex = Object.keys(defined(reopened.graph).sectors).indexOf(
        defined(reopened.sectors.find((room) => room.floor === -16)).id,
      );
      expect(built.sectors[controlIndex].floor).toBe(-16);

      const game = await launch(compileMap(reopened));
      await waitForPlay(game);
      const start = game.status();
      game.key(true, keysByCode.KeyW);
      await play(game, 2000);
      game.key(false, keysByCode.KeyW);
      expect(game.status()).not.toEqual(start);
      expect(game.sectorFloor(controlIndex)).toBe(-16);
    }, 120_000);
  },
);

function edit(before: GameMap, after: GameMap | null | undefined) {
  const landed = landRoomEdit(before, defined(after));
  if ("problem" in landed) throw new Error(landed.problem);
  return landed.map;
}
