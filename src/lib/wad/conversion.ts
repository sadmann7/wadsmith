import type { TextureNames } from "@/lib/map/textures";
import type { GameMap, Point } from "@/lib/map/types";

import { getIsMapLump } from "@/lib/engine/game";
import { wallKey } from "@/lib/map/geometry";

import { compileLumps } from "./compile";
import { decompileMap, type LossItem } from "./decompile";
import { maxLossItems } from "./import-losses";
import { type GameFile, readLumps } from "./inspect";
import { packWad } from "./pack";
import { type DoomMap, type DoomSide, readMaps } from "./read-map";

interface ChangedWall {
  change: string;
  from: Point;
  to: Point;
  wall: string | null;
}

export interface LeftOutFile {
  file: string;
  // Null when the whole file is left out.
  lumps: string[] | null;
  // Maps a later file has its own of.
  replaced?: string[];
  // A kept file's DEHACKED, sprites and sounds, which a build carries only
  // when one of its maps has a custom thing.
  mod?: string[];
}

const classicParts = new Set([
  "THINGS",
  "LINEDEFS",
  "SIDEDEFS",
  "VERTEXES",
  "SEGS",
  "SSECTORS",
  "NODES",
  "SECTORS",
  "REJECT",
  "BLOCKMAP",
]);
const udmfRebuilt = new Set(["TEXTMAP", "ZNODES", "REJECT", "BLOCKMAP"]);
const glNodes = /^GL_/;
const textureLump = /^(PNAMES|TEXTURE[12])$/;
const marker = /^[PFS]{1,2}\d?_(START|END)$/;
const spriteMarker = /^S{1,2}_(START|END)$/;
const soundLump = /^D[SP][A-Z0-9_]+$/;

// A map in a later file replaces one in the same slot, and a file kept as a
// resource keeps its textures for builds.
export function leftOutLumps(
  files: GameFile[],
  getIsKept: (file: GameFile) => boolean,
): LeftOutFile[] {
  const read = files.map((file) => readLumps(file));
  const lastOwner = new Map<string, number>();
  read.forEach((lumps, at) => {
    for (const lump of lumps) {
      if (getIsMapLump(lump.name)) lastOwner.set(lump.name, at);
    }
  });
  return files.flatMap((file, at) => {
    const lumps = read[at];
    const isKept = getIsKept(file);
    const hasPatch = isKept && lumps.some((lump) => lump.name === "DEHACKED");
    const left: string[] = [];
    const mod: string[] = [];
    const replaced: string[] = [];
    let inMap: "classic" | "udmf" | null = null;
    let inSprites = false;
    let inTextures = false;
    for (const [index, lump] of lumps.entries()) {
      if (getIsMapLump(lump.name)) {
        inMap = lumps[index + 1]?.name === "TEXTMAP" ? "udmf" : "classic";
        if (lastOwner.get(lump.name) !== at) replaced.push(lump.name);
        continue;
      }
      if (inMap === "udmf") {
        if (lump.name === "ENDMAP") inMap = null;
        else if (!udmfRebuilt.has(lump.name)) left.push(lump.name);
        continue;
      }
      if (glNodes.test(lump.name)) continue;
      if (inMap === "classic" && classicParts.has(lump.name)) continue;
      inMap = null;
      if (spriteMarker.test(lump.name)) {
        inSprites = lump.name.endsWith("START");
        if (!hasPatch) left.push(lump.name);
        continue;
      }
      if (marker.test(lump.name)) {
        inTextures = lump.name.endsWith("START");
        if (!isKept) left.push(lump.name);
        continue;
      }
      if (lump.name === "UMAPINFO" || lump.name === "COMPLVL") continue;
      const isMod =
        inSprites || lump.name === "DEHACKED" || soundLump.test(lump.name);
      if (isMod && hasPatch) mod.push(lump.name);
      else if (!(isKept && (inTextures || textureLump.test(lump.name)))) {
        left.push(lump.name);
      }
    }
    return left.length > 0 || replaced.length > 0 || mod.length > 0
      ? [
          {
            file: file.name,
            lumps: left,
            ...(replaced.length > 0 ? { replaced } : {}),
            ...(mod.length > 0 ? { mod } : {}),
          },
        ]
      : [];
  });
}

export function convertMap(doom: DoomMap, names?: TextureNames) {
  const converted = decompileMap(doom, names);
  const walls = changedWallList(doom, converted);
  const changed: Record<string, number> = {};
  for (const { change } of walls) changed[change] = (changed[change] ?? 0) + 1;
  converted.report.changedWalls = changed;
  converted.report.wallItems = [
    ...walls.filter(isRemoved).slice(0, maxLossItems),
    ...walls.filter((wall) => !isRemoved(wall)).slice(0, maxLossItems),
  ].map(({ change, from, to, wall }) => ({
    label: `${change.replace(/ → none$/, " → no texture")} at ${formatPoint(from)} to ${formatPoint(to)}`,
    ...(wall ? { target: wall } : {}),
  }));
  converted.report.roundedItems = roundedItems(doom, converted.map);
  return converted;
}

function isRemoved(wall: ChangedWall) {
  return wall.change.endsWith(" → none");
}

function roundedItems(doom: DoomMap, map: GameMap): LossItem[] {
  const moved = doom.udmf?.rounded.moved ?? [];
  if (moved.length === 0) return [];
  const cornerWalls = new Map<string, string>();
  for (const sector of map.sectors) {
    for (const loop of [sector.vertices, ...(sector.holes ?? [])]) {
      loop.forEach((id, at) => {
        if (!cornerWalls.has(id)) {
          cornerWalls.set(id, wallKey(id, loop[(at + 1) % loop.length]));
        }
      });
    }
  }
  const thingIds = new Set(map.things.map((thing) => thing.id));
  return moved.slice(0, maxLossItems).map(({ kind, index, from, to }) => {
    const target =
      kind === "corner"
        ? cornerWalls.get(`v${index}`)
        : thingIds.has(`t${index}`)
          ? `t${index}`
          : undefined;
    return {
      label: `${kind === "corner" ? "Corner" : "Thing"} ${index} at ${formatPoint(from)} moves to ${formatPoint(to)}`,
      ...(target ? { target } : {}),
    };
  });
}

function formatPoint({ x, y }: Point) {
  return `(${x}, ${y})`;
}

// What a rebuilt map shows on each wall, compared with the source where a
// line comes back with the same ends. A texture the import already reports
// as replaced isn't counted again.
function changedWallList(
  doom: DoomMap,
  { map, report }: Pick<ReturnType<typeof decompileMap>, "map" | "report">,
): ChangedWall[] {
  let again: DoomMap;
  try {
    [again] = readMaps([
      {
        name: "again.wad",
        data: packWad(compileLumps(map, doom.slot, { hasNodes: false })),
      },
    ]);
  } catch {
    return [];
  }
  const vertexAt = new Map(
    Object.entries(map.vertices).map(([id, { x, y }]) => [
      `${Math.round(x)},${-Math.round(y)}`,
      id,
    ]),
  );
  const sourceIndex = (built: number) =>
    Number(/^s(\d+)/.exec(map.sectors[built]?.id ?? "")?.[1] ?? -1);
  const sources = new Map<string, DoomMap["lines"]>();
  for (const line of doom.lines) {
    const key = endpoints(doom, line);
    sources.set(key, [...(sources.get(key) ?? []), line]);
  }
  const replaced = new Set(report.replacedTextures);
  const changed: ChangedWall[] = [];
  for (const line of again.lines) {
    const candidates = sources.get(endpoints(again, line)) ?? [];
    if (candidates.length !== 1) continue;
    const [source] = candidates;
    const sourceSides = [source.front, source.back].map((side) =>
      side === null ? null : (doom.sides[side] ?? null),
    );
    const isOneSided = line.back === null;
    for (const builtSide of [line.front, line.back]) {
      if (builtSide === null) continue;
      const built = again.sides[builtSide];
      const sector = sourceIndex(built.sector);
      const at = sourceSides.findIndex((side) => side?.sector === sector);
      if (at < 0) continue;
      const was = sourceSides[at] as DoomSide;
      const other = sourceSides[1 - at];
      for (const part of visibleParts(doom, was, other)) {
        const name = was[part];
        const now = isOneSided ? built.middle : built[part];
        if (name === "-" || replaced.has(name) || now === name) continue;
        const from = again.vertices[line.start];
        const to = again.vertices[line.end];
        const ends = [from, to].map((point) =>
          vertexAt.get(`${point.x},${point.y}`),
        );
        changed.push({
          change: `${name} → ${now === "-" ? "none" : now}`,
          from,
          to,
          wall: ends[0] && ends[1] ? wallKey(ends[0], ends[1]) : null,
        });
      }
    }
  }
  return changed;
}

function visibleParts(
  doom: DoomMap,
  side: DoomSide,
  other: DoomSide | null,
): ("upper" | "lower" | "middle")[] {
  if (!other) return ["middle"];
  if (other.sector === side.sector) return [];
  const here = doom.sectors[side.sector];
  const there = doom.sectors[other.sector];
  if (!here || !there) return [];
  return [
    ...(there.ceiling < here.ceiling ? (["upper"] as const) : []),
    ...(there.floor > here.floor ? (["lower"] as const) : []),
    ...(side.middle !== "-" ? (["middle"] as const) : []),
  ];
}

function endpoints(doom: DoomMap, line: DoomMap["lines"][number]) {
  const a = doom.vertices[line.start];
  const b = doom.vertices[line.end];
  const first = `${a?.x},${a?.y}`;
  const second = `${b?.x},${b?.y}`;
  return first < second ? `${first}|${second}` : `${second}|${first}`;
}
