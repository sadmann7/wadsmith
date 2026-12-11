// The latest map with what an edit changed on the map it was made from, one
// field at a time and as deep as the records go, so two edits made from the
// same map both hold unless they set the same field. Lists of things with
// ids keep the latest order, and any other list goes as the edit left it.
export function rebaseEdit<T>(base: T, edited: T, latest: T): T {
  return carry(base, edited, latest) as T;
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
