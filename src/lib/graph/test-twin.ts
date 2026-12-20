import type { GameMap } from "@/lib/map/types";
import type { Lump } from "@/lib/wad/compile";

import { defined } from "@/lib/defined";
import { wallKey } from "@/lib/map/geometry";
import { packWad } from "@/lib/wad/pack";
import { readMaps } from "@/lib/wad/read-map";

import { withoutFeatures } from "./features";
import { convertToGraph } from "./model";
import { landRoomEdit } from "./room-edits";

// The same map kept as linedefs and sectors: its rooms converted without
// their doors, lifts and switches, which then land as one room edit.
export function graphTwin(map: GameMap): GameMap {
  const converted = convertToGraph(withoutFeatures(map));
  if ("problem" in converted) throw new Error(converted.problem);
  const base = converted.map;
  const at = new Map(
    Object.entries(base.vertices).map(([id, point]) => [
      `${point.x},${point.y}`,
      id,
    ]),
  );
  const vertex = (id: string) => {
    const point = map.vertices[id];
    return defined(at.get(`${Math.round(point.x)},${Math.round(point.y)}`));
  };
  if (base.sectors.length !== map.sectors.length) {
    throw new Error("The rooms shown don't match the map's rooms.");
  }
  const room = (id: string) =>
    base.sectors[map.sectors.findIndex((sector) => sector.id === id)].id;
  map.sectors.forEach((sector, index) => {
    const outline = sector.vertices.map(vertex).toSorted().join();
    if (base.sectors[index].vertices.toSorted().join() !== outline) {
      throw new Error(`${sector.name} is shown as another room.`);
    }
  });
  const lines = { ...base.lines };
  for (const [key, line] of Object.entries(map.lines ?? {})) {
    if (!line.shut && !line.scrolls) continue;
    const [from, to] = key.split("|").map(vertex);
    const wall = wallKey(from, to);
    lines[wall] = {
      ...lines[wall],
      ...(line.shut ? { shut: true } : {}),
      ...(line.scrolls ? { scrolls: true } : {}),
    };
  }
  const landed = landRoomEdit(base, {
    ...base,
    sectors: base.sectors.map((sector, index) => ({
      ...sector,
      ...(map.sectors[index].door ? { door: map.sectors[index].door } : {}),
      ...(map.sectors[index].lift ? { lift: map.sectors[index].lift } : {}),
    })),
    switches: map.switches.map((item) => ({
      ...item,
      sector: room(item.sector),
      from: vertex(item.from),
      to: vertex(item.to),
      door: item.door ? room(item.door) : null,
    })),
    lines,
  });
  if ("problem" in landed) throw new Error(landed.problem);
  return landed.map;
}

// A build's records without their order, ids or tag numbers, for telling
// whether two builds are the same map.
export function recordsOf(lumps: Lump[]) {
  const [doom] = readMaps([{ name: "built.wad", data: packWad(lumps) }]);
  const spot = (index: number) =>
    `${doom.vertices[index].x},${doom.vertices[index].y}`;
  const shapes = sectorShapes(lumps);
  const tagged = new Map<number, string[]>();
  doom.sectors.forEach((sector, index) => {
    if (sector.tag === 0) return;
    tagged.set(sector.tag, [...(tagged.get(sector.tag) ?? []), shapes[index]]);
  });
  const order = [...tagged]
    .map(([tag, keys]) => [tag, keys.toSorted().join(";")] as const)
    .toSorted((a, b) => a[1].localeCompare(b[1]));
  const tag = (value: number) => {
    const index = order.findIndex(([known]) => known === value);
    return index < 0 ? value && `unused ${value}` : index + 1;
  };
  const side = (index: number | null) => {
    if (index === null) return null;
    const { sector, ...faces } = doom.sides[index];
    return { ...faces, sector: shapes[sector] };
  };
  return {
    sectors: doom.sectors
      .map((sector, index) =>
        JSON.stringify({
          ...sector,
          tag: tag(sector.tag),
          shape: shapes[index],
        }),
      )
      .toSorted(),
    lines: doom.lines
      .map((line) =>
        JSON.stringify({
          from: spot(line.start),
          to: spot(line.end),
          flags: line.flags,
          special: line.special,
          tag: tag(line.tag),
          front: side(line.front),
          back: side(line.back),
        }),
      )
      .toSorted(),
    things: doom.things.map((thing) => JSON.stringify(thing)).toSorted(),
  };
}

// Each sector of a build as the lines around it, which is the same however
// the build numbers its records.
export function sectorShapes(lumps: Lump[]) {
  const [doom] = readMaps([{ name: "built.wad", data: packWad(lumps) }]);
  const spot = (index: number) =>
    `${doom.vertices[index].x},${doom.vertices[index].y}`;
  const shape = doom.sectors.map(() => [] as string[]);
  for (const line of doom.lines) {
    for (const side of [line.front, line.back]) {
      if (side === null) continue;
      shape[doom.sides[side].sector].push(
        [spot(line.start), spot(line.end)].toSorted().join("|"),
      );
    }
  }
  return shape.map((keys) => keys.toSorted().join(" "));
}
