import {
  applyGraphPatch,
  fitGraphPatch,
  type GraphPatch,
  type GraphWrites,
  noteGraphWrites,
  parseGraphPatch,
} from "@rooms/graph-patch";
import {
  applyPatch,
  fitPatch,
  keepNewerEdits,
  type MapPatch,
  randomSuffix,
} from "@rooms/map-patch";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MapGraph } from "@/lib/graph/types";
import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { createEditHistory } from "@/lib/editor/edit-history";
import { splitLine, updateLine, updateSector } from "@/lib/graph/commands";
import { convertToGraph } from "@/lib/graph/model";
import { graphMap } from "@/lib/graph/rooms-view";
import { addNote, nextIds, setIdSuffix } from "@/lib/map/edit";
import { storedMap } from "@/lib/map/storage";
import { testMap } from "@/lib/map/test-map";

import { openLiveMap } from "./live";

const converted = convertToGraph(testMap);
if (!("map" in converted)) throw new Error(converted.problem);
const spare = {
  floor: 0,
  ceiling: 128,
  floorTexture: "FLOOR4_8",
  ceilingTexture: "CEIL3_5",
  light: 160,
  special: 0,
  tag: 0,
};
// The test map as linedefs and sectors, with a sector no side faces, which
// can go without taking anything with it.
const start = graphMap(
  {
    ...defined(converted.map.graph),
    sectors: { ...defined(converted.map.graph).sectors, spare },
  },
  converted.map,
);
const [sector, other] = Object.keys(defined(start.graph).sectors);
const [line] = Object.keys(defined(start.graph).lines);

const graphOf = (map: GameMap) => defined(map.graph);

describe("live editing of a map that keeps its linedefs and sectors", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    setIdSuffix("");
  });

  const ready = async (server: ReturnType<typeof graphServer>) => {
    await Promise.resolve();
    server.run();
  };

  it("says it reads graph patches and sends them only to a server that does", async () => {
    const old = graphServer(start, { isGraph: false });
    const ana = old.join("Ana");
    await ready(old);
    expect(old.hellos[0]).toMatchObject({ graph: 1 });
    expect(old.hellos[0].client).toMatch(/^[0-9a-f]{24}$/);
    expect(old.hellos[0].suffix).toMatch(/^[a-z]{6}$/);
    expect(ana.refused).toBe(true);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    old.run();
    expect(old.sent).toEqual([]);
    expect(graphOf(ana.map).sectors[sector].light).toBe(96);

    const server = graphServer(start);
    const bo = server.join("Bo");
    await ready(server);
    bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
    server.run();
    expect(server.sent).toHaveLength(1);
    expect(graphOf(server.map).sectors[sector].light).toBe(96);
    expect(bo.live.idle).toBe(true);
  });

  it("keeps a room map's hello as it was", async () => {
    const server = graphServer(start);
    const link = openLiveMap({
      url: "ws://rooms.test/maps/x/live",
      secret: "s",
      name: "Ana",
      map: testMap,
      connect: () => server.socket(),
      onChange: () => {},
      onPeers: () => {},
      onIdle: () => {},
      onRefused: () => {},
      onConnected: () => {},
      onDropped: () => {},
    });
    await ready(server);
    expect(server.hellos[0]).not.toHaveProperty("graph");
    link.close();
  });

  it("brings two editors' edits to different records together", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    bo.edit((graph) => updateLine(graph, line, { tag: 7 }));
    bo.edit((graph) => updateSector(graph, sector, { floor: 16 }));
    server.run();
    for (const editor of [ana, bo]) {
      expect(graphOf(editor.map)).toEqual(graphOf(server.map));
      expect(editor.live.idle).toBe(true);
    }
    expect(graphOf(server.map).sectors[sector]).toMatchObject({
      light: 96,
      floor: 16,
    });
    // The rooms shown are read from the graph again.
    const room = defined(ana.map.sectors.find((item) => item.id === sector));
    expect(room).toMatchObject({ light: 96, floor: 16 });
    expect(ana.map).toEqual(graphMap(graphOf(server.map), ana.map));
  });

  it("shows its waiting edits on top of what the server confirmed", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    server.hold(ana);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    bo.edit((graph) => updateSector(graph, sector, { floor: 16 }));
    server.run();
    expect(graphOf(ana.map).sectors[sector]).toMatchObject({
      light: 96,
      floor: 16,
    });
    expect(graphOf(defined(ana.live.confirmed)).sectors[sector]).toMatchObject({
      light: start.graph?.sectors[sector].light,
      floor: 16,
    });
    server.release(ana);
    server.run();
    expect(graphOf(bo.map).sectors[sector]).toMatchObject({
      light: 96,
      floor: 16,
    });
  });

  it("takes back an edit that clashes, naming the record, and its step", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    server.hold(bo);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    bo.edit((graph) => updateSector(graph, sector, { light: 200 }));
    server.run();
    // Until the refusal, the edit no longer fits what Bo has heard.
    expect(graphOf(bo.map).sectors[sector].light).toBe(96);
    server.release(bo);
    server.run();
    expect(bo.dropped).toEqual([["clash", [`sectors:${sector}`]]]);
    expect(bo.history.canUndo()).toBe(false);
    for (const editor of [ana, bo]) {
      expect(graphOf(editor.map).sectors[sector].light).toBe(96);
    }
  });

  it("gives new records ids no other editor makes, which never come back", () => {
    setIdSuffix("abc", { isCounting: true });
    const made = nextIds("v", ["v1abc", "v2"], 2);
    expect(made.every((id) => /^v\d+abc$/.test(id))).toBe(true);
    expect(new Set([...made, "v1abc"]).size).toBe(3);
    // With the newest removed, the next id is still a new one.
    const [again] = nextIds("v", ["v1abc"], 1);
    expect([...made, "v1abc"]).not.toContain(again);
    setIdSuffix("abc");
    expect(nextIds("v", ["v1abc", "v2"], 1)).toEqual(["v3abc"]);
  });

  it("lands records two editors add at once", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    const from = graphOf(start).vertices[graphOf(start).lines[line].from];
    const to = graphOf(start).vertices[graphOf(start).lines[line].to];
    const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    ana.edit((graph) => splitLine(graph, line, middle).graph);
    const [second] = Object.keys(graphOf(start).lines).slice(1);
    const { from: a, to: b } = graphOf(start).lines[second];
    const bFrom = graphOf(start).vertices[a];
    const bTo = graphOf(start).vertices[b];
    bo.edit(
      (graph) =>
        splitLine(graph, second, {
          x: (bFrom.x + bTo.x) / 2,
          y: (bFrom.y + bTo.y) / 2,
        }).graph,
    );
    server.run();
    expect(ana.dropped).toEqual([]);
    expect(bo.dropped).toEqual([]);
    const lines = Object.keys(graphOf(server.map).lines);
    expect(lines).toHaveLength(Object.keys(graphOf(start).lines).length + 2);
    expect(graphOf(ana.map)).toEqual(graphOf(server.map));
    expect(graphOf(bo.map)).toEqual(graphOf(server.map));
  });

  it("sends an undo as it was made, strict, and lands it", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    bo.edit((graph) => updateLine(graph, line, { tag: 7 }));
    server.run();
    expect(ana.undo()).toBe(true);
    server.run();
    const undo = server.sent.at(-1) as GraphPatch;
    expect(undo).toMatchObject({
      strict: true,
      merge: {
        sectors: { [sector]: { light: start.graph?.sectors[sector].light } },
      },
      base: { sectors: { [sector]: { light: 96 } } },
    });
    expect(graphOf(server.map).sectors[sector].light).toBe(
      graphOf(start).sectors[sector].light,
    );
    expect(graphOf(server.map).lines[line].tag).toBe(7);
    expect(ana.redo()).toBe(true);
    server.run();
    expect(graphOf(bo.map).sectors[sector].light).toBe(96);
  });

  it("drops a step whole once someone else wrote any of it", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.edit((graph) => updateSector(graph, sector, { light: 96, floor: 16 }));
    server.run();
    bo.edit((graph) => updateSector(graph, sector, { floor: 32 }));
    server.run();
    expect(ana.undo()).toBe(false);
    server.run();
    expect(ana.history.canUndo()).toBe(false);
    // Neither half of it went back.
    expect(graphOf(server.map).sectors[sector]).toMatchObject({
      light: 96,
      floor: 32,
    });
    expect(server.sent.some((patch) => patch.strict)).toBe(false);
  });

  it("drops a step that no longer fits the map shown", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    await ready(server);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    server.run();
    // A later step of Ana's own, which was dropped, left the field changed.
    ana.edit((graph) => updateSector(graph, sector, { light: 120 }));
    server.run();
    ana.history.applyRemote(ana.map, {
      answered: { step: 2, direction: "undo", isSettled: true },
    });
    expect(ana.undo()).toBe(false);
    expect(graphOf(server.map).sectors[sector].light).toBe(120);
  });

  it("drops an undo the server turns away, whole", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    server.run();
    // Bo's write reaches the server before Ana hears of it.
    server.deafen(ana);
    bo.edit((graph) => updateSector(graph, sector, { light: 200 }));
    server.run();
    expect(ana.undo()).toBe(true);
    server.hearAgain(ana);
    server.run();
    expect(ana.dropped.at(-1)?.[0]).toBe("clash");
    expect(ana.history.canUndo()).toBe(false);
    expect(ana.history.canRedo()).toBe(false);
    expect(graphOf(server.map).sectors[sector].light).toBe(200);
  });

  // The first counterexample the model found.
  it("doesn't bring back a sector two editors removed when one undoes", async () => {
    for (const isHeard of [true, false]) {
      const server = graphServer(start);
      const ana = server.join("Ana");
      const bo = server.join("Bo");
      await ready(server);
      server.hold(bo);
      const removed = (graph: MapGraph) => {
        const sectors = { ...graph.sectors };
        delete sectors.spare;
        return { ...graph, sectors };
      };
      if (!isHeard) server.deafen(bo);
      ana.edit(removed);
      bo.edit(removed);
      server.run();
      server.release(bo);
      server.run();
      bo.undo();
      server.hearAgain(bo);
      server.run();
      expect(graphOf(server.map).sectors).not.toHaveProperty("spare");
      expect(graphOf(bo.map).sectors).not.toHaveProperty("spare");
      expect(bo.history.canUndo()).toBe(false);
    }
  });

  // The second counterexample: an undo has to go by what its step wrote when
  // it was made. Bo's first step wrote a light Ana had just set the same way,
  // and his second, still waiting, sets it back, so the map he shows already
  // holds what undoing the first would write.
  it("keeps another editor's write that an undo would erase unseen", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    const was = graphOf(start).sectors[sector].light;
    server.hold(bo);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
    bo.edit((graph) => updateSector(graph, sector, { light: was }));
    server.run();
    server.release(bo);
    server.holdAnswers(bo, 2);
    server.run();
    expect(graphOf(bo.map).sectors[sector].light).toBe(was);
    bo.undo();
    bo.undo();
    server.run();
    server.releaseAnswers(bo);
    server.run();
    expect(graphOf(server.map).sectors[sector].light).toBe(96);
    for (const editor of [ana, bo]) {
      expect(graphOf(editor.map).sectors[sector].light).toBe(96);
    }
    expect(server.sent.some((patch) => patch.strict)).toBe(false);
  });

  const noted: GameMap = {
    ...start,
    notes: [{ id: "note-1", x: 0, y: 0, text: "a" }],
  };
  const write = (text: string) => (map: GameMap) => ({
    ...map,
    notes: [{ ...defined(map.notes)[0], text }],
  });

  it("keeps someone else's notes when undoing an edit to them", async () => {
    const server = graphServer(noted);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.editMap(write("b"));
    server.run();
    // Bo's note ends where Ana's did, so only who wrote it last tells.
    bo.editMap(write("c"));
    server.run();
    bo.editMap(write("b"));
    server.run();
    ana.undo();
    server.run();
    for (const map of [server.map, ana.map, bo.map]) {
      expect(defined(map.notes)[0].text).toBe("b");
    }
  });

  it("says so when someone else's note edit replaced its own", async () => {
    for (const isAway of [false, true]) {
      const server = graphServer(noted);
      const ana = server.join("Ana");
      const bo = server.join("Bo");
      await ready(server);
      if (isAway) bo.socket?.close(1006);
      else server.hold(bo);
      bo.editMap(write("bo"));
      ana.editMap(write("ana"));
      server.run();
      if (isAway) {
        vi.advanceTimersByTime(1000);
        await ready(server);
      } else {
        server.release(bo);
        server.run();
      }
      for (const map of [server.map, ana.map, bo.map]) {
        expect(defined(map.notes)[0].text).toBe("ana");
      }
      expect(bo.dropped).toEqual([["changed", undefined]]);
      expect(ana.dropped).toEqual([]);
    }
  });

  it("keeps a note or complevel someone else set to the same when undoing", async () => {
    const setLevel = (map: GameMap): GameMap => ({
      ...map,
      complevel: "mbf21",
    });
    for (const change of [write("b"), setLevel]) {
      for (const isFirst of [true, false]) {
        const server = graphServer(noted);
        const ana = server.join("Ana");
        const bo = server.join("Bo");
        await ready(server);
        const [first, second] = isFirst ? [ana, bo] : [bo, ana];
        server.hold(second);
        first.editMap(change);
        second.editMap(change);
        server.run();
        server.release(second);
        server.run();
        bo.undo();
        server.run();
        for (const map of [server.map, ana.map, bo.map]) {
          expect(map.complevel).toBe(change(noted).complevel);
          expect(map.notes).toEqual(change(noted).notes);
        }
      }
    }
  });

  it("doesn't take back a batch of steps at once", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    await ready(server);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }), {
      batch: "agent",
    });
    server.run();
    expect(
      ana.history.undoBatch("agent", ana.map, { isShared: true }),
    ).toBeUndefined();
    expect(ana.history.hasBatch("agent")).toBe(true);
  });

  it("keeps what someone else wrote while it was away, whatever the value", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    server.run();
    ana.socket?.close(1006);
    // Bo's light ends where Ana's did, so the map alone can't tell.
    bo.edit((graph) => updateSector(graph, sector, { light: 200 }));
    bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
    server.run();
    vi.advanceTimersByTime(1000);
    await ready(server);
    expect(ana.live.idle).toBe(true);
    ana.undo();
    server.run();
    for (const map of [server.map, ana.map, bo.map]) {
      expect(graphOf(map).sectors[sector].light).toBe(96);
    }
    expect(ana.history.canRedo()).toBe(false);
  });

  // The third counterexample: Bo's second removal was made on top of an undo
  // the server was about to turn away, so it never removed anything itself.
  it("keeps a removal that an undo made on top of a refused edit would erase", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    const removed = (graph: MapGraph) => {
      const sectors = { ...graph.sectors };
      delete sectors.spare;
      return { ...graph, sectors };
    };
    server.hold(bo);
    bo.edit(removed);
    expect(bo.undo()).toBe(true);
    ana.edit(removed);
    server.run();
    // Bo has heard Ana's removal, and still shows the sector his undo adds.
    expect(graphOf(bo.map).sectors).toHaveProperty("spare");
    bo.edit(removed);
    expect(bo.undo()).toBe(true);
    server.release(bo);
    server.run();
    for (const map of [server.map, ana.map, bo.map]) {
      expect(graphOf(map).sectors).not.toHaveProperty("spare");
    }
  });

  it("still undoes edits made in quick succession after the server restarts", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    await ready(server);
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    ana.edit((graph) => updateSector(graph, sector, { light: 200 }));
    server.run();
    server.restart();
    expect(ana.undo()).toBe(true);
    server.run();
    expect(ana.dropped).toEqual([]);
    expect(graphOf(server.map).sectors[sector].light).toBe(96);
    expect(ana.undo()).toBe(true);
    server.run();
    expect(ana.dropped).toEqual([]);
    expect(graphOf(server.map).sectors[sector]).toEqual(
      graphOf(start).sectors[sector],
    );
  });

  it("keeps a removal that an undo made before the link first opened would erase", async () => {
    const server = graphServer(start);
    const removed = (graph: MapGraph) => {
      const sectors = { ...graph.sectors };
      delete sectors.spare;
      return { ...graph, sectors };
    };
    const ana = server.join("Ana");
    await ready(server);
    const bo = server.join("Bo");
    bo.edit(removed);
    expect(bo.undo()).toBe(true);
    ana.edit(removed);
    server.run();
    await ready(server);
    expect(bo.dropped).toHaveLength(1);
    for (const map of [server.map, ana.map, bo.map]) {
      expect(graphOf(map).sectors).not.toHaveProperty("spare");
    }
  });

  describe("undo of what the server landed, not what was shown here", () => {
    const light = (graph: MapGraph, value: number, ids = [sector]) =>
      ids.reduce((next, id) => updateSector(next, id, { light: value }), graph);
    const lightsOf = (map: GameMap) =>
      [sector, other].map((id) => graphOf(map).sectors[id].light);
    const was = graphOf(start).sectors[sector].light;

    it("never brings back a light the server refused", async () => {
      const server = graphServer(start);
      const ana = server.join("Ana");
      const bo = server.join("Bo");
      await ready(server);
      ana.edit((graph) => light(graph, 96));
      server.run();
      server.hold(bo);
      bo.edit((graph) => light(graph, 160, [sector, other]));
      bo.edit((graph) => light(graph, 96));
      ana.edit((graph) => light(graph, 64, [other]));
      server.run();
      server.release(bo);
      server.run();
      expect(bo.dropped.map(([reason]) => reason)).toEqual(["clash"]);
      expect(bo.undo()).toBe(false);
      server.run();
      for (const map of [server.map, ana.map, bo.map]) {
        expect(lightsOf(map)).toEqual([96, 64]);
      }
    });

    it("counts edits made before the first welcome from the map it opened with", async () => {
      const server = graphServer(start);
      const ana = server.join("Ana");
      await ready(server);
      const earlier = graphMap(light(graphOf(start), 64), start);
      const bo = server.join("Bo", { earlier });
      const cal = server.join("Cal");
      expect(bo.undo()).toBe(true);
      cal.edit((graph) => light(graph, 160, [sector, other]));
      cal.edit((graph) => light(graph, was));
      expect(cal.undo()).toBe(true);
      ana.edit((graph) => light(graph, 96));
      ana.edit((graph) => light(graph, was));
      ana.edit((graph) => light(graph, 64, [other]));
      server.run();
      await ready(server);
      expect(bo.dropped).toEqual([["clash", [`sectors:${sector}`]]]);
      for (const map of [server.map, ana.map, bo.map, cal.map]) {
        expect(lightsOf(map)).toEqual([was, 64]);
      }
    });

    it("turns away the second of two early edits that someone else got between", async () => {
      const server = graphServer(start);
      const ana = server.join("Ana");
      await ready(server);
      const bo = server.join("Bo");
      bo.edit((graph) => light(graph, 96), { group: "light" });
      bo.edit((graph) => light(graph, 200), { group: "light" });
      ana.edit((graph) => light(graph, 96));
      server.run();
      await ready(server);
      expect(bo.dropped).toEqual([["clash", [`sectors:${sector}`]]]);
      for (const map of [server.map, ana.map, bo.map]) {
        expect(lightsOf(map)[0]).toBe(96);
      }
    });

    it("still undoes a light after a floor made before it was refused", async () => {
      const server = graphServer(start);
      const ana = server.join("Ana");
      const bo = server.join("Bo");
      await ready(server);
      server.hold(bo);
      bo.edit((graph) => updateSector(graph, sector, { floor: 16 }));
      ana.edit((graph) => updateSector(graph, sector, { floor: 32 }));
      ana.edit((graph) => light(graph, 96));
      server.run();
      bo.edit((graph) => light(graph, 200));
      server.release(bo);
      server.run();
      expect(lightsOf(server.map)[0]).toBe(200);
      expect(bo.dropped).toHaveLength(1);
      expect(bo.undo()).toBe(true);
      server.run();
      expect(bo.dropped).toHaveLength(1);
      expect(lightsOf(server.map)[0]).toBe(96);
      expect(bo.redo()).toBe(true);
      server.run();
      expect(lightsOf(server.map)[0]).toBe(200);
    });

    it("takes back only the part of a step that landed", async () => {
      const server = graphServer(start);
      const ana = server.join("Ana");
      const bo = server.join("Bo");
      await ready(server);
      server.hold(bo);
      bo.edit((graph) => light(graph, 96), { group: "looks" });
      bo.edit((graph) => light(graph, 160, [other]), { group: "looks" });
      ana.edit((graph) => light(graph, 64, [other]));
      server.run();
      server.release(bo);
      server.run();
      expect(lightsOf(server.map)).toEqual([96, 64]);
      expect(bo.undo()).toBe(true);
      server.run();
      expect(lightsOf(server.map)).toEqual([was, 64]);
    });

    it("takes back only that part when the undo was made before the answer", async () => {
      const server = graphServer(start);
      const ana = server.join("Ana");
      const bo = server.join("Bo");
      await ready(server);
      server.hold(bo);
      bo.edit((graph) => light(graph, 96), { group: "looks" });
      bo.edit((graph) => light(graph, 160, [other]), { group: "looks" });
      expect(bo.undo()).toBe(true);
      ana.edit((graph) => light(graph, 64, [other]));
      server.run();
      server.release(bo);
      server.run();
      for (const map of [server.map, ana.map, bo.map]) {
        expect(lightsOf(map)).toEqual([was, 64]);
      }
    });

    it("keeps a light someone else changed and set back since", async () => {
      const server = graphServer(start);
      const ana = server.join("Ana");
      const bo = server.join("Bo");
      await ready(server);
      bo.edit((graph) => light(graph, 96));
      server.run();
      ana.edit((graph) => light(graph, 200));
      ana.edit((graph) => light(graph, 96));
      server.run();
      expect(bo.undo()).toBe(false);
      server.run();
      expect(lightsOf(server.map)[0]).toBe(96);
    });

    it("undoes and redoes at once while its edits wait, in order", async () => {
      const server = graphServer(start);
      const ana = server.join("Ana");
      await ready(server);
      server.hold(ana);
      ana.edit((graph) => light(graph, 96));
      expect(ana.undo()).toBe(true);
      expect(lightsOf(ana.map)[0]).toBe(was);
      expect(ana.redo()).toBe(true);
      expect(ana.undo()).toBe(true);
      ana.edit((graph) => light(graph, 120));
      expect(lightsOf(ana.map)[0]).toBe(120);
      server.release(ana);
      server.run();
      expect(ana.dropped).toEqual([]);
      expect(ana.live.idle).toBe(true);
      expect(lightsOf(server.map)[0]).toBe(120);
      expect(ana.undo()).toBe(true);
      server.run();
      expect(lightsOf(server.map)[0]).toBe(was);
    });

    it("still undoes an edit whose answer was lost with the link", async () => {
      const server = graphServer(start);
      const ana = server.join("Ana");
      await ready(server);
      server.deafen(ana);
      ana.edit((graph) => light(graph, 96));
      server.run();
      ana.socket?.close(1006);
      vi.advanceTimersByTime(1000);
      await ready(server);
      expect(ana.live.idle).toBe(true);
      expect(ana.undo()).toBe(true);
      server.run();
      expect(ana.dropped).toEqual([]);
      expect(lightsOf(server.map)[0]).toBe(was);
    });
  });

  it("lands an edit and its undo made before the link first opened", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    expect(ana.undo()).toBe(true);
    await ready(server);
    expect(ana.dropped).toEqual([]);
    expect(graphOf(server.map).sectors[sector]).toEqual(
      graphOf(start).sectors[sector],
    );
    expect(ana.redo()).toBe(true);
    server.run();
    expect(graphOf(server.map).sectors[sector].light).toBe(96);
  });

  it("still undoes its own edits after a drop, made before it and during it", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    const was = graphOf(start).sectors[sector];
    ana.edit((graph) => updateSector(graph, sector, { light: 96 }));
    server.run();
    ana.socket?.close(1006);
    ana.edit((graph) => updateSector(graph, sector, { floor: 16 }));
    bo.edit((graph) => updateLine(graph, line, { tag: 7 }));
    server.run();
    vi.advanceTimersByTime(1000);
    await ready(server);
    expect(ana.undo()).toBe(true);
    expect(ana.undo()).toBe(true);
    server.run();
    expect(ana.dropped).toEqual([]);
    expect(graphOf(bo.map).sectors[sector]).toEqual(was);
    expect(graphOf(bo.map).lines[line].tag).toBe(7);
  });

  it("still undoes an edit whose answer was lost to two drops", async () => {
    for (const isQueued of [false, true]) {
      const server = graphServer(start);
      const ana = server.join("Ana");
      const bo = server.join("Bo");
      await ready(server);
      const was = graphOf(start).sectors[sector].light;
      server.deafen(bo);
      bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
      server.run();
      if (isQueued) expect(bo.undo()).toBe(true);
      bo.socket?.close(1006);
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
      server.holdAnswers(bo, 1);
      server.run();
      bo.socket?.close(1006);
      ana.edit((graph) => updateSector(graph, other, { light: 64 }));
      server.run();
      vi.advanceTimersByTime(5000);
      await ready(server);
      if (!isQueued) {
        expect(graphOf(server.map).sectors[sector].light).toBe(96);
        expect(bo.undo()).toBe(true);
        server.run();
      }
      expect(bo.dropped).toEqual([]);
      for (const map of [server.map, ana.map, bo.map]) {
        expect(graphOf(map).sectors[sector].light).toBe(was);
        expect(graphOf(map).sectors[other].light).toBe(64);
      }
    }
  });

  it("undoes to its own earlier edit when that one was answered between two drops", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    server.hold(bo);
    bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
    bo.edit((graph) => updateSector(graph, sector, { light: 120 }));
    bo.socket?.close(1006);
    ana.edit((graph) => updateSector(graph, other, { light: 64 }));
    server.run();
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    // The hello, the ping and the first edit are heard, and the answer to
    // the second is lost.
    server.run(3);
    expect(graphOf(server.map).sectors[sector].light).toBe(96);
    server.deafen(bo);
    server.run();
    expect(graphOf(server.map).sectors[sector].light).toBe(120);
    bo.socket?.close(1006);
    vi.advanceTimersByTime(5000);
    await ready(server);
    expect(bo.undo()).toBe(true);
    server.run();
    expect(bo.dropped).toEqual([]);
    expect(graphOf(server.map).sectors[sector].light).toBe(96);
  });

  it("still undoes a note or complevel whose answer was lost with the link", async () => {
    const noted = addNote(start, { x: 12, y: 12 }, "first");
    const [note] = defined(noted.notes);
    const changes: ((map: GameMap) => GameMap)[] = [
      (map) => ({ ...map, notes: [{ ...note, text: "bo" }] }),
      (map) => ({ ...map, complevel: "boom" }),
    ];
    for (const change of changes) {
      const server = graphServer(noted);
      const bo = server.join("Bo");
      await ready(server);
      bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
      server.run();
      server.deafen(bo);
      bo.editMap(change);
      server.run();
      bo.socket?.close(1006);
      vi.advanceTimersByTime(1000);
      await ready(server);
      const { notes, complevel } = change(noted);
      expect(server.map.notes).toEqual(notes);
      expect(server.map.complevel).toBe(complevel);
      expect(bo.undo()).toBe(true);
      server.run();
      expect(bo.dropped).toEqual([]);
      expect(server.map.notes).toEqual(noted.notes);
      expect(server.map.complevel).toBe(noted.complevel);
      // The edit before it stays.
      expect(graphOf(server.map).sectors[sector].light).toBe(96);
    }
  });

  it("still undoes an edit to what someone else changed, made between two drops", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    server.deafen(bo);
    bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
    server.run();
    ana.edit((graph) => updateSector(graph, other, { light: 64 }));
    server.run();
    bo.socket?.close(1006);
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    // The hello alone, so Bo sees Ana's light and hears no answer.
    server.run(1);
    server.deafen(bo);
    bo.edit((graph) => updateSector(graph, other, { light: 200 }));
    server.run();
    bo.socket?.close(1006);
    vi.advanceTimersByTime(5000);
    await ready(server);
    expect(graphOf(server.map).sectors[other].light).toBe(200);
    expect(bo.undo()).toBe(true);
    server.run();
    expect(bo.dropped).toEqual([]);
    expect(graphOf(server.map).sectors[other].light).toBe(64);
    expect(graphOf(server.map).sectors[sector].light).toBe(96);
  });

  it("doesn't take its own edit for someone else's after three drops", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    server.deafen(bo);
    bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
    server.run();
    bo.socket?.close(1006);
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    server.run(1);
    server.deafen(bo);
    bo.edit((graph) => {
      const sectors = { ...graph.sectors };
      delete sectors.spare;
      return { ...graph, sectors };
    });
    server.run();
    bo.socket?.close(1006);
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    // The hello, the ping and the first edit are heard, and the answer to
    // the second is lost again.
    server.run(3);
    server.deafen(bo);
    expect(bo.undo()).toBe(true);
    ana.edit((graph) => updateSector(graph, other, { light: 64 }));
    server.run();
    bo.socket?.close(1006);
    vi.advanceTimersByTime(5000);
    await ready(server);
    expect(bo.dropped).toEqual([]);
    expect(graphOf(server.map).sectors.spare).toEqual(spare);
    expect(graphOf(server.map).sectors[sector].light).toBe(96);
  });

  it("keeps a change someone else took back while the link was down twice", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    const { light } = graphOf(start).sectors[sector];

    server.deafen(bo);
    bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
    server.run();
    ana.edit((graph) => updateSector(graph, sector, { light }));
    server.run();
    bo.socket?.close(1006);
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    server.run(1);

    server.deafen(bo);
    bo.edit((graph) => updateSector(graph, sector, { light }));
    server.run();
    bo.socket?.close(1006);
    vi.advanceTimersByTime(5000);
    await ready(server);

    bo.undo();
    server.run();
    expect(graphOf(server.map).sectors[sector].light).toBe(light);
  });

  it("keeps a change someone else took back when a refusal went unheard", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    const bo = server.join("Bo");
    await ready(server);
    const { light } = graphOf(start).sectors[sector];

    bo.socket?.close(1006);
    bo.edit((graph) => updateSector(graph, sector, { light: 96 }));
    ana.edit((graph) => updateSector(graph, sector, { light: 64 }));
    server.run();
    ana.edit((graph) => updateSector(graph, sector, { light }));
    server.run();
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    server.run(1);

    server.deafen(bo);
    bo.edit((graph) => updateSector(graph, sector, { light }));
    server.run();
    bo.socket?.close(1006);
    vi.advanceTimersByTime(5000);
    await ready(server);

    bo.undo();
    server.run();
    expect(graphOf(server.map).sectors[sector].light).toBe(light);
  });

  it("names the linedefs and sectors in the way", async () => {
    const server = graphServer(start);
    const ana = server.join("Ana");
    await ready(server);
    server.refuseWith("clash", [`lines:${line}`, `sectors:${sector}`]);
    ana.edit((graph) => updateLine(graph, line, { tag: 3 }));
    server.run();
    expect(ana.dropped).toEqual([
      ["clash", [`lines:${line}`, `sectors:${sector}`]],
    ]);
  });
});

// Stands in for a map's Durable Object with the server's own graph rules:
// each graph edit lands whole through fitGraphPatch, which knows who wrote
// what, or is turned away with the records in its way.
function graphServer(first: GameMap, { isGraph = true } = {}) {
  let map = JSON.parse(JSON.stringify(storedMap(first))) as GameMap;
  let revision = 1;
  const writes: GraphWrites = { from: 1, paths: new Map() };
  const sockets: FakeSocket[] = [];
  const queue: [FakeSocket, Record<string, unknown>][] = [];
  const held = new Map<FakeSocket, Record<string, unknown>[]>();
  const deaf = new Map<FakeSocket, object[]>();
  const answers = new Map<FakeSocket, { left: number; kept: object[] }>();
  const hellos: Record<string, unknown>[] = [];
  const seen = new Map<string, number>();
  const sent: GraphPatch[] = [];
  let refusal: { error: string; keys: string[] } | null = null;

  class FakeSocket extends EventTarget {
    readyState: number = WebSocket.CONNECTING;
    peer = 0;
    client = "";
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
    hear(message: Record<string, unknown>, isAnswer = false) {
      const missed = deaf.get(this);
      if (missed) {
        missed.push(message);
        return;
      }
      const holding = answers.get(this);
      if (isAnswer && holding && holding.left > 0) {
        holding.left -= 1;
        holding.kept.push(message);
        return;
      }
      if (holding && holding.kept.length > 0 && !isAnswer) {
        holding.kept.push(message);
        return;
      }
      this.dispatchEvent(
        Object.assign(new Event("message"), { data: JSON.stringify(message) }),
      );
    }
  }

  const take = (from: FakeSocket, data: Record<string, unknown>) => {
    const id = Number(data.id);
    const patch = data.patch as MapPatch & { graph?: unknown };
    const refuse = (error: string, keys?: string[]) =>
      from.hear({ type: "refused", id, error, ...(keys && { keys }) }, true);
    // The last edit that landed answers for every one before it.
    if (id <= (seen.get(from.client) ?? 0)) {
      from.hear({ type: "ack", id, revision }, true);
      return;
    }
    if (refusal) {
      refuse(refusal.error, refusal.keys);
      return;
    }
    const { graph: part, ...rest } = patch;
    if (part === undefined) {
      const kept = keepNewerEdits(rest, map);
      const fit = fitPatch(map, kept.patch);
      if ("error" in fit) return refuse(fit.error);
      map = applyPatch(map, fit.patch);
      revision += 1;
      seen.set(from.client, id);
      for (const socket of sockets) {
        socket.hear(
          {
            ...data,
            patch: fit.patch,
            revision,
            peer: from.peer,
            client: from.client,
            ...(kept.isSkipped && { skipped: true }),
          },
          socket === from,
        );
      }
      return;
    }
    const parsed = parseGraphPatch(part);
    if (!parsed || parsed.at > revision) return refuse("invalid");
    sent.push(parsed);
    const held = defined(map.graph);
    const landed = fitGraphPatch(held, parsed, { writes, author: from.client });
    if ("error" in landed) return refuse(landed.error, landed.keys);
    revision += 1;
    seen.set(from.client, id);
    noteGraphWrites(writes, held, landed.patch, revision, from.client);
    map = { ...map, graph: applyGraphPatch(held, landed.patch) };
    for (const socket of sockets) {
      socket.hear(
        {
          type: "patch",
          id,
          patch: { graph: landed.patch },
          revision,
          peer: from.peer,
          client: from.client,
        },
        socket === from,
      );
    }
  };

  const run = (count = Number.POSITIVE_INFINITY) => {
    for (let left = count; queue.length > 0 && left > 0; left -= 1) {
      const [from, data] = queue.shift() as [
        FakeSocket,
        Record<string, unknown>,
      ];
      if (from.readyState !== WebSocket.OPEN) continue;
      if (data.type === "ping") from.hear({ type: "pong" });
      else if (data.type === "hello") {
        hellos.push(data);
        from.peer = sockets.length + 1;
        from.client = String(data.client);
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
          peers: [],
          ...(isGraph && { graph: 1 }),
        });
      } else if (data.type === "patch") take(from, data);
    }
  };

  const socket = () => {
    const opened = new FakeSocket();
    queueMicrotask(() => {
      opened.readyState = WebSocket.OPEN;
      opened.dispatchEvent(new Event("open"));
    });
    return opened as unknown as WebSocket;
  };

  // A browser editing the map, with the map its editor shows and its undo
  // steps, wired as the editor wires them.
  const join = (name: string, { earlier }: { earlier?: GameMap } = {}) => {
    let local = first;
    let current: FakeSocket | null = null;
    const history = createEditHistory({ limit: 50, groupDelay: 60_000 });
    if (earlier) history.record(earlier, first);
    const dropped: [string, string[] | undefined][] = [];
    let isRefused = false;
    const live = openLiveMap({
      url: "ws://rooms.test/maps/x/live",
      secret: "s",
      name,
      map: first,
      revision: 1,
      connect: () => {
        const opened = socket();
        current = opened as unknown as FakeSocket;
        return opened;
      },
      onChange: (patch) => {
        local = history.applyRemote(local, patch);
      },
      onPeers: () => {},
      onIdle: () => {},
      onRefused: () => {
        isRefused = true;
      },
      onConnected: () => {},
      onDropped: (reason, keys) => dropped.push([reason, keys]),
    });
    const options = { isModelFixed: true, isShared: true };
    const restore = (found: ReturnType<typeof history.undoStep>) => {
      if (!found) return false;
      local = found.map;
      live.send(local, found.sent);
      return true;
    };
    return {
      live,
      history,
      dropped,
      get socket() {
        return current;
      },
      get map() {
        return local;
      },
      get refused() {
        return isRefused;
      },
      edit(
        change: (graph: MapGraph) => MapGraph,
        options: { batch?: string; group?: string } = {},
      ) {
        setIdSuffix(live.suffix, { isCounting: true });
        const next = graphMap(change(graphOf(local)), local);
        const step = history.record(local, next, options);
        local = next;
        live.send(local, step === undefined ? {} : { step });
      },
      editMap(change: (map: GameMap) => GameMap) {
        const next = change(local);
        const step = history.record(local, next);
        local = next;
        live.send(local, step === undefined ? {} : { step });
      },
      undo: () => restore(history.undoStep(local, options)),
      redo: () => restore(history.redoStep(local, options)),
    };
  };

  return {
    join,
    run,
    socket,
    hellos,
    // The graph patches the server read, in order.
    sent,
    get map() {
      return map;
    },
    // Keeps what a browser sends from the server until released.
    hold(editor: { socket: FakeSocket | null }) {
      if (editor.socket) held.set(editor.socket, []);
    },
    release(editor: { socket: FakeSocket | null }) {
      const opened = editor.socket;
      if (!opened) return;
      for (const message of held.get(opened) ?? [])
        queue.push([opened, message]);
      held.delete(opened);
    },
    // Keeps everything the server says to a browser until heard again.
    deafen(editor: { socket: FakeSocket | null }) {
      if (editor.socket) deaf.set(editor.socket, []);
    },
    hearAgain(editor: { socket: FakeSocket | null }) {
      const opened = editor.socket;
      if (!opened) return;
      const missed = deaf.get(opened) ?? [];
      deaf.delete(opened);
      for (const message of missed)
        opened.hear(message as Record<string, unknown>);
    },
    // Keeps the server's answers to a browser's next edits, and what it
    // hears after them, until released, as a slow network does.
    holdAnswers(editor: { socket: FakeSocket | null }, count: number) {
      if (editor.socket) answers.set(editor.socket, { left: count, kept: [] });
    },
    releaseAnswers(editor: { socket: FakeSocket | null }) {
      const opened = editor.socket;
      if (!opened) return;
      const kept = answers.get(opened)?.kept ?? [];
      answers.delete(opened);
      for (const message of kept)
        opened.hear(message as Record<string, unknown>);
    },
    // Starts the memory of who wrote what over, as after a deploy.
    restart() {
      writes.from = revision;
      writes.paths.clear();
    },
    refuseWith(error: string, keys: string[]) {
      refusal = { error, keys };
    },
  };
}
