import { afterEach, describe, expect, it } from "vitest";

import type { GameMap, LineActionKind } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { runAgentAction } from "@/lib/editor/agent-actions";
import { thingCatalog } from "@/lib/map/catalog";
import { addSwitchInRoom, updateSwitch } from "@/lib/map/edit";
import { featuredMaps } from "@/lib/map/featured";
import { cinderChapel } from "@/lib/map/featured/cinder-chapel";
import { theBasics } from "@/lib/map/featured/the-basics";
import { starterMap } from "@/lib/map/starter-map";
import { testMap } from "@/lib/map/test-map";
import { compileEpisode } from "@/lib/wad/compile";

import { doomKeys } from "./runtime";
import {
  launch,
  play,
  pressUse,
  ready,
  stopGames,
  waitForPlay,
} from "./test-engine";
import { pressesOf } from "./test-presses";

afterEach(stopGames);

describe.skipIf(!ready)("featured maps in the engine", () => {
  for (const featured of featuredMaps) {
    const quiet: GameMap = {
      ...featured.map,
      things: featured.map.things.filter(
        (thing) => thingCatalog[thing.kind].category !== "enemy",
      ),
    };
    for (const press of pressesOf(quiet)) {
      it(`${featured.title}: ${press.label}`, async () => {
        const game = await launch(press.map);
        await waitForPlay(game);
        const before = press.height(game);
        await pressUse(game);
        await play(game, 6000, () => press.done(game, before));
        expect(press.done(game, before)).toBe(true);
      }, 30_000);
    }
  }
});

describe.skipIf(!ready)("Cinder Chapel's lava", () => {
  it.each([
    { from: "the middle of the lava", x: -300, backsUp: false },
    { from: "against a raised causeway", x: -81, backsUp: true },
  ])(
    "lifts the player out from $from",
    async ({ x, backsUp }) => {
      const game = await launch({
        ...cinderChapel,
        things: cinderChapel.things
          .filter((thing) => thing.kind === "player")
          .map((thing) => ({ ...thing, x, y: 400, angle: 0 })),
      });
      await waitForPlay(game);
      await play(game, 4000);
      if (backsUp) {
        game.key(true, doomKeys.down);
        await play(game, 400);
        game.key(false, doomKeys.down);
      }
      game.key(true, doomKeys.up);
      await play(game, 4000, () => game.status().x > -48);
      game.key(false, doomKeys.up);
      await play(game, 4000);
      const { health } = game.status();
      expect(Math.abs(game.status().x)).toBeLessThan(64);
      expect(health).toBeGreaterThan(0);
      await play(game, 2000);
      expect(game.status().health).toBe(health);
    },
    30_000,
  );
});

describe.skipIf(!ready)("fast actions in the engine", () => {
  it("lowers a fast lift sooner than a lift", async () => {
    const featured = defined(
      featuredMaps.find((item) =>
        Object.values(item.map.lines ?? {}).some(
          (line) => line.action?.kind === "lift",
        ),
      ),
    );
    const lifts = (kind: LineActionKind): GameMap => ({
      ...featured.map,
      lines: Object.fromEntries(
        Object.entries(featured.map.lines ?? {}).map(([wall, line]) => [
          wall,
          line.action?.kind === "lift"
            ? { ...line, action: { ...line.action, kind } }
            : line,
        ]),
      ),
    });
    expect(await ticsToFinish(lifts("lift-fast"), "pressing")).toBeLessThan(
      await ticsToFinish(lifts("lift"), "pressing"),
    );
  }, 60_000);

  it("opens a fast door sooner than a door", async () => {
    const featured = defined(
      featuredMaps.find((item) =>
        item.map.switches.some((entry) => entry.door !== null),
      ),
    );
    const doors = (fast: boolean): GameMap => ({
      ...featured.map,
      sectors: featured.map.sectors.map((sector) =>
        sector.door ? { ...sector, door: { ...sector.door, fast } } : sector,
      ),
    });
    expect(await ticsToFinish(doors(true), "switch opens")).toBeLessThan(
      await ticsToFinish(doors(false), "switch opens"),
    );
  }, 60_000);
});

describe.skipIf(!ready)("floor and ceiling actions in the engine", () => {
  const withLift = (kind: LineActionKind): GameMap => ({
    ...theBasics,
    lines: Object.fromEntries(
      Object.entries(theBasics.lines ?? {}).map(([wall, line]) => [
        wall,
        line.action?.kind === "lift"
          ? { ...line, action: { ...line.action, kind, repeat: false } }
          : line,
      ]),
    ),
  });

  it.each<[LineActionKind, string]>([
    ["ceiling-lower", "pressing lowers the ceiling"],
    ["crusher", "pressing lowers the ceiling"],
    ["floor-crush", "pressing raises"],
    ["stairs", "pressing builds stairs"],
    ["stairs-fast", "pressing builds stairs"],
    ["floor-raise-512", "pressing raises"],
  ])(
    "moves the sector a %s switch targets",
    async (kind, label) => {
      expect(await ticsToFinish(withLift(kind), label)).toBeGreaterThan(0);
    },
    30_000,
  );
});

describe.skipIf(!ready)("switch exits in the engine", () => {
  it.each(["exit", "exit-secret"] as const)(
    "ends the level when the player presses a new %s switch",
    async (exit) => {
      const added = defined(addSwitchInRoom(testMap, "sector-3", null));
      const map = updateSwitch(added.map, added.id, { exit });
      expect(await ticsToFinish(map, "exit switch")).toBeGreaterThan(0);
    },
    30_000,
  );

  it("ends the level from the switch an exit puts on a wall", async () => {
    const { map } = runAgentAction(testMap, "setLineAction", ["v1|v6", "exit"]);
    expect(map.switches.at(-1)?.texture).toBe("SW1EXIT");
    expect(await ticsToFinish(map, "exit switch")).toBeGreaterThan(0);
  }, 30_000);
});

async function ticsToFinish(map: GameMap, label: string) {
  const quiet: GameMap = {
    ...map,
    things: map.things.filter(
      (thing) => thingCatalog[thing.kind].category !== "enemy",
    ),
  };
  const press = defined(
    pressesOf(quiet).find((item) => item.label.startsWith(label)),
  );
  const game = await launch(press.map);
  await waitForPlay(game);
  const before = press.height(game);
  const start = game.gameTic();
  await pressUse(game);
  await play(game, 6000, () => press.done(game, before));
  expect(press.done(game, before)).toBe(true);
  return game.gameTic() - start;
}

describe.skipIf(!ready)("an episode in the engine", () => {
  it("moves on to the next map after the tally screen", async () => {
    const [first] = featuredMaps;
    const quiet: GameMap = {
      ...first.map,
      things: first.map.things.filter(
        (thing) => thingCatalog[thing.kind].category !== "enemy",
      ),
    };
    const exit = defined(
      pressesOf(quiet).find((press) => press.label.startsWith("exit")),
    );
    const game = await launch(
      compileEpisode([
        { slot: "MAP01", map: exit.map },
        { slot: "MAP02", map: starterMap },
      ]),
    );
    await waitForPlay(game);
    expect(game.status().map).toBe(1);
    await pressUse(game);
    await play(game, 6000, () => !game.status().inLevel);
    expect(game.status()).toMatchObject({ inLevel: false, map: 1 });
    await play(game, 8000, () => {
      if (game.status().inLevel) return true;
      game.key(game.gameTic() % 8 < 4, doomKeys.use);
      return false;
    });
    game.key(false, doomKeys.use);
    expect(game.status()).toMatchObject({ inLevel: true, map: 2 });
  }, 30_000);
});
