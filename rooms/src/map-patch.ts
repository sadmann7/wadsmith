// A change to a map as the things it adds, removes or changes, and for a
// changed thing only the fields that changed, so two people's edits to
// different things, or to different fields of one thing, combine. A field
// someone else changed after an edit was made keeps their value, so of two
// edits to one field the first to reach the server wins. It works on a map as
// plain JSON, so the editor and the rooms server share it.

type Json = Record<string, unknown>;

// Collections kept by key, and collections kept as lists of items with ids.
const keyed = ["vertices", "lines"] as const;
const listed = ["sectors", "things", "switches", "notes"] as const;
// Fields of the map itself that an edit compares. Its name changes through
// its settings, which send it on its own.
const compared = ["complevel"] as const;
const allowed = ["complevel", "name"] as const;
// Fields of a room an edit replaces whole, whose old values it carries so
// others' changes to them made since can be kept.
const outlines = ["vertices", "holes", "details", "wallOverrides"] as const;

// The longest patch a live link sends: as big as a whole map, with room for
// the message around it.
export const maxPatchLength = 5 * 1024 * 1024;

type Collection = (typeof keyed)[number] | (typeof listed)[number];
type Listed = (typeof listed)[number];
type Field = (typeof allowed)[number];

interface Base {
  merge?: Partial<Record<Collection, Record<string, Json>>>;
  fields?: Partial<Record<Field, unknown>>;
}

export interface MapPatch {
  // Things added whole, or null for things removed.
  set?: Partial<Record<Collection, Record<string, unknown>>>;
  // The changed fields of things that stay, with null for a field removed.
  merge?: Partial<Record<Collection, Record<string, Json>>>;
  fields?: Partial<Record<Field, unknown>>;
  // The ids of a list in their new order, when the patch moves any of them.
  order?: Partial<Record<Listed, string[]>>;
  // What those fields of a room held before the edit changed them.
  was?: { sectors?: Record<string, Json> };
  // What the other fields it changes held on the map it was made from.
  base?: Base;
}

// What turns one map into the other.
export function diffMaps(from: object, to: object): MapPatch {
  const before = from as Json;
  const after = to as Json;
  const set: NonNullable<MapPatch["set"]> = {};
  const merge: NonNullable<MapPatch["merge"]> = {};
  const order: NonNullable<MapPatch["order"]> = {};
  const outlinesWere: Record<string, Json> = {};
  for (const name of keyed) {
    const rawWas = before[name];
    const rawNow = after[name];
    if (rawWas === rawNow) continue;
    const wasObj = (rawWas as Json | undefined) ?? {};
    const nowObj = (rawNow as Json | undefined) ?? {};
    const added: Record<string, unknown> = {};
    const changed: Record<string, Json> = {};
    let hasAdded = false;
    let hasChanged = false;
    for (const key in nowObj) {
      if (!Object.hasOwn(nowObj, key)) continue;
      const value = nowObj[key];
      const old = Object.hasOwn(wasObj, key) ? wasObj[key] : undefined;
      if (old === value) continue;
      if (!getIsRecord(old) || !getIsRecord(value)) {
        if (!getIsSame(old, value)) {
          added[key] = value;
          hasAdded = true;
        }
        continue;
      }
      if (diffEntity(old, value, false, key, changed, outlinesWere)) {
        hasChanged = true;
      }
    }
    for (const key in wasObj) {
      if (!Object.hasOwn(wasObj, key) || Object.hasOwn(nowObj, key)) continue;
      added[key] = null;
      hasAdded = true;
    }
    if (hasAdded) set[name] = added;
    if (hasChanged) merge[name] = changed;
  }
  for (const name of listed) {
    const rawWas = before[name];
    const rawNow = after[name];
    if (rawWas === rawNow) continue;
    const wasList = (rawWas as Json[] | undefined) ?? [];
    const nowList = (rawNow as Json[] | undefined) ?? [];
    const isSectors = name === "sectors";
    const changed: Record<string, Json> = {};
    let hasChanged = false;
    if (sameListIds(wasList, nowList)) {
      for (let at = 0; at < nowList.length; at += 1) {
        const old = wasList[at];
        const value = nowList[at];
        if (old === value) continue;
        if (
          diffEntity(
            old,
            value,
            isSectors,
            String(value.id),
            changed,
            outlinesWere,
          )
        ) {
          hasChanged = true;
        }
      }
      if (hasChanged) merge[name] = changed;
      continue;
    }
    const was = entries(before, name);
    const now = entries(after, name);
    const added: Record<string, unknown> = {};
    let hasAdded = false;
    for (const [key, value] of now) {
      const old = was.get(key);
      if (old === value) continue;
      if (!getIsRecord(old) || !getIsRecord(value)) {
        if (!getIsSame(old, value)) {
          added[key] = value;
          hasAdded = true;
        }
        continue;
      }
      if (diffEntity(old, value, isSectors, key, changed, outlinesWere)) {
        hasChanged = true;
      }
    }
    for (const key of was.keys()) {
      if (!now.has(key)) {
        added[key] = null;
        hasAdded = true;
      }
    }
    if (hasAdded) set[name] = added;
    if (hasChanged) merge[name] = changed;
    const ids = [...now.keys()];
    if (getIsReordered(ids, was, now)) order[name] = ids;
  }
  const fields: NonNullable<MapPatch["fields"]> = {};
  for (const name of compared) {
    if (!getIsSame(before[name], after[name])) {
      fields[name] = after[name] ?? null;
    }
  }
  const patch = tidy({ set, merge, fields, order });
  return Object.keys(outlinesWere).length > 0
    ? { ...patch, was: { sectors: outlinesWere } }
    : patch;
}

// The map with the patch applied. A new item joins the end of its list, and
// a change to a thing that is gone does nothing.
export function applyPatch<T extends object>(source: T, patch: MapPatch): T {
  const map = source as Json;
  const next: Json = { ...map };
  const names = new Set([
    ...Object.keys(patch.set ?? {}),
    ...Object.keys(patch.merge ?? {}),
    ...Object.keys(patch.order ?? {}),
  ]);
  for (const name of names) {
    const added = patch.set?.[name as Collection] ?? {};
    const changed = patch.merge?.[name as Collection] ?? {};
    if ((keyed as readonly string[]).includes(name)) {
      const record = { ...(map[name] as Json | undefined) };
      for (const [key, value] of Object.entries(added)) {
        if (value === null) delete record[key];
        else record[key] = value;
      }
      for (const [key, fields] of Object.entries(changed)) {
        const old = record[key];
        if (getIsRecord(old)) record[key] = merged(old, fields);
      }
      if (name === "lines" && Object.keys(record).length === 0) {
        delete next[name];
      } else next[name] = record;
    } else if ((listed as readonly string[]).includes(name)) {
      const list = [...((map[name] as Json[] | undefined) ?? [])];
      for (const [key, value] of Object.entries(added)) {
        const at = list.findIndex((item) => item.id === key);
        if (value === null) {
          if (at >= 0) list.splice(at, 1);
        } else if (at >= 0) list[at] = value as Json;
        else list.push(value as Json);
      }
      for (const [key, fields] of Object.entries(changed)) {
        const at = list.findIndex((item) => item.id === key);
        if (at >= 0) list[at] = merged(list[at], fields);
      }
      const order = patch.order?.[name as Listed];
      if (order) {
        const rank = new Map(order.map((key, at) => [key, at]));
        list.sort(
          (a, b) =>
            (rank.get(String(a.id)) ?? order.length) -
            (rank.get(String(b.id)) ?? order.length),
        );
      }
      if (name === "notes" && list.length === 0) delete next[name];
      else next[name] = list;
    }
  }
  for (const [name, value] of Object.entries(patch.fields ?? {})) {
    if (!(allowed as readonly string[]).includes(name)) continue;
    if (value === null) delete next[name];
    else next[name] = value;
  }
  return next as T;
}

// Every thing a patch touches, as "collection:key" or "field:name".
export function patchKeys(patch: MapPatch) {
  const keys = new Set<string>();
  for (const part of [patch.set, patch.merge]) {
    for (const [name, changes] of Object.entries(part ?? {})) {
      for (const key of Object.keys(changes ?? {})) keys.add(`${name}:${key}`);
    }
  }
  for (const name of Object.keys(patch.fields ?? {})) keys.add(`field:${name}`);
  return [...keys];
}

// The patch without the things named, as when they hold edits of one's own
// that the server orders after it.
export function withoutKeys(patch: MapPatch, skip: ReadonlySet<string>) {
  const keep = <V>(part: Partial<Record<Collection, Record<string, V>>>) =>
    Object.fromEntries(
      Object.entries(part).map(([name, changes]) => [
        name,
        Object.fromEntries(
          Object.entries(changes ?? {}).filter(
            ([key]) => !skip.has(`${name}:${key}`),
          ),
        ),
      ]),
    ) as Partial<Record<Collection, Record<string, V>>>;
  return tidy({
    set: keep(patch.set ?? {}),
    merge: keep(patch.merge ?? {}),
    fields: Object.fromEntries(
      Object.entries(patch.fields ?? {}).filter(
        ([name]) => !skip.has(`field:${name}`),
      ),
    ),
    order: { ...patch.order },
  });
}

export function getIsEmptyPatch(patch: MapPatch) {
  return !patch.set && !patch.merge && !patch.fields && !patch.order;
}

// A patch as the server takes it: only known collections and fields, things
// as objects or null, list items whose id matches their key, and changes
// that keep each item's id.
export function parsePatch(value: unknown): MapPatch | null {
  if (!getIsRecord(value)) return null;
  const {
    set = {},
    merge = {},
    fields = {},
    order = {},
    was = {},
    base = {},
  } = value;
  if (!getIsRecord(was) || !getIsBase(base)) return null;
  for (const [name, items] of Object.entries(was)) {
    if (name !== "sectors" || !getIsRecord(items)) return null;
    for (const [key, item] of Object.entries(items)) {
      if (key === "__proto__" || !getIsRecord(item)) return null;
      for (const [field, loops] of Object.entries(item)) {
        if (!(outlines as readonly string[]).includes(field)) return null;
        if (
          loops !== null &&
          !getIsCorners(loops) &&
          !getIsOutline(loops) &&
          !getIsTextures(loops)
        ) {
          return null;
        }
      }
    }
  }
  if (
    !getIsRecord(set) ||
    !getIsRecord(merge) ||
    !getIsRecord(fields) ||
    !getIsRecord(order)
  ) {
    return null;
  }
  for (const [name, ids] of Object.entries(order)) {
    if (
      !(listed as readonly string[]).includes(name) ||
      !Array.isArray(ids) ||
      ids.some((id) => typeof id !== "string")
    ) {
      return null;
    }
  }
  for (const [part, whole] of [
    [set, true],
    [merge, false],
  ] as const) {
    for (const [name, changes] of Object.entries(part)) {
      const isListed = (listed as readonly string[]).includes(name);
      if (!isListed && !(keyed as readonly string[]).includes(name)) {
        return null;
      }
      if (!getIsRecord(changes)) return null;
      for (const [key, entity] of Object.entries(changes)) {
        if (key === "__proto__" || key.length > 200) return null;
        if (whole && entity === null) continue;
        if (!getIsRecord(entity)) return null;
        if (whole && isListed && entity.id !== key) return null;
        if (
          !whole &&
          (Object.hasOwn(entity, "id") || Object.hasOwn(entity, "__proto__"))
        ) {
          return null;
        }
      }
    }
  }
  for (const name of Object.keys(fields)) {
    if (!(allowed as readonly string[]).includes(name)) return null;
  }
  return value;
}

// The letters that end the ids one browser makes while editing online.
export const suffixPattern = /^[a-z]{1,8}$/;

export function randomSuffix() {
  return Array.from(crypto.getRandomValues(new Uint8Array(3)), (byte) =>
    String.fromCharCode(97 + (byte % 26)),
  ).join("");
}

// The patch as it lands on the map, keeping what others changed since it was
// made. It is turned away when it adds under an id the map already uses for
// something else, or reshapes a room in a way that can't join others' change.
export function fitPatch(
  source: object,
  patch: MapPatch,
): { patch: MapPatch } | { error: "taken" | "reshaped" } {
  const map = source as Json;
  const set: NonNullable<MapPatch["set"]> = {};
  const merge: NonNullable<MapPatch["merge"]> = { ...patch.merge };
  for (const [name, added] of Object.entries(patch.set ?? {}) as [
    Collection,
    Record<string, unknown>,
  ][]) {
    const held = entries(map, name);
    const kept: Record<string, unknown> = {};
    const joined: Record<string, Json> = { ...merge[name] };
    for (const [key, value] of Object.entries(added)) {
      const old = held.get(key);
      if (value === null || old === undefined || getIsSame(old, value)) {
        kept[key] = value;
      } else if (name === "lines" && getIsRecord(value)) {
        joined[key] = { ...joined[key], ...value };
      } else return { error: "taken" };
    }
    set[name] = kept;
    merge[name] = joined;
  }
  const rooms = entries(map, "sectors");
  const reshaped: Record<string, Json> = { ...merge.sectors };
  for (const [key, were] of Object.entries(patch.was?.sectors ?? {})) {
    const room = rooms.get(key);
    const fields = reshaped[key];
    if (!getIsRecord(room) || !fields) continue;
    const fitted = { ...fields };
    for (const [field, was] of Object.entries(were)) {
      if (!Object.hasOwn(fields, field)) continue;
      const now = room[field] ?? null;
      if (getIsSame(now, was)) continue;
      if (field === "wallOverrides") {
        fitted[field] = joinTextures(was, fields[field], now);
        continue;
      }
      const loops = rebaseLoops(was, fields[field], now);
      if (!loops) return { error: "reshaped" };
      fitted[field] = field === "vertices" ? loops[0] : loops;
    }
    reshaped[key] = fitted;
  }
  if (merge.sectors) merge.sectors = reshaped;
  return {
    patch: tidy({
      set,
      merge,
      fields: { ...patch.fields },
      order: { ...patch.order },
    }),
  };
}

// Corners rooms name that the map doesn't have, as when one person draws a
// room against a corner another removed at the same moment.
export function missingCorners(source: object) {
  const map = source as Json;
  const vertices = (map.vertices as Json | undefined) ?? {};
  const missing = new Set<string>();
  for (const sector of (map.sectors as Json[] | undefined) ?? []) {
    const loops = [
      sector.vertices,
      ...((sector.holes as unknown[] | undefined) ?? []),
      ...((sector.details as unknown[] | undefined) ?? []),
    ];
    for (const loop of loops) {
      if (!Array.isArray(loop)) continue;
      for (const id of loop) {
        if (typeof id === "string" && !Object.hasOwn(vertices, id)) {
          missing.add(id);
        }
      }
    }
  }
  return missing;
}

// One patch that does both, the second winning where they touch one field.
export function combinePatches(first: MapPatch, second: MapPatch): MapPatch {
  const set: NonNullable<MapPatch["set"]> = {};
  const merge: NonNullable<MapPatch["merge"]> = {};
  for (const name of [...keyed, ...listed]) {
    const added = { ...first.set?.[name] };
    const changed = { ...first.merge?.[name] };
    for (const [key, value] of Object.entries(second.set?.[name] ?? {})) {
      added[key] = value;
      delete changed[key];
    }
    for (const [key, fields] of Object.entries(second.merge?.[name] ?? {})) {
      const whole = added[key];
      if (getIsRecord(whole)) added[key] = merged(whole, fields);
      else if (whole === null) continue;
      else changed[key] = { ...changed[key], ...fields };
    }
    set[name] = added;
    merge[name] = changed;
  }
  const combined = tidy({
    set,
    merge,
    fields: { ...first.fields, ...second.fields },
    order: { ...first.order, ...second.order },
  });
  const sectors = { ...second.was?.sectors };
  for (const [key, item] of Object.entries(first.was?.sectors ?? {})) {
    sectors[key] = { ...sectors[key], ...item };
  }
  return Object.keys(sectors).length > 0
    ? { ...combined, was: { sectors } }
    : combined;
}

// Fields holding one setting per wall or side, which go back one key at a
// time. Any other field goes back whole or not at all.
const perKey = new Set(["wallOverrides", "sides"]);
// Fields of one thing that go back together or not at all.
const linked = [["x", "y"]];

interface Fitted {
  value: unknown;
  inverse: unknown;
}
type Parts = Partial<Record<Collection, Record<string, Json>>>;

type LaterWrites = (key: string) => LaterWrites | undefined;

interface Write {
  at: number;
  keys?: Map<string, Write>;
}

// A remote write supersedes every local step up to that point, even when
// its value happens to match one of them.
export function createRemoteWrites() {
  const writes = new Map<string, Write>();
  return {
    clear: () => writes.clear(),
    since(id: number): LaterWrites | undefined {
      if (writes.size === 0) return;
      function lookup(group?: Map<string, Write>): LaterWrites {
        return (key) => {
          const write = group?.get(key);
          return write && write.at >= id ? lookup(write.keys) : undefined;
        };
      }
      return lookup(writes);
    },
    record(before: object, patch: MapPatch, at: number, replayed?: object) {
      const shown = replayed as Json | undefined;
      for (const [name, value] of Object.entries(patch.fields ?? {})) {
        if (shown && !getIsSame(shown[name] ?? null, value)) continue;
        writes.set(`field:${name}`, { at });
      }
      for (const name of listed) {
        const order = patch.order?.[name];
        if (!order) continue;
        // Restoring a removed item can send an order without moving any
        // of the items that were already there.
        const held = entries(before as Json, name);
        const kept = order.filter((key) => held.has(key));
        if (getIsReordered(kept, held, new Set(kept))) {
          writes.set(`order:${name}`, { at });
        }
      }
      for (const name of [...keyed, ...listed]) {
        for (const key of Object.keys(patch.set?.[name] ?? {})) {
          writes.set(`set:${name}:${key}`, { at });
        }
        let held: Map<string, unknown> | undefined;
        let visible: Map<string, unknown> | undefined;
        for (const [key, fields] of Object.entries(patch.merge?.[name] ?? {})) {
          if (shown) visible ??= entries(shown, name);
          const entity = shown ? visible?.get(key) : fields;
          if (!getIsRecord(entity)) continue;
          const path = `${name}:${key}`;
          const keys = writes.get(path)?.keys ?? new Map<string, Write>();
          writes.set(path, { at, keys });
          for (const [field, value] of Object.entries(fields)) {
            if (!perKey.has(field)) {
              if (getIsSame(entity[field] ?? null, value))
                keys.set(field, { at });
              continue;
            }
            held ??= entries(before as Json, name);
            const old = held.get(key);
            markKeys(
              keys,
              field,
              getIsRecord(old) ? old[field] : null,
              value,
              entity[field],
              at,
            );
          }
        }
      }
    },
  };
}

// A step's patch cut to what still holds the values its inverse would put
// back, so later edits stay. A step whose corners or room outlines someone
// changed since stays whole, since its walls' settings hang on that shape. A
// removed thing goes as it is now, and the inverse brings it back that way.
export function keepLaterEdits(
  source: object,
  patch: MapPatch,
  inverse: MapPatch,
  later?: LaterWrites,
): { patch: MapPatch; inverse: MapPatch } {
  const map = source as Json;
  const set: NonNullable<MapPatch["set"]> = {};
  const backSet: NonNullable<MapPatch["set"]> = {};
  const merge: Parts = {};
  const backMerge: Parts = {};
  const put = (name: Collection, key: string, field: string, fit: Fitted) => {
    merge[name] = { ...merge[name] };
    merge[name][key] = { ...merge[name][key], [field]: fit.value ?? null };
    backMerge[name] = { ...backMerge[name] };
    backMerge[name][key] = {
      ...backMerge[name][key],
      [field]: fit.inverse ?? null,
    };
  };
  for (const name of [...keyed, ...listed]) {
    const held = entries(map, name);
    const added: Record<string, unknown> = {};
    const addedBack: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch.set?.[name] ?? {})) {
      if (later?.(`set:${name}:${key}`)) continue;
      const now = held.get(key) ?? null;
      const expected = inverse.set?.[name]?.[key];
      const edits = name === "lines" ? later?.(`${name}:${key}`) : undefined;
      if (expected === undefined || (!edits && getIsSame(now, expected))) {
        added[key] = value;
        if (expected !== undefined) addedBack[key] = expected;
        continue;
      }
      if (value !== null || now === null) continue;
      if (name !== "lines" || !getIsRecord(now) || !getIsRecord(expected)) {
        added[key] = null;
        addedBack[key] = now;
        continue;
      }
      // A wall's settings someone else changed since lose only this step's.
      const left: Json = { ...now };
      const removed: Record<string, Fitted> = {};
      for (const [field, was] of Object.entries(expected)) {
        const fitted = fitValue(
          now[field],
          was,
          null,
          perKey.has(field),
          edits?.(field),
        );
        if (!fitted) continue;
        removed[field] = fitted;
        if (fitted.value === null) delete left[field];
        else left[field] = fitted.value;
      }
      if (Object.keys(removed).length === 0) continue;
      if (Object.keys(left).length > 0) {
        for (const [field, fitted] of Object.entries(removed)) {
          put(name, key, field, fitted);
        }
        continue;
      }
      added[key] = null;
      addedBack[key] = Object.fromEntries(
        Object.entries(removed)
          .filter(([, fitted]) => fitted.inverse !== null)
          .map(([field, fitted]) => [field, fitted.inverse]),
      );
    }
    set[name] = added;
    backSet[name] = addedBack;
    for (const [key, fields] of Object.entries(patch.merge?.[name] ?? {})) {
      const replaced = later?.(`set:${name}:${key}`);
      const edits = later?.(`${name}:${key}`);
      const entity = held.get(key);
      if (!getIsRecord(entity)) continue;
      const expected = expectedFields(inverse, name, key);
      const results = new Map<string, Fitted | null>();
      for (const [field, value] of Object.entries(fields)) {
        if (replaced) {
          results.set(field, null);
          continue;
        }
        if (!expected || !Object.hasOwn(expected, field)) {
          merge[name] = { ...merge[name] };
          merge[name][key] = { ...merge[name][key], [field]: value };
          continue;
        }
        results.set(
          field,
          fitValue(
            entity[field],
            expected[field],
            value,
            perKey.has(field),
            edits?.(field),
          ),
        );
      }
      for (const group of linked) {
        if (group.some((field) => results.get(field) === null)) {
          for (const field of group) {
            if (results.has(field)) results.set(field, null);
          }
        }
      }
      for (const [field, fitted] of results) {
        if (fitted) put(name, key, field, fitted);
        else if (
          name === "vertices" ||
          (name === "sectors" &&
            (field === "vertices" || field === "holes" || field === "details"))
        ) {
          return { patch: {}, inverse: {} };
        }
      }
    }
  }
  const fields: NonNullable<MapPatch["fields"]> = {};
  const backFields: NonNullable<MapPatch["fields"]> = {};
  for (const [name, value] of Object.entries(patch.fields ?? {}) as [
    Field,
    unknown,
  ][]) {
    if (later?.(`field:${name}`)) continue;
    if (!Object.hasOwn(inverse.fields ?? {}, name)) {
      fields[name] = value;
      continue;
    }
    const fitted = fitValue(map[name], inverse.fields?.[name], value, false);
    if (!fitted) continue;
    fields[name] = fitted.value ?? null;
    backFields[name] = fitted.inverse ?? null;
  }
  const order = { ...patch.order };
  const backOrder = { ...inverse.order };
  for (const name of listed) {
    if (later?.(`order:${name}`)) {
      delete order[name];
      delete backOrder[name];
    }
  }
  const fitted = tidy({ set, merge, fields, order });
  const back = tidy({
    set: backSet,
    merge: backMerge,
    fields: backFields,
    order: backOrder,
  });
  return {
    patch: patch.was ? { ...fitted, was: patch.was } : fitted,
    inverse: inverse.was ? { ...back, was: inverse.was } : back,
  };
}

// The patch with the values the fields it changes held on the map it was
// made from, so the server can keep what others changed since.
export function withBase(patch: MapPatch, before: object): MapPatch {
  const map = before as Json;
  const merge: NonNullable<Base["merge"]> = {};
  for (const [name, changes] of Object.entries(patch.merge ?? {}) as [
    Collection,
    Record<string, Json>,
  ][]) {
    const held = entries(map, name);
    const outlines = patch.was?.sectors ?? {};
    const based: Record<string, Json> = {};
    for (const [key, fields] of Object.entries(changes)) {
      const old = held.get(key);
      if (!getIsRecord(old)) continue;
      const values: Json = {};
      const changed = Object.keys(fields);
      for (const group of linked) {
        if (group.some((field) => changed.includes(field))) {
          changed.push(...group.filter((field) => !changed.includes(field)));
        }
      }
      for (const field of changed) {
        if (name === "sectors" && Object.hasOwn(outlines[key] ?? {}, field)) {
          continue;
        }
        values[field] = old[field] ?? null;
      }
      if (Object.keys(values).length > 0) based[key] = values;
    }
    if (Object.keys(based).length > 0) merge[name] = based;
  }
  const fields: NonNullable<Base["fields"]> = {};
  for (const name of Object.keys(patch.fields ?? {}) as Field[]) {
    fields[name] = map[name] ?? null;
  }
  const base: Base = {
    ...(Object.keys(merge).length > 0 && { merge }),
    ...(Object.keys(fields).length > 0 && { fields }),
  };
  return Object.keys(base).length > 0 ? { ...patch, base } : patch;
}

// A patch as it lands on the map now. A field someone else changed since the
// patch's base is left out, keeping theirs, with the same rules as undo for
// fields that go one key at a time and fields that go together.
export function keepNewerEdits(
  patch: MapPatch,
  now: object,
): { patch: MapPatch; isSkipped: boolean } {
  const { base, ...rest } = patch;
  if (!base) return { patch, isSkipped: false };
  const map = now as Json;
  let isSkipped = false;
  const merge: Parts = {};
  for (const [name, changes] of Object.entries(rest.merge ?? {}) as [
    Collection,
    Record<string, Json>,
  ][]) {
    const held = entries(map, name);
    const kept: Record<string, Json> = {};
    for (const [key, fields] of Object.entries(changes)) {
      const was = base.merge?.[name]?.[key];
      const current = held.get(key);
      if (!was || !getIsRecord(current)) {
        kept[key] = fields;
        continue;
      }
      const fitted: Json = {};
      const skipped = new Set<string>();
      for (const [field, value] of Object.entries(fields)) {
        if (!Object.hasOwn(was, field)) {
          fitted[field] = value;
          continue;
        }
        const fit = fitNewer(current[field], was[field], value, field);
        if (!fit) skipped.add(field);
        else fitted[field] = fit.value;
        if (fit?.isPart) isSkipped = true;
      }
      for (const group of linked) {
        const isMoved = group.some(
          (field) =>
            skipped.has(field) ||
            (Object.hasOwn(was, field) &&
              !Object.hasOwn(fields, field) &&
              !getIsSame(current[field] ?? null, was[field] ?? null)),
        );
        if (!isMoved) continue;
        for (const field of group) {
          if (!Object.hasOwn(fields, field)) continue;
          delete fitted[field];
          skipped.add(field);
        }
      }
      if (skipped.size > 0) isSkipped = true;
      if (Object.keys(fitted).length > 0) kept[key] = fitted;
    }
    merge[name] = kept;
  }
  const fields: NonNullable<MapPatch["fields"]> = {};
  for (const [name, value] of Object.entries(rest.fields ?? {}) as [
    Field,
    unknown,
  ][]) {
    if (!Object.hasOwn(base.fields ?? {}, name)) {
      fields[name] = value;
      continue;
    }
    const fit = fitNewer(map[name], base.fields?.[name], value, name);
    if (fit) fields[name] = fit.value;
    if (!fit || fit.isPart) isSkipped = true;
  }
  const fitted = tidy({
    set: { ...rest.set },
    merge,
    fields,
    order: { ...rest.order },
  });
  return {
    patch: rest.was ? { ...fitted, was: rest.was } : fitted,
    isSkipped,
  };
}

function markKeys(
  writes: Map<string, Write>,
  key: string,
  before: unknown,
  after: unknown,
  shown: unknown,
  at: number,
) {
  if (getIsSame(before ?? null, after ?? null)) return;
  const from = before ?? {};
  const to = after ?? {};
  if (!getIsRecord(from) || !getIsRecord(to)) {
    if (getIsSame(shown ?? null, after ?? null)) writes.set(key, { at });
    return;
  }
  const keys = writes.get(key)?.keys ?? new Map<string, Write>();
  writes.set(key, { at, keys });
  for (const part of new Set([...Object.keys(from), ...Object.keys(to)])) {
    markKeys(
      keys,
      part,
      from[part],
      to[part],
      getIsRecord(shown) ? shown[part] : null,
      at,
    );
  }
}

function fitNewer(now: unknown, base: unknown, wanted: unknown, field: string) {
  if (getIsSame(now ?? null, wanted ?? null)) {
    return { value: wanted ?? null, isPart: false };
  }
  const isPerKey = perKey.has(field);
  const fit = fitValue(now, base, wanted, isPerKey);
  if (!fit) {
    return getIsMissed(now, base, wanted)
      ? null
      : { value: now ?? null, isPart: false };
  }
  return {
    value: fit.value,
    isPart: isPerKey && getIsMissed(fit.value, base, wanted),
  };
}

// Whether a value fitted key by key lost any of the changes from one value
// to the other.
function getIsMissed(got: unknown, from: unknown, to: unknown): boolean {
  if (getIsSame(got ?? null, to ?? null)) return false;
  if (
    !getIsRecord(got ?? {}) ||
    !getIsRecord(from ?? {}) ||
    !getIsRecord(to ?? {})
  ) {
    return true;
  }
  const was = (from ?? {}) as Json;
  const wanted = (to ?? {}) as Json;
  const fitted = (got ?? {}) as Json;
  return [...new Set([...Object.keys(was), ...Object.keys(wanted)])].some(
    (key) =>
      !getIsSame(was[key] ?? null, wanted[key] ?? null) &&
      getIsMissed(fitted[key], was[key], wanted[key]),
  );
}

function expectedFields(patch: MapPatch, name: Collection, key: string) {
  const fields = patch.merge?.[name]?.[key];
  if (fields) return fields;
  const whole = patch.set?.[name]?.[key];
  return getIsRecord(whole) ? whole : undefined;
}

// A value set back only where it still holds what the step left, and the
// value that takes that back again. Null when none of it is the step's any
// more.
function fitValue(
  now: unknown,
  expected: unknown,
  value: unknown,
  isPerKey: boolean,
  later?: LaterWrites,
): Fitted | null {
  if (!later && getIsSame(now ?? null, expected ?? null)) {
    return { value: value ?? null, inverse: expected ?? null };
  }
  if (
    !isPerKey ||
    !getIsRecord(expected ?? {}) ||
    !getIsRecord(value ?? {}) ||
    !getIsRecord(now ?? {})
  ) {
    return null;
  }
  const was = (expected ?? {}) as Json;
  const wanted = (value ?? {}) as Json;
  const next: Json = { ...(now as Json | undefined) };
  const back: Json = { ...next };
  let isFitted = false;
  for (const key of new Set([...Object.keys(was), ...Object.keys(wanted)])) {
    if (getIsSame(was[key] ?? null, wanted[key] ?? null)) continue;
    const fitted = fitValue(
      next[key],
      was[key],
      wanted[key],
      true,
      later?.(key),
    );
    if (!fitted) continue;
    isFitted = true;
    if (fitted.value === null) delete next[key];
    else next[key] = fitted.value;
    if (fitted.inverse === null) delete back[key];
    else back[key] = fitted.inverse;
  }
  if (!isFitted) return null;
  const orNull = (record: Json) =>
    Object.keys(record).length > 0 ? record : null;
  return { value: orNull(next), inverse: orNull(back) };
}

function getIsBase(value: unknown) {
  if (!getIsRecord(value)) return false;
  const { merge = {}, fields = {}, ...rest } = value;
  if (Object.keys(rest).length > 0) return false;
  if (!getIsRecord(merge) || !getIsRecord(fields)) return false;
  for (const name of Object.keys(fields)) {
    if (!(allowed as readonly string[]).includes(name)) return false;
  }
  for (const [name, changes] of Object.entries(merge)) {
    if (![...keyed, ...listed].includes(name as Collection)) return false;
    if (!getIsRecord(changes)) return false;
    for (const [key, entity] of Object.entries(changes)) {
      if (key === "__proto__" || !getIsRecord(entity)) return false;
    }
  }
  return true;
}

function merged(entity: Json, fields: Json) {
  const next = { ...entity };
  for (const [field, value] of Object.entries(fields)) {
    if (value === null) delete next[field];
    else next[field] = value;
  }
  return next;
}

function tidy(patch: Required<Omit<MapPatch, "was" | "base">>): MapPatch {
  const set = parts(patch.set);
  const merge = parts(patch.merge);
  return {
    ...(Object.keys(set).length > 0 && { set }),
    ...(Object.keys(merge).length > 0 && { merge }),
    ...(Object.keys(patch.fields).length > 0 && { fields: patch.fields }),
    ...(Object.keys(patch.order).length > 0 && { order: patch.order }),
  };
}

function parts(part: Record<string, Record<string, unknown> | undefined>) {
  return Object.fromEntries(
    Object.entries(part).filter(
      ([, changes]) => Object.keys(changes ?? {}).length > 0,
    ),
  );
}

function diffEntity(
  old: Json,
  value: Json,
  isSectors: boolean,
  key: string,
  changed: Record<string, Json>,
  outlinesWere: Record<string, Json>,
) {
  const fields: Json = {};
  let hasFields = false;
  for (const field in value) {
    if (!Object.hasOwn(value, field)) continue;
    if (!getIsSame(old[field], value[field])) {
      fields[field] = value[field] ?? null;
      hasFields = true;
    }
  }
  for (const field in old) {
    if (!Object.hasOwn(old, field) || Object.hasOwn(value, field)) continue;
    if (!getIsSame(old[field], undefined)) {
      fields[field] = null;
      hasFields = true;
    }
  }
  if (!hasFields) return false;
  changed[key] = fields;
  if (!isSectors) return true;
  const outline: Json = {};
  let hasOutline = false;
  for (const field of outlines) {
    if (Object.hasOwn(fields, field)) {
      outline[field] = old[field] ?? null;
      hasOutline = true;
    }
  }
  if (hasOutline) outlinesWere[key] = outline;
  return true;
}

function sameListIds(wasList: Json[], nowList: Json[]) {
  if (wasList.length !== nowList.length) return false;
  for (let at = 0; at < nowList.length; at += 1) {
    if (wasList[at] === nowList[at]) continue;
    if (
      !getIsRecord(wasList[at]) ||
      !getIsRecord(nowList[at]) ||
      String(wasList[at].id) !== String(nowList[at].id)
    ) {
      return false;
    }
  }
  return true;
}

function getIsReordered(
  ids: string[],
  was: Map<string, unknown>,
  now: Map<string, unknown> | Set<string>,
) {
  let at = 0;
  for (const key of was.keys()) {
    if (!now.has(key)) continue;
    if (ids[at] !== key) return true;
    at += 1;
  }
  return false;
}

function entries(map: Json, name: Collection): Map<string, unknown> {
  const value = map[name];
  if (Array.isArray(value)) {
    return new Map(value.map((item: Json) => [String(item.id), item]));
  }
  return new Map(Object.entries((value as Json | undefined) ?? {}));
}

function getIsSame(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    a === null ||
    b === null ||
    typeof a !== "object" ||
    typeof b !== "object"
  ) {
    return false;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let at = 0; at < a.length; at += 1) {
      if (!getIsSame(a[at] ?? null, b[at] ?? null)) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;
  const left = a as Json;
  const right = b as Json;
  for (const key in left) {
    if (!Object.hasOwn(left, key) || left[key] === undefined) continue;
    if (!Object.hasOwn(right, key) || !getIsSame(left[key], right[key])) {
      return false;
    }
  }
  for (const key in right) {
    if (!Object.hasOwn(right, key) || right[key] === undefined) continue;
    if (!Object.hasOwn(left, key) || left[key] === undefined) return false;
  }
  return true;
}

function getIsRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// One person's corners added along a room's walls, put into the walls as
// someone else left them. Null when the edit did more than add corners, or
// someone else changed a wall it adds corners to.
function rebaseLoops(was: unknown, wanted: unknown, now: unknown) {
  const before = loopsOf(was);
  const after = loopsOf(wanted);
  const current = loopsOf(now);
  if (!before || !after || !current) return null;
  if (before.length !== after.length || before.length !== current.length) {
    return null;
  }
  const loops: string[][] = [];
  for (const [at, loop] of after.entries()) {
    const fitted = rebaseLoop(before[at], loop, current[at]);
    if (!fitted) return null;
    loops.push(fitted);
  }
  return loops;
}

function loopsOf(value: unknown) {
  if (getIsCorners(value)) return [value];
  return getIsOutline(value) ? value : null;
}

function rebaseLoop(before: string[], after: string[], current: string[]) {
  const index = new Map(before.map((id, at) => [id, at]));
  const kept = after.filter((id) => index.has(id));
  if (!getIsSame(kept, before)) return null;
  const runs = new Map<number, string[]>();
  const leading: string[] = [];
  let anchor = -1;
  for (const id of after) {
    const at = index.get(id);
    if (at !== undefined) anchor = at;
    else if (anchor < 0) leading.push(id);
    else runs.set(anchor, [...(runs.get(anchor) ?? []), id]);
  }
  if (leading.length > 0) {
    const last = before.length - 1;
    runs.set(last, [...(runs.get(last) ?? []), ...leading]);
  }
  let loop = [...current];
  for (const [at, run] of runs) {
    const from = before[at];
    const to = before[(at + 1) % before.length];
    const start = loop.indexOf(from);
    if (start < 0) return null;
    const turned = [...loop.slice(start), ...loop.slice(0, start)];
    const end = turned.indexOf(to);
    // Corners go only into a wall nobody else changed, so two people's
    // corners never mix on one wall.
    if (getIsSame(turned.slice(1, end), run)) continue;
    if (end !== 1 || run.some((id) => loop.includes(id))) return null;
    turned.splice(1, 0, ...run);
    const first = turned.indexOf(loop[0]);
    loop =
      first > 0 ? [...turned.slice(first), ...turned.slice(0, first)] : turned;
  }
  return loop;
}

// Wall textures one person changed, laid over the ones the room has now.
function joinTextures(was: unknown, wanted: unknown, now: unknown) {
  const before = getIsTextures(was) ? was : {};
  const after = getIsTextures(wanted) ? wanted : {};
  const joined: Json = getIsTextures(now) ? { ...now } : {};
  for (const wall of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[wall] === after[wall]) continue;
    if (after[wall] === undefined) delete joined[wall];
    else joined[wall] = after[wall];
  }
  return Object.keys(joined).length > 0 ? joined : null;
}

function getIsCorners(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((id) => typeof id === "string");
}

function getIsOutline(value: unknown): value is string[][] {
  return Array.isArray(value) && value.every(getIsCorners);
}

function getIsTextures(value: unknown): value is Record<string, string> {
  return (
    getIsRecord(value) &&
    !Object.hasOwn(value, "__proto__") &&
    Object.values(value).every((texture) => typeof texture === "string")
  );
}
