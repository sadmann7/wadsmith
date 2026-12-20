import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { unstable_dev, type Unstable_DevWorker } from "wrangler";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { updateLine, updateSector } from "@/lib/graph/commands";
import { convertToGraph } from "@/lib/graph/model";
import { parseMap, storedMap } from "@/lib/map/storage";
import { testMap } from "@/lib/map/test-map";

import { diffGraphs } from "./graph-patch";

// Every test waits on the local Workers runtime, a separate process that
// slows down as much as the machine does.
vi.setConfig({ testTimeout: 30_000 });

let worker: Unstable_DevWorker;
let base: string;
const origin = "http://localhost:3000";

beforeAll(async () => {
  worker = await unstable_dev(resolve(import.meta.dirname, "index.ts"), {
    config: resolve(import.meta.dirname, "../wrangler.jsonc"),
    ip: "127.0.0.1",
    persist: false,
    vars: { MAP_HELLO_SECONDS: "1" },
    logLevel: "none",
    experimental: { disableExperimentalWarning: true },
  });
  base = `http://${worker.address}:${worker.port}`;
}, 60_000);

afterAll(async () => {
  await worker?.stop();
});

const map = { vertices: {}, sectors: [], things: [], switches: [] };

const put = (id: string, secret: string, from: number, body: unknown) =>
  send(`/maps/${id}?base=${from}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${secret}` },
    body: JSON.stringify(body),
  });

describe("online map copies", () => {
  it("keeps a map that anyone with its id can read", async () => {
    const made = await create();
    expect(made.id).toMatch(/^[a-z0-9]{16}$/);
    expect(made.secret).toMatch(/^[0-9a-f]{48}$/);
    expect(made.revision).toBe(1);
    const read = await send(`/maps/${made.id}`);
    expect(read.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    expect(await read.json()).toEqual({ revision: 1, map });
    expect((await send("/maps/0000000000000000")).status).toBe(404);
  });

  it("writes only with the secret and on top of the latest revision", async () => {
    const { id, secret } = await create();
    const named = { ...map, name: "Hangar" };
    const written = await put(id, secret, 1, named);
    expect(await written.json()).toEqual({ revision: 2 });
    expect(await (await send(`/maps/${id}`)).json()).toEqual({
      revision: 2,
      map: named,
    });

    const stale = await put(id, secret, 1, { ...map, name: "Old" });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ revision: 2, map: named });

    const wrong = await put(id, "0".repeat(48), 2, map);
    expect(wrong.status).toBe(403);
    expect((await put(id, secret, 0, map)).status).toBe(400);
    expect(
      (await send(`/maps/${id}?base=2`, { method: "PUT", body: "{}" })).status,
    ).toBe(400);
  });

  it("keeps a big map in parts and reads it back whole", async () => {
    const note = { id: "n", x: 0, y: 0, text: "é".repeat(1_500_000) };
    const big = { ...map, notes: [note] };
    const { id, secret } = await create(big);
    expect(await (await send(`/maps/${id}`)).json()).toEqual({
      revision: 1,
      map: big,
    });
    expect((await put(id, secret, 1, map)).status).toBe(200);
    expect(await (await send(`/maps/${id}`)).json()).toEqual({
      revision: 2,
      map,
    });
  });

  it("refuses what isn't a map and what is too big", async () => {
    const bad = await send("/maps", { method: "POST", body: "not json" });
    expect(bad.status).toBe(400);
    const big = await send("/maps", {
      method: "POST",
      body: JSON.stringify({ text: "x".repeat(5 * 1024 * 1024) }),
    });
    expect(big.status).toBe(413);
  });

  it("answers a browser's preflight only for allowed sites", async () => {
    const allowed = await send("/maps/abcdefghijklmnop", {
      method: "OPTIONS",
    });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("Access-Control-Allow-Methods")).toContain(
      "PUT",
    );
    const other = await fetch(`${base}/maps`, {
      method: "OPTIONS",
      headers: { Origin: "https://example.com" },
    });
    expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

interface Live {
  socket: WebSocket;
  next: () => Promise<Record<string, unknown>>;
  closed: Promise<number>;
}

describe("live editing", () => {
  it("hands every editor each edit in order, and keeps it", async () => {
    const { id, secret } = await create({
      ...map,
      things: [{ id: "imp-1", kind: "imp", x: 0, y: 0, angle: 0 }],
    });
    const a = await live(id);
    a.socket.send(
      JSON.stringify({
        type: "hello",
        secret,
        name: "Ana",
        client: "a".repeat(24),
      }),
    );
    const welcome = await a.next();
    expect(welcome).toEqual({
      type: "welcome",
      peer: 1,
      suffix: expect.stringMatching(/^[a-z]{3}$/),
      revision: 1,
      graph: 1,
      map: {
        ...map,
        things: [{ id: "imp-1", kind: "imp", x: 0, y: 0, angle: 0 }],
      },
      peers: [],
    });
    // Bo asks for the letters Ana's ids end with, and gets others.
    const b = await live(id);
    b.socket.send(
      JSON.stringify({
        type: "hello",
        secret,
        name: "Bo",
        suffix: welcome.suffix,
      }),
    );
    const bo = await b.next();
    expect(bo).toMatchObject({ peer: 2, peers: [{ peer: 1, name: "Ana" }] });
    expect(bo.suffix).toMatch(/^[a-z]{3}$/);
    expect(bo.suffix).not.toBe(welcome.suffix);
    expect(await a.next()).toEqual({ type: "join", peer: 2, name: "Bo" });

    const moved = { id: "imp-1", kind: "imp", x: 64, y: 0, angle: 0 };
    a.socket.send(
      JSON.stringify({
        type: "patch",
        id: 7,
        patch: { merge: { things: { "imp-1": { x: 64 } } } },
      }),
    );
    const echo = {
      type: "patch",
      revision: 2,
      peer: 1,
      id: 7,
      client: "a".repeat(24),
    };
    expect(await a.next()).toMatchObject(echo);
    expect(await b.next()).toMatchObject(echo);

    // The same edit sent again after a drop is taken once.
    a.socket.send(
      JSON.stringify({
        type: "patch",
        id: 7,
        patch: { merge: { things: { "imp-1": { x: 64 } } } },
      }),
    );
    expect(await a.next()).toEqual({ type: "ack", id: 7, revision: 2 });

    // An add under an id someone else just took is turned away.
    b.socket.send(
      JSON.stringify({
        type: "patch",
        id: 1,
        patch: { set: { things: { "imp-1": { ...moved, x: 9 } } } },
      }),
    );
    expect(await b.next()).toEqual({ type: "refused", id: 1, error: "taken" });
    expect(await (await send(`/maps/${id}`)).json()).toMatchObject({
      revision: 2,
      map: { things: [moved] },
    });

    b.socket.send(JSON.stringify({ type: "cursor", x: 10.4, y: -3 }));
    expect(await a.next()).toEqual({
      type: "cursor",
      peer: 2,
      at: { x: 10, y: -3 },
    });

    // A whole map saved over the web tells everyone to read it again.
    expect((await put(id, secret, 2, map)).status).toBe(200);
    expect(await a.next()).toEqual({ type: "map", revision: 3, map });

    b.socket.close();
    expect(await a.next()).toEqual({ type: "leave", peer: 2 });
    a.socket.close();
  });

  it("turns away a connection without the secret and a bad patch", async () => {
    const { id, secret } = await create();
    const stranger = await live(id);
    stranger.socket.send(JSON.stringify({ type: "hello", secret: "nope" }));
    expect(await stranger.closed).toBe(4003);

    const editor = await live(id);
    editor.socket.send(JSON.stringify({ type: "hello", secret }));
    await editor.next();
    editor.socket.send(
      JSON.stringify({ type: "patch", patch: { set: { secrets: {} } } }),
    );
    editor.socket.send(JSON.stringify({ type: "cursor", x: 1, y: 2 }));
    // A room on a corner the map doesn't have is turned away.
    editor.socket.send(
      JSON.stringify({
        type: "patch",
        id: 1,
        patch: {
          set: {
            sectors: { s: { id: "s", vertices: ["a", "b", "c"] } },
          },
        },
      }),
    );
    expect(await editor.next()).toEqual({
      type: "refused",
      id: 1,
      error: "missing-corners",
    });
    // The bad patch is dropped, and nothing came back for either message.
    expect(await (await send(`/maps/${id}`)).json()).toMatchObject({
      revision: 1,
    });
    editor.socket.close();
    await expect(live("0000000000000000")).rejects.toThrow();
  });

  it("keeps a field someone changed since an edit was made", async () => {
    const thing = { id: "t", kind: "imp", x: 0, y: 0, angle: 0 };
    const { id, secret } = await create({ ...map, things: [thing] });
    const ana = await live(id);
    const client = "a".repeat(24);
    ana.socket.send(JSON.stringify({ type: "hello", secret, client }));
    await ana.next();
    const edit = (at: number, x: number, angle?: number) =>
      ana.socket.send(
        JSON.stringify({
          type: "patch",
          id: at,
          patch: {
            merge: { things: { t: { x, ...(angle && { angle }) } } },
            base: {
              merge: { things: { t: { x: 0, ...(angle && { angle: 0 }) } } },
            },
          },
        }),
      );
    edit(1, 72);
    expect(await ana.next()).toMatchObject({ type: "patch", id: 1 });
    edit(2, 56, 90);
    const skipped = await ana.next();
    expect(skipped).toMatchObject({
      id: 2,
      patch: { merge: { things: { t: { angle: 90 } } } },
      skipped: true,
    });
    expect(skipped.patch).not.toHaveProperty("base");
    // Sent again after a drop lost that echo, it is still said.
    edit(2, 56, 90);
    expect(await ana.next()).toMatchObject({
      type: "ack",
      id: 2,
      skipped: true,
    });
    edit(1, 72);
    expect(await ana.next()).toMatchObject({ type: "ack", id: 1 });
    expect(await (await send(`/maps/${id}`)).json()).toMatchObject({
      map: { things: [{ x: 72, angle: 90 }] },
    });
    ana.socket.close();
  });

  it("answers a ping, before and after the hello", async () => {
    const { id, secret } = await create();
    const editor = await live(id);
    editor.socket.send('{"type":"ping"}');
    expect(await editor.next()).toEqual({ type: "pong" });
    editor.socket.send(JSON.stringify({ type: "hello", secret }));
    expect(await editor.next()).toMatchObject({ type: "welcome" });
    editor.socket.send('{"type":"ping"}');
    expect(await editor.next()).toEqual({ type: "pong" });
    editor.socket.close();
  });

  it("keeps edits made in quick succession, and lets a silent link go", async () => {
    const { id, secret } = await create({ ...map, things: [] });
    const editor = await live(id);
    editor.socket.send(JSON.stringify({ type: "hello", secret }));
    await editor.next();
    for (let x = 1; x <= 5; x += 1) {
      editor.socket.send(
        JSON.stringify({
          type: "patch",
          id: x,
          patch:
            x === 1
              ? {
                  set: {
                    things: { t: { id: "t", kind: "imp", x, y: 0, angle: 0 } },
                  },
                }
              : { merge: { things: { t: { x } } } },
        }),
      );
    }
    for (let x = 1; x <= 5; x += 1) {
      expect(await editor.next()).toMatchObject({ type: "patch", id: x });
    }
    // A read straight after sees every edit, saved or still in memory.
    expect(await (await send(`/maps/${id}`)).json()).toMatchObject({
      revision: 6,
      map: { things: [{ x: 5 }] },
    });
    editor.socket.close();

    // A connection that never shows the secret is let go once a new one
    // comes after its time is up.
    const silent = await live(id);
    await new Promise((done) => setTimeout(done, 1200));
    const next = await live(id);
    expect(await silent.closed).toBe(4003);
    next.socket.close();
  });

  it("keeps a rejoining editor's peer number and broadcasts renames", async () => {
    const { id, secret } = await create();
    const memberA = "a".repeat(24);
    const memberB = "b".repeat(24);
    const memberC = "c".repeat(24);

    const a = await live(id);
    a.socket.send(
      JSON.stringify({ type: "hello", secret, name: "Ana", member: memberA }),
    );
    expect(await a.next()).toMatchObject({ type: "welcome", peer: 1 });

    const b = await live(id);
    b.socket.send(
      JSON.stringify({ type: "hello", secret, name: "", member: memberB }),
    );
    expect(await b.next()).toMatchObject({ type: "welcome", peer: 2 });
    expect(await a.next()).toEqual({ type: "join", peer: 2, name: "" });

    b.socket.send(JSON.stringify({ type: "rename", name: "Bo" }));
    expect(await a.next()).toEqual({ type: "rename", peer: 2, name: "Bo" });

    const c = await live(id);
    c.socket.send(
      JSON.stringify({ type: "hello", secret, name: "Cam", member: memberC }),
    );
    const welcomeC = await c.next();
    expect(welcomeC).toMatchObject({
      type: "welcome",
      peer: 3,
    });
    expect(welcomeC.peers).toEqual(
      expect.arrayContaining([
        { peer: 1, name: "Ana" },
        { peer: 2, name: "Bo" },
      ]),
    );
    expect(await a.next()).toEqual({ type: "join", peer: 3, name: "Cam" });
    expect(await b.next()).toEqual({ type: "join", peer: 3, name: "Cam" });

    b.socket.close();
    expect(await a.next()).toEqual({ type: "leave", peer: 2 });
    expect(await c.next()).toEqual({ type: "leave", peer: 2 });

    const bBack = await live(id);
    bBack.socket.send(
      JSON.stringify({
        type: "hello",
        secret,
        name: "Bo",
        client: "1".repeat(24),
        member: memberB,
      }),
    );
    expect(await bBack.next()).toMatchObject({ type: "welcome", peer: 2 });
    expect(await a.next()).toEqual({ type: "join", peer: 2, name: "Bo" });

    // Reconnecting before the stale socket closes keeps peer 2 and emits no leave.
    const bReconnect = await live(id);
    bReconnect.socket.send(
      JSON.stringify({
        type: "hello",
        secret,
        name: "Bo",
        client: "1".repeat(24),
        member: memberB,
      }),
    );
    expect(await bReconnect.next()).toMatchObject({ type: "welcome", peer: 2 });
    expect(await bBack.closed).toBe(1000);
    expect(await a.next()).toEqual({ type: "join", peer: 2, name: "Bo" });
    bReconnect.socket.send(JSON.stringify({ type: "cursor", x: 12, y: 34 }));
    expect(await a.next()).toEqual({
      type: "cursor",
      peer: 2,
      at: { x: 12, y: 34 },
    });

    a.socket.close();
    c.socket.close();
    bReconnect.socket.close();
  });
});

describe("live editing of a map that keeps its linedefs and sectors", () => {
  const converted = convertToGraph(testMap);
  if (!("map" in converted)) throw new Error(converted.problem);
  const kept = JSON.parse(JSON.stringify(storedMap(converted.map))) as GameMap;
  const graph = defined(kept.graph);
  const [sector] = Object.keys(graph.sectors);
  const [line] = Object.keys(graph.lines);

  let joined = 0;
  const join = async (id: string, secret: string, hello: object = {}) => {
    const editor = await live(id);
    joined += 1;
    const client = joined.toString(16).padStart(24, "0");
    editor.socket.send(
      JSON.stringify({ type: "hello", secret, graph: 1, client, ...hello }),
    );
    const welcome = await editor.next();
    expect(welcome).toMatchObject({ type: "welcome", graph: 1 });
    return editor;
  };
  const edit = (editor: Live, id: number, patch: object) =>
    editor.socket.send(JSON.stringify({ type: "patch", id, patch }));
  const read = async (id: string) =>
    (await (await send(`/maps/${id}`)).json()) as {
      revision: number;
      map: GameMap;
    };

  it("lets go of a browser that doesn't read graph patches", async () => {
    const { id, secret } = await create(kept);
    const old = await live(id);
    old.socket.send(JSON.stringify({ type: "hello", secret }));
    expect(await old.closed).toBe(4003);
    // Without an id of its own, its edits can't be told from anyone else's.
    const unnamed = await live(id);
    unnamed.socket.send(JSON.stringify({ type: "hello", secret, graph: 1 }));
    expect(await unnamed.closed).toBe(4003);
    const editor = await live(id);
    editor.socket.send(
      JSON.stringify({
        type: "hello",
        secret,
        graph: 1,
        client: "c".repeat(24),
      }),
    );
    expect(await editor.next()).toMatchObject({
      type: "welcome",
      revision: 1,
      graph: 1,
      map: kept,
    });
    editor.socket.close();
  });

  it("lands a graph edit for everyone and keeps it", async () => {
    const { id, secret } = await create(kept);
    const ana = await join(id, secret, { client: "a".repeat(24) });
    const bo = await join(id, secret);
    expect(await ana.next()).toMatchObject({ type: "join" });
    const lit = updateSector(graph, sector, { light: 96, floor: 8 });
    edit(ana, 1, { graph: diffGraphs(graph, lit, 1) });
    const echo = {
      type: "patch",
      revision: 2,
      id: 1,
      patch: {
        graph: { merge: { sectors: { [sector]: { light: 96, floor: 8 } } } },
      },
    };
    for (const editor of [ana, bo]) {
      const heard = await editor.next();
      expect(heard).toEqual({
        ...echo,
        peer: 1,
        client: "a".repeat(24),
      });
    }
    // Bo's edit to another record lands on top, made from the map before.
    const tagged = updateLine(graph, line, { tag: 9 });
    edit(bo, 1, { graph: diffGraphs(graph, tagged, 1) });
    expect(await ana.next()).toMatchObject({ type: "patch", revision: 3 });
    const online = await read(id);
    expect(online.revision).toBe(3);
    const both = updateLine(lit, line, { tag: 9 });
    expect(online.map).toEqual({ ...kept, graph: { ...kept.graph, ...both } });
    // The reader on main opens it with both edits.
    expect(parseMap(online.map).graph).toEqual(both);
    // The same edit sent again after a drop is taken once.
    edit(ana, 1, { graph: diffGraphs(graph, lit, 1) });
    expect(await ana.next()).toEqual({ type: "ack", id: 1, revision: 3 });
    ana.socket.close();
    bo.socket.close();
  });

  it("turns away the later of two edits to one field, naming the record", async () => {
    const { id, secret } = await create(kept);
    const ana = await join(id, secret);
    const bo = await join(id, secret);
    await ana.next();
    edit(ana, 1, {
      graph: diffGraphs(graph, updateSector(graph, sector, { floor: 8 }), 1),
    });
    await ana.next();
    await bo.next();
    // Bo's edit also changes a line, which stays as it was.
    const theirs = updateLine(
      updateSector(graph, sector, { floor: 24 }),
      line,
      { tag: 5 },
    );
    edit(bo, 1, { graph: diffGraphs(graph, theirs, 1) });
    expect(await bo.next()).toEqual({
      type: "refused",
      id: 1,
      error: "clash",
      keys: [`sectors:${sector}`],
    });
    const online = await read(id);
    expect(online.revision).toBe(2);
    expect(defined(online.map.graph).sectors[sector].floor).toBe(8);
    expect(defined(online.map.graph).lines[line].tag).toBe(
      graph.lines[line].tag,
    );
    ana.socket.close();
    bo.socket.close();
  });

  it("turns away an undo over someone else's write, even of an equal value", async () => {
    const { id, secret } = await create(kept);
    const ana = await join(id, secret);
    const bo = await join(id, secret);
    await ana.next();
    const was = graph.sectors[sector].light;
    const lit = updateSector(graph, sector, { light: 96 });
    const dim = updateSector(graph, sector, { light: 64 });
    edit(ana, 1, { graph: diffGraphs(graph, lit, 1) });
    edit(bo, 1, { graph: diffGraphs(lit, dim, 2) });
    edit(bo, 2, { graph: diffGraphs(dim, lit, 3) });
    for (let heard = 0; heard < 3; heard += 1) await bo.next();
    // Ana takes her edit back having heard of neither of Bo's. The light is
    // what she left, but Bo set it last.
    const undo = { ...diffGraphs(lit, graph, 2), strict: true };
    expect(undo.merge?.sectors?.[sector]).toEqual({ light: was });
    edit(ana, 2, { graph: undo });
    for (let heard = 0; heard < 3; heard += 1) await ana.next();
    expect(await ana.next()).toEqual({
      type: "refused",
      id: 2,
      error: "clash",
      keys: [`sectors:${sector}`],
    });
    expect(defined((await read(id)).map.graph).sectors[sector].light).toBe(96);
    // Her own later edits never stand in the way of taking one back.
    const tagged = updateLine(graph, line, { tag: 9 });
    edit(ana, 3, { graph: diffGraphs(graph, tagged, 4) });
    edit(ana, 4, { graph: { ...diffGraphs(tagged, graph, 4), strict: true } });
    expect(await ana.next()).toMatchObject({ type: "patch", id: 3 });
    expect(await ana.next()).toMatchObject({ type: "patch", id: 4 });
    expect(defined((await read(id)).map.graph).lines[line].tag).toBe(
      graph.lines[line].tag,
    );
    ana.socket.close();
    bo.socket.close();
  });

  it("turns away an edit that would leave the graph broken, or isn't one", async () => {
    const { id, secret } = await create(kept);
    const editor = await join(id, secret);
    const record = graph.lines[line];
    edit(editor, 1, {
      graph: {
        set: { lines: { extra: { ...record, to: "nowhere" } } },
        at: 1,
      },
    });
    expect(await editor.next()).toMatchObject({
      type: "refused",
      id: 1,
      error: "broken",
      keys: expect.arrayContaining(["lines:extra"]),
    });
    edit(editor, 2, {
      graph: {
        set: { lines: { extra: { ...record, color: "red" } } },
        at: 1,
      },
    });
    expect(await editor.next()).toEqual({
      type: "refused",
      id: 2,
      error: "invalid",
    });
    // An edit can't have been made at a revision the map hasn't reached.
    edit(editor, 3, {
      graph: diffGraphs(graph, updateLine(graph, line, { tag: 9 }), 2),
    });
    expect(await editor.next()).toEqual({
      type: "refused",
      id: 3,
      error: "invalid",
    });
    expect(await read(id)).toEqual({ revision: 1, map: kept });
    editor.socket.close();
  });

  it("never lands an edit to the rooms a graph map doesn't keep", async () => {
    const { id, secret } = await create(kept);
    const editor = await join(id, secret);
    const thing = { id: "imp-9", kind: "imp", x: 0, y: 0, angle: 0 };
    edit(editor, 1, { set: { things: { "imp-9": thing } } });
    expect(await editor.next()).toEqual({
      type: "refused",
      id: 1,
      error: "model",
    });
    edit(editor, 2, {
      merge: { sectors: { [sector]: { light: 1 } } },
      graph: diffGraphs(graph, updateSector(graph, sector, { light: 96 }), 1),
    });
    expect(await editor.next()).toEqual({
      type: "refused",
      id: 2,
      error: "model",
    });
    expect(await read(id)).toEqual({ revision: 1, map: kept });
    // Its name and notes are the map's own, and still change.
    const note = { id: "n1", x: 0, y: 0, text: "Hi" };
    edit(editor, 3, {
      set: { notes: { n1: note } },
      fields: { name: "Hangar" },
      graph: diffGraphs(graph, updateSector(graph, sector, { light: 96 }), 1),
    });
    expect(await editor.next()).toMatchObject({ type: "patch", revision: 2 });
    const online = await read(id);
    expect(online.map).toMatchObject({ name: "Hangar", notes: [note] });
    expect(defined(online.map.graph).sectors[sector].light).toBe(96);
    // An edit to the graph doesn't land without the name that came with it.
    edit(editor, 4, {
      fields: { name: "Depot" },
      base: { fields: { name: "Graph" } },
      graph: diffGraphs(
        defined(online.map.graph),
        updateSector(defined(online.map.graph), sector, { light: 64 }),
        2,
      ),
    });
    expect(await editor.next()).toEqual({
      type: "refused",
      id: 4,
      error: "clash",
      keys: [],
    });
    expect(await read(id)).toEqual(online);
    editor.socket.close();
  });

  it("never lands part of an edit that carries a graph on a room map", async () => {
    const thing = { id: "imp-1", kind: "imp", x: 0, y: 0, angle: 0 };
    const rooms = { ...map, things: [thing] };
    const { id, secret } = await create(rooms);
    const editor = await join(id, secret);
    edit(editor, 1, {
      merge: { things: { "imp-1": { x: 64 } } },
      graph: diffGraphs(graph, updateSector(graph, sector, { light: 96 }), 1),
    });
    expect(await editor.next()).toEqual({
      type: "refused",
      id: 1,
      error: "model",
    });
    expect(await read(id)).toEqual({ revision: 1, map: rooms });
    // The room edit alone lands as it always has.
    edit(editor, 2, { merge: { things: { "imp-1": { x: 64 } } } });
    expect(await editor.next()).toMatchObject({ type: "patch", revision: 2 });
    editor.socket.close();
  });

  it("never swaps rooms for a graph, or a graph for rooms, in a whole map", async () => {
    const rooms = await create(map);
    const swapped = await put(rooms.id, rooms.secret, 1, kept);
    expect(swapped.status).toBe(422);
    expect(await swapped.json()).toEqual({ error: expect.any(String) });
    expect(await read(rooms.id)).toEqual({ revision: 1, map });

    const graphs = await create(kept);
    expect((await put(graphs.id, graphs.secret, 1, map)).status).toBe(422);
    expect(await read(graphs.id)).toEqual({ revision: 1, map: kept });
    // A stale write still hears the newer copy first.
    expect((await put(graphs.id, graphs.secret, 7, map)).status).toBe(409);
    const named = { ...kept, name: "Hangar" };
    expect((await put(graphs.id, graphs.secret, 1, named)).status).toBe(200);
    expect(await read(graphs.id)).toEqual({ revision: 2, map: named });
  });
});

function live(id: string) {
  return new Promise<Live>((done, fail) => {
    const socket = new WebSocket(
      `${base.replace("http", "ws")}/maps/${id}/live`,
      {
        headers: { Origin: origin },
      } as unknown as string[],
    );
    const received: Record<string, unknown>[] = [];
    const waiting: ((message: Record<string, unknown>) => void)[] = [];
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as Record<string, unknown>;
      const take = waiting.shift();
      if (take) take(message);
      else received.push(message);
    });
    const closed = new Promise<number>((close) =>
      socket.addEventListener("close", (event) => close(event.code)),
    );
    socket.addEventListener("open", () =>
      done({
        socket,
        closed,
        next: () =>
          new Promise((take) => {
            const message = received.shift();
            if (message) take(message);
            else waiting.push(take);
          }),
      }),
    );
    socket.addEventListener("error", () => fail(new Error("Refused.")));
  });
}

function send(
  path: string,
  init: Omit<RequestInit, "headers"> & {
    headers?: Record<string, string>;
  } = {},
) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: { Origin: origin, ...init.headers },
  });
}

async function create(body: unknown = map) {
  const response = await send("/maps", {
    method: "POST",
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as {
    id: string;
    secret: string;
    revision: number;
  };
}
