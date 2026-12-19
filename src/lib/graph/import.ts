import type { GameMap } from "@/lib/map/types";
import type { LeftOutFile } from "@/lib/wad/conversion";
import type { ImportReport } from "@/lib/wad/decompile";
import type { DoomMap } from "@/lib/wad/read-map";

import { getIsMapLump } from "@/lib/engine/game";
import { orderedChanges } from "@/lib/map/hexen-actions";
import { parseMapFile, serializeMap, storageProblem } from "@/lib/map/storage";
import { type GameFile, readLumps } from "@/lib/wad/inspect";

import type { StoredLump } from "./types";

import { graphFromDoom } from "./from-doom";
import {
  getIsKeptLumpName,
  getIsMapPart,
  getIsWholeMap,
  lumpName,
  storeLump,
  umapinfoValue,
} from "./lump-data";
import { graphMap } from "./rooms-view";

export interface GraphImport {
  slot: string;
  map: GameMap;
  level: { par: number | null; music?: string; sky?: string };
  report: ImportReport;
  kept: { file: string; name: string }[];
}

const maxPar = 99_999;
const text = new TextDecoder("latin1");

// UMAPINFO fields that name other slots or the episode menu, which stop
// meaning the same once the map moves or joins another episode.
const slotFields = new Set([
  "next",
  "nextsecret",
  "endgame",
  "endpic",
  "endbunny",
  "endcast",
  "episode",
]);

// A map read straight into linedefs and sectors keeps every record, its own
// lumps for building it unchanged, the plain lumps its WAD carries, and the
// UMAPINFO fields its settings don't hold. Music stays only with the map
// whose UMAPINFO entry names it.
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
  const own = fields
    .find(([key]) => key === "music")?.[1]
    .replace(/"/g, "")
    .toUpperCase();
  const kept = isIwad ? [] : plainLumps(lumps, own);
  const level: GraphImport["level"] = { par: null };
  const info: [string, string][] = [];
  const keptKeys = new Set(["levelname"]);
  for (const [key, value] of fields) {
    const bare = value.replace(/^"(.*)"$/s, "$1");
    if (key === "levelname" || slotFields.has(key)) continue;
    if (key === "partime" && /^\d+$/.test(bare) && Number(bare) <= maxPar) {
      level.par = Number(bare) || null;
    } else if (key === "music" && lumpName.test(bare.toUpperCase())) {
      level.music = bare.toUpperCase();
    } else if (key === "skytexture" && lumpName.test(bare.toUpperCase())) {
      level.sky = bare.toUpperCase();
    } else if (umapinfoValue.test(value)) {
      info.push([key, value]);
    } else {
      continue;
    }
    keptKeys.add(key);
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
  return {
    slot: doom.slot,
    map,
    level,
    report: {
      ...graphReport(
        doom,
        (doom.info ?? []).filter(([key]) => !keptKeys.has(key)),
      ),
      rooms: map.sectors.length,
    },
    kept: kept.map((lump) => ({ file: owner?.name ?? "", name: lump.name })),
  };
}

// The graph import of a map, when it can be saved and opened again.
export function savableGraphImport(
  doom: DoomMap,
  files: GameFile[],
): GraphImport | null {
  try {
    const imported = importGraphMap(doom, files);
    if (storageProblem(imported.map)) return null;
    parseMapFile(serializeMap(imported.map));
    return imported;
  } catch {
    return null;
  }
}

// What importing leaves out when the map keeps its graph: the lumps nothing
// keeps, and what a UDMF map loses in Doom's format.
export function graphLeftOut(
  leftOut: LeftOutFile[],
  imports: GraphImport[],
): LeftOutFile[] {
  const kept = new Set(
    imports.flatMap((entry) =>
      entry.kept.map((lump) => `${lump.file}\n${lump.name}`),
    ),
  );
  return leftOut.flatMap((file) => {
    if (!file.lumps) return [file];
    const lumps = file.lumps.filter(
      (name) => !kept.has(`${file.file}\n${name}`),
    );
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
  const parts: { name: string; data: Uint8Array; size: number }[] = [];
  for (const lump of lumps.slice(at + 1)) {
    if (!getIsMapPart(lump.name)) break;
    if (parts.some((part) => part.name === lump.name)) break;
    parts.push({ ...lump, size: lump.data.length });
  }
  return getIsWholeMap(parts)
    ? parts.map((part) => storeLump(part.name, part.data))
    : undefined;
}

const rangeMarker = /^([PFS]{1,2})\d?_(START|END)$/;
const soundLump = /^D[SP][A-Z0-9_]+$/;
const musicLump = /^D_[A-Z0-9_]+$/;
const textureLump = /^(PNAMES|TEXTURE[12])$/;
// Lumps the game itself has, which change every map that's played with them.
const gameLump =
  /^(PLAYPAL|COLORMAP|TRANMAP|WATERMAP|TINTTAB|XLATAB|ENDOOM|ENDBOOM|GENMIDI|DMXGUSC?|DEMO\d|ANIMATED|SWITCHES|SNDCURVE|SNDINFO|SNDSEQ|DECORATE|ZSCRIPT|LANGUAGE|GAMEINFO|KEYCONF|TERRAIN|ANIMDEFS|LOCKDEFS|GLDEFS|DECALDEF|FONTDEFS|MENUDEF|SBARINFO|MUSINFO|TEXTURES|CVARINFO|TITLEPIC|CREDIT|HELP\d?|VICTORY2|ENDPIC|BOSSBACK|INTERPIC|PFUB[12]|END\d|STBAR|STARMS|ST[A-Z0-9_]+|M_[A-Z0-9_]+|WI[A-Z0-9_]+|C?WILV\d\d|AMMNUM\d|BRDR_[A-Z0-9_]+|BEHAVIOR|SCRIPTS)$/;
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

// Lumps outside maps and resource ranges that only this map's build needs.
// Anything the game has of its own is left out and listed instead.
function plainLumps(
  lumps: { name: string; data: Uint8Array }[],
  music: string | undefined,
) {
  const kept: { name: string; data: Uint8Array }[] = [];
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
      (getIsMapPart(lump.name) || lump.name.startsWith("GL_"))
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
      gameLump.test(lump.name) ||
      (musicLump.test(lump.name) && lump.name !== music) ||
      !getIsKeptLumpName(lump.name)
    ) {
      continue;
    }
    total += lump.data.length;
    if (total > maxKeptBytes) return [];
    kept.push(lump);
  }
  return kept.map((lump) => storeLump(lump.name, lump.data));
}

const umapinfoToken =
  /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"[^"]*"|[^\s{}=,"]+|[{}=,]/g;
const levelSlot = /^(MAP\d\d|E\dM\d)$/;
const fieldName = /^[A-Za-z_]\w*$/;

// Each slot's fields from the last UMAPINFO entry for it, each value as
// written.
function levelEntries(files: GameFile[]) {
  const entries = new Map<string, [string, string][]>();
  for (const file of files) {
    for (const lump of readLumps(file)) {
      if (lump.name !== "UMAPINFO") continue;
      const tokens = [...text.decode(lump.data).matchAll(umapinfoToken)]
        .map(([token]) => token)
        .filter((token) => !/^(\s|\/\/|\/\*)/.test(token));
      let at = 0;
      while (at < tokens.length) {
        const slot = tokens[at + 1]?.toUpperCase() ?? "";
        if (tokens[at].toLowerCase() !== "map" || tokens[at + 2] !== "{") {
          at += 1;
          continue;
        }
        at += 3;
        const fields: [string, string][] = [];
        while (at < tokens.length && tokens[at] !== "}") {
          const key = tokens[at];
          const values = [tokens[at + 2]];
          if (tokens[at + 1] !== "=" || values[0] === undefined) {
            at += 1;
            continue;
          }
          at += 3;
          while (tokens[at] === "," && tokens[at + 1] !== undefined) {
            values.push(tokens[at + 1]);
            at += 2;
          }
          if (fieldName.test(key)) {
            fields.push([key.toLowerCase(), values.join(", ")]);
          }
        }
        at += 1;
        if (levelSlot.test(slot)) entries.set(slot, fields);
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
  const hasSector = (index: number | null) =>
    index !== null &&
    (doom.sides[index]?.sector ?? Infinity) < doom.sectors.length;
  return {
    rooms: 0,
    splitSectors: 0,
    skippedSectors: 0,
    brokenRecords:
      doom.lines.filter(
        (line) => !hasSector(line.front) && !hasSector(line.back),
      ).length +
      doom.sides.filter((side) => side.sector >= doom.sectors.length).length,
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
