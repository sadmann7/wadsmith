import type { MapPatch } from "@rooms/map-patch";

import type { GameMap, LineSide } from "@/lib/map/types";

export function describeEdit(
  before: GameMap,
  after: GameMap,
  patch: MapPatch,
): string {
  if (getJoinsSectors(before, after)) return "join rooms";
  const sectorSet = patch.set?.sectors;
  if (sectorSet) {
    const entries = Object.values(sectorSet);
    const added = entries.filter((value) => value !== null).length;
    const removed = entries.filter((value) => value === null).length;
    if (added > 0 && removed === 0) {
      if (added > 1) return "add rooms";
      const [id] = Object.keys(sectorSet);
      return after.sectors.some((sector) => sector.id === id && sector.door)
        ? "add door"
        : "draw room";
    }
    if (removed > 0 && added === 0) {
      return removed === 1 ? "delete room" : "delete rooms";
    }
    return "reshape rooms";
  }

  const switchSet = patch.set?.switches;
  if (switchSet) {
    const entries = Object.values(switchSet);
    const added = entries.filter((value) => value !== null).length;
    const removed = entries.filter((value) => value === null).length;
    if (added > 0 && removed === 0) return "add switch";
    if (removed > 0 && added === 0) return "delete switch";
    return "switch";
  }

  const thingSet = patch.set?.things;
  if (thingSet) {
    const entries = Object.values(thingSet);
    const added = entries.filter((value) => value !== null).length;
    const removed = entries.filter((value) => value === null).length;
    if (added > 0 && removed === 0) {
      return added === 1 ? "place thing" : "place things";
    }
    if (removed > 0 && added === 0) {
      return removed === 1 ? "delete thing" : "delete things";
    }
    return "things";
  }

  const sectorMerge = patch.merge?.sectors;
  const lineSet = patch.set?.lines;
  const lineMerge = patch.merge?.lines;
  const hasVertices = Boolean(patch.set?.vertices || patch.merge?.vertices);
  const thingMerge = patch.merge?.things;
  const switchMerge = patch.merge?.switches;

  if (switchMerge && !sectorMerge && !lineMerge && !lineSet && !thingMerge) {
    return "switch";
  }

  if (thingMerge && !sectorMerge && !lineMerge && !lineSet && !hasVertices) {
    const fields = collectKeys(thingMerge);
    if (onlyIn(fields, ["x", "y"])) return "move thing";
    if (onlyIn(fields, ["angle"])) return "thing facing";
    if (onlyIn(fields, ["kind", "type"])) return "thing type";
    return "thing";
  }

  if (
    hasVertices &&
    !sectorMerge &&
    !lineMerge &&
    !lineSet &&
    !thingMerge &&
    !switchMerge
  ) {
    return "move corners";
  }

  if ((lineMerge || lineSet) && !hasVertices && !thingMerge && !switchMerge) {
    const lineLabel = describeLineChanges(before, after, patch);
    if (lineLabel) return lineLabel;
  }

  if (sectorMerge && !hasVertices && !thingMerge && !switchMerge) {
    const sectorLabel = describeSectorChanges(sectorMerge);
    if (sectorLabel) return sectorLabel;
  }

  if (hasVertices) return "move geometry";
  if (patch.fields?.complevel !== undefined) return "compatibility";
  if (patch.fields?.name !== undefined) return "rename map";
  return "map edit";
}

// Whether a sector's walls went to another, on a map that keeps its linedefs
// and sectors.
function getJoinsSectors({ graph: from }: GameMap, { graph: to }: GameMap) {
  if (!from || !to || from.sectors === to.sectors) return false;
  const gone = Object.keys(from.sectors).filter(
    (id) => !Object.hasOwn(to.sectors, id),
  );
  if (gone.length === 0) return false;
  const sectors = new Set(gone);
  return Object.entries(from.sides).some(
    ([id, { sector }]) => sectors.has(sector) && Object.hasOwn(to.sides, id),
  );
}

function describeSectorChanges(
  sectorMerge: Record<string, Record<string, unknown>>,
): string | null {
  const fields = collectKeys(sectorMerge);
  if (fields.size === 0) return null;
  if (onlyIn(fields, ["wallTexture", "wallOverrides"])) return "wall texture";
  if (onlyIn(fields, ["floorTexture"])) return "floor texture";
  if (onlyIn(fields, ["ceilingTexture"])) return "ceiling texture";
  if (
    onlyIn(fields, [
      "wallTexture",
      "wallOverrides",
      "floorTexture",
      "ceilingTexture",
    ])
  ) {
    return "textures";
  }
  if (onlyIn(fields, ["floor"])) return "floor height";
  if (onlyIn(fields, ["ceiling"])) return "ceiling height";
  if (onlyIn(fields, ["floor", "ceiling"])) return "room heights";
  if (onlyIn(fields, ["light"])) return "light level";
  if (onlyIn(fields, ["door"])) return "door";
  if (onlyIn(fields, ["name"])) return "rename room";
  if (onlyIn(fields, ["tag"])) return "room tag";
  if (onlyIn(fields, ["effect", "special"])) return "room effect";
  if (onlyIn(fields, ["holes"])) return "pillar";
  if (onlyIn(fields, ["details"])) return "detail line";
  return "room edit";
}

const sideKeys: (keyof LineSide)[] = [
  "upper",
  "lower",
  "middle",
  "offsetX",
  "offsetY",
];

function describeLineChanges(
  before: GameMap,
  after: GameMap,
  patch: MapPatch,
): string | null {
  const sectorMerge = patch.merge?.sectors;
  const sectorFields = sectorMerge
    ? collectKeys(sectorMerge)
    : new Set<string>();
  const touchedWalls = new Set<string>([
    ...Object.keys(patch.set?.lines ?? {}),
    ...Object.keys(patch.merge?.lines ?? {}),
  ]);
  const lineFields = new Set<string>();
  const sideFields = new Set<string>();

  for (const wall of touchedWalls) {
    const prev = before.lines?.[wall];
    const next = after.lines?.[wall];
    const keys = new Set([
      ...Object.keys(prev ?? {}),
      ...Object.keys(next ?? {}),
    ]);
    for (const key of keys) {
      if (key === "sides") continue;
      if (
        JSON.stringify(prev?.[key as keyof typeof prev]) !==
        JSON.stringify(next?.[key as keyof typeof next])
      ) {
        lineFields.add(key);
      }
    }
    const prevSides = prev?.sides ?? {};
    const nextSides = next?.sides ?? {};
    const sideIds = new Set([
      ...Object.keys(prevSides),
      ...Object.keys(nextSides),
    ]);
    for (const sectorId of sideIds) {
      const a = prevSides[sectorId];
      const b = nextSides[sectorId];
      for (const field of sideKeys) {
        if (a?.[field] !== b?.[field]) sideFields.add(field);
      }
    }
  }

  const hasWallTextureSector =
    sectorFields.size === 0 ||
    onlyIn(sectorFields, ["wallTexture", "wallOverrides"]);
  if (
    lineFields.size === 0 &&
    sideFields.size > 0 &&
    onlyIn(sideFields, ["upper", "lower", "middle"]) &&
    hasWallTextureSector
  ) {
    return "wall texture";
  }
  if (
    lineFields.size === 0 &&
    sectorFields.size === 0 &&
    sideFields.size > 0 &&
    onlyIn(sideFields, ["offsetX", "offsetY"])
  ) {
    return "wall alignment";
  }
  if (
    sideFields.size === 0 &&
    sectorFields.size === 0 &&
    lineFields.size > 0 &&
    onlyIn(lineFields, ["upperFixed", "lowerFixed"])
  ) {
    return "wall pegging";
  }
  if (
    sideFields.size === 0 &&
    lineFields.size > 0 &&
    onlyIn(lineFields, ["action", "raw", "tag", "trigger", "target"]) &&
    (sectorFields.size === 0 || onlyIn(sectorFields, ["tag"]))
  ) {
    return "wall action";
  }
  if (
    sideFields.size === 0 &&
    sectorFields.size === 0 &&
    lineFields.size > 0 &&
    onlyIn(lineFields, [
      "impassable",
      "blocksMonsters",
      "blocksSound",
      "hidden",
      "secret",
      "shown",
      "scrolls",
      "passUse",
      "blocksLandMonsters",
      "blocksPlayers",
      "blocksAll",
      "rawFlags",
    ])
  ) {
    return "wall flags";
  }
  if (
    hasWallTextureSector &&
    lineFields.size === 0 &&
    onlyIn(sideFields, ["upper", "lower", "middle", "offsetX", "offsetY"])
  ) {
    return "wall texture";
  }
  return sectorFields.size > 0 ? null : "wall edit";
}

function collectKeys(record: Record<string, Record<string, unknown>>) {
  const keys = new Set<string>();
  for (const item of Object.values(record)) {
    for (const key of Object.keys(item)) keys.add(key);
  }
  return keys;
}

function onlyIn(keys: Set<string>, allowed: readonly string[]) {
  if (keys.size === 0) return false;
  for (const key of keys) {
    if (!allowed.includes(key)) return false;
  }
  return true;
}
