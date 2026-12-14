import { afterEach, describe, expect, it } from "vitest";

import type { GameMap, LineAction } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { runAgentAction } from "@/lib/editor/agent-actions";
import { thingCatalog } from "@/lib/map/catalog";
import {
  addSwitchInRoom,
  addThing,
  setLineTarget,
  setRoomDoor,
  setRoomLift,
  updateLine,
  updateSector,
  updateSwitch,
} from "@/lib/map/edit";
import { theBasics } from "@/lib/map/featured/the-basics";
import { wallKey } from "@/lib/map/geometry";
import { testMap } from "@/lib/map/test-map";
import { inspectMap } from "@/lib/map/validate";

import { type DoomGame, doomKeys, keysByCode } from "./runtime";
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
} from "./test-engine";
import { RunRecorder } from "./trail";

afterEach(stopGames);

describe.skipIf(!ready)("doors and line actions in the engine", () => {
  it("opens a door from a connected switch", async () => {
    const game = await launch(playerAt(testMap, 192, 40, 90));
    await waitForPlay(game);
    expect(game.sectorCeiling(doorIndex)).toBe(doorFloor);
    await pressUse(game);
    await play(game, 2000);
    expect(game.sectorCeiling(doorIndex)).toBe(92);
  }, 30_000);

  it("opens a door with a one-time switch (special 103)", async () => {
    const once = updateSwitch(testMap, "switch-1", { once: true });
    const game = await launch(playerAt(once, 192, 40, 90));
    await waitForPlay(game);
    expect(game.sectorCeiling(doorIndex)).toBe(doorFloor);
    await pressUse(game);
    await play(game, 2000);
    expect(game.sectorCeiling(doorIndex)).toBe(92);
  }, 30_000);

  it("opens a door put in the wall two rooms share, from either room", async () => {
    const rooms: [string, unknown[] | Record<string, unknown>][] = [
      [
        "addRoom",
        {
          corners: [
            { x: 0, y: 0 },
            { x: 384, y: 0 },
            { x: 384, y: 384 },
            { x: 0, y: 384 },
          ],
        },
      ],
      ["addThing", ["player", 64, 64]],
      ["addConnectedRoom", ["Room 1", "east", 384]],
    ];
    const blank: GameMap = {
      vertices: {},
      sectors: [],
      things: [],
      switches: [],
    };
    const open = rooms.reduce(
      (map, [action, args]) => runAgentAction(map, action, args).map,
      blank,
    );
    const [, north, south] = open.sectors[0].vertices;
    const { map, result } = runAgentAction(open, "addDoor", [
      wallKey(north, south),
    ]);
    const door = map.sectors.findIndex((sector) => sector.id === result);
    expect(inspectMap(map).errors).toEqual([]);
    for (const [x, angle] of [
      [336, 0],
      [432, 180],
    ]) {
      const game = await launch(playerAt(map, x, 192, angle));
      await waitForPlay(game);
      expect(game.sectorCeiling(door)).toBe(0);
      await pressUse(game);
      await play(game, 2000);
      expect(game.sectorCeiling(door)).toBe(124);
      game.stop();
    }
  }, 60_000);

  it("ignores the use key on a switch-only door", async () => {
    const game = await launch(playerAt(testMap, 450, 160, 0));
    await waitForPlay(game);
    await pressUse(game);
    await play(game, 800);
    expect(game.sectorCeiling(doorIndex)).toBe(doorFloor);
  }, 30_000);

  it("opens a use door and closes it again", async () => {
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
    const game = await launch({
      ...map,
      switches: [],
      // A monster walking into the doorway would hold the door open.
      things: map.things.filter((thing) => thing.kind === "player"),
    });
    await waitForPlay(game);
    await pressUse(game);
    await play(game, 2000);
    expect(game.sectorCeiling(doorIndex)).toBe(92);
    await play(game, 7000, () => game.sectorCeiling(doorIndex) === doorFloor);
    expect(game.sectorCeiling(doorIndex)).toBe(doorFloor);
  }, 30_000);

  it("opens a secret door dressed as the corridor's wall", async () => {
    const map = playerAt(
      setRoomDoor(testMap, "sector-4", {
        opensBy: "use",
        closes: false,
        texture: testMap.sectors[1].wallTexture,
      }),
      450,
      160,
      0,
    );
    const game = await launch({ ...map, switches: [] });
    await waitForPlay(game);
    await pressUse(game);
    await play(game, 2000);
    expect(game.sectorCeiling(doorIndex)).toBe(92);
  }, 30_000);

  it("lets the player shoot a monster through an opened door", async () => {
    const door = defined(testMap.sectors[doorIndex].door);
    const map = playerAt(
      setRoomDoor(testMap, "sector-4", { ...door, opensBy: "use" }),
      450,
      160,
      0,
    );
    const game = await launch({ ...map, switches: [] });
    await waitForPlay(game);
    game.key(true, doomKeys.fire);
    await play(game, 1000);
    expect(game.status().kills).toBe(0);
    await pressUse(game);
    await play(game, 20_000, () => game.status().kills > 0);
    expect(game.status().kills).toBeGreaterThan(0);
  }, 30_000);

  it("runs a walk-over line on the sector it targets", async () => {
    const map = playerAt(withDoorAction("v3|v4", "walk"), 340, 160, 0);
    const game = await launch(
      updateSector(map, "sector-1", { effect: "glow" }),
    );
    await waitForPlay(game);
    expect(game.sectorCeiling(doorIndex)).toBe(doorFloor);
    game.key(true, doomKeys.up);
    await play(game, 3000, () => game.status().x > 400);
    game.key(false, doomKeys.up);
    await play(game, 4000, () => game.sectorCeiling(doorIndex) === 92);
    expect(game.sectorCeiling(doorIndex)).toBe(92);
  }, 30_000);

  it("teleports a player who crosses the line from its front", async () => {
    const teleporter = (front: string) =>
      playerAt(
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
          { front },
        ),
        340,
        160,
        0,
      );
    const across = async (map: GameMap) => {
      const game = await launch(map);
      await waitForPlay(game);
      game.key(true, doomKeys.up);
      await play(game, 3000, () => game.status().x > 420);
      game.key(false, doomKeys.up);
      const { x, y } = game.status();
      game.stop();
      return { x, y };
    };
    expect(await across(teleporter("sector-1"))).toMatchObject({
      x: 864,
      y: -32,
    });
    expect((await across(teleporter("sector-2"))).x).toBeLessThan(512);
  }, 30_000);

  it("runs a press-switch line on a solid wall", async () => {
    const map = playerAt(withDoorAction("v1|v15", "switch"), 80, 40, 90);
    const game = await launch(map);
    await waitForPlay(game);
    await pressUse(game);
    await play(game, 4000, () => game.sectorCeiling(doorIndex) === 92);
    expect(game.sectorCeiling(doorIndex)).toBe(92);
  }, 30_000);

  it("opens a locked door only after the key is picked up", async () => {
    const wall = "v13|v14";
    const locked = playerAt(
      updateLine(testMap, wall, {
        action: {
          kind: "door-open",
          trigger: "door",
          repeat: false,
          key: "red",
          tag: 0,
        },
      }),
      430,
      160,
      0,
    );
    const noKey = await launch(locked);
    await waitForPlay(noKey);
    noKey.key(true, doomKeys.up);
    await play(noKey, 800);
    noKey.key(false, doomKeys.up);
    await pressUse(noKey);
    await play(noKey, 1000);
    expect(noKey.sectorCeiling(doorIndex)).toBe(doorFloor);
    noKey.stop();

    const game = await launch(
      addThing(locked, "red-key", { x: 456, y: 160 }).map,
    );
    await waitForPlay(game);
    game.key(true, doomKeys.up);
    await play(game, 800);
    game.key(false, doomKeys.up);
    await pressUse(game);
    await play(game, 4000, () => game.sectorCeiling(doorIndex) === 92);
    expect(game.sectorCeiling(doorIndex)).toBe(92);
  }, 40_000);
});

function withDoorAction(wall: string, trigger: LineAction["trigger"]) {
  return setLineTarget(
    updateLine(testMap, wall, {
      action: { kind: "door-open", trigger, repeat: false, tag: 0 },
    }),
    wall,
    "sector-4",
  );
}

describe.skipIf(!ready)("The Basics in the engine", () => {
  const quiet: GameMap = {
    ...theBasics,
    things: theBasics.things.filter(
      (thing) => thingCatalog[thing.kind].category !== "enemy",
    ),
  };
  const room = (name: string) =>
    theBasics.sectors.findIndex((sector) => sector.name === name);
  const blueKey = 1;

  async function walk(game: DoomGame, code: string, done: () => boolean) {
    const key = keysByCode[code];
    game.key(true, key);
    await play(game, 8000, done);
    game.key(false, key);
  }

  it("opens the first door by walking up to it and pressing use", async () => {
    const game = await launch(quiet);
    await waitForPlay(game);
    const door = room("First door");
    const closed = game.sectorCeiling(door);
    await walk(game, "KeyW", () => game.status().x > 220);
    await pressUse(game);
    await play(game, 2000, () => game.sectorCeiling(door) > closed + 64);
    await walk(game, "KeyW", () => game.status().x > 320);
    expect(game.status().x).toBeGreaterThan(320);
  }, 40_000);

  it("opens the blue door only with the key from the pedestal", async () => {
    const door = room("Blue door");
    const shut = await launch(playerAt(quiet, 936, 128, 0));
    await waitForPlay(shut);
    const closed = shut.sectorCeiling(door);
    await pressUse(shut);
    await play(shut, 1500);
    expect(shut.sectorCeiling(door)).toBe(closed);
    shut.stop();

    const game = await launch(playerAt(quiet, 720, 152, 0));
    await waitForPlay(game);
    await walk(game, "KeyW", () => game.status().x > 936);
    expect(game.status().keys & blueKey).toBe(blueKey);
    await pressUse(game);
    await play(game, 2000, () => game.sectorCeiling(door) > closed + 64);
    await walk(game, "KeyW", () => game.status().x > 1024);
    expect(game.status().x).toBeGreaterThan(1024);
  }, 40_000);

  it("rides the lift up to the ledge", async () => {
    const game = await launch(playerAt(quiet, 1148, 64, 0));
    await waitForPlay(game);
    const lift = room("Lift");
    const raised = game.sectorFloor(lift);
    await pressUse(game);
    await play(game, 1200);
    expect(game.sectorFloor(lift)).toBeLessThan(raised);
    await walk(game, "KeyW", () => game.status().x > 1212);
    await play(game, 4500);
    await walk(game, "KeyA", () => game.status().y > 0);
    expect(game.status().y).toBeGreaterThan(0);
  }, 40_000);

  it("opens the odd wall on the ledge into the secret", async () => {
    const game = await launch(playerAt(quiet, 1088, -64, 90));
    await waitForPlay(game);
    await pressUse(game);
    await play(game, 1500);
    await walk(
      game,
      "KeyW",
      () => game.status().armor > 0 && game.status().secrets > 0,
    );
    expect(game.status().armor).toBeGreaterThan(0);
    expect(game.status().secrets).toBe(1);
  }, 40_000);

  it("opens the exit door and ends at the exit switch", async () => {
    const game = await launch(playerAt(quiet, 1208, -32, 0));
    await waitForPlay(game);
    const door = room("Exit door");
    const closed = game.sectorCeiling(door);
    await pressUse(game);
    await play(game, 2000, () => game.sectorCeiling(door) > closed + 56);
    await walk(game, "KeyW", () => game.status().x > 1384);
    await pressUse(game);
    await play(game, 3000, () => !game.status().inLevel);
    expect(game.status().inLevel).toBe(false);
    // The trail ends with how the level stood at the exit.
    const recorder = new RunRecorder();
    const trail = game.takeTrail();
    if (trail) recorder.add(trail);
    const result = recorder.run()?.result;
    expect(result?.tics).toBeGreaterThan(35);
    expect(result).toMatchObject({ kills: 0, totalKills: 0 });
    expect(result?.totalSecrets).toBe(game.status().totalSecrets);
  }, 40_000);

  it("traps the player on a raised lift with low headroom and lets them off once raised", async () => {
    const trapped: GameMap = {
      name: "Trapped lift",
      vertices: {
        v1: { x: 0, y: 0 },
        v2: { x: 96, y: 0 },
        v3: { x: 160, y: 0 },
        v4: { x: 256, y: 0 },
        v5: { x: 256, y: 192 },
        v6: { x: 0, y: 192 },
        v7: { x: 96, y: -64 },
        v8: { x: 160, y: -64 },
        v9: { x: 0, y: -192 },
        v10: { x: 256, y: -192 },
        v11: { x: 256, y: -64 },
        v12: { x: 0, y: -64 },
      },
      sectors: [
        {
          id: "room-1",
          name: "Room 1",
          vertices: ["v1", "v2", "v3", "v4", "v5", "v6"],
          floor: 0,
          ceiling: 128,
          light: 176,
          floorTexture: "FLOOR4_8",
          ceilingTexture: "CEIL3_5",
          wallTexture: "STARTAN3",
        },
        {
          id: "lift",
          name: "Room 4",
          vertices: ["v7", "v8", "v3", "v2"],
          floor: 128,
          ceiling: 256,
          light: 176,
          floorTexture: "FLAT20",
          ceilingTexture: "CEIL3_5",
          wallTexture: "PLAT1",
          tag: 1,
        },
        {
          id: "ledge",
          name: "Room 5",
          vertices: ["v9", "v10", "v11", "v8", "v7", "v12"],
          floor: 128,
          ceiling: 256,
          light: 176,
          floorTexture: "FLOOR4_8",
          ceilingTexture: "CEIL3_5",
          wallTexture: "STARTAN3",
        },
      ],
      things: [{ id: "player-1", kind: "player", x: 128, y: 36, angle: 90 }],
      switches: [],
      lines: {
        [wallKey("v2", "v3")]: {
          front: "room-1",
          action: { kind: "lift", trigger: "switch", repeat: true, tag: 1 },
        },
      },
    };
    const rideAndStepOff = async (map: GameMap) => {
      const game = await launch(map);
      await waitForPlay(game);
      await pressUse(game);
      await play(game, 3000, () => game.sectorFloor(1) === 0);
      expect(game.sectorFloor(1)).toBe(0);
      await walk(game, "KeyW", () => game.status().y > 32);
      await play(game, 6000, () => game.sectorFloor(1) === 128);
      expect(game.sectorFloor(1)).toBe(128);
      await walk(game, "KeyS", () => game.status().y < -16);
      const result = { y: game.status().y, floor: game.sectorFloor(1) };
      game.stop();
      return result;
    };

    expect(inspectMap(trapped).warnings.map((item) => item.id)).toEqual([
      "lift-headroom:lift",
      "lift-trap:lift",
    ]);
    const stuck = await rideAndStepOff(trapped);
    expect(stuck.y).toBeGreaterThan(0);

    const fixed = updateSector(trapped, "room-1", { ceiling: 256 });
    expect(inspectMap(fixed).warnings).toEqual([]);
    const free = await rideAndStepOff(fixed);
    expect(free.y).toBeLessThan(-16);
  }, 60_000);

  it("rides a lift room made from the room panel and lowers to a custom low height", async () => {
    const base: GameMap = {
      name: "Room lift",
      vertices: {
        v1: { x: 0, y: 0 },
        v2: { x: 96, y: 0 },
        v3: { x: 160, y: 0 },
        v4: { x: 256, y: 0 },
        v5: { x: 256, y: 192 },
        v6: { x: 0, y: 192 },
        v7: { x: 96, y: -64 },
        v8: { x: 160, y: -64 },
        v9: { x: 0, y: -192 },
        v10: { x: 256, y: -192 },
        v11: { x: 256, y: -64 },
        v12: { x: 0, y: -64 },
      },
      sectors: [
        {
          id: "room-1",
          name: "Room 1",
          vertices: ["v1", "v2", "v3", "v4", "v5", "v6"],
          floor: 0,
          ceiling: 256,
          light: 176,
          floorTexture: "FLOOR4_8",
          ceilingTexture: "CEIL3_5",
          wallTexture: "STARTAN3",
        },
        {
          id: "lift",
          name: "Room 4",
          vertices: ["v7", "v8", "v3", "v2"],
          floor: 128,
          ceiling: 256,
          light: 176,
          floorTexture: "FLAT20",
          ceilingTexture: "CEIL3_5",
          wallTexture: "PLAT1",
        },
        {
          id: "ledge",
          name: "Room 5",
          vertices: ["v9", "v10", "v11", "v8", "v7", "v12"],
          floor: 128,
          ceiling: 256,
          light: 176,
          floorTexture: "FLOOR4_8",
          ceilingTexture: "CEIL3_5",
          wallTexture: "STARTAN3",
        },
      ],
      things: [{ id: "player-1", kind: "player", x: 128, y: 36, angle: 90 }],
      switches: [],
    };
    const useLift = setRoomLift(base, "lift", { trigger: "use", repeat: true });
    const game = await launch(useLift);
    await waitForPlay(game);
    await pressUse(game);
    await play(game, 3000, () => game.sectorFloor(1) === 0);
    expect(game.sectorFloor(1)).toBe(0);
    await walk(game, "KeyW", () => game.status().y > 32);
    await play(game, 6000, () => game.sectorFloor(1) === 128);
    expect(game.sectorFloor(1)).toBe(128);
    await walk(game, "KeyW", () => game.status().y > 96);
    expect(game.status().y).toBeGreaterThan(96);
    game.stop();

    const customLow = setRoomLift(base, "lift", {
      trigger: "use",
      repeat: true,
      low: -64,
    });
    const deepGame = await launch(customLow);
    await waitForPlay(deepGame);
    await pressUse(deepGame);
    await play(deepGame, 4000, () => deepGame.sectorFloor(1) === -64);
    expect(deepGame.sectorFloor(1)).toBe(-64);
    deepGame.stop();

    const switchLift = defined(
      addSwitchInRoom(
        setRoomLift(updateSector(base, "room-1", { ceiling: 128 }), "lift", {
          trigger: "switch",
          repeat: true,
        }),
        "room-1",
        "lift",
      ),
    ).map;
    expect(inspectMap(switchLift).warnings.map((item) => item.id)).toEqual([
      "lift-headroom:lift",
      "lift-trap:lift",
    ]);
  }, 60_000);
});
