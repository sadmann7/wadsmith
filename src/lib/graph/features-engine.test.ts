import { afterEach, describe, expect, it } from "vitest";

import type { DoomGame } from "@/lib/engine/runtime";
import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { runAgentAction } from "@/lib/editor/agent-actions";
import { doomKeys } from "@/lib/engine/runtime";
import {
  doorFloor,
  doorIndex,
  launch,
  play,
  playerAt,
  pressUse,
  ready,
  stopGames,
  waitForPlay,
} from "@/lib/engine/test-engine";
import { pressesOf } from "@/lib/engine/test-presses";
import { thingCatalog } from "@/lib/map/catalog";
import {
  addThing,
  setLineTarget,
  setRoomDoor,
  setRoomLift,
  updateLine,
} from "@/lib/map/edit";
import { featuredMaps } from "@/lib/map/featured";
import { testMap } from "@/lib/map/test-map";
import { addWallDoor } from "@/lib/map/wall-door";
import { compileLumps, compileMap } from "@/lib/wad/compile";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import { liftMap, twoRooms } from "./test-maps";
import { graphTwin, sectorShapes } from "./test-twin";

afterEach(stopGames);

type Script = (
  game: DoomGame,
  step: (ms: number) => Promise<void>,
) => Promise<void>;

type Frame = [number, number, boolean, number, [number, number][]];

const quiet = (map: GameMap): GameMap => ({
  ...map,
  things: map.things.filter(
    (thing) => thingCatalog[thing.kind].category !== "enemy",
  ),
});

describe.skipIf(!ready)(
  "doors, lifts and switches on linedefs and sectors in the engine",
  () => {
    for (const featured of featuredMaps) {
      for (const press of pressesOf(quiet(featured.map))) {
        it(`plays ${featured.title} the same: ${press.label}`, async () => {
          let isDone = false;
          const twin = graphTwin(press.map);
          for (const map of [press.map, twin]) {
            const game = await launch(compileMap(map));
            await waitForPlay(game);
            const before = press.height(game);
            await pressUse(game);
            await play(game, 6000, () => press.done(game, before));
            isDone = press.done(game, before);
            game.stop();
            expect(isDone).toBe(true);
          }
          const seen = await bothWays(press.map, async (game, step) => {
            await use(game, step);
            await step(4000);
          });
          expect(
            new Set(seen.map((line) => JSON.stringify(line[4]))).size,
          ).toBeGreaterThan(press.label.startsWith("exit") ? 0 : 1);
        }, 60_000);
      }
    }

    it("opens a door from its switch", async () => {
      const seen = await bothWays(
        playerAt(testMap, 192, 40, 90),
        async (game, step) => {
          await use(game, step);
          await step(2000);
        },
      );
      expect(seen[0][4][doorIndex][1]).toBe(doorFloor);
      expect(defined(seen.at(-1))[4][doorIndex][1]).toBe(92);
    }, 60_000);

    it("opens a use door, which closes again", async () => {
      const door = defined(testMap.sectors[doorIndex].door);
      const map = playerAt(
        setRoomDoor(testMap, "sector-4", {
          ...door,
          opensBy: "use",
          closes: true,
        }),
        450,
        160,
        0,
      );
      const seen = await bothWays(
        {
          ...map,
          switches: [],
          things: map.things.filter((thing) => thing.kind === "player"),
        },
        async (game, step) => {
          await use(game, step);
          await step(9000);
        },
      );
      const heights = seen.map((line) => line[4][doorIndex][1]);
      expect(heights[0]).toBe(doorFloor);
      expect(Math.max(...heights)).toBe(92);
      expect(heights.at(-1)).toBe(doorFloor);
    }, 60_000);

    it("opens a door made in a shared wall from either room", async () => {
      const made = addWallDoor(twoRooms, "v2|v3", {
        opensBy: "use",
        closes: true,
        texture: "BIGDOOR2",
      });
      if (!("map" in made)) throw new Error("No door.");
      for (const [x, angle] of [
        [330, 0],
        [420, 180],
      ]) {
        const seen = await bothWays(
          playerAt(made.map, x, 160, angle),
          async (game, step) => {
            await use(game, step);
            await step(3000);
          },
        );
        const index = made.map.sectors.findIndex((room) => room.id === made.id);
        expect(seen[0][4][index][1]).toBe(0);
        expect(Math.max(...seen.map((line) => line[4][index][1]))).toBe(124);
      }
    }, 120_000);

    it("lowers a lift to use, to its neighbor and to a low height of its own", async () => {
      for (const low of [undefined, -64]) {
        const seen = await bothWays(
          setRoomLift(liftMap, "lift", {
            trigger: "use",
            repeat: true,
            ...(low === undefined ? {} : { low }),
          }),
          async (game, step) => {
            await use(game, step);
            await step(8000);
          },
        );
        const floors = seen.map((line) => line[4][1][0]);
        expect(floors[0]).toBe(128);
        expect(Math.min(...floors)).toBe(low ?? 0);
        expect(floors.at(-1)).toBe(128);
      }
    }, 120_000);

    it("lowers a lift the player walks onto", async () => {
      const seen = await bothWays(
        playerAt(
          setRoomLift(liftMap, "lift", { trigger: "walk", repeat: true }),
          128,
          -128,
          270,
        ),
        async (game, step) => {
          game.key(true, doomKeys.up);
          await step(1500);
          game.key(false, doomKeys.up);
          await step(6000);
        },
      );
      const floors = seen.map((line) => line[4][1][0]);
      expect(Math.min(...floors)).toBe(0);
    }, 60_000);

    it("ends the level at an exit switch put on a wall", async () => {
      const { map } = runAgentAction(testMap, "setLineAction", [
        "v1|v6",
        "exit",
      ]);
      const press = defined(
        pressesOf(quiet(map)).find((item) => item.label.startsWith("exit")),
      );
      const seen = await bothWays(press.map, async (game, step) => {
        await use(game, step);
        await step(3000);
      });
      expect(seen[0][2]).toBe(true);
      expect(defined(seen.at(-1))[2]).toBe(false);
    }, 60_000);

    it("teleports a player who crosses the line", async () => {
      const map = playerAt(
        updateLine(
          setLineTarget(
            updateLine(
              addThing(testMap, "teleport-destination", { x: 864, y: 32 }).map,
              "v3|v4",
              {
                action: {
                  kind: "teleport",
                  trigger: "walk",
                  repeat: true,
                  tag: 0,
                },
              },
            ),
            "v3|v4",
            "sector-3",
          ),
          "v3|v4",
          { front: "sector-1" },
        ),
        340,
        160,
        0,
      );
      const seen = await bothWays(map, async (game, step) => {
        game.key(true, doomKeys.up);
        await step(1500);
        game.key(false, doomKeys.up);
        await step(500);
      });
      expect(seen.some((line) => line[0] === 864 && line[1] === -32)).toBe(
        true,
      );
    }, 60_000);
  },
);

// The same script on the map as rooms and as linedefs and sectors with its
// doors, lifts and switches added as room edits. The two builds number their
// sectors differently, so the second is read in the first's order.
async function bothWays(map: GameMap, script: Script) {
  const rooms = await run(map, script);
  const graph = await run(graphTwin(map), script);
  expect(graph.shapes.toSorted()).toEqual(rooms.shapes.toSorted());
  expect(graph.tics).toEqual(rooms.tics);
  const left = graph.shapes.map((shape, index) => ({ shape, index }));
  const order = rooms.shapes.map((shape) => {
    const at = left.findIndex((item) => item.shape === shape);
    return left.splice(at, 1)[0].index;
  });
  expect(
    graph.seen.map(([x, y, inLevel, health, sectors]) => [
      x,
      y,
      inLevel,
      health,
      order.map((index) => sectors[index]),
    ]),
  ).toEqual(rooms.seen);
  return rooms.seen;
}

const ticRate = 35;

// Plays a map with a script and notes the player and every sector's heights
// on each game tic, so two runs line up whatever the clock did between tics.
async function run(map: GameMap, script: Script) {
  const lumps = compileLumps(map);
  const [built] = readMaps([{ name: "built.wad", data: packWad(lumps) }]);
  const game = await launch(compileMap(map));
  await waitForPlay(game);
  const seen: Frame[] = [];
  const tics: number[] = [];
  const start = game.gameTic();
  const note = () => {
    const { x, y, inLevel, health } = game.status();
    tics.push(game.gameTic() - start);
    seen.push([
      Math.round(x),
      Math.round(y),
      inLevel,
      health,
      built.sectors.map((_, index) => [
        game.sectorFloor(index),
        game.sectorCeiling(index),
      ]),
    ]);
  };
  note();
  await script(game, async (ms) => {
    const until = game.gameTic() + Math.round((ms * ticRate) / 1000);
    let last = game.gameTic();
    while (last < until && game.status().inLevel) {
      await play(game, 5);
      if (game.gameTic() === last) continue;
      last = game.gameTic();
      note();
    }
  });
  game.stop();
  return { seen, tics, shapes: sectorShapes(lumps) };
}

async function use(game: DoomGame, step: (ms: number) => Promise<void>) {
  game.key(true, doomKeys.use);
  await step(150);
  game.key(false, doomKeys.use);
}
