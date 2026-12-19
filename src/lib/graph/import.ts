import type { GameMap } from "@/lib/map/types";
import type { LeftOutFile } from "@/lib/wad/conversion";
import type { ImportReport } from "@/lib/wad/decompile";
import type { DoomMap } from "@/lib/wad/read-map";

import { getIsMapLump } from "@/lib/engine/game";
import { orderedChanges } from "@/lib/map/hexen-actions";
import { type GameFile, readLumps } from "@/lib/wad/inspect";

import type { StoredLump } from "./types";

import { graphFromDoom } from "./from-doom";
import { storeLump } from "./lump-data";
import { graphMap } from "./rooms-view";

export interface GraphImport {
  slot: string;
  map: GameMap;
  level: { par: number | null; music?: string; sky?: string };
  report: ImportReport;
  // The lumps from the map's WAD that go out with it.
  kept: string[];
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
const lumpName = /^[A-Z0-9_\-\\[\]]{1,8}$/;

const maxPar = 99_999;
const text = new TextDecoder("latin1");

// A map read straight into linedefs and sectors keeps every record, its own
// lumps for building it unchanged, the plain lumps its WAD carries, and the
// UMAPINFO fields its settings don't hold. Music another map names stays
// with that map, so a megawad's music isn't copied into every map.
export function importGraphMap(doom: DoomMap, files: GameFile[]): GraphImport {
  const owner = files.findLast((file) =>
    readLumps(file).some((lump) => lump.name === doom.slot),
  );
  const lumps = owner ? readLumps(owner) : [];
  const isIwad = owner
    ? text.decode(owner.data.subarray(0, 4)) === "IWAD"
    : true;
  const source = doom.udmf ? undefined : mapLumps(lumps, doom.slot);
  const entries = levelEntries(files);
  const fields = entries.get(doom.slot) ?? [];
  const music = new Set(
    [...entries.values()].flatMap((entry) =>
      entry.flatMap(([key, value]) =>
        key === "music" ? [value.replace(/"/g, "").toUpperCase()] : [],
      ),
    ),
  );
  const own = fields.find(([key]) => key === "music")?.[1];
  const kept = isIwad
    ? []
    : plainLumps(lumps).filter(
        (lump) =>
          !music.has(lump.name) ||
          lump.name === own?.replace(/"/g, "").toUpperCase(),
      );
  const level: GraphImport["level"] = { par: null };
  const info: [string, string][] = [];
  for (const [key, value] of fields) {
    const bare = value.replace(/^"(.*)"$/s, "$1");
    if (key === "levelname") continue;
    if (key === "partime" && /^\d+$/.test(bare) && Number(bare) <= maxPar) {
      level.par = Number(bare) || null;
    } else if (key === "music" && lumpName.test(bare.toUpperCase())) {
      level.music = bare.toUpperCase();
    } else if (key === "skytexture" && lumpName.test(bare.toUpperCase())) {
      level.sky = bare.toUpperCase();
    } else {
      info.push([key, value]);
    }
  }
  const graph = {
    ...graphFromDoom(doom),
    ...(source ? { source } : {}),
    ...(kept.length > 0 ? { kept } : {}),
    ...(info.length > 0 ? { info } : {}),
  };
  const map = graphMap(graph, {
    name: doom.title ?? doom.slot,
    ...(doom.complevel ? { complevel: doom.complevel } : {}),
  });
  const umapinfoKeys = new Set(fields.map(([key]) => key));
  return {
    slot: doom.slot,
    map,
    level,
    report: {
      ...graphReport(
        doom,
        (doom.info ?? []).filter(([key]) => !umapinfoKeys.has(key)),
      ),
      rooms: map.sectors.length,
    },
    kept: kept.map((lump) => lump.name),
  };
}

// What importing leaves out when the map keeps its graph: the lumps nothing
// keeps, and what a UDMF map loses in Doom's format.
export function graphLeftOut(
  leftOut: LeftOutFile[],
  imports: GraphImport[],
): LeftOutFile[] {
  const kept = new Set(imports.flatMap((entry) => entry.kept));
  return leftOut.flatMap((file) => {
    if (!file.lumps) return [file];
    const lumps = file.lumps.filter((name) => !kept.has(name));
    return lumps.length > 0 || file.replaced || file.mod
      ? [{ ...file, lumps }]
      : [];
  });
}

function mapLumps(
  lumps: { name: string; data: Uint8Array }[],
  slot: string,
): StoredLump[] | undefined {
  const at = lumps.findLastIndex((lump) => lump.name === slot);
  if (at < 0) return undefined;
  const parts: StoredLump[] = [];
  for (const lump of lumps.slice(at + 1)) {
    if (!classicParts.has(lump.name)) break;
    if (parts.some((part) => part.name === lump.name)) break;
    parts.push(storeLump(lump.name, lump.data));
  }
  return parts.some((part) => part.name === "LINEDEFS") ? parts : undefined;
}

const rangeMarker = /^([PFS]{1,2})\d?_(START|END)$/;
const soundLump = /^D[SP][A-Z0-9_]+$/;
const textureLump = /^(PNAMES|TEXTURE[12])$/;
const writtenLumps = new Set([
  "UMAPINFO",
  "MAPINFO",
  "ZMAPINFO",
  "COMPLVL",
  "DEHACKED",
]);
// Past this, the lumps that come with a map are more of a game than a map,
// so they're left out and listed instead.
const maxKeptBytes = 4 * 1024 * 1024;

// Lumps outside maps and resource ranges, which ports load as they are.
// Patches, sprites, sounds and DEHACKED change the whole game, so they go
// through the textures and patches a project keeps instead.
function plainLumps(lumps: { name: string; data: Uint8Array }[]) {
  const kept: StoredLump[] = [];
  let inMap: "classic" | "udmf" | null = null;
  let inRange = false;
  let total = 0;
  for (const [index, lump] of lumps.entries()) {
    if (getIsMapLump(lump.name) || lump.name.startsWith("GL_")) {
      inMap = lumps[index + 1]?.name === "TEXTMAP" ? "udmf" : "classic";
      continue;
    }
    if (inMap === "udmf") {
      if (lump.name === "ENDMAP") inMap = null;
      continue;
    }
    if (
      inMap === "classic" &&
      (classicParts.has(lump.name) || lump.name.startsWith("GL_"))
    ) {
      continue;
    }
    inMap = null;
    const marker = rangeMarker.exec(lump.name);
    if (marker) {
      inRange = marker[2] === "START";
      continue;
    }
    if (
      inRange ||
      writtenLumps.has(lump.name) ||
      soundLump.test(lump.name) ||
      textureLump.test(lump.name) ||
      !lumpName.test(lump.name)
    ) {
      continue;
    }
    total += lump.data.length;
    kept.push(storeLump(lump.name, lump.data));
  }
  return total > maxKeptBytes ? [] : kept;
}

const levelEntry = /^\s*map\s+(MAP\d\d|E\dM\d)\s*\{([^}]*)\}/gim;
const fieldKey = /^\s*([A-Za-z_]\w*)\s*=/gm;

// Each slot's fields from the last UMAPINFO entry for it, each value as
// written.
function levelEntries(files: GameFile[]) {
  const entries = new Map<string, [string, string][]>();
  for (const file of files) {
    for (const lump of readLumps(file)) {
      if (lump.name !== "UMAPINFO") continue;
      for (const [, slot, body] of text
        .decode(lump.data)
        .matchAll(levelEntry)) {
        const keys = [...body.matchAll(fieldKey)];
        entries.set(
          slot.toUpperCase(),
          keys.map((match, at) => {
            const start = (match.index ?? 0) + match[0].length;
            const value = body
              .slice(start, keys[at + 1]?.index ?? body.length)
              .trim();
            return [match[1].toLowerCase(), value];
          }),
        );
      }
    }
  }
  return entries;
}

function graphReport(doom: DoomMap, mapInfo: [string, string][]): ImportReport {
  const nearestActions: ImportReport["nearestActions"] = {};
  for (const line of doom.lines) {
    if (!line.approximates || line.special === 0) continue;
    const { name, changes } = line.approximates;
    const counted = nearestActions[name];
    nearestActions[name] = {
      count: (counted?.count ?? 0) + 1,
      changes: orderedChanges([...(counted?.changes ?? []), ...changes]),
    };
  }
  return {
    rooms: 0,
    splitSectors: 0,
    skippedSectors: 0,
    droppedThings: {},
    multiplayerThings: 0,
    outsideThings: 0,
    droppedActions: { ...doom.udmf?.droppedActions },
    nearestActions,
    droppedEffects: 0,
    replacedTextures: [],
    seeThroughWalls: 0,
    innerLines: 0,
    plainDoors: 0,
    solidSectors: 0,
    namespace: doom.udmf?.namespace ?? null,
    droppedFields: { ...doom.udmf?.droppedFields },
    renumberedTags: 0,
    clampedHeights: 0,
    clampedOffsets: 0,
    mapInfo,
    roundedPoints: doom.udmf?.rounded.points ?? 0,
    largestShift: doom.udmf?.rounded.largestShift ?? 0,
    mergedPoints: doom.udmf?.rounded.merged ?? 0,
    changedWalls: {},
    wallItems: [],
    roundedItems: [],
  };
}
