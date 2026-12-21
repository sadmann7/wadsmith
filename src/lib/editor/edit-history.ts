import { diffGraphs, type GraphPatch } from "@rooms/graph-patch";
import {
  applyPatch,
  combinePatches,
  createRemoteWrites,
  diffMaps,
  getIsEmptyPatch,
  keepLaterEdits,
  type MapPatch,
  missingCorners,
} from "@rooms/map-patch";

import type {
  LiveAnswer,
  LivePatch,
  LiveSendOptions,
} from "@/lib/episodes/live";
import type { MapGraph } from "@/lib/graph/types";
import type { GameMap } from "@/lib/map/types";

import {
  graphKeys,
  type GraphLanding,
  type GraphMarks,
  landStep,
  markGraphWrites,
  restoreGraph,
  writtenSince,
} from "@/lib/graph/graph-sync";
import { graphMap } from "@/lib/graph/rooms-view";
import { sectorVertices } from "@/lib/map/geometry";

import { describeEdit } from "./edit-label";

// Patches leave out a map's graph, which a step that changes it carries
// whole, with null for none.
interface GraphChange {
  undo: MapGraph | null;
  redo: MapGraph | null;
}

interface Step {
  id: number;
  undo: MapPatch;
  redo: MapPatch;
  graph?: GraphChange;
  label: string;
  group?: string;
  batch?: string;
  at: number;
  // The last revision someone else's edit to a shared graph had come at.
  heard: number;
}

type Direction = "undo" | "redo";

// What the server landed for a step, and which way its patch takes it.
interface Landed extends GraphLanding {
  direction: Direction;
  // Whether every edit of the step has been answered.
  isSettled: boolean;
}

interface RecordOptions {
  group?: string;
  batch?: string;
  label?: string;
}

export interface RestoredStep {
  map: GameMap;
  label: string;
  isRefused?: boolean;
  // How an online map that keeps its linedefs and sectors sends the step.
  sent?: LiveSendOptions;
}

interface StepOptions {
  isModelFixed?: boolean;
  // Whether the map is edited online, where a step on its graph goes out as
  // a patch the server checks, and is dropped once someone else wrote over
  // it.
  isShared?: boolean;
}

interface EditHistoryOptions {
  limit: number;
  groupDelay: number;
}

// Each step keeps only what one person changed. Edits from the room can
// supersede fields on either stack, including steps past the batch limit.
export function createEditHistory({ limit, groupDelay }: EditHistoryOptions) {
  const done: Step[] = [];
  const undone: Step[] = [];
  // Steps of a batch past the limit, which only undoing the whole batch
  // takes back, as long as some of its steps are still in the history.
  let evicted: Step[] = [];
  let nextId = 1;
  const remote = createRemoteWrites();
  let marks: GraphMarks = {};
  let heard = 0;
  const landings = new Map<number, Landed>();
  // Steps of which the server landed nothing, and whether that is because
  // someone else had done the same first.
  const gone = new Map<number, { isRepeat: boolean }>();
  let shown: GameMap | undefined;
  let lastRemote = 0;

  // An incoming patch can be followed by another before the next local edit.
  // For callers that only supply a current map, catch up from the last one.
  function observe(current: GameMap, patch?: LivePatch) {
    const before = shown;
    shown = current;
    if (!before || (before === current && !patch?.received)) return;
    if (done.length === 0 && undone.length === 0) return;
    const change =
      patch && !patch.map && !patch.fields?.name
        ? patch
        : diffMaps(before, current);
    const received = patch?.received;
    if (getIsEmptyPatch(change) && !received) return;
    lastRemote = nextId - 1;
    remote.record(before, change, lastRemote);
    if (received)
      remote.record(received.before, received.patch, lastRemote, current);
  }

  // What takes a step on a shared graph back or forth: what the server
  // landed for it, or what it did here until that is known.
  function sharedPatch(
    current: GameMap,
    { id, graph }: Step,
    direction: Direction,
  ) {
    if (!current.graph || !graph?.undo || !graph.redo) return undefined;
    const landed = landings.get(id);
    if (landed?.isSettled && landed.direction === direction) {
      return landed.patch;
    }
    const made =
      direction === "undo"
        ? diffGraphs(graph.redo, graph.undo, 0)
        : diffGraphs(graph.undo, graph.redo, 0);
    return made.set || made.merge ? made : undefined;
  }

  // A step on a graph shared online goes back whole or not at all. The patch
  // that goes out is picked once the server has answered everything before
  // it, so it never rests on an edit that was turned away.
  function restoreShared(
    current: GameMap,
    step: Step,
    made: GraphPatch,
    direction: Direction,
  ): RestoredStep | undefined {
    if (!current.graph) return undefined;
    const landedAt = () => {
      const landed = landings.get(step.id);
      return landed?.direction === direction ? landed : undefined;
    };
    const since = landedAt()?.since ?? step.heard;
    if (writtenSince(marks, made, since).length > 0) return undefined;
    const graph = restoreGraph(current.graph, made);
    if (!graph) return undefined;
    const { patch } = keepLaterEdits(
      current,
      besideGraph(step[direction]),
      besideGraph(step[direction === "undo" ? "redo" : "undo"]),
      remote.since(step.id),
    );
    const map = graphMap(graph, applyPatch(current, patch));
    shown = map;
    return {
      map,
      label: step.label,
      sent: {
        step: step.id,
        direction,
        restore: () => {
          const lost = gone.get(step.id);
          if (lost)
            return lost.isRepeat ? { keys: graphKeys(made) } : undefined;
          const landed = landedAt();
          const patch = landed?.patch ?? made;
          const keys = writtenSince(marks, patch, landed?.since ?? step.heard);
          return keys.length > 0 ? { keys } : { patch, since: landed?.since };
        },
      },
    };
  }

  // Takes a step nothing of which is on the server out of the history.
  function forget(id: number, isRepeat: boolean) {
    const kept = (step: Step) => step.id !== id;
    done.splice(0, done.length, ...done.filter(kept));
    undone.splice(0, undone.length, ...undone.filter(kept));
    evicted = evicted.filter(kept);
    landings.delete(id);
    gone.set(id, { isRepeat });
  }

  function takeAnswer({ step, direction, isSettled, landed }: LiveAnswer) {
    const last = direction ? undefined : landings.get(step);
    const landing = landed
      ? landStep(last, landed.before, landed.after, landed.revision)
      : last;
    if (landing) {
      landings.set(step, {
        ...landing,
        direction: direction === "undo" ? "redo" : "undo",
        isSettled,
      });
      return;
    }
    landings.delete(step);
    if (isSettled) forget(step, Boolean(landed) && !last);
  }

  const getHasBatch = (batch: string) =>
    done.some((step) => step.batch === batch) ||
    undone.some((step) => step.batch === batch);
  return {
    applyRemote(current: GameMap, patch: LivePatch) {
      if (patch.opened !== undefined) {
        // Every step so far is in the map this link opened with.
        marks = {};
        heard = patch.opened;
        for (const step of [...evicted, ...done, ...undone]) step.heard = heard;
        for (const [id, landed] of landings) {
          if (landed.isSettled) landed.since = heard;
          else landings.delete(id);
        }
      }
      if (patch.wrote) {
        lastRemote = nextId - 1;
        heard = patch.wrote.revision;
        markGraphWrites(marks, patch.wrote.paths, heard);
      }
      if (patch.answered) takeAnswer(patch.answered);
      if (patch.map) {
        // The name, complevel and notes still go by the rules of room maps.
        observe(patch.map, patch);
        return patch.map;
      }
      const next = getIsEmptyPatch(patch)
        ? current
        : applyPatch(current, patch);
      observe(next, patch);
      return next;
    },
    // Edits of one group close together join one step, like a drag's moves.
    // Edits of one batch stay separate steps that can still be undone
    // together. Returns the id of the step the edit went into, if it changed
    // anything.
    record(
      before: GameMap,
      after: GameMap,
      { group, batch, label }: RecordOptions = {},
    ) {
      observe(before);
      shown = after;
      const redo = diffMaps(before, after);
      const graph =
        before.graph === after.graph
          ? undefined
          : { undo: before.graph ?? null, redo: after.graph ?? null };
      if (getIsEmptyPatch(redo) && !graph) return;
      const undo = diffMaps(after, before);
      const stepLabel = label ?? describeEdit(before, after, redo);
      const now = Date.now();
      const last = done.at(-1);
      undone.length = 0;
      evicted = evicted.filter((step) => step.batch && getHasBatch(step.batch));
      if (
        group &&
        last?.group === group &&
        last.id > lastRemote &&
        last.batch === batch &&
        now - last.at < groupDelay
      ) {
        last.redo = combinePatches(last.redo, redo);
        last.undo = combinePatches(undo, last.undo);
        if (graph) {
          last.graph = {
            undo: last.graph?.undo ?? graph.undo,
            redo: graph.redo,
          };
          const landed = landings.get(last.id);
          if (landed) landed.isSettled = false;
        }
        if (label) last.label = label;
        last.at = now;
        return last.id;
      }
      const id = nextId;
      nextId += 1;
      done.push({
        id,
        undo,
        redo,
        ...(graph ? { graph } : {}),
        label: stepLabel,
        group,
        batch,
        at: now,
        heard,
      });
      const oldest = done.length > limit ? done.shift() : undefined;
      // A batch's last step out takes its evicted steps with it.
      if (oldest?.batch) {
        const { batch } = oldest;
        if (getHasBatch(batch)) evicted.push(oldest);
        else evicted = evicted.filter((step) => step.batch !== batch);
      }
      return id;
    },
    // A step none of whose changes are still its own is dropped, and the
    // one before it goes back instead.
    undoStep(
      current: GameMap,
      { isModelFixed = false, isShared = false }: StepOptions = {},
    ): RestoredStep | undefined {
      observe(current);
      const isGraphKept = isShared && Boolean(current.graph);
      for (let step = done.pop(); step; step = done.pop()) {
        if (isModelFixed && switchesModel(current, step.graph?.undo)) {
          done.push(step);
          return { map: current, label: step.label, isRefused: true };
        }
        const made = isShared ? sharedPatch(current, step, "undo") : undefined;
        if (made) {
          const restored = restoreShared(current, step, made, "undo");
          if (!restored) continue;
          undone.push(step);
          return restored;
        }
        const { patch, inverse } = keepLaterEdits(
          current,
          step.undo,
          step.redo,
          remote.since(step.id),
        );
        if (getIsEmptyPatch(inverse) && (!step.graph || isGraphKept)) {
          continue;
        }
        const next = withGraph(
          keepCorners(current, applyPatch(current, patch)),
          isGraphKept ? undefined : step.graph?.undo,
        );
        // A room can't come back on corners someone else removed since, so
        // that step is gone.
        if (getHasLostCorners(current, next)) return undefined;
        undone.push({ ...step, undo: patch, redo: inverse });
        shown = next;
        return { map: next, label: step.label };
      }
      return undefined;
    },
    undo(current: GameMap) {
      return this.undoStep(current)?.map;
    },
    redoStep(
      current: GameMap,
      { isModelFixed = false, isShared = false }: StepOptions = {},
    ): RestoredStep | undefined {
      observe(current);
      const isGraphKept = isShared && Boolean(current.graph);
      for (let step = undone.pop(); step; step = undone.pop()) {
        if (isModelFixed && switchesModel(current, step.graph?.redo)) {
          undone.push(step);
          return { map: current, label: step.label, isRefused: true };
        }
        const made = isShared ? sharedPatch(current, step, "redo") : undefined;
        if (made) {
          const restored = restoreShared(current, step, made, "redo");
          if (!restored) continue;
          done.push({ ...step, group: undefined });
          return restored;
        }
        const { patch, inverse } = keepLaterEdits(
          current,
          step.redo,
          step.undo,
          remote.since(step.id),
        );
        if (getIsEmptyPatch(inverse) && (!step.graph || isGraphKept)) {
          continue;
        }
        const next = withGraph(
          keepCorners(current, applyPatch(current, patch)),
          isGraphKept ? undefined : step.graph?.redo,
        );
        if (getHasLostCorners(current, next)) return undefined;
        done.push({ ...step, undo: inverse, redo: patch, group: undefined });
        shown = next;
        return { map: next, label: step.label };
      }
      return undefined;
    },
    redo(current: GameMap) {
      return this.redoStep(current)?.map;
    },
    // Takes back every step of one batch, wherever it sits in the history.
    // Nothing changes if none of it is left, or if that would bring a room
    // back on lost corners.
    undoBatch(
      batch: string,
      current: GameMap,
      { isShared = false }: Pick<StepOptions, "isShared"> = {},
    ) {
      observe(current);
      if (!getHasBatch(batch)) return undefined;
      // Steps on a shared graph go back one at a time, each checked by the
      // server, so a whole batch can't go back in one edit.
      if (isShared && current.graph) return undefined;
      const ofBatch = (step: Step) => step.batch === batch;
      const steps = [...evicted.filter(ofBatch), ...done.filter(ofBatch)];
      const next = steps.toReversed().reduce((map, step) => {
        const { patch } = keepLaterEdits(
          map,
          step.undo,
          step.redo,
          remote.since(step.id),
        );
        return withGraph(
          keepCorners(map, applyPatch(map, patch)),
          step.graph?.undo,
        );
      }, current);
      if (getHasLostCorners(current, next)) return undefined;
      evicted = evicted.filter((step) => !ofBatch(step));
      done.splice(0, done.length, ...done.filter((step) => !ofBatch(step)));
      undone.splice(
        0,
        undone.length,
        ...undone.filter((step) => !ofBatch(step)),
      );
      shown = next;
      return next;
    },
    // Whether any step of one batch is still in the history.
    hasBatch: getHasBatch,
    // The ids of the steps on the map now, leaving out what a redo would
    // bring back.
    getDoneIds: () => new Set([...evicted, ...done].map((step) => step.id)),
    canUndo: () => done.length > 0,
    canRedo: () => undone.length > 0,
    // Forgets every step, as when the whole map was swapped for another.
    clear() {
      done.length = 0;
      undone.length = 0;
      evicted = [];
      remote.clear();
      marks = {};
      landings.clear();
      gone.clear();
      shown = undefined;
    },
  };
}

function getHasLostCorners(current: GameMap, next: GameMap) {
  const before = missingCorners(current);
  return [...missingCorners(next)].some((id) => !before.has(id));
}

// Corners a step would take away that a room still uses, like one someone
// else drew against them since, stay where they are.
function keepCorners(current: GameMap, next: GameMap): GameMap {
  const used = new Set(next.sectors.flatMap(sectorVertices));
  const missing = [...used].filter(
    (id) => !next.vertices[id] && current.vertices[id],
  );
  if (missing.length === 0) return next;
  return {
    ...next,
    vertices: {
      ...next.vertices,
      ...Object.fromEntries(missing.map((id) => [id, current.vertices[id]])),
    },
  };
}

// The part of a step on a shared graph that goes beside it, its notes and
// settings, leaving out the rooms read from the graph.
function besideGraph({ set, merge, order, fields }: MapPatch): MapPatch {
  return {
    ...(set?.notes && { set: { notes: set.notes } }),
    ...(merge?.notes && { merge: { notes: merge.notes } }),
    ...(order?.notes && { order: { notes: order.notes } }),
    ...(fields && { fields }),
  };
}

function switchesModel(map: GameMap, graph: MapGraph | null | undefined) {
  return graph !== undefined && !graph !== !map.graph;
}

function withGraph(map: GameMap, graph: MapGraph | null | undefined) {
  if (graph === undefined) return map;
  const next = { ...map };
  if (graph) next.graph = graph;
  else delete next.graph;
  return next;
}
