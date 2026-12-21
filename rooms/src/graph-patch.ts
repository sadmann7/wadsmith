// A change to a map's linedefs and sectors as the records it adds, removes
// or changes, with what each record it touched held when the edit was made
// and the revision its maker had seen. It lands whole or not at all: a field
// someone else wrote since, an id already taken, or a line or side left
// pointing at nothing turns the whole edit away, naming the records. It works
// on a graph as plain JSON, so the editor and the rooms server share it.

type Json = Record<string, unknown>;

// The graph patches this code reads. A browser names it in its hello, and
// the server in its welcome, so neither sends the other what it would drop.
export const graphPatchVersion = 1;

export const graphCollections = [
  "vertices",
  "lines",
  "sides",
  "sectors",
  "things",
] as const;

export type GraphCollection = (typeof graphCollections)[number];

type Records = Partial<Record<GraphCollection, Record<string, Json>>>;

export interface GraphPatch {
  // Records added whole, or null for records removed.
  set?: Partial<Record<GraphCollection, Record<string, Json | null>>>;
  // The changed fields of records that stay.
  merge?: Records;
  // What the edit saw: every field it changes, the whole of each record it
  // removes, and any other field it relied on staying as it was.
  base?: Records;
  // The map's revision its maker had heard of when the edit was made.
  at: number;
  // Set on an undo or redo, which lands only when the server can tell that
  // nobody else wrote its fields since, not just that they hold equal values.
  strict?: true;
}

// A patch as it landed, for everyone to apply.
export type LandedGraphPatch = Pick<GraphPatch, "set" | "merge">;

export type GraphRefusal = "taken" | "clash" | "broken" | "too-big" | "stale";

// Who last wrote a field, a whole record or any part of a record, and the
// last revision at which anyone else did.
interface Write {
  revision: number;
  author: string;
  others: number;
}

// The writes a server has seen since it last read the map from storage, at
// revision `from`. Writes before that are unknown to it.
export interface GraphWrites {
  from: number;
  paths: Map<string, Write>;
}

export interface GraphAuthor {
  writes: GraphWrites;
  author: string;
}

const maxRecords = 65535;

type Kind = "id" | "side" | "word" | "short" | "y" | "texture" | "name";

const shapes: Record<GraphCollection, Record<string, Kind>> = {
  vertices: { x: "short", y: "y" },
  lines: {
    from: "id",
    to: "id",
    front: "id",
    back: "side",
    flags: "word",
    special: "word",
    tag: "word",
  },
  sides: {
    sector: "id",
    upper: "texture",
    lower: "texture",
    middle: "texture",
    offsetX: "short",
    offsetY: "short",
  },
  sectors: {
    floor: "short",
    ceiling: "short",
    floorTexture: "texture",
    ceilingTexture: "texture",
    light: "short",
    special: "word",
    tag: "word",
    name: "name",
  },
  things: { x: "short", y: "y", type: "word", angle: "short", flags: "word" },
};

const optional = new Set(["name"]);

// Fields of one record that only mean something together, so an edit to one
// lands only while all of them are as it saw them.
const linked: Partial<Record<GraphCollection, string[]>> = {
  vertices: ["x", "y"],
  things: ["x", "y"],
  lines: ["from", "to", "front", "back"],
};

export function parseGraphPatch(value: unknown): GraphPatch | null {
  if (!getIsRecord(value)) return null;
  const { set = {}, merge = {}, base = {}, at, strict, ...rest } = value;
  if (Object.keys(rest).length > 0) return null;
  if (!Number.isSafeInteger(at) || (at as number) < 0) return null;
  if (strict !== undefined && strict !== true) return null;
  if (!getIsRecord(set) || !getIsRecord(merge) || !getIsRecord(base)) {
    return null;
  }
  for (const part of [set, merge, base]) {
    for (const [name, records] of Object.entries(part)) {
      if (!(graphCollections as readonly string[]).includes(name)) return null;
      if (!getIsRecord(records)) return null;
      if (Object.keys(records).some((key) => !getIsKey(key))) return null;
    }
  }
  const seen = base as Records;
  for (const name of graphCollections) {
    const shape = shapes[name];
    const group = linked[name] ?? [];
    for (const [key, record] of Object.entries(
      (set as NonNullable<GraphPatch["set"]>)[name] ?? {},
    )) {
      if (Object.hasOwn((merge as Records)[name] ?? {}, key)) return null;
      const was = seen[name]?.[key];
      if (record === null) {
        if (!was || !getIsWhole(shape, was)) return null;
      } else if (
        was !== undefined ||
        !getIsWhole(shape, record) ||
        record.name === null
      ) {
        return null;
      }
    }
    for (const [key, fields] of Object.entries(
      (merge as Records)[name] ?? {},
    )) {
      const was = seen[name]?.[key];
      if (!getIsPart(shape, fields) || !getIsRecord(was)) return null;
      const changed = Object.keys(fields);
      if (changed.length === 0) return null;
      if (changed.some((field) => !Object.hasOwn(was, field))) return null;
      if (
        changed.some((field) => group.includes(field)) &&
        group.some((field) => !Object.hasOwn(was, field))
      ) {
        return null;
      }
    }
    for (const was of Object.values(seen[name] ?? {})) {
      if (!getIsPart(shape, was)) return null;
    }
  }
  return value as unknown as GraphPatch;
}

// The patch as it lands on the graph now, or why it can't and the records
// that stand in its way, as "collection:id". A field that already holds what
// the patch wants never stands in its way.
export function fitGraphPatch(
  source: object,
  patch: GraphPatch,
  seen?: GraphAuthor,
): { patch: LandedGraphPatch } | { error: GraphRefusal; keys: string[] } {
  const graph = source as Json;
  const isKnown = seen !== undefined && patch.at >= seen.writes.from;
  if (patch.strict && !isKnown) return refusal("stale", []);
  // Whether someone else wrote there after the revision the patch was made
  // at, even if it now holds the same value again.
  const isWritten = (...paths: string[]) =>
    isKnown &&
    paths.some((path) => {
      const write = seen.writes.paths.get(path);
      if (!write) return false;
      const last = write.author === seen.author ? write.others : write.revision;
      return last > patch.at;
    });
  const taken: string[] = [];
  const clashed: string[] = [];
  const set: NonNullable<GraphPatch["set"]> = {};
  const merge: Records = {};
  for (const name of graphCollections) {
    const held = (graph[name] as Json | undefined) ?? {};
    const added: Record<string, Json | null> = {};
    for (const [key, record] of Object.entries(patch.set?.[name] ?? {})) {
      const path = `${name}:${key}`;
      const now = Object.hasOwn(held, key) ? held[key] : undefined;
      if (record === null) {
        if (now === undefined) continue;
        if (
          getIsSame(now, patch.base?.[name]?.[key]) &&
          !isWritten(writePath(name, key, anyField))
        ) {
          added[key] = null;
        } else clashed.push(path);
      } else if (now !== undefined) {
        if (!getIsSame(now, record)) taken.push(path);
      } else if (
        isWritten(writePath(name, key), writePath(name, key, anyField))
      ) {
        clashed.push(path);
      } else added[key] = record;
    }
    for (const [key, was] of Object.entries(patch.base?.[name] ?? {})) {
      if (patch.set?.[name]?.[key] === null) continue;
      const path = `${name}:${key}`;
      const now = Object.hasOwn(held, key) ? held[key] : undefined;
      const wanted = patch.merge?.[name]?.[key] ?? {};
      if (
        !getIsRecord(now) ||
        Object.entries(was).some(
          ([field, value]) =>
            !(
              Object.hasOwn(wanted, field) &&
              getIsSame(now[field] ?? null, wanted[field])
            ) &&
            (!getIsSame(now[field] ?? null, value) ||
              isWritten(writePath(name, key), writePath(name, key, field))),
        )
      ) {
        clashed.push(path);
      }
    }
    if (Object.keys(added).length > 0) set[name] = added;
    if (patch.merge?.[name]) merge[name] = patch.merge[name];
  }
  if (taken.length > 0) return refusal("taken", taken);
  if (clashed.length > 0) return refusal("clash", clashed);
  const fitted: LandedGraphPatch = {
    ...(Object.keys(set).length > 0 && { set }),
    ...(Object.keys(merge).length > 0 && { merge }),
  };
  const next = applyGraphPatch(graph, fitted);
  for (const name of graphCollections) {
    if (
      Object.values(set[name] ?? {}).some((record) => record !== null) &&
      Object.keys((next[name] as Json | undefined) ?? {}).length > maxRecords
    ) {
      return refusal("too-big", [name]);
    }
  }
  const before = faultsOf(graph);
  const broken = new Set(
    [...faultsOf(next)].flatMap(([fault, key]) =>
      before.has(fault) ? [] : [key],
    ),
  );
  if (broken.size > 0) return refusal("broken", [...broken]);
  return { patch: fitted };
}

// Stands for every field of a record in the paths of its writes. No field
// has an empty name.
const anyField = "";

// The most paths the writes remember. Past it they start over, and the
// patches made before that count as made before the map was last read.
const maxWritePaths = 50_000;

// Remembers what a landed patch wrote, on the graph it landed on.
export function noteGraphWrites(
  writes: GraphWrites,
  before: object,
  patch: LandedGraphPatch,
  revision: number,
  author: string,
) {
  const graph = before as Json;
  if (writes.paths.size > maxWritePaths) {
    writes.paths.clear();
    writes.from = revision;
  }
  const note = (path: string) => {
    const last = writes.paths.get(path);
    writes.paths.set(path, {
      revision,
      author,
      others:
        !last || last.author === author ? (last?.others ?? 0) : last.revision,
    });
  };
  for (const name of graphCollections) {
    const held = (graph[name] as Json | undefined) ?? {};
    for (const key of Object.keys(patch.set?.[name] ?? {})) {
      note(writePath(name, key));
      note(writePath(name, key, anyField));
    }
    for (const [key, fields] of Object.entries(patch.merge?.[name] ?? {})) {
      const old = held[key];
      if (!getIsRecord(old)) continue;
      for (const [field, value] of Object.entries(fields)) {
        if (getIsSame(old[field] ?? null, value)) continue;
        note(writePath(name, key, field));
        note(writePath(name, key, anyField));
      }
    }
  }
}

// The graph with the patch applied. Whatever else the graph holds, like the
// lumps it was read from, stays as it is.
export function applyGraphPatch<T extends object>(
  source: T,
  patch: LandedGraphPatch,
): T {
  const graph = source as Json;
  const next: Json = { ...graph };
  for (const name of graphCollections) {
    const added = patch.set?.[name];
    const changed = patch.merge?.[name];
    if (!added && !changed) continue;
    const records = { ...(graph[name] as Json | undefined) };
    for (const [key, record] of Object.entries(added ?? {})) {
      if (record === null) delete records[key];
      else records[key] = record;
    }
    for (const [key, fields] of Object.entries(changed ?? {})) {
      const old = records[key];
      if (!getIsRecord(old)) continue;
      const record = { ...old };
      for (const [field, value] of Object.entries(fields)) {
        if (value === null && optional.has(field)) delete record[field];
        else record[field] = value;
      }
      records[key] = record;
    }
    next[name] = records;
  }
  return next as T;
}

// Lines and sides that can't build: a line with an end or a side that isn't
// there, one that starts where it ends, two lines on one side, and a side
// facing a sector that isn't there.
export function graphFaults(source: object) {
  return new Set(faultsOf(source).values());
}

// What turns one graph into the other, with what the first held for all of
// it, as made at a revision of the map.
export function diffGraphs(from: object, to: object, at: number): GraphPatch {
  const before = from as Json;
  const after = to as Json;
  const set: NonNullable<GraphPatch["set"]> = {};
  const merge: Records = {};
  const base: Records = {};
  for (const name of graphCollections) {
    if (before[name] === after[name]) continue;
    const was = (before[name] as Record<string, Json> | undefined) ?? {};
    const now = (after[name] as Record<string, Json> | undefined) ?? {};
    const group = linked[name] ?? [];
    const added: Record<string, Json | null> = {};
    const changed: Record<string, Json> = {};
    const seen: Record<string, Json> = {};
    for (const [key, record] of Object.entries(now)) {
      if (!Object.hasOwn(was, key)) {
        added[key] = record;
        continue;
      }
      const old = was[key];
      if (old === record) continue;
      const fields: Json = {};
      const held: Json = {};
      for (const field of new Set([
        ...Object.keys(old),
        ...Object.keys(record),
      ])) {
        if (getIsSame(old[field] ?? null, record[field] ?? null)) continue;
        fields[field] = record[field] ?? null;
        held[field] = old[field] ?? null;
      }
      if (Object.keys(fields).length === 0) continue;
      if (group.some((field) => Object.hasOwn(fields, field))) {
        for (const field of group) held[field] = old[field] ?? null;
      }
      changed[key] = fields;
      seen[key] = held;
    }
    for (const [key, old] of Object.entries(was)) {
      if (Object.hasOwn(now, key)) continue;
      added[key] = null;
      seen[key] = old;
    }
    if (Object.keys(added).length > 0) set[name] = added;
    if (Object.keys(changed).length > 0) merge[name] = changed;
    if (Object.keys(seen).length > 0) base[name] = seen;
  }
  return {
    ...(Object.keys(set).length > 0 && { set }),
    ...(Object.keys(merge).length > 0 && { merge }),
    ...(Object.keys(base).length > 0 && { base }),
    at,
  };
}

// Each fault with the record it is in. A fault names what it points at, so a
// record that was already at fault can't hide a new one.
function faultsOf(source: object) {
  const graph = source as Json;
  const records = (name: GraphCollection) =>
    (graph[name] as Json | undefined) ?? {};
  const vertices = records("vertices");
  const sides = records("sides");
  const sectors = records("sectors");
  const faults = new Map<string, string>();
  const owners = new Map<string, string>();
  for (const [id, line] of Object.entries(records("lines"))) {
    if (!getIsRecord(line)) continue;
    const key = `lines:${id}`;
    const fault = (...what: unknown[]) =>
      faults.set(JSON.stringify([key, ...what]), key);
    const { from, to, front, back } = line;
    if (from === to) fault("ends");
    for (const end of [from, to]) {
      if (typeof end !== "string" || !Object.hasOwn(vertices, end)) {
        fault("vertex", end);
      }
    }
    for (const side of back === null ? [front] : [front, back]) {
      if (typeof side !== "string" || !Object.hasOwn(sides, side)) {
        fault("side", side);
        continue;
      }
      const owner = owners.get(side);
      if (owner === undefined) owners.set(side, id);
      else {
        fault("shared", side, owner);
        faults.set(
          JSON.stringify([`lines:${owner}`, "shared", side, id]),
          `lines:${owner}`,
        );
      }
    }
  }
  for (const [id, side] of Object.entries(sides)) {
    const sector = getIsRecord(side) ? side.sector : undefined;
    if (typeof sector !== "string" || !Object.hasOwn(sectors, sector)) {
      faults.set(
        JSON.stringify([`sides:${id}`, "sector", sector]),
        `sides:${id}`,
      );
    }
  }
  return faults;
}

// A whole record, or one field of it, in the paths of its writes. An id may
// hold any character, so the parts are never just joined.
function writePath(name: GraphCollection, key: string, field?: string) {
  return JSON.stringify(field === undefined ? [name, key] : [name, key, field]);
}

const maxKeysNamed = 32;

function refusal(error: GraphRefusal, keys: string[]) {
  return { error, keys: keys.slice(0, maxKeysNamed) };
}

const maxKeyLength = 64;

function getIsKey(key: string) {
  return key.length > 0 && key.length <= maxKeyLength && key !== "__proto__";
}

function getIsWhole(shape: Record<string, Kind>, record: unknown) {
  return (
    getIsPart(shape, record) &&
    Object.keys(shape).every(
      (field) => optional.has(field) || Object.hasOwn(record, field),
    )
  );
}

function getIsPart(
  shape: Record<string, Kind>,
  record: unknown,
): record is Json {
  return (
    getIsRecord(record) &&
    Object.entries(record).every(
      ([field, value]) =>
        Object.hasOwn(shape, field) && getIsKind(shape[field], value),
    )
  );
}

const maxNameLength = 200;

function getIsKind(kind: Kind, value: unknown) {
  if (kind === "id") return typeof value === "string" && getIsKey(value);
  if (kind === "side") {
    return value === null || (typeof value === "string" && getIsKey(value));
  }
  if (kind === "texture") return typeof value === "string" && value.length <= 8;
  if (kind === "name") {
    return (
      value === null ||
      (typeof value === "string" && value.length <= maxNameLength)
    );
  }
  if (!Number.isInteger(value)) return false;
  const number = value as number;
  if (kind === "word") return number >= 0 && number <= 65535;
  // The editor's y runs south, so it reaches one past a signed word.
  if (kind === "y") return number >= -32767 && number <= 32768;
  return number >= -32768 && number <= 32767;
}

function getIsRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getIsSame(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!getIsRecord(a) || !getIsRecord(b)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  }
  return true;
}
