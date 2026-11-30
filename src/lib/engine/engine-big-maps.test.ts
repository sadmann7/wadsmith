import { afterEach, describe, expect, it } from "vitest";

import { denseGrid } from "@/lib/map/test-grid";

import { doomKeys } from "./runtime";
import { launch, play, ready, stopGames, waitForPlay } from "./test-engine";

afterEach(stopGames);

describe.skipIf(!ready)("dense maps in the engine", () => {
  it.each([
    { label: "past vanilla's blockmap", rooms: 100, size: 64 },
    { label: "with no blockmap of its own", rooms: 100, size: 128 },
  ])(
    "plays a map $label and stops at its walls",
    async ({ rooms, size }) => {
      const game = await launch(denseGrid(rooms, size, "boom"));
      await waitForPlay(game);
      expect(game.status().inLevel).toBe(true);
      game.key(true, doomKeys.up);
      await play(game, 1500);
      game.key(false, doomKeys.up);
      expect(game.status().x).toBeGreaterThanOrEqual(16);
      expect(game.status().x).toBeLessThan(32);
    },
    60_000,
  );
});
