import { describe, expect, it } from "vitest";

import {
  endsGame,
  engineSlot,
  games,
  lumpSlotIndex,
  playSlotIndex,
  slotCount,
  slotName,
  statusIndex,
  statusSlot,
  warpArgs,
} from "./game";

describe("game slots", () => {
  it("counts the slots each game has", () => {
    expect(slotCount(games.doom2)).toBe(32);
    expect(slotCount(games.doom)).toBe(36);
    expect(slotCount({ ...games.doom, episodes: 3 })).toBe(27);
  });

  it("plays a Doom 1 game's slots as episodes and maps", () => {
    expect(engineSlot("MAP01", games.doom2)).toBe("MAP01");
    expect(engineSlot("MAP01", games.doom)).toBe("E1M1");
    expect(engineSlot("MAP09", games.doom)).toBe("E1M9");
    expect(engineSlot("MAP10", games.doom)).toBe("E2M1");
    expect(engineSlot("MAP36", games.doom)).toBe("E4M9");
    expect(slotName(14, true)).toBe("E2M5");
    expect(slotName(14, false)).toBe("MAP14");
    expect(lumpSlotIndex("E2M5")).toBe(14);
    expect(lumpSlotIndex("MAP14")).toBe(14);
    expect(lumpSlotIndex("THINGS")).toBeNull();
    expect(playSlotIndex("MAP02", games.doom2)).toBe(2);
    expect(playSlotIndex("MAP12", games.doom2)).toBe(12);
    expect(playSlotIndex("MAP33", games.doom2)).toBe(1);
    expect(playSlotIndex("MAP10", games.doom)).toBe(10);
    expect(playSlotIndex("E2M3", games.doom)).toBe(12);
    expect(playSlotIndex("MAP30", { ...games.doom, episodes: 3 })).toBe(1);
    expect(playSlotIndex("THINGS", games.doom2)).toBe(1);
  });

  it("knows the maps the engine ends the game on", () => {
    expect(endsGame("MAP30")).toBe(true);
    expect(endsGame("E1M8")).toBe(true);
    expect(endsGame("E4M8")).toBe(true);
    expect(endsGame("E1M9")).toBe(false);
    expect(endsGame("MAP07")).toBe(false);
  });

  it("warps and reads the engine's position the game's way", () => {
    expect(warpArgs(games.doom2, 14)).toEqual(["-warp", "14"]);
    expect(warpArgs(games.doom, 14)).toEqual(["-warp", "2", "5"]);
    expect(statusIndex(games.doom2, 0, 7)).toBe(7);
    expect(statusIndex(games.doom, 3, 2)).toBe(20);
    expect(statusSlot(games.doom2, 0, 7)).toBe("MAP07");
    expect(statusSlot(games.doom, 3, 2)).toBe("E3M2");
  });
});
