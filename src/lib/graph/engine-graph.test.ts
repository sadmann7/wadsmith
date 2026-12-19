import { afterEach, describe, expect, it } from "vitest";

import type { DoomGame } from "@/lib/engine/runtime";

import { defined } from "@/lib/defined";
import { keysByCode } from "@/lib/engine/runtime";
import {
  launch,
  play,
  ready,
  stopGames,
  waitForPlay,
} from "@/lib/engine/test-engine";
import { compileMap } from "@/lib/wad/compile";

import { joinSectors, moveSector, updateSector } from "./commands";
import { compileGraph } from "./compile";
import { graphFromRooms } from "./convert";
import { demoRooms } from "./demo";
import { readMapDocument } from "./document";
import { commit, startHistory, undo } from "./history";
import { sectorRegions } from "./regions";
import { serializeGraph } from "./storage";

afterEach(stopGames);

const west = 1;
const east = 2;

const floors = (game: DoomGame, ...sectors: number[]) =>
  sectors.map((sector) => game.sectorFloor(sector));

describe.skipIf(!ready)("a shared floor in the engine", () => {
  it("stops each room-model platform at its own lowest neighbor", async () => {
    const game = await crossTrigger(compileMap(demoRooms));
    expect(floors(game, west, east)).toEqual([0, -96]);
  }, 60_000);

  it("lowers both regions of a joined sector to its remote control sector after edit, undo and save", async () => {
    let history = startHistory(graphFromRooms(demoRooms));
    history = commit(
      history,
      defined(joinSectors(history.present, ["s2", "s3"])),
    );
    history = commit(
      history,
      moveSector(history.present, "s2", { x: 0, y: 16 }),
    );
    history = commit(
      history,
      updateSector(history.present, "s2", { floor: 48 }),
    );
    history = undo(undo(history));
    const saved = readMapDocument(serializeGraph(history.present));
    expect(saved.source).toBe("graph");
    expect(saved.graph).toEqual(history.present);

    expect(sectorRegions(saved.graph).get("s2")).toHaveLength(2);
    expect(saved.graph.sectors.s2.floor).toBe(64);

    const game = await crossTrigger(compileGraph(saved.graph));
    expect(floors(game, west)).toEqual([-96]);
  }, 60_000);
});

// Walks east from the start over the walk-over line at x 160.
async function crossTrigger(wad: Uint8Array) {
  const game = await launch(wad);
  await waitForPlay(game);
  const key = keysByCode.KeyW;
  game.key(true, key);
  await play(game, 4000, () => game.status().x > 200);
  game.key(false, key);
  await play(game, 8000);
  return game;
}
