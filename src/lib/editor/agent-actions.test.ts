import { afterEach, describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import {
  launch,
  ready,
  stopGames,
  waitForPlay,
} from "@/lib/engine/test-engine";
import { arenaMap } from "@/lib/map/arena-map";
import { checkMap } from "@/lib/map/checks";
import { defaultDoor, setRoomDoor } from "@/lib/map/edit";
import { wallKey } from "@/lib/map/geometry";
import { parseMapFile, serializeMap } from "@/lib/map/storage";
import { testMap } from "@/lib/map/test-map";
import { freedoomNames } from "@/lib/map/textures";
import { compileMap } from "@/lib/wad/compile";

import {
  agentActionNames,
  agentActions,
  runAgentAction,
} from "./agent-actions";

const blank: GameMap = { vertices: {}, sectors: [], things: [], switches: [] };

const errorsOf = (map: GameMap) =>
  checkMap(map).filter((issue) => issue.severity === "error");

afterEach(stopGames);

describe("agent actions", () => {
  it("builds a playable map from nothing", () => {
    const { map, results } = firstRooms();
    expect(results[0]).toBe("sector-1");
    expect(results[4]).toBe("sector-3");
    expect(map.sectors.map((sector) => sector.name)).toEqual([
      "Start",
      expect.any(String),
      "Arena",
    ]);
    expect(map.sectors[1].door).toMatchObject({ opensBy: "use" });
    expect(map.things.find((thing) => thing.kind === "imp")).toMatchObject({
      angle: 180,
      skills: ["medium", "hard"],
      ambush: true,
    });

    // The arena's far wall takes the exit switch.
    const arena = runAgentAction(map, "describeRoom", ["Arena"]).result as {
      walls: { wall: string; opensOnto: string | null }[];
      box: { right: number };
    };
    const far = arena.walls.find(({ wall, opensOnto }) => {
      const [a, b] = wall.split("|").map((id) => map.vertices[id]);
      return !opensOnto && a.x === arena.box.right && b.x === arena.box.right;
    });
    expect(far).toBeDefined();
    const done = build(map, [
      ["setLineAction", [far?.wall, "exit", "switch"]],
      ["setMapDetails", { name: "Agent's first" }],
    ]).map;
    expect(done).toEqual(agentMap());
    expect(errorsOf(done)).toEqual([]);
    expect(done.name).toBe("Agent's first");
    expect(compileMap(done).length).toBeGreaterThan(1000);
    const check = runAgentAction(done, "checkMap", ["hard"]).result as {
      errors: unknown[];
      balance: { enemies: number };
    };
    expect(check.errors).toEqual([]);
    expect(check.balance.enemies).toBe(1);
  });

  it("warns where a vanilla map would overflow the original game", () => {
    const size = 14;
    const vertices: GameMap["vertices"] = {};
    for (let row = 0; row <= size; row += 1) {
      for (let column = 0; column <= size; column += 1) {
        vertices[`v${column}-${row}`] = { x: column * 48, y: row * 48 };
      }
    }
    const sectors = Array.from({ length: size * size }, (_, at) => {
      const column = at % size;
      const row = Math.floor(at / size);
      return {
        ...testMap.sectors[0],
        id: `cell-${at}`,
        vertices: [
          `v${column}-${row}`,
          `v${column + 1}-${row}`,
          `v${column + 1}-${row + 1}`,
          `v${column}-${row + 1}`,
        ],
        floor: (at % 24) - 12,
        ceiling: 256,
        light: 96 + ((column + row) % 8) * 16,
      };
    });
    const map: GameMap = { vertices, sectors, things: [], switches: [] };
    const warningsOf = (checked: GameMap) =>
      (
        runAgentAction(checked, "checkMap", []).result as {
          warnings: { id: string }[];
        }
      ).warnings.map((warning) => warning.id.split(":")[0]);
    expect(warningsOf(map)).toContain("vanilla-visplanes");
    expect(warningsOf({ ...map, complevel: "boom" })).not.toContain(
      "vanilla-visplanes",
    );
  });

  it("refuses an edit that would break the map and changes nothing", () => {
    // A room whose walls cross each other.
    expect(() =>
      runAgentAction(testMap, "addRoom", [
        [
          { x: 1100, y: 0 },
          { x: 1228, y: 128 },
          { x: 1228, y: 0 },
          { x: 1100, y: 128 },
        ],
      ]),
    ).toThrow(/would break the map/);
    expect(() =>
      runAgentAction(testMap, "addThing", ["imp", -500, -500]),
    ).toThrow(/outside every room/);
    expect(() =>
      runAgentAction(testMap, "addThing", ["player", 504, 160]),
    ).toThrow(/can't start inside/);
    expect(() =>
      runAgentAction(testMap, "setRoomHeights", ["Start room", 64, 0]),
    ).toThrow(/ceiling must be above/);
    expect(
      runAgentAction(testMap, "setRoomHeights", {
        room: "Start room",
        ceiling: 200,
      }).map.sectors.find((sector) => sector.name === "Start room"),
    ).toMatchObject({ floor: 0, ceiling: 200 });
    expect(() =>
      runAgentAction(testMap, "setRoomHeights", {
        room: "Start room",
        ceiling: 5000,
      }),
    ).toThrow('"ceiling" must be from -2048 to 2048.');
    expect(() =>
      runAgentAction(testMap, "setRoomHeights", { room: "Start room" }),
    ).toThrow('setRoomHeights needs "floor", "ceiling" or both.');
    // A door needs a room on each side.
    const lonely = build(blank, [
      [
        "addRoom",
        [
          [
            [0, 0],
            [64, 0],
            [64, 64],
            [0, 64],
          ],
        ],
      ],
    ]).map;
    expect(() => runAgentAction(lonely, "makeDoor", ["sector-1"])).toThrow(
      /door must share a wall/,
    );
  });

  it("gives a door drawn between two rooms their looks", () => {
    const rock = {
      wallTexture: "ROCKRED1",
      floorTexture: "RROCK19",
      ceilingTexture: "FLAT5_7",
      light: 192,
    };
    const { map } = build(blank, [
      [
        "addRoom",
        {
          corners: [
            [0, 0],
            [256, 0],
            [256, 256],
            [0, 256],
          ],
          ...rock,
        },
      ],
      [
        "addRoom",
        {
          corners: [
            [272, 0],
            [528, 0],
            [528, 256],
            [272, 256],
          ],
          ...rock,
        },
      ],
      [
        "addRoom",
        [
          [
            [256, 96],
            [272, 96],
            [272, 160],
            [256, 160],
          ],
        ],
      ],
      ["makeDoor", ["sector-3"]],
    ]);
    expect(map.sectors[2]).toMatchObject({
      ...rock,
      door: { texture: "BIGDOOR2" },
    });
  });

  it("starts a room drawn against Exit at Exit's heights", () => {
    const corners = [
      [976, 256],
      [1168, 256],
      [1168, 384],
      [976, 384],
    ];
    const drawn = runAgentAction(arenaMap, "addRoom", [corners]);
    expect(drawn.map.sectors.at(-1)).toMatchObject({
      floor: -32,
      ceiling: 96,
      wallTexture: "TEKWALL4",
    });
    const raised = runAgentAction(arenaMap, "addRoom", [
      { corners, ceiling: 128 },
    ]);
    expect(raised.map.sectors.at(-1)).toMatchObject({
      floor: -32,
      ceiling: 128,
    });
    const stepped = runAgentAction(arenaMap, "addRoom", [
      { corners, floor: 112 },
    ]);
    expect(stepped.map.sectors.at(-1)).toMatchObject({
      floor: 112,
      ceiling: 240,
    });
  });

  it("splits a ring round a room inside, or refuses and changes nothing", () => {
    const { map } = build(blank, [
      [
        "addRoom",
        [
          [
            [216, 16],
            [464, 16],
            [624, 176],
            [624, 416],
            [464, 576],
            [216, 576],
            [56, 416],
            [56, 176],
          ],
          "Lava Hall",
        ],
      ],
      [
        "addRoom",
        [
          [
            [296, 248],
            [392, 248],
            [392, 344],
            [296, 344],
          ],
          "Altar Island",
        ],
      ],
    ]);
    for (const y of [280, 312]) {
      expect(() =>
        runAgentAction(map, "splitRoom", [
          [
            [56, y],
            [296, y],
          ],
        ]),
      ).toThrow(/leaves a room whole, so nothing changed/);
    }

    const split = runAgentAction(map, "splitRoom", [
      [
        [56, 280],
        [296, 280],
        [296, 312],
        [56, 312],
      ],
    ]);
    expect(split.map.sectors).toHaveLength(3);
    const strip = defined(
      split.map.sectors.find(
        (sector) => !["Lava Hall", "Altar Island"].includes(sector.name),
      ),
    );
    expect(split.result).toEqual(["sector-1", strip.id]);
    expect(split.map.sectors.every((sector) => !sector.details)).toBe(true);
    const corners = (
      runAgentAction(split.map, "describeRoom", [strip.id]).result as {
        corners: { x: number; y: number }[];
      }
    ).corners.map(({ x, y }) => [x, y]);
    expect(corners).toHaveLength(4);
    expect(corners).toEqual(
      expect.arrayContaining([
        [56, 280],
        [296, 280],
        [296, 312],
        [56, 312],
      ]),
    );
    expect(errorsOf(split.map).map((issue) => issue.id)).toEqual(["no-player"]);
  });

  it("lists the lines drawn inside a room", () => {
    const { map } = build(blank, [
      [
        "addRoom",
        [
          [
            [0, 0],
            [256, 0],
            [256, 256],
            [0, 256],
          ],
        ],
      ],
      [
        "addDetailLine",
        [
          [
            [64, 128],
            [192, 128],
          ],
        ],
      ],
    ]);
    const room = runAgentAction(map, "describeRoom", ["sector-1"]).result as {
      lines: string[];
    };
    expect(room.lines).toHaveLength(1);
    expect(() =>
      runAgentAction(map, "splitRoom", [
        [
          [64, 64],
          [192, 64],
        ],
      ]),
    ).toThrow(/leaves a room whole/);
    expect(() =>
      runAgentAction(map, "splitRoom", [
        [
          [512, 0],
          [512, 256],
        ],
      ]),
    ).toThrow(/No part of that line lies in a room/);
  });

  it("lists a missing exit and player start after every edit", () => {
    const { todos } = firstRooms();
    const noExit =
      "No way to finish the level. Set a wall or a switch to End the level.";
    expect(todos[0]).toEqual(["Place a player start.", noExit]);
    for (const todo of todos.slice(1)) expect(todo).toContain(noExit);
    const done = agentMap();
    expect(
      runAgentAction(done, "updateRoom", [{ room: "Arena", light: 96 }]).todo,
    ).toEqual([]);
    expect(
      (
        runAgentAction(firstRooms().map, "describeMap").result as {
          todo: string[];
        }
      ).todo,
    ).toEqual([noExit]);
  });

  it("says which warnings an edit just caused, once", () => {
    const map = agentMap();
    const player = defined(map.things.find((thing) => thing.kind === "player"));
    const cornered = runAgentAction(map, "updateThing", {
      thing: player.id,
      x: 2,
      y: 2,
    });
    expect(cornered.todo).toEqual([
      "Player start sticks into a wall. The player can't move from there in Doom. Move the start away from the wall.",
    ]);
    expect(
      runAgentAction(cornered.map, "updateRoom", [{ room: "Arena", light: 96 }])
        .todo,
    ).toEqual([]);
    expect(
      runAgentAction(cornered.map, "updateThing", {
        thing: player.id,
        x: 2,
        y: 254,
      }).todo,
    ).toEqual(cornered.todo);
  });

  it("doesn't blame an edit for warnings that were only hidden before it", () => {
    const island = runAgentAction(testMap, "addRoom", {
      corners: [
        { x: 2000, y: 0 },
        { x: 2256, y: 0 },
        { x: 2256, y: 256 },
        { x: 2000, y: 256 },
      ],
      name: "Island",
    });
    expect(island.todo.join(" ")).toMatch(/Island/);
    const { map } = build(island.map, [
      ["removeSwitch", ["switch-1"]],
      ["makeDoor", ["Arena door", "switch", false]],
    ]);
    const wired = runAgentAction(map, "addDoorSwitch", [
      "Start room",
      "Arena door",
    ]);
    expect(wired.todo.join(" ")).not.toMatch(/Island/);
  });

  it("lets a door wait for its switch and says what is left to do", () => {
    const { map } = build(testMap, [["removeSwitch", ["switch-1"]]]);
    const waiting = runAgentAction(map, "makeDoor", [
      "Arena door",
      "switch",
      false,
    ]);
    expect(waiting.todo.join(" ")).toMatch(/connect a switch/);
    const wired = runAgentAction(waiting.map, "addDoorSwitch", [
      "Start room",
      "Arena door",
    ]);
    expect(wired.todo).toEqual([
      "No way to finish the level. Set a wall or a switch to End the level.",
    ]);
    expect(wired.map.switches).toHaveLength(1);
    const placed = wired.map.switches[0];
    expect(wired.result).toEqual({
      switch: placed.id,
      wall: wallKey(placed.from, placed.to),
    });
  });

  it("keeps a switch door open unless told to close it", () => {
    const door = (args: Record<string, unknown>) =>
      runAgentAction(testMap, "makeDoor", { room: "Arena door", ...args }).map
        .sectors[3].door;
    expect(door({ opensBy: "switch" })?.closes).toBe(false);
    expect(door({})?.closes).toBe(true);
    expect(door({ opensBy: "switch", closes: true })?.closes).toBe(true);
  });

  it("keeps a default room name after makeDoor so later agent steps still find it", () => {
    const { map } = build(blank, [
      [
        "addRoom",
        [
          [
            { x: 0, y: 0 },
            { x: 256, y: 0 },
            { x: 256, y: 256 },
            { x: 0, y: 256 },
          ],
        ],
      ],
      ["addConnectedRoom", ["Room 1", "east", 24]],
      ["makeDoor", ["Room 2", "switch"]],
      ["addConnectedRoom", ["Room 2", "east", 256]],
      ["addDoorSwitch", ["Room 1", "Room 2"]],
    ]);
    expect(map.sectors.map((sector) => sector.name)).toEqual([
      "Room 1",
      "Room 2",
      "Room 3",
    ]);
    expect(map.sectors[1].door?.opensBy).toBe("switch");
    expect(map.switches).toHaveLength(1);
    expect(map.switches[0].door).toBe(map.sectors[1].id);
  });

  it("refuses to turn a room too deep for a door into one, and names the wall action", () => {
    const { map } = build(blank, [
      [
        "addRoom",
        [
          [
            { x: 0, y: 0 },
            { x: 384, y: 0 },
            { x: 384, y: 384 },
            { x: 0, y: 384 },
          ],
        ],
      ],
      ["addConnectedRoom", ["Room 1", "east", 384]],
    ]);
    expect(() => runAgentAction(map, "makeDoor", ["Room 2"])).toThrow(
      "Room 2 is 384 deep, too deep for a door. A door is a thin room between two rooms, usually 16 to 32 deep. Select the wall the two rooms share and use Make a door (addDoor) there.",
    );
    const between = build(map, [["addConnectedRoom", ["Room 2", "east", 64]]]);
    expect(() => runAgentAction(between.map, "makeDoor", ["Room 2"])).toThrow(
      /Room 2 is 384 deep/,
    );
    const deep = setRoomDoor(map, "sector-2", defaultDoor);
    expect(
      runAgentAction(deep, "makeDoor", { room: "Room 2", fast: true }).map
        .sectors[1].door?.fast,
    ).toBe(true);
  });

  it("puts a door in the wall two rooms share and leaves both rooms as they were", () => {
    const { map } = build(blank, [
      [
        "addRoom",
        [
          [
            { x: 0, y: 0 },
            { x: 384, y: 0 },
            { x: 384, y: 384 },
            { x: 0, y: 384 },
          ],
        ],
      ],
      ["addThing", ["player", 64, 64]],
      ["addConnectedRoom", ["Room 1", "east", 384]],
    ]);
    const wall = `${map.sectors[0].vertices[1]}|${map.sectors[0].vertices[2]}`;
    const added = runAgentAction(map, "addDoor", { wall, key: "red" });
    expect(added.map.sectors.map((sector) => sector.name)).toEqual([
      "Room 1",
      "Room 2",
      "Door 1",
    ]);
    expect(added.result).toBe(added.map.sectors[2].id);
    expect(added.map.sectors[2].door).toMatchObject({
      opensBy: "use",
      key: "red",
      texture: "DOORRED",
    });
    expect(added.todo.join(" ")).toMatch(/place the red key/);
    expect(added.todo.join(" ")).not.toMatch(/deep/);
    expect(() =>
      runAgentAction(map, "addDoor", [
        `${map.sectors[0].vertices[0]}|${map.sectors[0].vertices[1]}`,
      ]),
    ).toThrow("A door goes in a wall that two rooms share.");
  });

  it("defaults keyed doors to key textures and accepts the secret flag", () => {
    const door = (args: Record<string, unknown>) =>
      runAgentAction(testMap, "makeDoor", { room: "Arena door", ...args }).map
        .sectors[3].door;
    expect(door({ key: "blue" })?.texture).toBe("DOORBLU");
    expect(door({ key: "yellow" })?.texture).toBe("DOORYEL");
    expect(door({ key: "red" })?.texture).toBe("DOORRED");
    expect(door({ key: "blue", texture: "DOOR3" })?.texture).toBe("DOOR3");
    expect(door({ secret: true })?.secret).toBe(true);
    expect(door({ secret: false })?.secret).toBe(false);
  });

  it("dresses a door in any wall texture the game has", () => {
    const { map } = runAgentAction(testMap, "makeDoor", [
      "Arena door",
      "use",
      true,
      false,
      "metal",
    ]);
    expect(map.sectors[3].door?.texture).toBe("METAL");
    expect(() =>
      runAgentAction(testMap, "makeDoor", [
        "Arena door",
        "use",
        true,
        false,
        "NOTATEX",
      ]),
    ).toThrow(/No wall texture "NOTATEX"/);
  });

  it("locks a door room behind a key", () => {
    const { map } = build(testMap, [["removeSwitch", ["switch-1"]]]);
    const locked = runAgentAction(map, "makeDoor", {
      room: "Arena door",
      key: "blue",
    });
    expect(
      locked.map.sectors.find((sector) => sector.name === "Arena door")?.door,
    ).toMatchObject({ opensBy: "use", key: "blue" });
    expect(locked.todo.join(" ")).toMatch(/place the blue key/);
    expect(() =>
      runAgentAction(map, "makeDoor", {
        room: "Arena door",
        opensBy: "switch",
        key: "blue",
      }),
    ).toThrow("can't need a key");
  });

  it("names rooms, walls and choices it doesn't know", () => {
    expect(() => runAgentAction(testMap, "describeRoom", ["Vault"])).toThrow(
      /No room "Vault"\. Rooms: sector-1 \(Start room\)/,
    );
    expect(() =>
      runAgentAction(testMap, "splitWall", ["v1|v99", 0, 0]),
    ).toThrow(/No wall "v1\|v99"/);
    expect(() =>
      runAgentAction(testMap, "addConnectedRoom", ["Start room", "up"]),
    ).toThrow(/"side" must be one of: north, east, south, west/);
    expect(() =>
      runAgentAction(testMap, "placeThing", ["dragon", "Arena"]),
    ).toThrow(/No thing "dragon"/);
    expect(() => runAgentAction(testMap, "fly", [])).toThrow(
      /No action "fly"\. Actions: help, describeMap/,
    );
    expect(() => runAgentAction(testMap, "removeRoom", [])).toThrow(
      /removeRoom needs "room"/,
    );
    expect(() =>
      runAgentAction(testMap, "removeRoom", { room: "Arena", force: true }),
    ).toThrow(/takes no "force"/);
  });

  it("refuses rooms with walls longer than 32,767 units", () => {
    expect(() =>
      runAgentAction(blank, "addRoom", [
        [
          { x: -32000, y: 0 },
          { x: 32000, y: 0 },
          { x: 32000, y: 256 },
          { x: -32000, y: 256 },
        ],
      ]),
    ).toThrow(/64000 units long, over the 32767-unit limit/);
  });

  it("paints surfaces, sets line sides and wires a lift", () => {
    const { map } = build(testMap, [
      [
        "paintSurface",
        { room: "Start room", surface: "floor", texture: "FLAT5_4" },
      ],
      [
        "paintSurface",
        {
          room: "Start room",
          surface: "wall",
          wall: "v6|v1",
          texture: "BROWN1",
        },
      ],
      ["setLineSide", ["v1|v6", "Start room", 16, 8]],
      ["setLineFlags", { wall: "v3|v4", blocksEnemies: true }],
      ["setLineAction", ["v3|v4", "lift", "walk", "Corridor"]],
    ]);
    expect(map.sectors[0].floorTexture).toBe("FLAT5_4");
    expect(map.sectors[0].wallOverrides).toEqual({ "v1|v6": "BROWN1" });
    expect(map.lines?.["v1|v6"]?.sides?.["sector-1"]).toEqual({
      offsetX: 16,
      offsetY: 8,
    });
    const line = map.lines?.["v3|v4"];
    expect(line?.blocksEnemies).toBe(true);
    expect(line?.action).toMatchObject({ kind: "lift", trigger: "walk" });
    expect(line?.action?.tag).toBe(map.sectors[1].tag);
    expect(line?.action?.tag).toBeGreaterThan(0);
    // An action that moves a room can't go without one, and an exit takes none.
    expect(() =>
      runAgentAction(testMap, "setLineAction", ["v3|v4", "lift", "walk"]),
    ).toThrow(/needs a target room/);
    expect(() =>
      runAgentAction(testMap, "setLineAction", [
        "v1|v6",
        "exit",
        "switch",
        "Arena",
      ]),
    ).toThrow(/takes no target room/);
    // Nothing walks over a solid wall.
    expect(() =>
      runAgentAction(testMap, "setLineAction", ["v1|v6", "exit", "walk"]),
    ).toThrow(
      'can\'t be set off by "walk" on this wall: nothing can walk over a solid wall. It takes: switch.',
    );
    expect(() =>
      runAgentAction(testMap, "setLineAction", ["v1|v6", "door-raise", "door"]),
    ).toThrow(
      'can\'t be set off by "door" on this wall: a press-to-open door needs a sector behind the line. It takes: switch.',
    );
    expect(() =>
      runAgentAction(arenaMap, "setLineAction", {
        wall: "v25|v26",
        kind: "door-raise",
        trigger: "door",
      }),
    ).toThrow(
      'can\'t be set off by "door" on this wall: pressing the wall only works when a door room is right behind it. It takes: switch, walk.',
    );
    expect(() =>
      runAgentAction(testMap, "setLineAction", [
        "v1|v6",
        "door-close-wait",
        "walk",
      ]),
    ).toThrow(
      'can\'t be set off by "walk" on this wall: nothing can walk over a solid wall. It takes nothing else, so no trigger works on this wall.',
    );
    expect(() =>
      runAgentAction(arenaMap, "setLineAction", {
        wall: "v25|v26",
        kind: "exit",
        trigger: "door",
      }),
    ).toThrow('End the level never takes "door". It takes: switch, walk.');
    expect(() =>
      runAgentAction(testMap, "setLineAction", [
        "v1|v6",
        "door-close-wait",
        "switch",
      ]),
    ).toThrow(
      'Door: close, wait, open never takes "switch". It takes only walk: nothing can walk over a solid wall.',
    );
  });

  it("locks a door behind a key and waits for the key to be placed", () => {
    // The corridor's side of the arena door.
    const locked = runAgentAction(testMap, "setLineAction", {
      wall: "v13|v14",
      kind: "door-raise",
      trigger: "door",
      key: "blue",
    });
    expect(locked.map.lines?.["v13|v14"]?.action).toEqual({
      kind: "door-raise",
      trigger: "door",
      key: "blue",
      repeat: true,
      tag: 0,
    });
    expect(locked.todo.join(" ")).toMatch(/place the blue key/);
    expect(() =>
      runAgentAction(testMap, "setLineAction", {
        wall: "v13|v14",
        kind: "door-raise",
        trigger: "door",
        key: "blue",
        room: "Arena door",
      }),
    ).toThrow(/set off by door takes no target room.*Only switch or walk/);
    const keyed = runAgentAction(locked.map, "placeThing", [
      "blue-key",
      "Start room",
    ]);
    expect(keyed.todo.join(" ")).not.toMatch(/blue key/);
  });

  it("answers with the wall a switch splits off, which takes its action", () => {
    const added = runAgentAction(testMap, "addSwitch", ["v1|v6"]);
    const { switch: id, wall } = added.result as {
      switch: string;
      wall: string;
    };
    const placed = defined(added.map.switches.find((item) => item.id === id));
    expect(wall).toBe(wallKey(placed.from, placed.to));
    expect(wall).not.toBe("v1|v6");
    expect(added.todo.join(" ")).toContain("setLineAction");
    const raised = runAgentAction(added.map, "setLineAction", [
      wall,
      "floor-raise-next",
      "switch",
      "Corridor",
    ]);
    expect(raised.map.lines?.[wall]?.action).toMatchObject({
      kind: "floor-raise-next",
      trigger: "switch",
    });
    const removed = runAgentAction(raised.map, "removeSwitch", [id]);
    expect(removed.map.lines?.["v1|v6"]?.action).toBeUndefined();
    expect(removed.map.vertices).toEqual(testMap.vertices);
  });

  it("puts an exit switch on the wall that ends the level", () => {
    const noExit =
      "No way to finish the level. Set a wall or a switch to End the level.";
    const lit = runAgentAction(testMap, "updateRoom", {
      room: "Corridor",
      light: 96,
    });
    expect(lit.todo).toContain(noExit);
    const ended = runAgentAction(testMap, "setLineAction", ["v1|v6", "exit"]);
    expect(ended.todo).not.toContain(noExit);
    const placed = defined(ended.map.switches.at(-1));
    const wall = wallKey(placed.from, placed.to);
    expect(ended.result).toEqual({ switch: placed.id, wall });
    expect(placed.texture).toBe("SW1EXIT");
    expect(Object.keys(ended.map.lines ?? {})).toContain(wall);
    expect(ended.map.lines?.["v1|v6"]).toBeUndefined();
    const walls = ["SW1GRAY", "STARTAN3"];
    const names = {
      walls,
      textures: walls,
      flats: ["FLOOR4_8", "CEIL3_5"],
      middles: [],
      custom: [],
    };
    const bare = { ...testMap, sectors: testMap.sectors, switches: [] };
    const other = runAgentAction(bare, "setLineAction", ["v1|v6", "exit"], {
      names,
    });
    expect(other.map.switches.at(-1)?.texture).toBe("SW1GRAY");
    expect(widthOf(other)).toBe(64);
    const walkOver = runAgentAction(bare, "setLineAction", ["v3|v4", "exit"], {
      names: { ...names, walls: ["STARTAN3"], textures: ["STARTAN3"] },
    });
    expect(walkOver.map.lines?.["v3|v4"]?.action?.kind).toBe("exit");
  });

  it("cuts a switch on an exit wall to fit its texture", () => {
    const secret = runAgentAction(testMap, "setLineAction", [
      "v1|v6",
      "exit-secret",
    ]).map;
    const added = runAgentAction(secret, "addSwitch", ["v1|v6"]);
    expect(added.map.switches.at(-1)?.texture).toBe("SW1EXIT");
    expect(widthOf(added)).toBe(32);
    const chosen = runAgentAction(secret, "addSwitch", {
      wall: "v1|v6",
      texture: "SW1COMP",
    });
    expect(chosen.map.switches.at(-1)?.texture).toBe("SW1COMP");
    expect(widthOf(chosen)).toBe(64);
  });

  it("sets flags, a front side and a raw special on a wall", () => {
    // Letting a press pass through is a Boom feature, so a vanilla map
    // refuses it.
    expect(() =>
      runAgentAction(testMap, "setLineFlags", { wall: "v3|v4", passUse: true }),
    ).toThrow(/needs Boom compatibility/);
    expect(() =>
      runAgentAction({ ...testMap, complevel: "mbf" }, "setLineFlags", {
        wall: "v3|v4",
        blocksPlayers: true,
      }),
    ).toThrow(/needs MBF21 compatibility/);
    expect(
      runAgentAction({ ...testMap, complevel: "mbf21" }, "setLineFlags", {
        wall: "v3|v4",
        blocksPlayers: true,
        blocksWalkers: true,
      }).map.lines?.["v3|v4"],
    ).toMatchObject({ blocksPlayers: true, blocksWalkers: true });
    const { map } = build(testMap, [
      ["setMapDetails", { complevel: "boom" }],
      [
        "setLineFlags",
        { wall: "v3|v4", mapped: true, passUse: true, room: "Corridor" },
      ],
      ["setLineAction", ["v3|v4", "lift", "walk", "Corridor"]],
      // A raw special takes the action's place on the wall.
      ["setLineSpecial", ["v3|v4", 88, "Corridor"]],
    ]);
    const line = map.lines?.["v3|v4"];
    expect(line).toMatchObject({
      mapped: true,
      passUse: true,
      front: "sector-2",
      raw: { special: 88, tag: map.sectors[1].tag },
    });
    expect(line?.action).toBeUndefined();
    expect(line?.raw?.tag).toBeGreaterThan(0);
    expect(() =>
      runAgentAction(map, "setLineFlags", { wall: "v3|v4", scrolls: true }),
    ).toThrow(/can't scroll/);
    expect(() =>
      runAgentAction(map, "setLineFlags", { wall: "v3|v4", room: "Arena" }),
    ).toThrow(/Arena doesn't have the wall/);
    const cleared = runAgentAction(map, "clearLineAction", ["v3|v4"]).map;
    expect(cleared.lines?.["v3|v4"]?.raw).toBeUndefined();
    expect(cleared.lines?.["v3|v4"]?.mapped).toBe(true);
    const tagOnly = {
      ...map,
      lines: { ...map.lines, "v3|v4": { raw: { special: 0, tag: 5 } } },
    };
    const scrolled = runAgentAction(tagOnly, "setLineFlags", {
      wall: "v3|v4",
      scrolls: true,
    }).map.lines?.["v3|v4"];
    expect(scrolled).toMatchObject({
      scrolls: true,
      raw: { special: 0, tag: 5 },
    });
  });

  it("keeps specials and tags within what a saved map reloads", () => {
    const { map } = build(testMap, [
      ["setMapDetails", { complevel: "mbf21" }],
      ["setLineSpecial", ["v3|v4", 32767, "Corridor"]],
      ["updateRoom", { room: "Corridor", special: 32767, tag: 32767 }],
    ]);
    expect(parseMapFile(serializeMap(map))).toEqual(map);
    const outOfRange: [string, unknown[] | Record<string, unknown>][] = [
      ["setLineSpecial", ["v3|v4", 40000]],
      ["setLineSpecial", ["v3|v4", -1]],
      ["updateRoom", { room: "Corridor", special: 40000 }],
      ["updateRoom", { room: "Corridor", tag: 40000 }],
      ["addThing", { kind: "custom", type: 40000, x: 64, y: 64 }],
      ["addThing", { kind: "custom", type: 0, x: 64, y: 64 }],
    ];
    for (const [name, args] of outOfRange) {
      expect(() => runAgentAction(map, name, args)).toThrow(
        /must be from [01] to 32767/,
      );
    }
  });

  it("swaps a texture everywhere, joins a moved corner and sets thing flags", () => {
    const swapped = runAgentAction(testMap, "replaceTexture", [
      "FLAT5_4",
      "FLOOR5_1",
      "flat",
    ]);
    expect(swapped.result).toBe(2);
    expect(swapped.map.sectors[1].floorTexture).toBe("FLOOR5_1");

    // A closet drawn apart from the start room, then pulled onto its corner,
    // which it joins.
    const closet = runAgentAction(testMap, "addRoom", [
      [
        [-200, -100],
        [-100, -100],
        [-100, 0],
      ],
    ]);
    const corner = defined(
      Object.entries(closet.map.vertices).find(
        ([, point]) => point.x === -100 && point.y === 0,
      ),
    )[0];
    const joined = runAgentAction(closet.map, "moveCorner", [corner, 0, 0]).map;
    expect(Object.keys(joined.vertices)).not.toContain(corner);
    expect(joined.sectors.at(-1)?.vertices).toContain("v1");
    // A move that folds a room's walls across each other is refused.
    expect(() =>
      runAgentAction(testMap, "moveCorner", ["v10", 600, 300]),
    ).toThrow(/would break the map/);
    expect(() => runAgentAction(testMap, "moveCorner", ["v99", 0, 0])).toThrow(
      /No corner "v99"/,
    );

    // A friendly monster is an MBF feature, so a vanilla map refuses it.
    expect(() =>
      runAgentAction(testMap, "updateThing", {
        thing: "imp-1",
        friendly: true,
      }),
    ).toThrow(/needs MBF compatibility/);
    const modern = runAgentAction(testMap, "setMapDetails", {
      complevel: "mbf",
    }).map;
    const flagged = runAgentAction(modern, "updateThing", {
      thing: "imp-1",
      notCoop: true,
      friendly: true,
      skills: ["hard"],
      angle: -90,
    }).map;
    expect(flagged.things.find((thing) => thing.id === "imp-1")).toMatchObject({
      notCoop: true,
      friendly: true,
      skills: ["hard"],
      angle: 270,
    });
    const tamed = runAgentAction(flagged, "updateThing", {
      thing: "imp-1",
      friendly: false,
      skills: ["easy", "medium", "hard"],
    }).map.things.find((thing) => thing.id === "imp-1");
    expect(tamed?.friendly).toBeUndefined();
    expect(tamed?.skills).toBeUndefined();
  });

  it("keeps things inside rooms while the map is unfinished", () => {
    const square = (x: number) => [
      [x, 0],
      [x + 128, 0],
      [x + 128, 128],
      [x, 128],
    ];
    const { map } = build(blank, [
      ["addRoom", [square(0)]],
      ["addRoom", [square(512)]],
      ["placeThing", ["imp", "sector-2"]],
    ]);
    // No player start yet, and removing the imp's room would strand it.
    expect(() => runAgentAction(map, "removeRoom", ["sector-2"])).toThrow(
      /imp-1 is outside every room/,
    );
  });

  it("checks texture names against the game's when it knows them", () => {
    const context = {
      names: {
        walls: ["STARTAN3"],
        flats: ["FLOOR4_8", "CEIL3_5"],
        middles: [],
        textures: ["STARTAN3", "BROWN1", "METAL", "BIGDOOR2", "SW1STRTN"],
        custom: [],
      },
    };
    const known = runAgentAction(
      testMap,
      "updateRoom",
      { room: "Start room", wallTexture: "BROWN1" },
      context,
    );
    expect(known.map.sectors[0].wallTexture).toBe("BROWN1");
    expect(() =>
      runAgentAction(
        testMap,
        "updateRoom",
        { room: "Start room", wallTexture: "NOPE" },
        context,
      ),
    ).toThrow(/No wall texture "NOPE" for wallTexture\. The closest are/);
    // Without the game's names, Freedoom's stand in.
    expect(() =>
      runAgentAction(testMap, "updateRoom", {
        room: "Start room",
        wallTexture: "STARTAN4",
      }),
    ).toThrow(/The closest are STARTAN1, STARTAN2, STARTAN3/);
    expect(
      runAgentAction(testMap, "updateRoom", {
        room: "Start room",
        wallTexture: "startan3",
      }).map.sectors[0].wallTexture,
    ).toBe("STARTAN3");
  });

  it("refuses a texture or flat the game doesn't have, wherever it goes", () => {
    const steps: [string, Record<string, unknown>, RegExp][] = [
      [
        "addRoom",
        {
          corners: [
            { x: 512, y: 512 },
            { x: 640, y: 512 },
            { x: 640, y: 640 },
          ],
          floorTexture: "FLOOR4_9",
        },
        /No flat "FLOOR4_9" for floorTexture\. The closest are FLOOR4_1, FLOOR4_5, FLOOR4_6, FLOOR4_8/,
      ],
      [
        "updateRoom",
        { room: "Start room", ceilingTexture: "STARTAN3" },
        /No flat "STARTAN3"/,
      ],
      [
        "paintSurface",
        { room: "Start room", surface: "floor", texture: "NUKAGE9" },
        /No flat "NUKAGE9" for texture\. The closest are NUKAGE1/,
      ],
      [
        "paintSurface",
        {
          room: "Start room",
          surface: "wall",
          wall: "v6|v1",
          texture: "BRWN1",
        },
        /No wall texture "BRWN1" for texture\. The closest are BROWN1/,
      ],
      [
        "setLineSide",
        { wall: "v3|v4", room: "Corridor", middle: "MIDGRAT" },
        /No wall texture "MIDGRAT" for middle\. The closest are MIDGRATE/,
      ],
      [
        "replaceTexture",
        { from: "STARTAN3", to: "STARTAN", kind: "wall" },
        /No wall texture "STARTAN" for to\./,
      ],
    ];
    for (const [name, args, message] of steps) {
      expect(() => runAgentAction(testMap, name, args)).toThrow(message);
    }
    // "-" still takes a side's texture away.
    const cleared = runAgentAction(testMap, "setLineSide", {
      wall: "v3|v4",
      room: "Corridor",
      middle: "-",
    });
    expect(cleared.map).not.toBe(testMap);
  });

  it("lists every wall texture and flat the game has, a page at a time", () => {
    const walls = runAgentAction(testMap, "listCatalog", ["walls"]).result as {
      total: number;
      items: string[];
      next?: number;
    };
    expect(walls.total).toBe(freedoomNames.walls.length);
    expect(walls.items).toHaveLength(200);
    expect(walls.next).toBe(200);
    const rest = runAgentAction(testMap, "listCatalog", {
      of: "walls",
      offset: 200,
      limit: 1000,
    }).result as { items: string[]; next?: number };
    expect([...walls.items, ...rest.items]).toEqual(freedoomNames.walls);
    expect(rest.next).toBeUndefined();
    const nukage = runAgentAction(testMap, "listCatalog", {
      of: "flats",
      search: "nukage",
    }).result;
    expect(nukage).toEqual({
      total: 3,
      offset: 0,
      items: ["NUKAGE1", "NUKAGE2", "NUKAGE3"],
      sky: "F_SKY1",
    });
    const grates = runAgentAction(testMap, "listCatalog", {
      of: "walls",
      search: " midgrat ",
    }).result;
    expect(grates).toMatchObject({ total: 0, seeThrough: ["MIDGRATE"] });
    const custom = runAgentAction(testMap, "listCatalog", ["flats"], {
      names: { ...freedoomNames, flats: ["MYFLAT"] },
    }).result;
    expect(custom).toMatchObject({ total: 1, items: ["MYFLAT"] });
  });

  it("reads the map without changing it", () => {
    const overview = runAgentAction(testMap, "describeMap");
    expect(overview.map).toBe(testMap);
    expect(overview.result).toMatchObject({
      roomCount: 4,
      rooms: [
        { id: "sector-1", name: "Start room" },
        { id: "sector-2" },
        { id: "sector-3" },
        { id: "sector-4" },
      ],
      things: { player: 1, imp: 1 },
    });
    const things = runAgentAction(testMap, "listThings", ["Arena"]).result;
    expect(things).toMatchObject({
      total: 2,
      items: [{ id: "zombieman-1" }, { id: "imp-1" }],
    });
    const rooms = runAgentAction(testMap, "listRooms", [
      { x: 800, y: 0, limit: 2 },
    ]).result;
    expect(rooms).toMatchObject({
      total: 4,
      items: [{ id: "sector-3" }, { door: "switch" }],
      next: 2,
    });
    const catalog = runAgentAction(testMap, "listCatalog", ["line-actions"])
      .result as {
      kind: string;
      triggers: { trigger: string; needsRoom: boolean; keys?: string[] }[];
    }[];
    const triggers = (kind: string) =>
      catalog.find((item) => item.kind === kind)?.triggers;
    expect(triggers("exit")).toEqual([
      { trigger: "switch", needsRoom: false },
      { trigger: "walk", needsRoom: false },
    ]);
    expect(triggers("lift")?.every((item) => item.needsRoom)).toBe(true);
    expect(triggers("door-raise")).toEqual([
      { trigger: "door", needsRoom: false, keys: ["blue", "yellow", "red"] },
      { trigger: "switch", needsRoom: true },
      { trigger: "walk", needsRoom: true },
    ]);
    const help = runAgentAction(testMap, "help").result as { name: string }[];
    expect(help.map((item) => item.name)).toEqual(agentActionNames);
  });

  it("refuses a number out of its range instead of changing it", () => {
    const update = (args: Record<string, unknown>) =>
      runAgentAction(testMap, "updateRoom", [{ room: "Arena", ...args }]);
    expect(() => update({ light: 999 })).toThrow(
      '"light" must be from 0 to 255.',
    );
    expect(() => update({ light: -1 })).toThrow(
      '"light" must be from 0 to 255.',
    );
    expect(() => update({ floor: 99999 })).toThrow(
      '"floor" must be from -2048 to 2048.',
    );
    expect(() => update({ light: 200.5 })).toThrow(
      '"light" must be a whole number.',
    );
    expect(() =>
      runAgentAction(testMap, "addThing", ["imp", 40000, 160]),
    ).toThrow('"x" must be from -32000 to 32000.');
    expect(() =>
      runAgentAction(testMap, "addRoom", [
        [
          { x: 0, y: 2000 },
          { x: 64, y: 2000 },
          { x: 64.5, y: 2064 },
        ],
      ]),
    ).toThrow('Point 3 of "corners": "x" must be a whole number.');
    expect(() =>
      runAgentAction(testMap, "updateThing", [{ thing: "imp-1", angle: 4000 }]),
    ).toThrow('"angle" must be from -3600 to 3600.');
    expect(() =>
      runAgentAction(testMap, "addConnectedRoom", ["Arena", "east", 9000]),
    ).toThrow('"depth" must be from 8 to 4096.');
    expect(() =>
      runAgentAction(testMap, "setLineSpecial", ["v3|v4", 0.4]),
    ).toThrow('"special" must be a whole number.');

    const arena = (map: GameMap) =>
      map.sectors.find((sector) => sector.name === "Arena");
    expect(arena(update({ light: 255 }).map)?.light).toBe(255);
    expect(arena(update({ light: "96" }).map)?.light).toBe(96);
    expect(arena(update({ floor: -2048 }).map)?.floor).toBe(-2048);
  });

  it("refuses an edit that would make the map too big to save", () => {
    const full = noted(20000);
    expect(() => runAgentAction(full, "addNote", [120, 170, "Extra"])).toThrow(
      "That would make the map too big to save, so nothing changed. The map would have 20,001 notes, more than the 20,000 Wadsmith can keep.",
    );
    const over = noted(20001);
    expect(() => runAgentAction(over, "addNote", [120, 170, "Extra"])).toThrow(
      "20,002 notes",
    );
    expect(() =>
      runAgentAction(over, "updateRoom", [{ room: "Arena", light: 96 }]),
    ).toThrow(
      "The map is too big to save, so nothing changed. The map has 20,001 notes, more than the 20,000 Wadsmith can keep. Remove some first.",
    );
    expect(
      runAgentAction(full, "updateRoom", [{ room: "Arena", light: 96 }]).todo,
    ).not.toContainEqual(expect.stringContaining("isn't saving"));
    expect(
      (runAgentAction(over, "describeMap").result as { todo: string[] })
        .todo[0],
    ).toMatch("The map isn't saving.");
    const check = runAgentAction(over, "checkMap").result as {
      warnings: { id: string }[];
    };
    expect(check.warnings[0].id).toBe("too-big");
    expect(
      runAgentAction(over, "removeNote", ["note-0"]).map.notes,
    ).toHaveLength(20000);
  });

  it("finds rooms by a full name, part of one or an id alike", () => {
    const names = (name: string) =>
      (
        runAgentAction(testMap, "listRooms", [name]).result as {
          items: { name: string }[];
        }
      ).items.map((room) => room.name);
    expect(names("Arena")).toEqual(["Arena", "Arena door"]);
    expect(names("arena")).toEqual(["Arena", "Arena door"]);
    expect(names("sector-3")).toEqual(["Arena", "Arena door"]);
    expect(names("door")).toEqual(["Arena door"]);
    expect(names("sector-4")).toEqual(["Arena door"]);
    expect(names("Lobby")).toEqual([]);
    const renamed = {
      ...testMap,
      sectors: testMap.sectors.map((sector) =>
        sector.id === "sector-1" ? { ...sector, name: "sector-4" } : sector,
      ),
    };
    expect(
      runAgentAction(renamed, "listRooms", ["sector-4"]).result,
    ).toMatchObject({ items: [{ name: "sector-4" }, { name: "Arena door" }] });
  });

  it("says when a page asked for more than it gives", () => {
    const many = runAgentAction(testMap, "listThings", [{ limit: 500 }]);
    expect(many.result).toMatchObject({
      total: 4,
      offset: 0,
      adjusted: ['"limit" 500 was set to 50, the most.'],
    });
    const past = runAgentAction(testMap, "listRooms", [{ offset: 9 }]);
    expect(past.result).toEqual({
      total: 4,
      offset: 4,
      items: [],
      adjusted: ['"offset" 9 was set to 4, the end of the list.'],
    });
    expect(
      runAgentAction(testMap, "listRooms", [{ limit: 2 }]).result,
    ).not.toHaveProperty("adjusted");
    expect(() =>
      runAgentAction(testMap, "listRooms", [{ offset: -1 }]),
    ).toThrow('"offset" must be 0 or more.');
  });

  it("describes every action and parameter", () => {
    for (const action of agentActions) {
      expect(action.description.length).toBeGreaterThan(10);
      for (const param of action.params) {
        expect(param.description.length).toBeGreaterThan(3);
        if (param.type === "number") expect(param.min).toBeDefined();
      }
      // A required parameter never follows an optional one, so positional
      // arguments stay in order.
      const firstOptional = action.params.findIndex((param) => param.optional);
      const lastRequired = action.params.findLastIndex(
        (param) => !param.optional,
      );
      expect(firstOptional === -1 || firstOptional > lastRequired).toBe(true);
    }
    expect(new Set(agentActionNames).size).toBe(agentActionNames.length);
  });
});

describe.skipIf(!ready)("a map built by agent actions in the engine", () => {
  it("loads with the player at the start and the imp waiting", async () => {
    const game = await launch(agentMap());
    await waitForPlay(game);
    expect(game.status()).toMatchObject({
      inLevel: true,
      health: 100,
      x: 64,
      y: -128,
      totalKills: 1,
    });
  }, 30_000);
});

function noted(total: number): GameMap {
  const notes = Array.from({ length: total }, (_, index) => ({
    id: `note-${index}`,
    x: 96,
    y: 160,
    text: "Note",
  }));
  return { ...testMap, notes };
}

// A start room, a door and an arena with an imp in it.
function firstRooms() {
  return build(blank, [
    [
      "addRoom",
      {
        corners: [
          { x: 0, y: 0 },
          { x: 256, y: 0 },
          { x: 256, y: 256 },
          { x: 0, y: 256 },
        ],
        name: "Start",
        wallTexture: "STARTAN3",
      },
    ],
    ["addThing", ["player", 64, 128]],
    ["addConnectedRoom", ["Start", "east", 32]],
    ["makeDoor", ["sector-2"]],
    ["addConnectedRoom", ["sector-2", "east", 384]],
    [
      "updateRoom",
      { room: "sector-3", name: "Arena", ceiling: 192, light: 208 },
    ],
    ["placeThing", ["imp", "Arena", 180, ["medium", "hard"], true]],
    ["addThing", { kind: "shotgun", x: 128, y: 128 }],
  ]);
}

// Runs steps one after another, as an agent would, and keeps what each said.
function build(start: GameMap, steps: [string, unknown[] | object][]) {
  let map = start;
  const results: unknown[] = [];
  const todos: string[][] = [];
  for (const [name, args] of steps) {
    const outcome = runAgentAction(map, name, args as unknown[]);
    ({ map } = outcome);
    results.push(outcome.result);
    todos.push(outcome.todo);
  }
  return { map, results, todos };
}

function widthOf({ map }: { map: GameMap }) {
  const { from, to } = defined(map.switches.at(-1));
  const [a, b] = [map.vertices[from], map.vertices[to]];
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// The same rooms finished with an exit switch on the arena's far wall, which
// the agent finds by reading the room.
function agentMap() {
  const { map } = firstRooms();
  const arena = runAgentAction(map, "describeRoom", ["Arena"]).result as {
    walls: { wall: string; opensOnto: string | null }[];
    box: { right: number };
  };
  const far = arena.walls.find(({ wall, opensOnto }) => {
    const [a, b] = wall.split("|").map((id) => map.vertices[id]);
    return !opensOnto && a.x === arena.box.right && b.x === arena.box.right;
  });
  return build(map, [
    ["setLineAction", [far?.wall, "exit", "switch"]],
    ["setMapDetails", { name: "Agent's first" }],
  ]).map;
}
