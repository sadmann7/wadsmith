// The editor's side of syncing a map that keeps its linedefs and sectors:
// the map it shows while its own edits wait for the server, what takes a
// step back, and when that may still go out. docs/graph-sync.md has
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

// What takes a step back the other way, read off what the server landed for
// it, and the revision it landed at.
export interface GraphLanding {
  patch: GraphPatch;
  since: number;
}

// For each record someone else wrote, the revision that last did, for the
// whole record, for any part of it and per field.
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

// Reads what reverses a step off the map as it was before and after the
// server landed it, on top of what earlier edits of the same step landed.
// There is nothing to reverse when it only repeated what someone else wrote.
export function landStep(
  last: GraphLanding | undefined,
  before: object,
  after: object,
  revision: number,
): GraphLanding | undefined {
  const from = last ? applyGraphPatch(before, last.patch) : before;
  const patch = diffGraphs(after, from, 0);
  if (!patch.set && !patch.merge) return undefined;
  return { patch, since: last?.since ?? revision };
}

// Notes someone else's writes.
export function markGraphWrites(
  marks: GraphMarks,
  paths: readonly GraphPath[],
  revision: number,
) {
  for (const { name, key, field } of paths) {
    const record = recordOf(name, key);
    const mark = (marks[record] ??= { whole: 0, any: 0, fields: {} });
    mark.any = revision;
    if (field === undefined) mark.whole = revision;
    else mark.fields[field] = revision;
  }
}

// The records of a patch where someone else wrote any of the same after a
// revision, as "collection:id".
export function writtenSince(
  marks: GraphMarks,
  patch: GraphPatch,
  since: number,
) {
  const written = graphPathsOf(patch, {}).flatMap(({ name, key, field }) => {
    const mark = marks[recordOf(name, key)];
    if (!mark) return [];
    const last =
      field === undefined
        ? mark.any
        : Math.max(mark.whole, mark.fields[field] ?? 0);
    return last > since ? [`${name}:${key}`] : [];
  });
  return [...new Set(written)];
}

// The records a patch changes, as "collection:id".
export function graphKeys(patch: GraphPatch) {
  const paths = graphPathsOf(patch, {});
  return [...new Set(paths.map(({ name, key }) => `${name}:${key}`))];
}

// The graph with an undo or redo on it, or null when it no longer fits. It
// never lands in part.
export function restoreGraph<T extends object>(
  graph: T,
  patch: GraphPatch,
): T | null {
  const fit = fitGraphPatch(graph, loose(patch));
  return "patch" in fit ? applyGraphPatch(graph, fit.patch) : null;
}

// The revision an undo or redo is sent at, from which the server checks
// every write someone else made. Writes from `heardFrom` on were all heard
// here. A step from before that goes out at its own revision, since a whole
// map doesn't say who wrote it.
export function restoreRevision(
  since: number,
  heardFrom: number,
  revision: number,
) {
  return since < heardFrom ? since : revision;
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
