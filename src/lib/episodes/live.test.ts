import {
  applyPatch,
  fitPatch,
  keepNewerEdits,
  type MapPatch,
  randomSuffix,
} from "@rooms/map-patch";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GameMap } from "@/lib/map/types";

import { createEditHistory } from "@/lib/editor/edit-history";
import {
  addNote,
  addRoom,
  addSwitch,
  addSwitchInRoom,
  addThing,
  freeWallAt,
  setIdSuffix,
  updateSector,
  updateThing,
} from "@/lib/map/edit";
import { testMap } from "@/lib/map/test-map";
import { validateMap } from "@/lib/map/validate";

import { type LivePeer, liveUrl, openLiveMap } from "./live";

const strip = ({ name: _, ...map }: GameMap) => map;

describe("live editing in the browser", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const ready = async (server: ReturnType<typeof fakeServer>) => {
    await Promise.resolve();
    server.run();
  };

  it("brings two editors' edits together", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.edit((map) => updateThing(map, "imp-1", { x: 800 }));
    bo.edit((map) => updateSector(map, "sector-3", { light: 90 }));
    server.run();
    for (const editor of [ana, bo]) {
      expect(strip(editor.map)).toEqual(strip(server.map));
    }
    expect(server.map.things[3].x).toBe(800);
    expect(server.map.sectors[2].light).toBe(90);
    expect(ana.live.idle).toBe(true);
    expect(ana.seen.idle.at(-1)).toBe(3);
  });

  it("keeps the first of two edits made at once to one field", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.edit((map) => updateThing(map, "imp-1", { x: 100 }));
    bo.edit((map) => updateThing(map, "imp-1", { x: 200, angle: 90 }));
    server.run();
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.things[3]).toMatchObject({ x: 100, angle: 90 });
    }
    expect(ana.seen.dropped).toEqual([]);
    expect(bo.seen.dropped).toEqual(["changed"]);
  });

  it("keeps a matching edit that arrived while mine was pending", async () => {
    const server = fakeServer(testMap);
    const history = createEditHistory({ limit: 10, groupDelay: 500 });
    const ana = server.join("Ana", testMap, { history });
    const bo = server.join("Bo");
    await ready(server);
    server.hold(ana);
    const shared = { light: 160, wallOverrides: { "v9|v10": "METAL" } };
    ana.edit((map) => {
      const next = updateSector(map, "sector-3", {
        ...shared,
        floor: 8,
        wallOverrides: { ...shared.wallOverrides, "v10|v11": "SKIN2" },
      });
      history.record(map, next);
      return next;
    });
    bo.edit((map) => updateSector(map, "sector-3", shared));
    server.run();
    server.release(ana);
    server.run();
    ana.edit((map) => history.undo(map) ?? map);
    server.run();
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.sectors[2]).toEqual({ ...testMap.sectors[2], ...shared });
    }
  });

  it("lets a later edit to a field change it again", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.edit((map) => updateThing(map, "imp-1", { x: 100 }));
    server.run();
    bo.edit((map) => updateThing(map, "imp-1", { x: 200 }));
    server.run();
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.things[3].x).toBe(200);
    }
    expect(bo.seen.dropped).toEqual([]);
  });

  it("keeps a newer edit that reaches the server first, and shows it", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    server.hold(ana);
    ana.edit((map) => updateSector(map, "sector-3", { floor: 56 }));
    bo.edit((map) => updateSector(map, "sector-3", { floor: 72 }));
    server.run();
    expect(ana.map.sectors[2].floor).toBe(72);
    server.release(ana);
    server.run();
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.sectors[2].floor).toBe(72);
    }
    expect(ana.seen.dropped).toEqual(["changed"]);
  });

  it("keeps changes to different fields of one thing, and a removal", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.edit((map) => updateThing(map, "imp-1", { x: 300 }));
    bo.edit((map) => updateThing(map, "imp-1", { angle: 90 }));
    server.run();
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.things[3]).toMatchObject({ x: 300, angle: 90 });
    }
    ana.edit((map) => ({
      ...map,
      things: map.things.filter((thing) => thing.id !== "zombieman-1"),
    }));
    bo.edit((map) => updateThing(map, "zombieman-1", { x: 1 }));
    server.run();
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.things.some((thing) => thing.id === "zombieman-1")).toBe(
        false,
      );
    }
  });

  it("starts from the server's map when others edited before it joined", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    await ready(server);
    // Bo read the map earlier, then Ana changed it before Bo's link opened.
    ana.edit((map) => updateSector(map, "sector-1", { light: 20 }));
    server.run();
    const bo = server.join("Bo", testMap);
    bo.edit((map) => updateThing(map, "imp-1", { angle: 45 }));
    await ready(server);
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.sectors[0].light).toBe(20);
      expect(map.things[3].angle).toBe(45);
    }
  });

  it("sends edits made while joining once, on top of others' edits", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    await ready(server);
    ana.edit((map) => updateSector(map, "sector-1", { light: 20 }));
    server.run();
    const bo = server.join("Bo", testMap);
    bo.edit((map) => updateThing(map, "imp-1", { angle: 45 }));
    bo.edit((map) => updateSector(map, "sector-2", { light: 70 }));
    expect(bo.live.idle).toBe(false);
    await ready(server);
    server.run();
    expect(server.patches).toHaveLength(3);
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.sectors[0].light).toBe(20);
      expect(map.sectors[1].light).toBe(70);
      expect(map.things[3].angle).toBe(45);
    }
    expect(bo.live.idle).toBe(true);
  });

  it("sends again after a drop what the server never got", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    await ready(server);
    ana.edit((map) => updateThing(map, "imp-1", { x: 5 }));
    server.lose();
    ana.drop();
    expect(ana.live.idle).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    await ready(server);
    expect(server.map.things[3].x).toBe(5);
    expect(ana.live.idle).toBe(true);
  });

  it("doesn't put back an edit the server took before a drop", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    // The server takes Ana's edit, but the drop loses its echo to her.
    ana.drop();
    ana.edit((map) => updateThing(map, "imp-1", { x: 5 }));
    await vi.advanceTimersByTimeAsync(1000);
    await ready(server);
    bo.edit((map) => updateThing(map, "imp-1", { x: 9 }));
    ana.edit((map) => updateSector(map, "sector-3", { light: 40 }));
    server.run();
    ana.drop();
    await vi.advanceTimersByTimeAsync(1000);
    await ready(server);
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.things[3].x).toBe(9);
      expect(map.sectors[2].light).toBe(40);
    }
  });

  it("keeps edits made while it reconnects, with others' edits to other fields", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.drop();
    ana.edit((map) => updateSector(map, "sector-3", { light: 30 }));
    bo.edit((map) => updateSector(map, "sector-3", { floor: 8 }));
    server.run();
    await vi.advanceTimersByTimeAsync(1000);
    await ready(server);
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.sectors[2]).toMatchObject({ light: 30, floor: 8 });
    }
  });

  it("keeps a newer edit someone made while it was away", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.drop();
    ana.edit((map) => updateSector(map, "sector-3", { floor: 56, light: 30 }));
    ana.edit((map) => updateSector(map, "sector-3", { floor: 60 }));
    bo.edit((map) => updateSector(map, "sector-3", { floor: 72 }));
    server.run();
    await vi.advanceTimersByTimeAsync(1000);
    await ready(server);
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.sectors[2]).toMatchObject({ floor: 72, light: 30 });
    }
    expect(ana.live.idle).toBe(true);
    expect(ana.seen.dropped).toEqual(["changed"]);
  });

  it("keeps its own edits made one on another while away", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    await ready(server);
    ana.drop();
    ana.edit((map) => updateSector(map, "sector-3", { floor: 56 }));
    ana.edit((map) => updateSector(map, "sector-3", { floor: 60 }));
    await vi.advanceTimersByTimeAsync(1000);
    await ready(server);
    expect(server.map.sectors[2].floor).toBe(60);
    expect(ana.seen.dropped).toEqual([]);
  });

  it("reconnects when a link stops answering without closing", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    server.run();
    server.deafen(ana);
    bo.edit((map) => updateSector(map, "sector-3", { floor: 72 }));
    ana.edit((map) => updateSector(map, "sector-3", { floor: 56 }));
    server.run();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(ana.connected.at(-1)).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    await ready(server);
    for (const map of [server.map, ana.map, bo.map]) {
      expect(map.sectors[2].floor).toBe(72);
    }
    expect(ana.seen.dropped).toEqual(["changed"]);
  });

  it("says at once that the network is gone, and sends edits as it returns", async () => {
    const server = fakeServer(testMap);
    const network = fakeNetwork();
    const ana = server.join("Ana", testMap, { network });
    const bo = server.join("Bo");
    await ready(server);
    server.deafen(ana);
    server.hold(ana);
    network.go(false);
    expect(ana.connected.at(-1)).toBe(false);
    ana.edit((map) => updateSector(map, "sector-3", { floor: 56 }));
    await vi.advanceTimersByTimeAsync(9000);
    network.go(true);
    await ready(server);
    expect(ana.connected.at(-1)).toBe(true);
    expect(bo.map.sectors[2].floor).toBe(56);
    expect(ana.live.idle).toBe(true);
  });

  it("stops hearing the network once the link closes", async () => {
    const server = fakeServer(testMap);
    const network = fakeNetwork();
    const ana = server.join("Ana", testMap, { network });
    await ready(server);
    const socket = ana.socket;
    ana.live.close();
    const heard = ana.connected.length;
    network.go(false);
    network.go(true);
    await ready(server);
    expect(ana.socket).toBe(socket);
    expect(ana.connected).toHaveLength(heard);
  });

  it("keeps a link to a server that doesn't answer pings", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana", testMap, { isPongless: true });
    await ready(server);
    for (let at = 0; at < 3; at += 1) {
      await vi.advanceTimersByTimeAsync(10_000);
      server.run();
    }
    expect(ana.connected).toEqual([true]);
  });

  it("renames the map for everyone, even across a drop", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.drop();
    ana.live.rename("Hangar");
    await vi.advanceTimersByTimeAsync(1000);
    await ready(server);
    expect(server.map.name).toBe("Hangar");
    expect(bo.map.name).toBe("Hangar");
  });

  it("takes back an edit the server turned away", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    await ready(server);
    server.refuseWith("too-big");
    ana.edit((map) => updateThing(map, "imp-1", { x: 5 }));
    server.run();
    expect(ana.map.things[3].x).toBe(testMap.things[3].x);
    expect(ana.seen.dropped).toEqual(["too-big"]);
    expect(ana.live.idle).toBe(true);
  });

  it("takes back an edit too long to send", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    await ready(server);
    const note = { id: "n", x: 0, y: 0, text: "x".repeat(6 * 1024 * 1024) };
    ana.edit((map) => ({ ...map, notes: [note] }));
    server.run();
    expect(ana.map.notes).toBeUndefined();
    expect(server.patches).toEqual([]);
    expect(ana.seen.dropped).toEqual(["too-big"]);
  });

  it("passes pointers on to the others", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    expect(ana.seen.peers).toEqual([{ peer: 2, name: "Bo", at: null }]);
    ana.live.cursor({ x: 3, y: 4 });
    await vi.advanceTimersByTimeAsync(100);
    server.run();
    expect(bo.seen.peers[0].at).toEqual({ x: 3, y: 4 });
  });

  it("keeps every room, corner, thing, switch and note two editors add at once", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    expect(ana.live.suffix).not.toBe(bo.live.suffix);
    const square = (x: number, y: number) => [
      { x, y },
      { x: x + 128, y },
      { x: x + 128, y: y + 128 },
      { x, y: y + 128 },
    ];
    ana.edit((map) => addRoom(map, square(1024, 0), { name: "Ana's" }).map);
    bo.edit((map) => addRoom(map, square(1024, 512), { name: "Bo's" }).map);
    ana.edit((map) => addThing(map, "imp", { x: 1088, y: 64 }).map);
    bo.edit((map) => addThing(map, "imp", { x: 1088, y: 576 }).map);
    ana.edit((map) => addNote(map, { x: 1040, y: 16 }, "Ana"));
    bo.edit((map) => addNote(map, { x: 1040, y: 528 }, "Bo"));
    ana.edit((map) => {
      const room = map.sectors.find((sector) => sector.name === "Ana's");
      return addSwitchInRoom(map, room?.id ?? "", "sector-4")?.map ?? map;
    });
    bo.edit((map) => {
      const room = map.sectors.find((sector) => sector.name === "Bo's");
      return addSwitchInRoom(map, room?.id ?? "", "sector-4")?.map ?? map;
    });
    server.run();
    for (const editor of [ana, bo]) {
      expect(strip(editor.map)).toEqual(strip(server.map));
      expect(editor.seen.dropped).toEqual([]);
    }
    const { map } = server;
    expect(map.sectors.map((sector) => sector.name)).toEqual(
      expect.arrayContaining(["Ana's", "Bo's"]),
    );
    expect(map.sectors).toHaveLength(testMap.sectors.length + 2);
    expect(map.things).toHaveLength(testMap.things.length + 2);
    expect(map.notes).toHaveLength(2);
    expect(map.switches).toHaveLength(testMap.switches.length + 2);
    expect(Object.keys(map.vertices)).toHaveLength(
      Object.keys(testMap.vertices).length + 12,
    );
    const ids = [
      map.sectors,
      map.things,
      map.switches,
      map.notes ?? [],
    ].flatMap((items) => items.map((item) => item.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(validateMap(map)).toEqual(validateMap(testMap));
  });

  it("keeps switches two editors put on one room's walls at once", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    const onWall =
      (wall: string, point: { x: number; y: number }) => (map: GameMap) => {
        const free = freeWallAt(map, wall);
        return (free && addSwitch(map, free, point, "sector-4")?.map) ?? map;
      };
    ana.edit(onWall("v5|v6", { x: 192, y: 320 }));
    bo.edit(onWall("v1|v6", { x: 0, y: 160 }));
    server.run();
    for (const editor of [ana, bo]) {
      expect(strip(editor.map)).toEqual(strip(server.map));
      expect(editor.seen.dropped).toEqual([]);
    }
    expect(server.map.switches).toHaveLength(testMap.switches.length + 2);
    expect(validateMap(server.map)).toEqual(validateMap(testMap));
  });

  it("takes back an add whose id someone else took first", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    setIdSuffix("");
    const imp = { id: "imp-9", kind: "imp", x: 0, y: 0, angle: 0 } as const;
    ana.live.send({ ...ana.map, things: [...ana.map.things, imp] });
    bo.live.send({
      ...bo.map,
      things: [...bo.map.things, { ...imp, x: 64 }],
    });
    server.run();
    expect(server.map.things.find((thing) => thing.id === "imp-9")?.x).toBe(0);
    expect(bo.seen.dropped).toEqual(["taken"]);
    expect(strip(bo.live.confirmed as GameMap)).toEqual(strip(server.map));
  });

  it("reaches a map's live address", () => {
    expect(liveUrl("https://rooms.example.com", "abc")).toBe(
      "wss://rooms.example.com/maps/abc/live",
    );
  });

  it("updates other editors when a peer sets its name", async () => {
    const server = fakeServer(testMap);
    const ana = server.join("Ana");
    const bo = server.join("");
    await ready(server);
    expect(ana.seen.peers).toEqual([{ peer: 2, name: "", at: null }]);
    bo.live.setName("Bo");
    server.run();
    expect(ana.seen.peers).toEqual([{ peer: 2, name: "Bo", at: null }]);
    bo.drop();
    await vi.advanceTimersByTimeAsync(1000);
    await ready(server);
    expect(ana.seen.peers).toEqual([{ peer: 2, name: "Bo", at: null }]);
  });
});

// Stands in for a map's Durable Object. It takes messages off a queue one at
// a time, like the real one's input gate, applies edits in that order, and
// skips an edit a browser sends again.
function fakeServer(start: GameMap) {
  let map = start;
  let revision = 1;
  const sockets: FakeSocket[] = [];
  const queue: [FakeSocket, Record<string, unknown>][] = [];
  const seen = new Map<string, number>();
  const skipped = new Map<string, number>();
  const patches: MapPatch[] = [];
  let refuse = "";
  const deaf = new Set<FakeSocket>();
  const held = new Map<FakeSocket, Record<string, unknown>[]>();

  class FakeSocket extends EventTarget {
    readyState: number = WebSocket.CONNECTING;
    peer = 0;
    client = "";
    isPongless = false;
    suffix = "";
    send(text: string) {
      if (this.readyState !== WebSocket.OPEN) throw new Error("Not open.");
      const message = JSON.parse(text) as Record<string, unknown>;
      const waiting = held.get(this);
      if (waiting) waiting.push(message);
      else queue.push([this, message]);
    }
    close(code = 1000) {
      if (this.readyState === WebSocket.CLOSED) return;
      this.readyState = WebSocket.CLOSED;
      const at = sockets.indexOf(this);
      if (at >= 0) sockets.splice(at, 1);
      this.dispatchEvent(Object.assign(new Event("close"), { code }));
    }
    hear(message: object) {
      if (deaf.has(this)) return;
      this.dispatchEvent(
        Object.assign(new Event("message"), { data: JSON.stringify(message) }),
      );
    }
  }

  const run = () => {
    while (queue.length > 0) {
      const [from, data] = queue.shift() as [
        FakeSocket,
        Record<string, unknown>,
      ];
      if (from.readyState !== WebSocket.OPEN) continue;
      if (data.type === "ping") {
        if (!from.isPongless) from.hear({ type: "pong" });
      } else if (data.type === "hello") {
        from.peer = Math.max(0, ...sockets.map((socket) => socket.peer)) + 1;
        from.client = String(data.client);
        const peers = sockets.map((socket) => ({
          peer: socket.peer,
          name: "",
        }));
        for (const socket of sockets) {
          socket.hear({ type: "join", peer: from.peer, name: data.name });
        }
        const taken = new Set(sockets.map((socket) => socket.suffix));
        let suffix = typeof data.suffix === "string" ? data.suffix : "";
        while (!suffix || taken.has(suffix)) suffix = randomSuffix();
        from.suffix = suffix;
        sockets.push(from);
        from.hear({
          type: "welcome",
          peer: from.peer,
          suffix,
          revision,
          map,
          peers,
        });
      } else if (data.type === "patch") {
        const id = Number(data.id);
        if (refuse) {
          from.hear({ type: "refused", id, error: refuse });
          continue;
        }
        if (id <= (seen.get(from.client) ?? 0)) {
          const isSkipped = id <= (skipped.get(from.client) ?? 0);
          from.hear({
            type: "ack",
            id,
            revision,
            ...(isSkipped && { skipped: true }),
          });
          continue;
        }
        const kept = keepNewerEdits(data.patch as MapPatch, map);
        const fit = fitPatch(map, kept.patch);
        if ("error" in fit) {
          from.hear({ type: "refused", id, error: fit.error });
          continue;
        }
        const fitted = fit.patch;
        seen.set(from.client, id);
        if (kept.isSkipped) skipped.set(from.client, id);
        patches.push(fitted);
        map = applyPatch(map, fitted);
        revision += 1;
        for (const socket of sockets) {
          socket.hear({
            ...data,
            patch: fitted,
            revision,
            peer: from.peer,
            client: from.client,
            ...(kept.isSkipped && { skipped: true }),
          });
        }
      } else if (data.type === "cursor") {
        for (const socket of sockets) {
          if (socket === from) continue;
          socket.hear({
            type: "cursor",
            peer: from.peer,
            at: { x: data.x, y: data.y },
          });
        }
      } else if (data.type === "rename") {
        for (const socket of sockets) {
          if (socket === from) continue;
          socket.hear({
            type: "rename",
            peer: from.peer,
            name: data.name,
          });
        }
      }
    }
  };

  // A browser editing the map, with the map its editor shows.
  const join = (
    name: string,
    from = start,
    {
      isPongless = false,
      network = null,
      history,
    }: {
      isPongless?: boolean;
      network?: ReturnType<typeof fakeNetwork> | null;
      history?: ReturnType<typeof createEditHistory>;
    } = {},
  ) => {
    let local = from;
    let current: FakeSocket | null = null;
    const seenBy = {
      peers: [] as LivePeer[],
      idle: [] as number[],
      dropped: [] as string[],
    };
    const connected: boolean[] = [];
    const live = openLiveMap({
      url: "ws://rooms.test/maps/x/live",
      secret: "s",
      name,
      map: from,
      network,
      connect: () => {
        const socket = new FakeSocket();
        socket.isPongless = isPongless;
        current = socket;
        // Opens on the next turn, like a real socket, or fails then while
        // the browser is offline.
        queueMicrotask(() => {
          if (network?.isOffline) {
            socket.close(1006);
            return;
          }
          socket.readyState = WebSocket.OPEN;
          socket.dispatchEvent(new Event("open"));
        });
        return socket as unknown as WebSocket;
      },
      onChange: (patch) => {
        local = history
          ? history.applyRemote(local, patch)
          : applyPatch(local, patch);
      },
      onPeers: (peers) => {
        seenBy.peers = peers.map((peer) => ({ ...peer }));
      },
      onIdle: (at) => seenBy.idle.push(at),
      onRefused: () => {},
      onConnected: (isConnected) => connected.push(isConnected),
      onDropped: (reason) => seenBy.dropped.push(reason),
    });
    return {
      live,
      seen: seenBy,
      connected,
      get socket() {
        return current;
      },
      edit(change: (map: GameMap) => GameMap) {
        // Each browser has its own page, so its own id suffix.
        setIdSuffix(live.suffix);
        local = change(local);
        live.send(local);
      },
      drop() {
        current?.close(1006);
      },
      get map() {
        return local;
      },
    };
  };

  return {
    join,
    run,
    patches,
    // Stops a browser's socket hearing anything, leaving it open, as when its
    // network goes away after what it sent got through.
    deafen(editor: { socket: FakeSocket | null }) {
      if (editor.socket) deaf.add(editor.socket);
    },
    // Keeps what a browser sends from the server until released, as a slow
    // network does, while the browser still hears everyone else.
    hold(editor: { socket: FakeSocket | null }) {
      if (editor.socket) held.set(editor.socket, []);
    },
    release(editor: { socket: FakeSocket | null }) {
      const socket = editor.socket;
      if (!socket) return;
      for (const message of held.get(socket) ?? [])
        queue.push([socket, message]);
      held.delete(socket);
    },
    refuseWith(reason: string) {
      refuse = reason;
    },
    // Drops everything waiting, as when a connection fails mid-flight.
    lose() {
      queue.length = 0;
    },
    get map() {
      return map;
    },
  };
}

// The browser's own word on its network, as the window gives it.
function fakeNetwork() {
  const network = Object.assign(new EventTarget(), {
    isOffline: false,
    go(isOnline: boolean) {
      network.isOffline = !isOnline;
      network.dispatchEvent(new Event(isOnline ? "online" : "offline"));
    },
  });
  return network;
}
