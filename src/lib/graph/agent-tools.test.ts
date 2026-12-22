import { afterEach, describe, expect, it } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import {
  agentActions,
  type AgentOutcome,
  getIsAgentAskFirst,
  runAgentAction,
} from "@/lib/editor/agent-actions";
import { createEditHistory } from "@/lib/editor/edit-history";
import { createMcpServer } from "@/lib/editor/mcp-server";
import { keysByCode } from "@/lib/engine/runtime";
import {
  launch,
  play,
  ready,
  stopGames,
  waitForPlay,
} from "@/lib/engine/test-engine";
import { wallKey } from "@/lib/map/geometry";
import { parseMapFile, serializeMap } from "@/lib/map/storage";
import { validateMap } from "@/lib/map/validate";
import { compileMap } from "@/lib/wad/compile";

import { turnLine } from "./commands";
import { graphFromRooms } from "./convert";
import { demoRooms } from "./demo";
import { graphMap } from "./rooms-view";
import { twoRooms } from "./test-maps";

afterEach(stopGames);

const kept = (map: GameMap) => graphMap(graphFromRooms(map), map);
const rooms = kept(twoRooms);
const yard = kept(demoRooms);

const corner = (x: number, y: number) => ({ x, y });
const square = [
  corner(576, 64),
  corner(704, 64),
  corner(704, 192),
  corner(576, 192),
];

describe("agent tools on a map that keeps its linedefs and sectors", () => {
  it("joins platforms into one sector and answers with its room", () => {
    const joined = run(yard, "joinSectors", {
      rooms: ["West platform", "East platform"],
    });
    expect(joined.result).toBe("s2");
    expect(Object.keys(defined(joined.map.graph).sectors)).not.toContain("s3");
    const { result } = run(joined.map, "listRooms", { name: "West platform" });
    expect(result).toMatchObject({
      items: [
        { id: "s2", sector: "s2" },
        { id: "s2_2", sector: "s2" },
      ],
    });
  });

  it("merges rooms side by side and refuses ones apart", () => {
    const merged = run(rooms, "mergeSectors", { rooms: ["Room 1", "Room 2"] });
    expect(merged.map.sectors.map((room) => room.id)).toEqual(["s1"]);
    expect(
      run(rooms, "joinRooms", { rooms: ["Room 1", "Room 2"] }).map.graph,
    ).toEqual(merged.map.graph);
    expect(() =>
      run(yard, "mergeSectors", { rooms: ["West platform", "East platform"] }),
    ).toThrow(/side by side/);
  });

  it("draws a stroke and says what it did", () => {
    const cut = run(rooms, "drawStroke", {
      points: [corner(0, 96), corner(384, 96)],
    });
    expect(cut.result).toMatchObject({ effect: "cut" });
    expect(cut.map.sectors).toHaveLength(3);
    const line = run(rooms, "drawStroke", {
      points: [corner(64, 224), corner(256, 224)],
    });
    expect(line.result).toMatchObject({ effect: "line", rooms: [] });
    expect(() =>
      run(rooms, "drawStroke", { points: [corner(700, 0), corner(800, 0)] }),
    ).toThrow(/closes nothing/);
  });

  it("sets a linedef's numbers and keeps its two-sided flag true", () => {
    const line = run(rooms, "drawStroke", {
      points: [corner(64, 224), corner(256, 224)],
    });
    const [id] = (line.result as { lines: string[] }).lines;
    const set = run(line.map, "setLinedef", {
      line: id,
      special: 52,
      flags: 1,
    });
    expect(defined(set.map.graph).lines[id]).toMatchObject({
      special: 52,
      tag: 0,
      flags: 5,
    });
    const [from, to] = [twoRooms.sectors[0].vertices[0], "v2"];
    const solid = run(rooms, "setLinedef", { line: `${from}|${to}`, flags: 5 });
    expect(solid.result).toMatchObject({ flags: 1 });
    expect(() => run(rooms, "setLinedef", { line: "l99" })).toThrow(
      /No linedef "l99"/,
    );
    expect(getIsAgentAskFirst("setLinedef", { line: id, special: 0 })).toBe(
      true,
    );
    expect(getIsAgentAskFirst("setLinedef", { line: id, tag: 0 })).toBe(false);
  });

  it("sends a map kept as rooms to the room tools", () => {
    for (const [name, args] of [
      ["joinSectors", { rooms: ["s1", "s2"] }],
      ["mergeSectors", { rooms: ["s1", "s2"] }],
      ["drawStroke", { points: square }],
      ["setLinedef", { line: "v1|v2" }],
    ] as const) {
      expect(() => run(twoRooms, name, args)).toThrow(/kept as rooms/);
    }
  });

  it("opens a door by a switch, saying how until it has one", () => {
    const door = run(rooms, "addDoor", { wall: "v2|v3", opensBy: "switch" });
    expect(door.todo.join(" ")).toMatch(/nothing moves it yet.*door-open/);
    const closing = run(rooms, "addDoor", {
      wall: "v2|v3",
      opensBy: "switch",
      closes: true,
    });
    expect(closing.todo.join(" ")).toMatch(/door-raise/);
    expect(() =>
      run(door.map, "addDoorSwitch", { room: "s1", door: door.result }),
    ).toThrow(/setLineAction/);
    expect(() => run(door.map, "removeDoor", { room: door.result })).toThrow(
      /clearLineAction/,
    );
    const added = run(door.map, "addSwitch", {
      wall: `${twoRooms.sectors[0].vertices[0]}|${twoRooms.sectors[0].vertices.at(-1)}`,
    });
    const { wall } = added.result as { wall: string };
    expect(added.result).toEqual({ wall });
    const wired = run(added.map, "setLineAction", {
      wall,
      kind: "door-open",
      trigger: "switch",
      room: door.result,
    });
    const special = Object.values(defined(wired.map.graph).lines).find(
      (line) => line.special > 0,
    );
    expect(special?.tag).toBeGreaterThan(0);
    expect(defined(wired.map.graph).sectors[door.result as string].tag).toBe(
      special?.tag,
    );
  });

  it("refuses a linedef's special that its wall can't use", () => {
    const tagged = run(rooms, "updateRoom", { room: "s2", tag: 1 }).map;
    const exit = run(tagged, "setLinedef", { line: "v1|v2", special: 11 }).map;
    expect(() =>
      run(exit, "setLinedef", { line: "v1|v2", special: 39, tag: 1 }),
    ).toThrow(/nothing can walk over a solid wall/);
    expect(() =>
      run(exit, "setLinedef", { line: "v1|v2", special: 9999 }),
    ).toThrow(/compatibility/);
    for (const special of [1, 26, 0x3c07]) {
      const boom = run(exit, "setMapDetails", { complevel: "boom" }).map;
      const args = { line: "v1|v2", special, tag: 1 };
      expect(() => run(boom, "setLinedef", args)).toThrow(
        /press-to-open door needs a sector behind/,
      );
      const between = { ...args, line: "v2|v3" };
      expect(run(boom, "setLinedef", between).result).toMatchObject({
        special,
        tag: 1,
      });
    }
  });

  it("answers with the ids an edit has once it lands", () => {
    const graph = defined(rooms.graph);
    const hidden = { x: 4096, y: 0 };
    const map = graphMap(
      { ...graph, vertices: { ...graph.vertices, v7: hidden, v8: hidden } },
      rooms,
    );
    const split = run(map, "splitWall", { wall: "v1|v2", x: 192, y: 0 });
    expect(split.map.vertices[split.result as string]).toEqual({
      x: 192,
      y: 0,
    });
    expect(defined(split.map.graph).vertices.v7).toEqual(hidden);
    const switched = run(map, "addSwitch", { wall: "v1|v2" });
    const { wall } = switched.result as { wall: string };
    expect(switched.map.lines).toHaveProperty([wall]);
    for (const [name, args] of [
      ["addRoom", { corners: square }],
      ["addDoor", { wall: "v2|v3" }],
      ["splitRoom", { points: [corner(0, 96), corner(384, 96)] }],
      ["addThing", { kind: "imp", x: 304, y: 160 }],
    ] as const) {
      const crowded = graphMap(
        {
          ...graph,
          sectors: { ...graph.sectors, "sector-1": graph.sectors.s1 },
          things: {
            ...graph.things,
            "imp-1": { x: 64, y: 64, angle: 0, type: 0, flags: 7 },
          },
        },
        rooms,
      );
      const added = run(crowded, name, args);
      const ids = [...added.map.sectors, ...added.map.things].map(
        ({ id }) => id,
      );
      expect(ids).toEqual(expect.arrayContaining(idsIn(added.result)));
      const before = [...rooms.sectors, ...rooms.things].map(({ id }) => id);
      const made = ids.filter((id) => !before.includes(id));
      expect(made).toHaveLength(1);
      expect(idsIn(added.result)).toEqual(expect.arrayContaining(made));
      expect(idsIn(added.result)).not.toContain("sector-1");
    }
  });

  it.each([
    ["v2|v3", 1, undefined],
    ["v1|v2", 11, undefined],
    ["v2|v3", 38, "s2"],
    ["v2|v3", 97, "s2"],
    ["v1|v2", 48, undefined],
  ])("gives wall %s the special %i", (wall, special, room) => {
    const { map } = run(rooms, "setLineSpecial", { wall, special, room });
    const [from, to] = wall.split("|");
    expect(
      Object.values(defined(map.graph).lines).find(
        (line) =>
          [from, to].includes(line.from) && [from, to].includes(line.to),
      ),
    ).toMatchObject({ special, tag: room ? expect.any(Number) : 0 });
  });

  it("shuts one side of a door, and takes a texture off", () => {
    const { map } = run(rooms, "addDoor", { wall: "v2|v3" });
    const [wall] = defined(
      Object.entries(defined(map.lines)).find(([, line]) => line.action),
    );
    const { map: shut } = run(map, "setLineFlags", { wall, shut: true });
    expect(shut.lines?.[wall]?.action).toBeUndefined();
    const tagged = run(map, "setLinedef", { line: wall, tag: 7 }).map;
    expect(tagged.lines?.[wall]?.raw).toMatchObject({ special: 1, tag: 7 });
    const cleared = run(tagged, "setLineFlags", { wall, shut: true }).map;
    expect(cleared.lines?.[wall]?.raw?.special ?? 0).toBe(0);
    expect(() => run(shut, "setLineFlags", { wall, shut: false })).toThrow(
      /door-raise/,
    );
    const lowerOf = (lower: string, on = rooms) => {
      const next = run(on, "setLineSide", { wall: "v2|v3", room: "s1", lower });
      const { lines, sides } = defined(next.map.graph);
      return { map: next.map, lower: sides[lines.l2.front].lower };
    };
    const painted = lowerOf("BIGDOOR2");
    expect(painted.lower).toBe("BIGDOOR2");
    expect(lowerOf("-", painted.map).lower).toBe("-");
  });

  it.each([
    [undefined, 1],
    ["blue", 26],
  ])("opens a shut door face again as advised, with key %s", (key, special) => {
    const door = run(rooms, "addDoor", { wall: "v2|v3" });
    const faces = Object.entries(defined(door.map.lines)).filter(
      ([, line]) => line.action,
    );
    expect(faces).toHaveLength(2);
    for (const [wall] of faces) {
      const shut = run(door.map, "setLineFlags", { wall, shut: true }).map;
      const graph = defined(shut.graph);
      const id = defined(
        Object.keys(graph.lines).find((item) => {
          const { from, to } = graph.lines[item];
          return wallKey(from, to) === wall;
        }),
      );
      const turned = graphMap(turnLine(graph, id), shut);
      for (const trigger of ["door", undefined]) {
        for (const map of [shut, turned]) {
          const opened = run(map, "setLineAction", {
            wall,
            kind: "door-raise",
            trigger,
            key,
          }).map;
          const { lines, sides } = defined(opened.graph);
          const line = lines[id];
          expect(line).toMatchObject({ special, tag: 0 });
          expect(sides[defined(line.back)].sector).toBe(door.result);
          expect(() =>
            run(map, "setLineAction", {
              wall,
              kind: "door-raise",
              trigger: "door",
              room: "s1",
            }),
          ).toThrow("takes no target room");
        }
      }
    }
  });

  it("refuses to press a wall between open rooms as a door", () => {
    expect(() =>
      run(rooms, "setLineAction", {
        wall: "v2|v3",
        kind: "door-raise",
        trigger: "door",
      }),
    ).toThrow("only works when a door room is right behind it");
  });

  it("keeps a linedef's stored numbers past the format's limit", () => {
    const graph = defined(rooms.graph);
    const [id, line] = Object.entries(graph.lines)[0];
    const map = graphMap(
      { ...graph, lines: { ...graph.lines, [id]: { ...line, flags: 0x8001 } } },
      rooms,
    );
    const { map: next } = run(map, "setLinedef", { line: id, tag: 3 });
    expect(defined(next.graph).lines[id]).toMatchObject({
      flags: 0x8001,
      tag: 3,
    });
  });

  it("keeps an exit when a new special can't go on its wall", () => {
    const wall = "v1|v2";
    const exit = run(rooms, "setLineSpecial", { wall, special: 11 }).map;
    for (const special of [88, 97]) {
      expect(() =>
        run(exit, "setLineSpecial", { wall, special, room: "s2" }),
      ).toThrow(/nothing can walk over a solid wall/);
    }
    const { map } = run(exit, "setLineFlags", { wall, shut: true });
    expect(defined(map.graph).lines.l1.special).toBe(11);
    const secret = run(exit, "setLineFlags", {
      wall,
      shut: false,
      secret: true,
    });
    expect(secret.map.lines?.[wall]).toMatchObject({ secret: true });
  });

  it("changes a tag beside a special the map's complevel is too low for", () => {
    const boom = run({ ...rooms, complevel: "boom" }, "setLinedef", {
      line: "v1|v2",
      special: 200,
    });
    const low = { ...boom.map, complevel: undefined };
    const { map } = run(low, "setLinedef", { line: "v1|v2", tag: 4 });
    expect(defined(map.graph).lines.l1).toMatchObject({ special: 200, tag: 4 });
    for (const change of [{ special: 201 }, { flags: 0x201 }]) {
      expect(() =>
        run(low, "setLinedef", { line: "v1|v2", ...change }),
      ).toThrow(/compatibility/);
    }
  });

  it("closes a room with textures the game has", () => {
    const names = {
      flats: ["GRASS1"],
      walls: ["BRICK1"],
      textures: ["BRICK1"],
      middles: [],
      custom: [],
    };
    const empty = graphMap(
      { vertices: {}, lines: {}, sides: {}, sectors: {}, things: {} },
      twoRooms,
    );
    const points = [...square, square[0]];
    const { map } = runAgentAction(empty, "drawStroke", [{ points }], {
      names,
    });
    expect(map.sectors[0]).toMatchObject({
      floorTexture: "GRASS1",
      wallTexture: "BRICK1",
    });
  });

  // An id a tool answers with has to work in the next call.
  it.each([
    ["addRoom", { corners: square }],
    ["splitRoom", { points: [corner(0, 96), corner(384, 96)] }],
    ["addConnectedRoom", { room: "Room 2", side: "east", depth: 128 }],
    ["addThing", { kind: "imp", x: 300, y: 160 }],
    ["addDetailLine", { points: [corner(64, 224), corner(256, 224)] }],
    ["addDoor", { wall: "v2|v3" }],
  ] as [string, Record<string, unknown>][])(
    "answers %s with ids the map has",
    (name, args) => {
      const done = run(rooms, name, args);
      expect(validateMap(done.map)).toEqual([]);
      const ids = new Set([
        ...done.map.sectors.map((room) => room.id),
        ...done.map.things.map((thing) => thing.id),
        ...Object.keys(defined(done.map.graph).lines),
        ...Object.keys(done.map.vertices),
      ]);
      const answered = idsIn(done.result);
      expect(answered.length).toBeGreaterThan(0);
      expect(answered.filter((id) => !ids.has(id))).toEqual([]);
    },
  );

  it("lists the new tools for MCP and WebMCP", () => {
    const names = agentActions.map((action) => action.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "joinSectors",
        "mergeSectors",
        "drawStroke",
        "setLinedef",
      ]),
    );
  });

  it("opens, edits and saves one over MCP", () => {
    const files = new Map<string, string | Uint8Array>([
      ["yard.json", serializeMap(yard)],
    ]);
    const server = createMcpServer({
      files: {
        read: (path) => String(files.get(path)),
        write: (path, data) => void files.set(path, data),
      },
    });
    const call = (name: string, args: Record<string, unknown>) =>
      server.handle({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      });
    call("openMap", { path: "yard.json" });
    call("joinSectors", { rooms: ["s2", "s3"] });
    call("updateRoom", { room: "s2", light: 96 });
    call("saveMap", { path: "out.json" });
    const saved = parseMapFile(String(files.get("out.json")));
    const { sectors } = defined(saved.graph);
    expect(Object.keys(sectors)).toHaveLength(3);
    expect(sectors.s2.light).toBe(96);
    expect(JSON.stringify(call("importMap", { path: "yard.json" }))).toMatch(
      /importMap can't add/,
    );
  });
});

describe.skipIf(!ready)("a shared moving floor made with agent tools", () => {
  it("drops to its remote control sector after edits, undo, save and reopen", async () => {
    const history = createEditHistory({ limit: 9, groupDelay: 0 });
    let map = yard;
    const step = (name: string, args: Record<string, unknown>) => {
      const next = run(map, name, args).map;
      history.record(map, next);
      map = next;
    };
    step("joinSectors", { rooms: ["s2", "s3"] });
    const joined = map;
    step("updateRoom", { room: "s2", floor: 48 });
    step("drawStroke", { points: [corner(0, 340), corner(768, 340)] });
    map = defined(history.undo(map));
    map = defined(history.undo(map));
    expect(map.graph).toEqual(joined.graph);
    const reopened = parseMapFile(serializeMap(map));
    expect(reopened.graph).toEqual(joined.graph);

    const game = await launch(compileMap(reopened));
    await waitForPlay(game);
    game.key(true, keysByCode.KeyW);
    await play(game, 4000, () => game.status().x > 200);
    game.key(false, keysByCode.KeyW);
    await play(game, 8000);
    const west = Object.keys(defined(reopened.graph).sectors).indexOf("s2");
    expect(game.sectorFloor(west)).toBe(-96);
  }, 60_000);
});

function idsIn(result: unknown): string[] {
  if (typeof result === "string") return result.split("|");
  if (Array.isArray(result)) return result.flatMap(idsIn);
  return result && typeof result === "object"
    ? Object.values(result).flatMap(idsIn)
    : [];
}

function run(map: GameMap, name: string, args: Record<string, unknown>) {
  return runAgentAction(map, name, args) satisfies AgentOutcome;
}
