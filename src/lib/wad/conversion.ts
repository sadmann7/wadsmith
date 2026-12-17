import type { TextureNames } from "@/lib/map/textures";

import { getIsMapLump } from "@/lib/engine/game";

import { compileLumps } from "./compile";
import { decompileMap } from "./decompile";
import { type GameFile, readLumps } from "./inspect";
import { packWad } from "./pack";
import { type DoomMap, type DoomSide, readMaps } from "./read-map";

export interface LeftOutFile {
  file: string;
  // Null when the whole file is left out.
  lumps: string[] | null;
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
const textureLump = /^(PNAMES|TEXTURE[12])$/;
const marker = /^[PFS]{1,2}\d?_(START|END)$/;
const soundLump = /^D[SP][A-Z0-9_]+$/;

// The importer reads each map and the titles in UMAPINFO, whose other fields
// it reports per map. A file kept as a resource also keeps what a build
// carries from it: textures, flats, patches, DEHACKED, sprites and sounds.
export function leftOutLumps(
  files: GameFile[],
  getIsKept: (file: GameFile) => boolean,
): LeftOutFile[] {
  return files.flatMap((file) => {
    const isKept = getIsKept(file);
    const left: string[] = [];
    const lumps = readLumps(file);
    let inMap: "classic" | "udmf" | null = null;
    let inMarkers = false;
    for (const [index, lump] of lumps.entries()) {
      if (getIsMapLump(lump.name)) {
        inMap = lumps[index + 1]?.name === "TEXTMAP" ? "udmf" : "classic";
        continue;
      }
      if (inMap === "udmf") {
        if (lump.name === "ENDMAP") inMap = null;
        else if (!udmfRebuilt.has(lump.name)) left.push(lump.name);
        continue;
      }
      if (inMap === "classic" && classicParts.has(lump.name)) continue;
      inMap = null;
      if (marker.test(lump.name)) {
        inMarkers = lump.name.endsWith("START");
        if (!isKept) left.push(lump.name);
        continue;
      }
      if (lump.name === "UMAPINFO") continue;
      const isCarried =
        inMarkers ||
        textureLump.test(lump.name) ||
        lump.name === "DEHACKED" ||
        soundLump.test(lump.name);
      if (!(isKept && isCarried)) left.push(lump.name);
    }
    return left.length > 0 ? [{ file: file.name, lumps: left }] : [];
  });
}

export function convertMap(doom: DoomMap, names?: TextureNames) {
  const converted = decompileMap(doom, names);
  converted.report.changedWalls = changedWalls(doom, converted);
  return converted;
}

// What a rebuilt map shows on each wall, compared with the source where a
// line comes back with the same ends. A texture the import already reports
// as replaced isn't counted again.
export function changedWalls(
  doom: DoomMap,
  { map, report }: Pick<ReturnType<typeof decompileMap>, "map" | "report">,
): Record<string, number> {
  let again: DoomMap;
  try {
    [again] = readMaps([
      {
        name: "again.wad",
        data: packWad(compileLumps(map, doom.slot, { hasNodes: false })),
      },
    ]);
  } catch {
    return {};
  }
  const sourceIndex = (built: number) =>
    Number(/^s(\d+)/.exec(map.sectors[built]?.id ?? "")?.[1] ?? -1);
  const sources = new Map<string, DoomMap["lines"]>();
  for (const line of doom.lines) {
    const key = endpoints(doom, line);
    sources.set(key, [...(sources.get(key) ?? []), line]);
  }
  const replaced = new Set(report.replacedTextures);
  const changed: Record<string, number> = {};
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
        const key = `${name} → ${now === "-" ? "none" : now}`;
        changed[key] = (changed[key] ?? 0) + 1;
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
