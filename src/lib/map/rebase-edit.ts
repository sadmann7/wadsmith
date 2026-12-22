import { missingCorners } from "@rooms/map-patch";

import type { GameMap } from "./types";

// The latest map with what an edit changed on the map it was made from, one
// field at a time and as deep as the records go, so two edits made from the
// same map both hold unless they set the same field. Lists of things with
// ids keep the latest order, and any other list goes as the edit left it.
export function rebaseEdit(
  base: GameMap,
  edited: GameMap,
  latest: GameMap,
): GameMap {
  if (latest === base) return edited;
  if (edited === base) return latest;
  const next = { ...(carry(base, edited, latest) as GameMap) };
  const lines = carrySettings(base.lines, edited.lines, latest.lines);
  if (lines) next.lines = lines as GameMap["lines"];
  else delete next.lines;
  // The rooms of an edit made on the graph are read from it again.
  if (edited.graph !== base.graph) return next;
  // An outline goes whole, so it can name a corner the other edit removed.
  // The edit alone is kept then, as it was before edits were joined.
  if (missingCorners(next).size === 0) return next;
  return latest.graph && edited.graph
    ? { ...edited, graph: latest.graph }
    : edited;
}

type Fields = Record<string, unknown>;

function carry(base: unknown, edited: unknown, latest: unknown): unknown {
  if (edited === base) return latest;
  if (latest === base) return edited;
  if (getIsFields(edited) && getIsFields(latest)) {
    const from = getIsFields(base) ? base : {};
    const next: Fields = { ...latest };
    for (const key of Object.keys(from)) {
      if (!Object.hasOwn(edited, key)) delete next[key];
    }
    for (const key of Object.keys(edited)) {
      if (edited[key] === from[key]) continue;
      next[key] = Object.hasOwn(latest, key)
        ? carry(from[key], edited[key], latest[key])
        : edited[key];
    }
    return next;
  }
  if (getIsItems(edited) && getIsItems(latest)) {
    const from = new Map(
      (getIsItems(base) ? base : []).map((item) => [item.id, item]),
    );
    const wanted = new Map(edited.map((item) => [item.id, item]));
    const held = new Set(latest.map((item) => item.id));
    return [
      ...latest.flatMap((item) => {
        const mine = wanted.get(item.id);
        if (mine) return [carry(from.get(item.id), mine, item)];
        return from.has(item.id) ? [] : [item];
      }),
      ...edited.filter((item) => !from.has(item.id) && !held.has(item.id)),
    ];
  }
  return getIsSame(base, edited) ? latest : edited;
}

// Wall settings are kept only while they say something: a side, a wall or
// the whole record goes once it is empty. So a record missing on one side
// counts as empty, and what ends up empty is dropped again.
function carrySettings(
  base: unknown,
  edited: unknown,
  latest: unknown,
): unknown {
  if (edited === base) return latest;
  if (latest === base) return edited;
  const all = [base, edited, latest];
  if (
    !all.some(getIsFields) ||
    !all.every((value) => value === undefined || getIsFields(value))
  ) {
    return getIsSame(base, edited) ? latest : edited;
  }
  const [from, wanted, held] = all.map((value) =>
    getIsFields(value) ? value : {},
  );
  const next: Fields = {};
  for (const key of new Set(all.flatMap((value) => Object.keys(value ?? {})))) {
    const value = carrySettings(from[key], wanted[key], held[key]);
    if (value !== undefined) next[key] = value;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function getIsFields(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getIsItems(value: unknown): value is (Fields & { id: string })[] {
  return (
    Array.isArray(value) &&
    value.every((item) => getIsFields(item) && typeof item.id === "string")
  );
}

function getIsSame(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
