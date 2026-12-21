import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { unstable_dev, type Unstable_DevWorker } from "wrangler";

import type { GameMap } from "@/lib/map/types";

import { defined } from "@/lib/defined";
import { updateLine, updateSector } from "@/lib/graph/commands";
import { convertToGraph } from "@/lib/graph/model";
import { updateThing } from "@/lib/map/edit";
import { storedMap } from "@/lib/map/storage";
import { testMap } from "@/lib/map/test-map";

import { diffGraphs } from "./graph-patch";
import { diffMaps } from "./map-patch";

vi.setConfig({ testTimeout: 60_000 });

const origin = "http://localhost:3000";
let kept: string;
let worker: Unstable_DevWorker | undefined;

const start = async () => {
  worker = await unstable_dev(resolve(import.meta.dirname, "index.ts"), {
    config: resolve(import.meta.dirname, "../wrangler.jsonc"),
    ip: "127.0.0.1",
    persist: true,
    persistTo: kept,
    logLevel: "none",
    experimental: { disableExperimentalWarning: true },
  });
  return `http://${worker.address}:${worker.port}`;
};

beforeAll(async () => {
  kept = await mkdtemp(join(tmpdir(), "wadsmith-rooms-"));
});

afterAll(async () => {
  await worker?.stop();
  await rm(kept, { recursive: true, force: true });
});

describe("a map's online copy across a restart of the server", () => {
  it("keeps edits that hadn't been folded into the map yet", async () => {
    const converted = convertToGraph(testMap);
    if (!("map" in converted)) throw new Error(converted.problem);
    const graphMap = JSON.parse(
      JSON.stringify(storedMap(converted.map)),
    ) as GameMap;
    const graph = defined(graphMap.graph);
    const [sector] = Object.keys(graph.sectors);
    const [line] = Object.keys(graph.lines);
    const lit = updateSector(graph, sector, { light: 96 });
    const tagged = updateLine(lit, line, { tag: 9 });
    const moved = updateThing(testMap, "imp-1", { x: 800 });
    const turned = updateThing(moved, "imp-1", { angle: 90 });

    let base = await start();
    const made = [];
    for (const [map, patches] of [
      [testMap, [diffMaps(testMap, moved), diffMaps(moved, turned)]],
      [
        graphMap,
        [
          { graph: diffGraphs(graph, lit, 1) },
          { graph: diffGraphs(lit, tagged, 1) },
        ],
      ],
    ] as const) {
      const response = await fetch(`${base}/maps`, {
        method: "POST",
        headers: { Origin: origin },
        body: JSON.stringify(map),
      });
      const { id, secret } = (await response.json()) as {
        id: string;
        secret: string;
      };
      made.push(id);
      const socket = new WebSocket(
        `${base.replace("http", "ws")}/maps/${id}/live`,
        { headers: { Origin: origin } } as unknown as string[],
      );
      const heard: Record<string, unknown>[] = [];
      const echoes = new Promise<void>((done) =>
        socket.addEventListener("message", (event) => {
          heard.push(JSON.parse(String(event.data)));
          if (heard.filter((data) => data.type === "patch").length === 2) {
            done();
          }
        }),
      );
      await new Promise((open) => socket.addEventListener("open", open));
      socket.send(
        JSON.stringify({
          type: "hello",
          secret,
          graph: 1,
          client: "a".repeat(24),
        }),
      );
      // The first edit is folded into the map at once, and the second waits
      // in the log.
      patches.forEach((patch, at) =>
        socket.send(JSON.stringify({ type: "patch", id: at + 1, patch })),
      );
      await echoes;
      socket.close();
    }
    await worker?.stop();
    base = await start();
    const read = async (id: string) =>
      (await (
        await fetch(`${base}/maps/${id}`, { headers: { Origin: origin } })
      ).json()) as { revision: number; map: GameMap };
    expect(await read(made[0])).toEqual({
      revision: 3,
      map: JSON.parse(JSON.stringify(turned)),
    });
    expect(await read(made[1])).toEqual({
      revision: 3,
      map: { ...graphMap, graph: { ...graphMap.graph, ...tagged } },
    });
  });
});
