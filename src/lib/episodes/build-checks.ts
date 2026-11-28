import type { CheckedIssue } from "@/lib/map/checks";
import type { GameMap } from "@/lib/map/types";
import type { Lump } from "@/lib/wad/compile";

import { defined } from "@/lib/defined";

import type { BuildCheckRequest, BuildCheckResult } from "./build-worker";

import { buildAndCheck, buildMap, type EpisodeMap } from "./episode-data";

type Build = Pick<BuildCheckResult, "problem" | "lumps" | "vanilla">;

interface Check {
  revision: number;
  result: Promise<string | null>;
  build?: Build;
}

interface Result {
  revision: number;
  build: Build;
}

interface Job {
  id: number;
  map: GameMap;
  vanilla: boolean;
  done: (build: Build) => void;
}

interface Builder {
  worker: Worker;
  job: Job | null;
}

// Building a big map's nodes takes seconds, so it runs off the page's thread
// once per saved revision, on a few workers at once.
const checks = new Map<string, Check>();
const queue: Job[] = [];
const builders: Builder[] = [];
const listeners = new Set<() => void>();
let nextId = 0;
const noVanilla: CheckedIssue[] = [];
let results: ReadonlyMap<string, Result> = new Map();
let snapshot = readChecks(results);

// Builds a map that isn't saved in an episode yet, like the one being edited,
// on the same workers. Aborting takes it out of the queue if it hasn't
// started, and it then resolves with nothing built.
export function buildInBackground(map: GameMap, signal?: AbortSignal) {
  return new Promise<Build>((resolve) => {
    if (typeof Worker === "undefined") {
      resolve(buildAndCheck(map));
      return;
    }
    const job: Job = { id: nextId++, map, vanilla: true, done: resolve };
    queue.push(job);
    signal?.addEventListener("abort", () => {
      const at = queue.indexOf(job);
      if (at < 0) return;
      queue.splice(at, 1);
      resolve({ problem: null, lumps: null, vanilla: [] });
    });
    runQueue();
  });
}

// Builds a map about to be played ahead of every other map waiting, without
// the vanilla checks, which the game doesn't wait for.
export function buildForPlay(map: GameMap) {
  return new Promise<Build>((resolve) => {
    const job: Job = { id: nextId++, map, vanilla: false, done: resolve };
    if (typeof Worker === "undefined") {
      resolve(buildOnPage(job));
      return;
    }
    queue.unshift(job);
    runQueue();
  });
}

export function checkBuild(entry: EpisodeMap) {
  const known = checks.get(entry.id);
  if (known?.revision === entry.mapRevision) return known.result;
  const check: Check = {
    revision: entry.mapRevision,
    result: buildInBackground(entry.map).then((build) => {
      check.build = build;
      results = new Map(results).set(entry.id, {
        revision: check.revision,
        build,
      });
      snapshot = readChecks(results);
      for (const listener of listeners) listener();
      return build.problem;
    }),
  };
  checks.set(entry.id, check);
  return check.result;
}

export function knownBuildProblem(entry: EpisodeMap) {
  return knownBuild(entry)?.problem;
}

export function knownLumps(entry: EpisodeMap): Lump[] | null {
  return knownBuild(entry)?.lumps ?? null;
}

export interface BuildChecks {
  problem: (entry: EpisodeMap) => string | null | undefined;
  lumps: (entry: EpisodeMap) => Lump[] | null;
  vanilla: (entry: EpisodeMap) => CheckedIssue[];
}

export const noBuildChecks = readChecks(new Map());

export function buildChecksSnapshot() {
  return snapshot;
}

export function buildCheckResult(id: string) {
  return results.get(id);
}

export function subscribeBuildChecks(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function runQueue() {
  while (queue.length > 0) {
    const builder =
      builders.find((item) => !item.job) ??
      (builders.length < builderLimit() ? startBuilder() : null);
    if (!builder) return;
    const job = defined(queue.shift());
    builder.job = job;
    const request: BuildCheckRequest = {
      id: job.id,
      map: job.map,
      vanilla: job.vanilla,
    };
    builder.worker.postMessage(request);
  }
}

function builderLimit() {
  return Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
}

function startBuilder() {
  const builder: Builder = {
    worker: new Worker(new URL("./build-worker.ts", import.meta.url), {
      type: "module",
    }),
    job: null,
  };
  builder.worker.addEventListener(
    "message",
    ({ data }: MessageEvent<BuildCheckResult>) => {
      if (builder.job?.id !== data.id) return;
      builder.job.done(data);
      builder.job = null;
      runQueue();
    },
  );
  // Without the worker, its map is built on the page instead, a frame later.
  builder.worker.addEventListener("error", async () => {
    const { job } = builder;
    builder.worker.terminate();
    builders.splice(builders.indexOf(builder), 1);
    runQueue();
    if (!job) return;
    await new Promise((next) => setTimeout(next));
    job.done(buildOnPage(job));
  });
  builders.push(builder);
  return builder;
}

function readChecks(from: ReadonlyMap<string, Result>): BuildChecks {
  const build = (entry: EpisodeMap) => {
    const result = from.get(entry.id);
    return result?.revision === entry.mapRevision ? result.build : undefined;
  };
  return {
    problem: (entry) => build(entry)?.problem,
    lumps: (entry) => build(entry)?.lumps ?? null,
    vanilla: (entry) => build(entry)?.vanilla ?? noVanilla,
  };
}

function knownBuild(entry: EpisodeMap) {
  const known = checks.get(entry.id);
  return known?.revision === entry.mapRevision ? known.build : undefined;
}

function buildOnPage({ map, vanilla }: Job): Build {
  return vanilla
    ? buildAndCheck(map)
    : { ...buildMap(map), vanilla: noVanilla };
}
