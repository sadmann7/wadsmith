// The editor's side of syncing a map that keeps its linedefs and sectors:
// the map it shows while its own edits wait for the server, what an edit
// wrote, and when an undo or redo may still go out. docs/graph-sync.md has
// the rules. It imports nothing but the patch code it shares with the rooms
// server, so the TLA-ts model runs it as is.
import {
  applyGraphPatch,
  diffGraphs,
  fitGraphPatch,
  type GraphCollection,
  graphCollections,
  type GraphPatch,
  type LandedGraphPatch,
} from "@rooms/graph-patch";

// A record, or one field of it, that an edit wrote.
export interface GraphPath {
  name: GraphCollection;
  key: string;
  field?: string;
}

// An undo step on a graph: the patch that made it, the one that takes it
// back, and what it wrote, all kept from when it was made.
export interface GraphStep {
  redo: GraphPatch;
  undo: GraphPatch;
  paths: GraphPath[];
}

// For each record someone else wrote, the newest step there was when the
// write was heard, for the whole record, for any part of it and per field.
// Steps up to that one are no longer this editor's there.
export type GraphMarks = Record<
  string,
  { whole: number; any: number; fields: Record<string, number> }
>;

// The graph with the editor's waiting edits on top, each as the server will
// land it, leaving off any it will turn away.
export function showGraph<T extends object>(
  confirmed: T,
  pending: readonly GraphPatch[],
): T {
  let graph = confirmed;
  for (const patch of pending) {
    const fit = fitGraphPatch(graph, loose(patch));
    if ("patch" in fit) graph = applyGraphPatch(graph, fit.patch);
  }
  return graph;
}

// Whether a waiting edit still lands on the graph as shown.
export function getFitsGraph(graph: object, patch: GraphPatch) {
  return "patch" in fitGraphPatch(graph, loose(patch));
}

// The records added or removed and the fields changed, as a patch landed on
// the graph it was applied to.
export function graphPathsOf(
  patch: LandedGraphPatch,
  before: object,
): GraphPath[] {
  const graph = before as Record<string, Record<string, unknown> | undefined>;
  const paths: GraphPath[] = [];
  for (const name of graphCollections) {
    for (const key of Object.keys(patch.set?.[name] ?? {})) {
      paths.push({ name, key });
    }
    for (const [key, fields] of Object.entries(patch.merge?.[name] ?? {})) {
      const old = graph[name]?.[key] as Record<string, unknown> | undefined;
      for (const [field, value] of Object.entries(fields)) {
        if (old && (old[field] ?? null) === value) continue;
        paths.push({ name, key, field });
      }
    }
  }
  return paths;
}

export function graphStepOf(
  before: object,
  after: object,
): GraphStep | undefined {
  const redo = diffGraphs(before, after, 0);
  if (!redo.set && !redo.merge) return undefined;
  return {
    redo,
    undo: diffGraphs(after, before, 0),
    paths: graphPathsOf(redo, before),
  };
}

// Notes someone else's writes, as heard when the newest step was `newest`.
export function markGraphWrites(
  marks: GraphMarks,
  paths: readonly GraphPath[],
  newest: number,
) {
  for (const { name, key, field } of paths) {
    const record = recordOf(name, key);
    const mark = (marks[record] ??= { whole: 0, any: 0, fields: {} });
    mark.any = newest;
    if (field === undefined) mark.whole = newest;
    else mark.fields[field] = newest;
  }
}

// Forgets marks older than every step left, which can't stop any of them.
export function pruneGraphMarks(marks: GraphMarks, oldest: number) {
  for (const [record, mark] of Object.entries(marks)) {
    if (mark.any < oldest) delete marks[record];
  }
}

// Whether someone else wrote any of what step `id` wrote since it was made.
export function getIsMarked(
  marks: GraphMarks,
  paths: readonly GraphPath[],
  id: number,
) {
  return paths.some(({ name, key, field }) => {
    const mark = marks[recordOf(name, key)];
    if (!mark) return false;
    if (field === undefined) return mark.any >= id;
    return mark.whole >= id || (mark.fields[field] ?? 0) >= id;
  });
}

// An undo or redo of step `id` on the graph shown, with the patch to send,
// or null when the step has to be dropped: someone else wrote over it, or
// it no longer fits. It never lands in part.
export function restoreGraph<T extends object>(
  graph: T,
  step: GraphStep,
  id: number,
  marks: GraphMarks,
  direction: "undo" | "redo",
): { graph: T; patch: GraphPatch } | null {
  if (getIsMarked(marks, step.paths, id)) return null;
  const made = direction === "undo" ? step.undo : step.redo;
  const fit = fitGraphPatch(graph, loose(made));
  if ("error" in fit) return null;
  return {
    graph: applyGraphPatch(graph, fit.patch),
    patch: { ...made, strict: true },
  };
}

// What an undo or redo needs to know of when its step was made: how many gaps
// there had been, and which edits to the same records were still waiting.
export interface GraphStepOrigin {
  gap: number;
  waiting: { id: number; at: number }[];
}

export function graphStepOrigin(
  patch: GraphPatch,
  pending: readonly { id: number; patch: GraphPatch }[],
  gaps: readonly number[],
): GraphStepOrigin {
  return {
    gap: gaps.length,
    waiting: pending
      .filter((other) => getSharesRecord(patch, other.patch))
      .map((other) => ({ id: other.id, at: other.patch.at })),
  };
}

// An edit that landed is one its later steps can count on. One the server
// turned away stays with them.
export function landInOrigin(origin: GraphStepOrigin, id: number) {
  return {
    ...origin,
    waiting: origin.waiting.filter((other) => other.id !== id),
  };
}

// The revision an undo or redo is sent at, from which the server checks every
// write someone else made. It goes back to before a gap, since a whole map
// doesn't say who wrote it, and to any edit the step was made on that hasn't
// landed.
export function strictRevision(
  origin: GraphStepOrigin,
  gaps: readonly number[],
  revision: number,
) {
  return Math.min(
    origin.gap < gaps.length ? gaps[origin.gap] : revision,
    ...origin.waiting.map((other) => other.at),
  );
}

// Whether a patch changes any of what someone else wrote.
export function getTouchesPaths(
  patch: GraphPatch,
  paths: readonly GraphPath[],
) {
  const marks: GraphMarks = {};
  markGraphWrites(marks, paths, 1);
  return getIsMarked(marks, graphPathsOf(patch, {}), 1);
}

function getSharesRecord(a: GraphPatch, b: GraphPatch) {
  return graphCollections.some((name) =>
    [
      ...Object.keys(a.set?.[name] ?? {}),
      ...Object.keys(a.merge?.[name] ?? {}),
    ].some(
      (key) =>
        Object.hasOwn(b.set?.[name] ?? {}, key) ||
        Object.hasOwn(b.merge?.[name] ?? {}, key),
    ),
  );
}

const recordNames: Record<GraphCollection, string> = {
  vertices: "vertex",
  lines: "linedef",
  sides: "sidedef",
  sectors: "sector",
  things: "thing",
};

const namedAtMost = 3;

// The records a refusal names, as "linedef l12, sector s3 and 2 more".
export function describeGraphKeys(keys: readonly string[]) {
  const named = keys.flatMap((key) => {
    const at = key.indexOf(":");
    const name = key.slice(0, at) as GraphCollection;
    return Object.hasOwn(recordNames, name)
      ? [`${recordNames[name]} ${key.slice(at + 1)}`]
      : [];
  });
  if (named.length === 0) return "";
  const shown = named.slice(0, namedAtMost);
  const rest = named.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

function loose(patch: GraphPatch): GraphPatch {
  const { strict, ...rest } = patch;
  return strict ? rest : patch;
}

function recordOf(name: string, key: string) {
  return JSON.stringify([name, key]);
}
