import type { StoredLump } from "@/lib/graph/types";
import type { CheckedIssue } from "@/lib/map/checks";
import type { Complevel, GameMap } from "@/lib/map/types";
import type { CheckContext } from "@/lib/map/validate";
import type { ImportedFrom, LossItem, LossRow } from "@/lib/wad/import-losses";

import { defined } from "@/lib/defined";
import {
  defaultGame,
  type GameInfo,
  slotCount as gameSlots,
} from "@/lib/engine/game";
import { checkMap } from "@/lib/map/checks";
import { addRoomOnSide, type RoomSide } from "@/lib/map/edit";
import { type FeaturedMap, featuredMaps } from "@/lib/map/featured";
import { firstLight } from "@/lib/map/featured/first-light";
import { formatLimitIssues } from "@/lib/map/format-limits";
import { blankMap, starterMap } from "@/lib/map/starter-map";
import {
  loadSavedMap,
  MapFileError,
  parseMap,
  storedMap,
} from "@/lib/map/storage";
import { compileLumps } from "@/lib/wad/compile";
import { getUsesCustomThings } from "@/lib/wad/custom-things";
import { importIssues, maxLossItems } from "@/lib/wad/import-losses";
import { vanillaWarnings } from "@/lib/wad/vanilla-check";

import { type CloudLink, parseCloudLink } from "./cloud";

export interface Episode {
  id: string;
  name: string;
  createdAt: number;
}

// Music, sky and intermission text are the game's own unless set; they travel
// in the episode's UMAPINFO lump.
export interface EpisodeMap {
  id: string;
  episodeId: string;
  slot: string;
  description: string;
  par: number | null;
  music?: string;
  sky?: string;
  intertext?: string;
  editedAt: number;
  mapRevision: number;
  // Set by an edit made in this browser, not by one from the live link.
  edited?: boolean;
  // The featured map this one began as.
  copyOf?: string;
  map: GameMap;
  broken?: boolean;
  cloud?: CloudLink;
  // What importing it from a WAD left out or changed, which a build can't
  // bring back.
  imported?: ImportedFrom;
}

export type LevelDetails = Partial<
  Pick<EpisodeMap, "description" | "par" | "music" | "sky" | "intertext">
>;

export type MapTemplate = "blank" | "room" | "hub" | "level";

export type EpisodeStart = "empty" | "one" | "featured" | "freedoom";

export interface SlotMove {
  id: string;
  slot: string;
}

export interface EpisodeStore {
  durable: boolean;
  listEpisodes(): Promise<Episode[]>;
  listMaps(episodeId: string): Promise<EpisodeMap[]>;
  getMap(id: string): Promise<EpisodeMap | null>;
  putEpisode(episode: Episode): Promise<void>;
  addEpisode(episode: Episode, maps: EpisodeMap[]): Promise<void>;
  putMap(entry: EpisodeMap): Promise<void>;
  countMaps(episodeId: string): Promise<number>;
  moveMaps(moves: SlotMove[]): Promise<void>;
  updateMap(
    id: string,
    change: (entry: EpisodeMap) => EpisodeMap,
  ): Promise<EpisodeMap | null>;
  deleteEpisode(id: string): Promise<void>;
  deleteMap(id: string): Promise<void>;
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string | null): Promise<void>;
}

const backupFormat = "wadsmith-project";
const backupVersion = 1;
// A backup with a map that keeps its linedefs and sectors is version 2, so
// older readers refuse it instead of keeping only its rooms.
const graphBackupVersion = 2;
// A backup whose maps share lump data is version 3, with the data once in
// its `lumps` list and each lump that holds it naming its place there.
const sharedBackupVersion = 3;
export const maxBackupBytes = 64 * 1024 * 1024;
export const maxNameLength = 80;
export const maxDescriptionLength = 160;
export const maxIntertextLength = 2000;
// Longer than any par the dialog accepts, and still a plain number in a lump.
const maxPar = 99_999;

// Doom II has 32 map slots; Ultimate Doom's four episodes hold 36.
const maxSlots = 36;
const firstEpisodeId = "first-project";
const firstMapId = "first-map";
export const lastMapKey = "lastMap";
export const lastEpisodeKey = "lastProject";
const firstEpisodeName = "Episode 1";
const oldFirstNames = new Set(["My project", "My episode"]);
const hubSides: RoomSide[] = ["north", "east", "south", "west"];

export const mapSlots = Array.from(
  { length: maxSlots },
  (_, index) => `MAP${String(index + 1).padStart(2, "0")}`,
);

export const templates: { value: MapTemplate; label: string; map: GameMap }[] =
  [
    {
      value: "blank",
      label: "Blank",
      map: { vertices: {}, sectors: [], things: [], switches: [] },
    },
    { value: "room", label: "One room", map: blankMap },
    { value: "hub", label: "Hub and spokes", map: hubMap() },
    { value: "level", label: "Starter level", map: starterMap },
  ];

// Each game has only as many slots as its maps or episodes hold.
export function freeSlots(
  maps: readonly Pick<EpisodeMap, "slot">[],
  keep?: string,
  game: GameInfo = defaultGame,
) {
  const used = new Set(maps.map((entry) => entry.slot));
  return mapSlots
    .slice(0, gameSlots(game))
    .filter((slot) => slot === keep || !used.has(slot));
}

export function bySlot(maps: EpisodeMap[]) {
  return maps.toSorted((a, b) => a.slot.localeCompare(b.slot));
}

export function mapName({ map }: EpisodeMap) {
  return map.name ?? "Untitled map";
}

export function buildMap(map: GameMap) {
  const [tooBig] = formatLimitIssues(map);
  if (tooBig) return { problem: tooBig.message, lumps: null };
  try {
    return { problem: null, lumps: compileLumps(map) };
  } catch (error) {
    return { problem: (error as Error).message, lumps: null };
  }
}

// A build with the warnings only vanilla Doom would show, which the episode's
// build workers check while they have the map built.
export function buildAndCheck(map: GameMap) {
  const build = buildMap(map);
  return {
    ...build,
    vanilla: build.lumps ? vanillaWarnings(map, build.lumps) : [],
  };
}

export function buildProblem(map: GameMap) {
  return buildMap(map).problem;
}

// A problem of undefined means the build hasn't been checked yet.
export function mapStatus(
  entry: EpisodeMap,
  problem?: string | null,
  context?: CheckContext,
  vanilla: CheckedIssue[] = [],
) {
  if (entry.broken) return { kind: "error" as const, label: "Can't open" };
  const checks = [
    ...checksOf(entry, context),
    ...vanilla,
    ...importIssues(entry.imported, entry, getUsesCustomThings([entry.map])),
  ];
  const errors = checks.filter((issue) => issue.severity === "error").length;
  const warnings = checks.length - errors;
  if (errors > 0) {
    return {
      kind: "error" as const,
      label: `${errors} ${errors === 1 ? "error" : "errors"}`,
    };
  }
  if (problem) {
    return { kind: "error" as const, label: "Won't build", detail: problem };
  }
  if (problem === undefined) {
    return { kind: "checking" as const, label: "Checking" };
  }
  if (warnings === 1 && checks[0].id === "no-exit") {
    return { kind: "warning" as const, label: "No exit yet" };
  }
  if (warnings > 0) {
    return {
      kind: "warning" as const,
      label: `${warnings} ${warnings === 1 ? "warning" : "warnings"}`,
    };
  }
  return { kind: "ready" as const, label: "Playable" };
}

export function createEpisode(name: string): Episode {
  return { id: newEpisodeId(), name, createdAt: Date.now() };
}

// Vanilla is the default, so a map set to it carries no level at all.
export function withComplevel(map: GameMap, complevel: Complevel): GameMap {
  const next: GameMap = { ...map, complevel };
  if (complevel === "vanilla") delete next.complevel;
  return next;
}

// Unset details stay off the entry, so a saved map carries only what it set.
export function levelDetails(details: LevelDetails) {
  return {
    description: details.description ?? "",
    par: details.par ?? null,
    ...(details.music ? { music: details.music } : {}),
    ...(details.sky ? { sky: details.sky } : {}),
    ...(details.intertext ? { intertext: details.intertext } : {}),
  };
}

export function createMapEntry(
  episodeId: string,
  slot: string,
  map: GameMap,
  details: LevelDetails = {},
): EpisodeMap {
  return {
    id: newId(),
    episodeId,
    slot,
    ...levelDetails(details),
    editedAt: Date.now(),
    mapRevision: 0,
    map,
  };
}

// The episode keeps the slots it uses, and the maps take them in the new order.
export function slotMoves(maps: EpisodeMap[], order: string[]): SlotMove[] {
  const slots = bySlot(maps).map((entry) => entry.slot);
  return order
    .map((id, index) => ({ id, slot: slots[index] }))
    .filter(
      ({ id, slot }) => maps.find((entry) => entry.id === id)?.slot !== slot,
    );
}

export function episodeMaps(
  episodeId: string,
  start: Exclude<EpisodeStart, "freedoom">,
) {
  if (start === "empty") return [];
  if (start === "one") {
    return [
      createMapEntry(episodeId, mapSlots[0], mapFromTemplate("room", "Map 1")),
    ];
  }
  return featuredMaps.map((featured, index) =>
    copyFeatured(featured, episodeId, mapSlots[index]),
  );
}

export function copyFeatured(
  featured: FeaturedMap,
  episodeId: string,
  slot: string,
): EpisodeMap {
  return {
    ...createMapEntry(episodeId, slot, structuredClone(featured.map), {
      description: featured.blurb,
      par: featured.par,
      sky: featured.sky,
    }),
    copyOf: featured.id,
  };
}

export function featuredSlot(
  featured: FeaturedMap,
  maps: readonly Pick<EpisodeMap, "slot">[],
  game?: GameInfo,
) {
  const slots = freeSlots(maps, undefined, game);
  return slots.includes(featured.slot) ? featured.slot : slots.at(0);
}

// The landing page's button can be pressed again and again, so it comes back
// to the copy it made before. A full episode gets a new one beside it.
export async function openFeaturedCopy(
  store: EpisodeStore,
  featured: FeaturedMap,
  episodeId: string,
  game?: GameInfo,
) {
  const episodes = await store.listEpisodes();
  const lists = await Promise.all(
    episodes.map((episode) => store.listMaps(episode.id)),
  );
  let entry = lists
    .flat()
    .filter((item) => item.copyOf === featured.id && !item.broken)
    .toSorted((a, b) => b.editedAt - a.editedAt)
    .at(0);
  if (!entry) {
    const slot = featuredSlot(featured, await store.listMaps(episodeId), game);
    if (slot) {
      entry = copyFeatured(featured, episodeId, slot);
      await store.putMap(entry);
    } else {
      const episode = createEpisode(featured.title);
      entry = copyFeatured(featured, episode.id, mapSlots[0]);
      await store.addEpisode(episode, [entry]);
    }
  }
  await store.setSetting(lastEpisodeKey, entry.episodeId);
  await store.setSetting(lastMapKey, entry.id);
  return entry;
}

export function getIsSlotConflict(error: unknown) {
  return (error as Error | null)?.name === "ConstraintError";
}

export function mapFromTemplate(template: MapTemplate, name: string): GameMap {
  const { map } = defined(templates.find((item) => item.value === template));
  return { ...structuredClone(map), name };
}

export function parseStoredMap(value: EpisodeMap): EpisodeMap {
  try {
    return {
      ...value,
      map: parseMap(value.map),
      broken: undefined,
      cloud: parseCloudLink(value.cloud),
    };
  } catch {
    return {
      ...value,
      broken: true,
      map: { vertices: {}, sectors: [], things: [], switches: [] },
    };
  }
}

// Fixed ids let tabs opened together create the same first episode. The old
// single-map save stays in place as a backup after it is copied.
export async function prepareEpisodes(store: EpisodeStore) {
  const listed = await store.listEpisodes();
  // Browsers from before the fixed id gave the first episode a random one.
  const episodes = await Promise.all(
    listed.map(async (episode, index) => {
      if (index > 0 || !oldFirstNames.has(episode.name)) return episode;
      const renamed = { ...episode, name: firstEpisodeName };
      await store.putEpisode(renamed);
      return renamed;
    }),
  );
  if (episodes.length === 0) {
    const saved = loadSavedMap();
    const episode = {
      ...createEpisode(firstEpisodeName),
      id: firstEpisodeId,
    };
    const entry = {
      ...createMapEntry(episode.id, mapSlots[0], saved ?? firstLight),
      id: firstMapId,
    };
    await store.addEpisode(episode, [entry]);
    await store.setSetting(lastEpisodeKey, episode.id);
    await store.setSetting(lastMapKey, entry.id);
    return { episodes: [episode], episodeId: episode.id, entry, created: true };
  }
  const lastEpisode = await store.getSetting(lastEpisodeKey);
  const lastMap = await store.getSetting(lastMapKey);
  const candidate = lastMap ? await store.getMap(lastMap) : null;
  const entry = candidate && !candidate.broken ? candidate : null;
  const episodeId =
    entry?.episodeId ??
    episodes.find((episode) => episode.id === lastEpisode)?.id ??
    episodes[0].id;
  return { episodes, episodeId, entry, created: false };
}

export function createMapSaver(
  store: EpisodeStore,
  initial: EpisodeMap,
  {
    onStatus,
    onSaved = () => {},
    onMissing = () => {},
    getSettled,
  }: {
    onStatus: (status: "saving" | "saved" | "failed") => void;
    onSaved?: (entry: EpisodeMap) => void;
    onMissing?: () => void;
    getSettled?: (map: GameMap, name: string | undefined) => number | undefined;
  },
) {
  let latest = initial.map;
  let revision = initial.mapRevision;
  let failed = false;
  let pending = 0;
  let queue: Promise<unknown> = Promise.resolve();
  let deferred: ReturnType<typeof setTimeout> | undefined;
  let deferredRevision: number | undefined;

  // Each local edit starts its transaction at once, so a closing tab still
  // commits it. Remote edits are already on the server, so their local copy
  // can wait a beat behind painting.
  const write = (map: GameMap, settledRevision?: number, isRemote = false) => {
    pending += 1;
    onStatus("saving");
    const saving = store
      .updateMap(initial.id, (entry) => {
        const cloudRevision =
          settledRevision ?? getSettled?.(map, entry.map.name);
        return {
          ...entry,
          map: { ...map, name: entry.map.name },
          mapRevision: entry.mapRevision + 1,
          editedAt: Date.now(),
          ...(!isRemote && { edited: true }),
          ...(entry.cloud && {
            cloud:
              cloudRevision !== undefined
                ? {
                    ...entry.cloud,
                    revision: cloudRevision,
                    pending: undefined,
                  }
                : { ...entry.cloud, pending: true },
          }),
        };
      })
      .then((saved) => {
        if (!saved) {
          onMissing();
          return;
        }
        revision = Math.max(revision, saved.mapRevision);
        if (map === latest) failed = false;
        onSaved(saved);
      })
      .catch(() => {
        failed = true;
      })
      .finally(() => {
        pending -= 1;
        if (pending === 0) onStatus(failed ? "failed" : "saved");
      });
    queue = Promise.all([queue, saving]);
  };

  const runDeferred = () => {
    if (deferred === undefined) return;
    clearTimeout(deferred);
    deferred = undefined;
    const settledRevision = deferredRevision;
    deferredRevision = undefined;
    write(latest, settledRevision, true);
  };

  return {
    get id() {
      return initial.id;
    },
    get map() {
      return latest;
    },
    get busy() {
      return pending > 0 || deferred !== undefined;
    },
    get failed() {
      return failed;
    },
    get revision() {
      return revision;
    },
    saveMap(
      map: GameMap,
      options?: { settledRevision?: number; defer?: boolean },
    ) {
      latest = map;
      if (options?.defer) {
        deferredRevision = options.settledRevision;
        if (deferred === undefined) {
          deferred = setTimeout(runDeferred, 50);
        }
        return;
      }
      if (deferred !== undefined) {
        clearTimeout(deferred);
        deferred = undefined;
        deferredRevision = undefined;
      }
      write(map, options?.settledRevision);
    },
    adopt(entry: EpisodeMap) {
      if (deferred !== undefined) {
        clearTimeout(deferred);
        deferred = undefined;
        deferredRevision = undefined;
      }
      latest = entry.map;
      revision = entry.mapRevision;
      failed = false;
    },
    flush: async () => {
      runDeferred();
      await queue;
      if (failed) {
        write(latest);
        await queue;
      }
      return !failed;
    },
  };
}

export function serializeEpisode(episode: Episode, maps: EpisodeMap[]) {
  const kept = bySlot(maps).filter((entry) => !entry.broken);
  const lumps = repeatedLumps(kept);
  const places = new Map(lumps.map((data, index) => [data, index]));
  const share = (list: StoredLump[]) =>
    list.map((lump) => {
      const ref = places.get(lump.data);
      return ref === undefined ? lump : { name: lump.name, ref };
    });
  return JSON.stringify({
    format: backupFormat,
    version:
      lumps.length > 0
        ? sharedBackupVersion
        : kept.some((entry) => entry.map.graph)
          ? graphBackupVersion
          : backupVersion,
    project: { name: episode.name },
    ...(lumps.length > 0 ? { lumps } : {}),
    maps: kept.map(
      ({ slot, description, par, music, sky, intertext, map, imported }) => {
        const stored = storedMap(map);
        const { graph } = stored;
        return {
          slot,
          description,
          par,
          ...(music ? { music } : {}),
          ...(sky ? { sky } : {}),
          ...(intertext ? { intertext } : {}),
          ...(imported ? { imported } : {}),
          map:
            graph && lumps.length > 0
              ? {
                  ...stored,
                  graph: {
                    ...graph,
                    ...(graph.source ? { source: share(graph.source) } : {}),
                    ...(graph.kept ? { kept: share(graph.kept) } : {}),
                  },
                }
              : stored,
        };
      },
    ),
  });
}

export type EpisodeBackup = { text: string } | { problem: string };

// A backup is handed out only once it has been read back, so one that
// downloads can be restored.
export function backUpEpisode(
  episode: Episode,
  maps: EpisodeMap[],
): EpisodeBackup {
  const limit = Math.floor(maxBackupBytes / 1024 / 1024);
  const tooBig = (size: string) => ({
    problem: `This episode is too big for one backup, so nothing was downloaded. It comes to ${size}, and a backup holds ${limit} MB. Open its largest maps and save each as a map file instead.`,
  });
  let text: string;
  try {
    text = serializeEpisode(episode, maps);
  } catch {
    return tooBig("more than a browser can write");
  }
  const bytes = new Blob([text]).size;
  if (bytes > maxBackupBytes) {
    return tooBig(`${Math.ceil(bytes / 1024 / 1024)} MB`);
  }
  try {
    parseEpisodeBackup(text);
  } catch (error) {
    return {
      problem:
        `The backup couldn't be read back, so nothing was downloaded. ${error instanceof MapFileError ? error.message : ""}`.trim(),
    };
  }
  return { text };
}

export function parseEpisodeBackup(text: string) {
  if (text.length > maxBackupBytes) {
    throw new MapFileError("The file is too large.");
  }
  let data: {
    format?: unknown;
    version?: unknown;
    project?: { name?: unknown };
    lumps?: unknown;
    maps?: unknown;
  };
  try {
    data = JSON.parse(text);
  } catch {
    throw new MapFileError("The file isn't valid JSON.");
  }
  if (data?.format !== backupFormat) {
    throw new MapFileError("This isn't a Wadsmith episode backup.");
  }
  if (
    (data.version !== backupVersion &&
      data.version !== graphBackupVersion &&
      data.version !== sharedBackupVersion) ||
    !Array.isArray(data.maps)
  ) {
    throw new MapFileError("This episode was saved by a different version.");
  }
  const shared =
    data.version === sharedBackupVersion ? sharedLumps(data.lumps) : null;
  const episode = createEpisode(
    typeof data.project?.name === "string" && data.project.name.trim()
      ? data.project.name.trim().slice(0, maxNameLength)
      : "Imported episode",
  );
  const used = new Set<string>();
  const restored = { size: 0 };
  const maps = data.maps.map((value: Record<string, unknown>) => {
    const slot = String(value?.slot);
    if (!mapSlots.includes(slot) || used.has(slot)) {
      throw new MapFileError("The episode has an invalid map slot.");
    }
    used.add(slot);
    const par =
      Number.isInteger(value.par) &&
      (value.par as number) > 0 &&
      (value.par as number) <= maxPar
        ? (value.par as number)
        : null;
    const imported = importedField(value.imported);
    let map: GameMap;
    try {
      map = parseMap(
        shared ? withSharedLumps(value.map, shared, restored) : value.map,
      );
    } catch (error) {
      throw error instanceof MapFileError
        ? new MapFileError(`${slot} can't be read. ${error.message}`)
        : error;
    }
    const entry = createMapEntry(episode.id, slot, map, {
      par,
      description:
        typeof value.description === "string"
          ? value.description.slice(0, maxDescriptionLength)
          : "",
      music: lumpField(value.music),
      sky: lumpField(value.sky),
      intertext:
        typeof value.intertext === "string"
          ? value.intertext.trim().slice(0, maxIntertextLength) || undefined
          : undefined,
    });
    return imported ? { ...entry, imported } : entry;
  });
  return { episode, maps };
}

export function formatPar(par: number | null) {
  if (par === null) return "";
  return `${Math.floor(par / 60)}:${String(par % 60).padStart(2, "0")}`;
}

export function parsePar(text: string) {
  const value = text.trim();
  if (!value) return null;
  const match = /^(?:(\d{1,3}):)?(\d{1,4})$/.exec(value);
  if (!match) return undefined;
  const seconds = Number(match[2]);
  if (match[1] && seconds > 59) return undefined;
  const total = Number(match[1] ?? 0) * 60 + seconds;
  return total > 0 ? total : undefined;
}

function hubMap() {
  return hubSides.reduce((map, side) => {
    const center = map.sectors[0];
    return (
      addRoomOnSide(map, center.id, side, 192, {
        floor: center.floor,
        ceiling: center.ceiling,
        light: center.light,
      })?.map ?? map
    );
  }, blankMap);
}

interface CheckedMap {
  revision: number;
  game: string;
  names: CheckContext["names"];
  checks: ReturnType<typeof checkMap>;
}

const checked = new Map<string, CheckedMap>();

// Every edit to a saved map bumps its revision, and new maps get new ids. A
// change of game or of its textures checks every map again.
function checksOf(entry: EpisodeMap, context?: CheckContext) {
  const game = context?.game?.id ?? "";
  const names = context?.names;
  const known = checked.get(entry.id);
  if (
    known?.revision === entry.mapRevision &&
    known.game === game &&
    known.names === names
  ) {
    return known.checks;
  }
  const checks = checkMap(entry.map, context);
  checked.set(entry.id, { revision: entry.mapRevision, game, names, checks });
  return checks;
}

function newEpisodeId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => (byte % 36).toString(36)).join("");
}

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

const lumpName = /^[A-Z0-9_\-\\[\]]{1,8}$/;

function lumpField(field: unknown) {
  if (field === undefined) return undefined;
  if (typeof field !== "string" || !lumpName.test(field)) {
    throw new MapFileError("The episode names a lump that can't exist.");
  }
  return field;
}

const minSharedLength = 1024;

// The lump data more than one of the maps' lumps hold, which a backup
// writes once. Short data stays with its lump.
function repeatedLumps(maps: EpisodeMap[]) {
  const counts = new Map<string, number>();
  for (const { map } of maps) {
    for (const { data } of [
      ...(map.graph?.source ?? []),
      ...(map.graph?.kept ?? []),
    ]) {
      if (data.length < minSharedLength) continue;
      counts.set(data, (counts.get(data) ?? 0) + 1);
    }
  }
  return [...counts].filter(([, count]) => count > 1).map(([data]) => data);
}

function sharedLumps(value: unknown) {
  if (!Array.isArray(value) || !value.every(isText)) {
    throw new MapFileError("The episode's shared lumps are not valid.");
  }
  return value;
}

// Shared data is copied into every lump that names it, so a restored episode
// can outgrow its backup. This is past any episode the importer makes: 36
// maps that each keep its 4 MB of lumps come to about 200 MB.
const maxRestoredLumpBytes = 4 * maxBackupBytes;

// Gives each lump that names shared data its own copy of it again, and adds
// the map's lump data to the episode's total.
function withSharedLumps(
  map: unknown,
  shared: string[],
  total: { size: number },
) {
  const graph = (map as { graph?: unknown } | null)?.graph as
    | Record<string, unknown>
    | null
    | undefined;
  if (typeof graph !== "object" || graph === null) return map;
  const fill = (list: unknown) => {
    if (!Array.isArray(list)) return list;
    return list.map(
      (lump: { name?: unknown; ref?: unknown; data?: unknown } | null) => {
        const ref = lump?.ref;
        const data =
          ref === undefined
            ? lump?.data
            : Number.isInteger(ref) && !Object.hasOwn(lump as object, "data")
              ? shared[ref as number]
              : undefined;
        if (ref !== undefined && data === undefined) {
          throw new MapFileError("A lump the episode's maps share is missing.");
        }
        total.size += typeof data === "string" ? data.length : 0;
        if (total.size > maxRestoredLumpBytes) {
          throw new MapFileError(
            "The episode's maps keep more lump data than a backup can restore.",
          );
        }
        return ref === undefined ? lump : { name: lump?.name, data };
      },
    );
  };
  return {
    ...(map as object),
    graph: {
      ...graph,
      ...(graph.source !== undefined ? { source: fill(graph.source) } : {}),
      ...(graph.kept !== undefined ? { kept: fill(graph.kept) } : {}),
    },
  };
}

function importedField(value: unknown): ImportedFrom | undefined {
  const { file, slot, settings, losses, mod } = (value ??
    {}) as Partial<ImportedFrom>;
  if (
    typeof file !== "string" ||
    typeof slot !== "string" ||
    !Array.isArray(settings) ||
    !Array.isArray(losses)
  ) {
    return undefined;
  }
  const fields = settings.filter(
    (field): field is [string, string] =>
      Array.isArray(field) && field.length === 2 && field.every(isText),
  );
  const rows = losses.filter(
    (row): row is LossRow => isText(row?.label) && isText(row?.detail),
  );
  const patches = Array.isArray(mod) ? mod.filter(isText) : [];
  return fields.length > 0 || rows.length > 0 || patches.length > 0
    ? {
        file: file.slice(0, maxNameLength),
        slot: slot.slice(0, 8),
        settings: fields.map(([key, text]) => [key, text]),
        losses: rows.map(({ label, detail, items }) => {
          const kept = Array.isArray(items) ? lossItems(items) : [];
          return { label, detail, ...(kept.length > 0 ? { items: kept } : {}) };
        }),
        mod: patches,
      }
    : undefined;
}

function lossItems(items: unknown[]): LossItem[] {
  return items.slice(0, maxLossItems).flatMap((item) => {
    const { label, target } = (item ?? {}) as Partial<LossItem>;
    if (!isText(label)) return [];
    return [{ label, ...(isText(target) ? { target } : {}) }];
  });
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}
