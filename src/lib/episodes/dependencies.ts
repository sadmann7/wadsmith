import type { Resource } from "@/lib/engine/iwad";
import type { GameMap } from "@/lib/map/types";
import type { CheckContext } from "@/lib/map/validate";

import { parseDehacked } from "@/lib/map/dehacked";
import { customThingWarnings } from "@/lib/wad/custom-things";
import { readLumps } from "@/lib/wad/inspect";
import { readTextureCatalog, readWadTextures } from "@/lib/wad/resources";

export interface Level {
  slot: string;
  map: GameMap;
  sky?: string;
}

// A file added to this browser that a build of these maps takes something
// from: textures and flats by name, or a DEHACKED patch whole.
export interface Dependency {
  file: string;
  kind: "textures" | "patch";
  names: string[];
  slots: string[];
}

// Only textures and flats that differ from the game's go out with a build,
// so a resource's copies of the game's own aren't counted.
export function dependenciesOf(
  levels: Level[],
  resources: readonly Resource[],
  iwad: Uint8Array | null,
): Dependency[] {
  const catalog = iwad
    ? readTextureCatalog({
        iwad,
        resources: resources.map((resource) => resource.data),
      })
    : null;
  const isCustom = (name: string) =>
    !catalog ||
    catalog.customTextures.has(name) ||
    catalog.customFlats.has(name);
  const owners = new Map<string, Resource>();
  for (const resource of resources) {
    const textures = readTextures(resource);
    for (const name of [
      ...textures.definitions.keys(),
      ...textures.flats.keys(),
    ]) {
      if (isCustom(name)) owners.set(name, resource);
    }
  }
  const found = new Map<string, Dependency>();
  const record = (
    resource: Resource,
    kind: Dependency["kind"],
    name: string,
    slot: string,
  ) => {
    const key = `${kind}:${resource.id}`;
    const entry = found.get(key) ?? {
      file: resource.name,
      kind,
      names: [],
      slots: [],
    };
    if (!entry.names.includes(name)) entry.names.push(name);
    if (!entry.slots.includes(slot)) entry.slots.push(slot);
    found.set(key, entry);
  };
  for (const level of levels) {
    for (const name of texturesOf(level)) {
      const owner = owners.get(name);
      if (owner) record(owner, "textures", name, level.slot);
    }
    const types = new Set(
      level.map.things.flatMap((thing) =>
        thing.kind === "custom" && thing.type !== undefined ? thing.type : [],
      ),
    );
    if (types.size === 0) continue;
    // A build carries every added patch once any map has a custom thing.
    for (const resource of resources) {
      const patches = patchesOf(resource);
      if (patches.length === 0) continue;
      const defined = new Set(
        parseDehacked(...patches).map((thing) => thing.type),
      );
      const numbered = [...types].filter((type) => defined.has(type));
      if (numbered.length === 0) record(resource, "patch", "", level.slot);
      for (const type of numbered) {
        record(resource, "patch", `thing ${type}`, level.slot);
      }
    }
  }
  return [...found.values()].map((entry) => ({
    ...entry,
    names: entry.names.filter(Boolean).toSorted(),
    slots: entry.slots.toSorted(),
  }));
}

export interface MissingDependencies {
  slot: string;
  textures: string[];
  things: number[];
}

// What the maps use that neither the game nor anything added here has.
export function missingDependencies(
  levels: Level[],
  context: CheckContext,
): MissingDependencies[] {
  return levels.flatMap((level) => {
    const walls = new Set(context.names?.textures ?? []);
    const flats = new Set(context.names?.flats ?? []);
    const textures = context.names
      ? [
          ...new Set([
            ...wallTexturesOf(level).filter((name) => !walls.has(name)),
            ...flatsOf(level.map).filter((name) => !flats.has(name)),
          ]),
        ].toSorted()
      : [];
    const things = customThingWarnings(level.map, context.custom ?? new Map())
      .filter((issue) => issue.id.startsWith("custom-unknown:"))
      .map((issue) => Number(issue.id.slice("custom-unknown:".length)));
    return textures.length > 0 || things.length > 0
      ? [{ slot: level.slot, textures, things }]
      : [];
  });
}

function texturesOf(level: Level) {
  const names = new Set([...wallTexturesOf(level), ...flatsOf(level.map)]);
  // A switch takes its other frame with it.
  for (const name of names) {
    const pressed = /^SW([12])(.*)$/.exec(name);
    if (pressed) names.add(`SW${pressed[1] === "1" ? 2 : 1}${pressed[2]}`);
  }
  return [...names];
}

function wallTexturesOf({ map, sky }: Level) {
  return [
    ...map.sectors.flatMap((sector) => [
      sector.wallTexture,
      ...Object.values(sector.wallOverrides ?? {}),
      ...(sector.door ? [sector.door.texture] : []),
    ]),
    ...Object.values(map.lines ?? {}).flatMap((line) =>
      Object.values(line.sides ?? {}).flatMap((side) =>
        [side.upper, side.lower, side.middle].filter(
          (name): name is string => name !== undefined,
        ),
      ),
    ),
    ...map.switches.map((item) => item.texture),
    ...(sky ? [sky] : []),
  ];
}

function flatsOf(map: GameMap) {
  return map.sectors.flatMap((sector) => [
    sector.floorTexture,
    sector.ceilingTexture,
  ]);
}

function readTextures(resource: Resource) {
  try {
    return readWadTextures(resource.data, resource.name);
  } catch {
    return { definitions: new Map(), flats: new Map() };
  }
}

const decoder = new TextDecoder("latin1");

function patchesOf(resource: Resource) {
  try {
    return readLumps({ name: resource.name, data: resource.data })
      .filter((lump) => lump.name === "DEHACKED")
      .map((lump) => decoder.decode(lump.data));
  } catch {
    return [];
  }
}
