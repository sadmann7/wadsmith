import type { GraphPatch } from "@rooms/graph-patch";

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

import type { LivePatch } from "@/lib/episodes/live";
import type { MapGraph } from "@/lib/graph/types";
import type { GameMap } from "@/lib/map/types";

import {
  type GraphMarks,
  type GraphStep,
  graphStepOf,
  markGraphWrites,
  pruneGraphMarks,
  restoreGraph,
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

// A step on a map that keeps its graph, as an online copy of it is undone:
// patches made from the graph before the step's first edit, and kept.
interface GraphEdit {
  from: MapGraph;
  step: GraphStep;
}

interface Step {
  id: number;
  undo: MapPatch;
  redo: MapPatch;
  graph?: GraphChange;
  edit?: GraphEdit;
  label: string;
  group?: string;
  batch?: string;
  at: number;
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
  // On an online map that keeps its linedefs and sectors, the step and the
  // patch to send as it is.
  sent?: { step: number; graph: GraphPatch };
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
  const marks: GraphMarks = {};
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
      patch && !patch.fields?.name ? patch : diffMaps(before, current);
    const received = patch?.received;
    if (getIsEmptyPatch(change) && !received) return;
    lastRemote = nextId - 1;
    remote.record(before, change, lastRemote);
    if (received)
      remote.record(received.before, received.patch, lastRemote, current);
  }

  // A step on a graph shared online goes back by the patches it kept, or not
  // at all.
  function restoreEdit(
    current: GameMap,
    step: Step,
    direction: "undo" | "redo",
  ): RestoredStep | undefined {
    if (!step.edit || !current.graph) return undefined;
    const restored = restoreGraph(
      current.graph,
      step.edit.step,
      step.id,
      marks,
      direction,
    );
    if (!restored) return undefined;
    const map = graphMap(restored.graph, current);
    shown = map;
    return {
      map,
      label: step.label,
      sent: { step: step.id, graph: restored.patch },
    };
  }

  // Takes steps the server turned away out of the history.
  function forget(ids: ReadonlySet<number>) {
    const kept = (step: Step) => !ids.has(step.id);
    done.splice(0, done.length, ...done.filter(kept));
    undone.splice(0, undone.length, ...undone.filter(kept));
    evicted = evicted.filter(kept);
  }

  const oldestId = () =>
    Math.min(
      nextId,
      ...[...evicted, ...done, ...undone].map((step) => step.id),
    );

  const getHasBatch = (batch: string) =>
    done.some((step) => step.batch === batch) ||
    undone.some((step) => step.batch === batch);
  return {
    applyRemote(current: GameMap, patch: LivePatch) {
      if (patch.refused) forget(new Set(patch.refused));
      if (patch.wrote?.length) {
        lastRemote = nextId - 1;
        markGraphWrites(marks, patch.wrote, lastRemote);
        pruneGraphMarks(marks, oldestId());
      }
      if (patch.map) {
        // The name, complevel and notes still go by the rules of room maps.
        observe(patch.map);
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
      const editOf = (from: MapGraph | undefined) => {
        if (!from || !after.graph) return undefined;
        const step = graphStepOf(from, after.graph);
        return step ? { from, step } : undefined;
      };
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
          const edit = editOf(last.edit?.from ?? before.graph);
          if (edit) last.edit = edit;
          else delete last.edit;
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
        ...(graph && editOf(before.graph)
          ? { edit: editOf(before.graph) }
          : {}),
        label: stepLabel,
        group,
        batch,
        at: now,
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
      for (let step = done.pop(); step; step = done.pop()) {
        if (isModelFixed && switchesModel(current, step.graph?.undo)) {
          done.push(step);
          return { map: current, label: step.label, isRefused: true };
        }
        if (isShared && current.graph && step.graph) {
          const restored = restoreEdit(current, step, "undo");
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
        if (getIsEmptyPatch(inverse) && !step.graph) continue;
        const next = withGraph(
          keepCorners(current, applyPatch(current, patch)),
          step.graph?.undo,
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
      for (let step = undone.pop(); step; step = undone.pop()) {
        if (isModelFixed && switchesModel(current, step.graph?.redo)) {
          undone.push(step);
          return { map: current, label: step.label, isRefused: true };
        }
        if (isShared && current.graph && step.graph) {
          const restored = restoreEdit(current, step, "redo");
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
        if (getIsEmptyPatch(inverse) && !step.graph) continue;
        const next = withGraph(
          keepCorners(current, applyPatch(current, patch)),
          step.graph?.redo,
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
      for (const record of Object.keys(marks)) delete marks[record];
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
