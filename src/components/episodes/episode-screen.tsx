"use client";

import type { MapPatch } from "@rooms/map-patch";

import * as React from "react";

import type { SaveOptions } from "@/components/editor/editor-screen";
import type { MapSettings } from "@/components/editor/map-home";
import type { Level } from "@/components/play/play-panel";
import type { HostedGame } from "@/components/play/play-together";
import type { GameFiles, Skill } from "@/lib/engine/runtime";
import type { GameMap } from "@/lib/map/types";
import type { ImportedFrom } from "@/lib/wad/import-losses";

import { SidebarDrawer, type SidebarProps } from "@/components/app-sidebar";
import { mapFileName, wadFileName } from "@/components/editor/build-dialog";
import { lazyPart, PartUnavailable } from "@/components/lazy-part";
import { Alert } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useBuildChecks } from "@/hooks/use-build-checks";
import { useGameFiles } from "@/hooks/use-iwad";
import { clearPlaytest } from "@/lib/editor/playtests";
import { loadName, saveName } from "@/lib/engine/coop";
import {
  defaultGame,
  engineSlot,
  type GameInfo,
  getIsMapLump,
  indexSlot,
  lumpSlotIndex,
  slotCount,
  slotIndex,
  slotName,
} from "@/lib/engine/game";
import {
  addResource,
  adoptOwnIwad,
  identifyIwad,
  type Iwad,
  loadIwad,
  removeResource,
  restoreBundledIwad,
  texturesOf,
} from "@/lib/engine/iwad";
import {
  type AddedTextures,
  addTextureFiles,
} from "@/lib/engine/texture-files";
import {
  checkBuild,
  knownBuildProblem,
  knownLumps,
} from "@/lib/episodes/build-checks";
import {
  cloudBase,
  createCloudApi,
  sharedTarget,
  syncMap,
} from "@/lib/episodes/cloud";
import {
  dependenciesOf,
  missingDependencies,
  type MissingDependencies,
} from "@/lib/episodes/dependencies";
import {
  backUpEpisode,
  bySlot,
  copyFeatured,
  createEpisode,
  createMapEntry,
  createMapSaver,
  type Episode,
  type EpisodeMap,
  episodeMaps,
  type EpisodeStore,
  featuredSlot,
  freeSlots,
  getIsSlotConflict,
  lastEpisodeKey,
  lastMapKey,
  type LevelDetails,
  levelDetails,
  mapFromTemplate,
  mapName,
  mapSlots,
  mapStatus,
  maxBackupBytes,
  openFeaturedCopy,
  parseEpisodeBackup,
  prepareEpisodes,
  serializeEpisode,
  slotMoves,
  withComplevel,
} from "@/lib/episodes/episode-data";
import {
  createMemoryStore,
  openEpisodeStore,
} from "@/lib/episodes/episode-store";
import {
  getIsSameLiveMap,
  type LiveMap,
  type LivePatch,
  type LivePeer,
  liveUrl,
  openLiveMap,
  setOnlineIds,
} from "@/lib/episodes/live";
import { publish, publishBase } from "@/lib/episodes/published";
import {
  findEpisode,
  parseRoute,
  pathOf,
  type Route,
} from "@/lib/episodes/routes";
import { describeGraphKeys } from "@/lib/graph/graph-sync";
import { savableGraphImport } from "@/lib/graph/import";
import { type FeaturedMap, featuredMaps } from "@/lib/map/featured";
import {
  MapFileError,
  maxFileBytes,
  parseMapFile,
  serializeMap,
  storageProblem,
} from "@/lib/map/storage";
import { type CheckContext, validateMap } from "@/lib/map/validate";
import { readWadAssets } from "@/lib/wad/assets";
import { compileEpisode, compileMap } from "@/lib/wad/compile";
import {
  convertMap,
  type LeftOutFile,
  leftOutLumps,
} from "@/lib/wad/conversion";
import { customThingsOf } from "@/lib/wad/custom-things";
import { decompileMap } from "@/lib/wad/decompile";
import {
  type GameFile,
  getIsWad,
  inspectWads,
  readLumps,
  WadFileError,
  type WadSummary,
} from "@/lib/wad/inspect";
import { readMaps } from "@/lib/wad/read-map";
import { getHasTextures } from "@/lib/wad/resources";
import { getIsZip, unzip } from "@/lib/wad/zip";

import type { MapDetails } from "./map-dialog";
import type { ImportedMap } from "./wad-import-dialog";

import { EpisodeHome } from "./episode-home";
import { FeaturedMaps } from "./featured-maps";

const EditorScreen = lazyPart(
  () => import("@/components/editor/editor-screen").then((m) => m.EditorScreen),
  (props) => <PartUnavailable onClose={props.onOpenEpisodes} />,
);
const GameView = lazyPart(
  () => import("@/components/play/play-panel").then((m) => m.GameView),
  (props) => <PartUnavailable onClose={props.onExit} />,
);
const PlayTogether = lazyPart(
  () => import("@/components/play/play-together").then((m) => m.PlayTogether),
  (props) => <PartUnavailable onClose={props.onClose} />,
);
const EpisodeBuildDialog = lazyPart(
  () => import("./episode-build-dialog").then((m) => m.EpisodeBuildDialog),
  (props) => <PartUnavailable onClose={props.onClose} />,
);
const MapDialog = lazyPart(
  () => import("./map-dialog").then((m) => m.MapDialog),
  (props) => <PartUnavailable onClose={props.onClose} />,
);
const BackupDialog = lazyPart(
  () => import("./backup-dialog").then((m) => m.BackupDialog),
  (props) => <PartUnavailable onClose={props.onClose} />,
);
const PublishDialog = lazyPart(
  () => import("./publish-dialog").then((m) => m.PublishDialog),
  (props) => <PartUnavailable onClose={props.onClose} />,
);
const ResourcesDialog = lazyPart(
  () => import("./resources-dialog").then((m) => m.ResourcesDialog),
  (props) => <PartUnavailable onClose={props.onClose} />,
);
const ShareDialog = lazyPart(
  () => import("./share-dialog").then((m) => m.ShareDialog),
  (props) => <PartUnavailable onClose={props.onClose} />,
);
const LiveNameDialog = lazyPart(
  () => import("./live-name-dialog").then((m) => m.LiveNameDialog),
  (props) => <PartUnavailable onClose={props.onClose} />,
);
const WadImportDialog = lazyPart(
  () => import("./wad-import-dialog").then((m) => m.WadImportDialog),
  (props) => <PartUnavailable onClose={props.onClose} />,
);
const WadPlayDialog = lazyPart(
  () => import("./wad-play-dialog").then((m) => m.WadPlayDialog),
  (props) => <PartUnavailable onClose={props.onClose} />,
);

interface Session {
  id: string;
  episodeId: string;
  initialMap: GameMap;
  isHomeEntry: boolean;
  saver: ReturnType<typeof createMapSaver>;
}

interface SessionDetails {
  name: string;
  slot: string;
  par: number | null;
  music?: string;
  sky?: string;
  intertext?: string;
  description: string;
}
type SaveStatus = "saving" | "saved" | "failed";
type HomeView = "episodes" | "featured";

const channelName = "wadsmith";
const cloudDelayMs = 1500;
const cloudUrl = cloudBase();
const cloudApi = cloudUrl ? createCloudApi(cloudUrl) : null;
const saveFailure = "Your browser couldn't save that change.";
// Sharing maps that keep their linedefs and sectors stays off until it has
// been tried with two browsers. NEXT_PUBLIC_GRAPH_SHARING=1 turns it on for a
// local build.
const isGraphSharing = process.env.NEXT_PUBLIC_GRAPH_SHARING === "1";
const graphShareNotice =
  "Maps that keep their linedefs and sectors can't be shared for editing together yet. Publish it to give someone a link to play.";
const sharedModelNotice =
  "This map is shared for editing together, which maps that keep their linedefs and sectors can't do yet, so it stays as rooms.";

const reconnectingNotice =
  "Reconnecting to the online copy. Edits wait here until then.";

export function EpisodeScreen() {
  const [store, setStore] = React.useState<EpisodeStore | null>(null);
  const [episodes, setEpisodes] = React.useState<Episode[]>([]);
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [episodeId, setEpisodeId] = React.useState("");
  const [maps, setMaps] = React.useState<EpisodeMap[]>([]);
  const [session, setSession] = React.useState<Session | null>(null);
  // Only the editor's map switcher shows them; the home page's rows check their own.
  const checks = useBuildChecks(session ? maps : []);
  const [details, setDetails] = React.useState<SessionDetails | null>(null);
  const [saveStatus, setSaveStatus] = React.useState<SaveStatus>("saved");
  const [message, setMessage] = React.useState<string | null>(null);
  const { iwad, bundledNames } = useGameFiles();
  const game = iwad?.game ?? defaultGame;
  // The game's own texture names, so the checks and the importer know what
  // it has.
  const names = React.useMemo(
    () =>
      iwad
        ? readWadAssets(iwad.data, texturesOf(iwad).resources).names
        : (bundledNames ?? undefined),
    [iwad, bundledNames],
  );
  const context = React.useMemo<CheckContext>(
    () => ({
      game: iwad?.game ?? (bundledNames ? defaultGame : undefined),
      names,
      custom: customThingsOf(iwad ? texturesOf(iwad).resources : []),
    }),
    [iwad, bundledNames, names],
  );
  const currentContext = React.useEffectEvent(() => context);
  const [mapDialog, setMapDialog] = React.useState<"new" | "settings" | null>(
    null,
  );
  const [buildingEpisode, setBuildingEpisode] = React.useState<string | null>(
    null,
  );
  const [backingUp, setBackingUp] = React.useState<string | null>(null);
  const [blockedLeave, setBlockedLeave] = React.useState<(() => void) | null>(
    null,
  );
  const [view, setView] = React.useState(viewOfPath);
  const [homeId, setHomeId] = React.useState<string | null>(null);
  const [featuredId, setFeaturedId] = React.useState(() => {
    const route = parseRoute(location.pathname);
    return route.kind === "featured" ? knownFeatured(route.map) : null;
  });
  const [mapPlaying, setMapPlaying] = React.useState(false);
  const [coopPlaying, setCoopPlaying] = React.useState(false);
  const [lobby, setLobby] = React.useState<FeaturedMap | null>(null);
  const [episodePlay, setEpisodePlay] = React.useState<Level[] | null>(null);
  const [playing, setPlaying] = React.useState<{
    entry: FeaturedMap;
    hosted: HostedGame | null;
  } | null>(null);
  const [wadImport, setWadImport] = React.useState<{
    episodeId: string;
    fileName: string;
    maps: ImportedMap[];
    leftOut: LeftOutFile[];
    slots: string[];
    // The imported WADs that carry textures of their own.
    textures: GameFile[];
  } | null>(null);
  const [texturesOpen, setTexturesOpen] = React.useState(false);
  const [sharing, setSharing] = React.useState(false);
  const [askingLiveName, setAskingLiveName] = React.useState(false);
  // What the publish dialog is for: the open map, or an episode by its id.
  const [publishing, setPublishing] = React.useState<
    { kind: "map" } | { kind: "episode"; id: string } | null
  >(null);
  const [cloudProblem, setCloudProblem] = React.useState<string | null>(null);
  const [cloudNote, setCloudNote] = React.useState<string | null>(null);
  const [clash, setClash] = React.useState<{
    revision: number;
    map: GameMap;
  } | null>(null);
  // A wait before each map's next sync, so a burst of edits goes as one.
  const live = React.useRef<{ mapId: string; link: LiveMap } | null>(null);
  // A notice naming the linedefs or sectors an edit clashed with stays up
  // until the next edit made here, past the link going quiet again.
  const isDropKept = React.useRef(false);
  const remoteListeners = React.useRef(new Set<(patch: LivePatch) => void>());
  const [peers, setPeers] = React.useState<LivePeer[]>([]);
  const cloudTimers = React.useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );
  const [wadPick, setWadPick] = React.useState<{
    title: string;
    summary: WadSummary;
  } | null>(null);
  const [wadPlay, setWadPlay] = React.useState<{
    title: string;
    files: GameFiles;
    skill: Skill;
  } | null>(null);
  const synced = React.useRef<{ key: string; play: boolean } | null>(null);
  const playPushed = React.useRef(false);
  const routeRun = React.useRef(0);
  const wadRun = React.useRef(0);
  const importRun = React.useRef(0);
  const settling = React.useRef(true);
  const settleCount = React.useRef(0);
  const historySettle = React.useRef(0);
  const [settles, setSettles] = React.useState(0);
  const channel = React.useRef<BroadcastChannel | null>(null);
  const sessionRef = React.useRef<Session | null>(null);
  const episodeIdRef = React.useRef("");
  const refreshRun = React.useRef(0);
  const externalListeners = React.useRef(new Set<(map: GameMap) => void>());

  const announce = React.useCallback((mapId?: string) => {
    channel.current?.postMessage({ mapId });
  }, []);

  const selectEpisode = React.useCallback((id: string) => {
    episodeIdRef.current = id;
    setEpisodeId(id);
  }, []);

  const refresh = React.useCallback(
    async (active: EpisodeStore, id: string) => {
      refreshRun.current += 1;
      const run = refreshRun.current;
      const nextEpisodes = await active.listEpisodes();
      const shown = nextEpisodes.some((item) => item.id === id)
        ? id
        : nextEpisodes[0]?.id;
      const nextMaps = shown ? await active.listMaps(shown) : [];
      const nextCounts = Object.fromEntries(
        await Promise.all(
          nextEpisodes.map(
            async (item) => [item.id, await active.countMaps(item.id)] as const,
          ),
        ),
      );
      if (run !== refreshRun.current) return;
      setEpisodes(nextEpisodes);
      setCounts(nextCounts);
      setMaps(nextMaps);
      if (shown) selectEpisode(shown);
    },
    [selectEpisode],
  );

  const closeSession = React.useCallback(
    async (active: EpisodeStore, note: string | null = null) => {
      const id = sessionRef.current?.episodeId ?? episodeIdRef.current;
      sessionRef.current = null;
      live.current?.link.close();
      live.current = null;
      setPeers([]);
      setMapDialog(null);
      setBlockedLeave(null);
      setMessage(note);
      await active.setSetting(lastMapKey, null).catch(() => {});
      await refresh(active, id).catch(() => setMessage(saveFailure));
      setSession(null);
      setDetails(null);
      setMapPlaying(false);
    },
    [refresh],
  );

  const stopLive = React.useCallback(() => {
    live.current?.link.close();
    live.current = null;
    setPeers([]);
    setAskingLiveName(false);
  }, []);
  React.useEffect(
    () => () => {
      sessionRef.current = null;
      live.current?.link.close();
      live.current = null;
    },
    [],
  );

  // The live link's steps, which need the sync loop declared after them.
  const cloudSteps = React.useRef({
    goLive: (
      _active: EpisodeStore,
      _entry: EpisodeMap,
      _heard?: number,
    ): boolean => false,
    settle: (_active: EpisodeStore, _mapId: string) => {},
  });

  // Brings a map and its online copy together: sends edits made here, takes a
  // newer copy when nothing here clashes with it, and otherwise asks. It runs
  // for the map it was asked about even once another map is open, so a push
  // that lands after leaving still records its revision.
  const runCloudSync = React.useCallback(
    async (active: EpisodeStore, mapId: string) => {
      // The live link keeps an open map in step by itself.
      if (!cloudApi || live.current?.mapId === mapId) return;
      const opened = () =>
        sessionRef.current?.id === mapId ? sessionRef.current : null;
      await opened()?.saver.flush();
      const entry = await active.getMap(mapId);
      if (
        !entry?.cloud ||
        entry.broken ||
        (entry.map.graph && !isGraphSharing)
      ) {
        return;
      }
      let outcome: Awaited<ReturnType<typeof syncMap>>;
      try {
        outcome = await syncMap(cloudApi, entry.cloud, entry.map);
      } catch (error) {
        if (opened()) setCloudProblem((error as Error).message);
        return;
      }
      if (opened()) setCloudProblem(null);
      if (outcome.kind === "same") {
        // Sharing may have stopped while the copy was read.
        const latest = await active.getMap(mapId);
        if (latest?.cloud?.id === entry.cloud.id) {
          cloudSteps.current.goLive(active, entry);
        }
        return;
      }
      if (outcome.kind === "conflict") {
        // A map that isn't open asks when it next opens.
        if (opened())
          setClash({ revision: outcome.revision, map: outcome.map });
        return;
      }
      if (outcome.kind === "pushed") {
        // Edits made while the copy was on its way scheduled a sync of their
        // own, which runs next and sends them.
        const settled = await active.updateMap(mapId, (latest) =>
          // A map no longer kept online stays that way.
          latest.cloud?.id === entry.cloud?.id
            ? {
                ...latest,
                cloud:
                  latest.mapRevision === entry.mapRevision
                    ? outcome.link
                    : { ...outcome.link, pending: true },
              }
            : latest,
        );
        if (settled?.cloud?.id === outcome.link.id) {
          cloudSteps.current.goLive(
            active,
            { ...entry, cloud: outcome.link },
            outcome.heard,
          );
        }
        return;
      }
      const pulled = await active.updateMap(mapId, (latest) =>
        latest.cloud?.pending || latest.cloud?.id !== entry.cloud?.id
          ? latest
          : {
              ...latest,
              map: outcome.map,
              mapRevision: latest.mapRevision + 1,
              editedAt: Date.now(),
              cloud: outcome.link,
            },
      );
      if (!pulled) return;
      const current = opened();
      if (pulled.cloud?.pending) {
        if (current) {
          setClash({ revision: outcome.link.revision, map: outcome.map });
        }
        return;
      }
      announce(mapId);
      if (!current) return;
      current.saver.adopt(pulled);
      setDetails(detailsOf(pulled));
      for (const listener of externalListeners.current) listener(pulled.map);
      cloudSteps.current.goLive(active, pulled);
    },
    [announce],
  );
  const cloudQueue = React.useRef<Promise<void>>(Promise.resolve());
  const syncCloud = React.useCallback(
    (active: EpisodeStore, mapId: string) => {
      cloudQueue.current = cloudQueue.current
        .then(() => runCloudSync(active, mapId))
        .catch(() => {});
      return cloudQueue.current;
    },
    [runCloudSync],
  );

  React.useEffect(() => {
    // Records that the online copy holds everything this browser has, once
    // the live link has nothing on its way.
    const settle = (active: EpisodeStore, mapId: string) => {
      const link = live.current?.mapId === mapId ? live.current.link : null;
      const confirmed = link?.idle ? link.confirmed : null;
      if (!link || !confirmed) return;
      const { revision } = link;
      const saver =
        sessionRef.current?.id === mapId ? sessionRef.current.saver : null;
      const memoryMatches =
        saver !== null && !saver.busy && getIsSameLiveMap(confirmed, saver.map);
      void active
        .updateMap(mapId, (latest) =>
          latest.cloud &&
          (latest.cloud.pending || latest.cloud.revision !== revision) &&
          latest.map.name === confirmed.name &&
          ((saver !== null &&
            latest.mapRevision === saver.revision &&
            memoryMatches) ||
            getIsSameLiveMap(confirmed, latest.map))
            ? {
                ...latest,
                cloud: { ...latest.cloud, revision, pending: undefined },
              }
            : latest,
        )
        .catch(() => {});
    };
    // Someone else's edits reach the editor, and a new name the map's entry.
    const takeRemote = (
      active: EpisodeStore,
      mapId: string,
      patch: LivePatch,
    ) => {
      const name = patch.fields?.name;
      if (typeof name === "string") {
        void active
          .updateMap(mapId, (entry) => ({
            ...entry,
            map: { ...entry.map, name },
          }))
          .then((saved) => {
            if (saved && sessionRef.current?.id === mapId) {
              setDetails(detailsOf(saved));
              announce(mapId);
            }
          })
          .catch(() => {});
      }
      for (const listener of remoteListeners.current) listener(patch);
    };
    // Opens the live link for the open map from an entry whose map matches
    // its online copy at the entry's revision. Edits made since go out on the
    // link as patches, so they never race a whole-map write.
    const goLive = (
      active: EpisodeStore,
      entry: EpisodeMap,
      heard?: number,
    ) => {
      const current = sessionRef.current;
      const secret = entry.cloud?.secret;
      if (
        !cloudUrl ||
        !entry.cloud ||
        !secret ||
        (entry.map.graph && !isGraphSharing) ||
        current?.id !== entry.id ||
        live.current?.mapId === entry.id
      ) {
        return live.current?.mapId === entry.id;
      }
      const mapId = entry.id;
      stopLive();
      const link = openLiveMap({
        url: liveUrl(cloudUrl, entry.cloud.id),
        secret,
        name: loadName(),
        map: entry.map,
        revision: heard ?? entry.cloud.revision,
        onChange: (patch) => takeRemote(active, mapId, patch),
        onDropped: (reason, keys) => {
          isDropKept.current = keys !== undefined;
          setCloudProblem(
            keys
              ? graphDropNotice(reason, keys)
              : reason === "too-big"
                ? "That edit would make the map too big to keep online, so it was taken back."
                : reason === "missing-corners"
                  ? "That edit was taken back: someone removed corners it uses at the same moment."
                  : reason === "taken"
                    ? "That edit was taken back: someone added something with the same id at the same moment."
                    : reason === "reshaped"
                      ? "That edit was taken back: someone changed the same wall at the same moment."
                      : reason === "changed"
                        ? "Someone else changed the same thing before your edit reached the online copy, so their edit was kept."
                        : "The online copy turned an edit away, so it was taken back.",
          );
        },
        onPeers: setPeers,
        onIdle: () => {
          if (!isDropKept.current) setCloudProblem(null);
          if (
            sessionRef.current?.id === mapId &&
            sessionRef.current.saver.busy
          ) {
            return;
          }
          settle(active, mapId);
        },
        onConnected: (connected) => {
          if (!connected) isDropKept.current = false;
          if (!isDropKept.current) {
            setCloudProblem(connected ? null : reconnectingNotice);
          }
        },
        onRefused: () => {
          if (live.current?.link !== link) return;
          live.current = null;
          setPeers([]);
          setCloudProblem("This link can no longer edit the map.");
        },
      });
      live.current = { mapId, link };
      link.send(current.saver.map);
      if (!loadName() && !getWasLiveNameAsked()) setAskingLiveName(true);
      return true;
    };
    cloudSteps.current = { goLive, settle };
  });

  const startSession = React.useCallback(
    (active: EpisodeStore, entry: EpisodeMap, isHomeEntry = false) => {
      const saver = createMapSaver(active, entry, {
        onStatus: setSaveStatus,
        getSettled: (map, name) => {
          const link =
            live.current?.mapId === entry.id ? live.current.link : null;
          const confirmed = link?.idle ? link.confirmed : null;
          if (!link || !confirmed || name !== confirmed.name) return undefined;
          return getIsSameLiveMap(confirmed, map) ? link.revision : undefined;
        },
        onSaved: (saved) => {
          announce(saved.id);
          if (!saved.cloud) return;
          if (live.current?.mapId === saved.id) {
            if (
              saved.cloud.pending ||
              saved.cloud.revision !== live.current.link.revision
            ) {
              cloudSteps.current.settle(active, saved.id);
            }
            return;
          }
          const timers = cloudTimers.current;
          clearTimeout(timers.get(saved.id));
          timers.set(
            saved.id,
            setTimeout(() => {
              timers.delete(saved.id);
              void syncCloud(active, saved.id);
            }, cloudDelayMs),
          );
        },
        onMissing: () =>
          void closeSession(active, "This map was deleted in another tab."),
      });
      const next = {
        id: entry.id,
        episodeId: entry.episodeId,
        initialMap: entry.map,
        isHomeEntry,
        saver,
      };
      sessionRef.current = next;
      setSession(next);
      setDetails(detailsOf(entry));
      setSaveStatus("saved");
      setMapPlaying(false);
      setBuildingEpisode(null);
      setClash(null);
      setCloudProblem(null);
      setCloudNote(null);
      live.current?.link.close();
      live.current = null;
      setPeers([]);
      const isGraph = Boolean(entry.map.graph);
      setOnlineIds(Boolean(entry.cloud) && (!isGraph || isGraphSharing), {
        isGraph,
      });
      selectEpisode(entry.episodeId);
      // A map in step with its online copy goes live at once, so edits made
      // while it joins are sent on the link.
      const joined =
        !entry.cloud?.pending && cloudSteps.current.goLive(active, entry);
      if (entry.cloud && !joined) void syncCloud(active, entry.id);
    },
    [announce, closeSession, selectEpisode, syncCloud],
  );

  // Another device may have changed the copy while this tab was away, and a
  // connection that came back can send what waited.
  React.useEffect(() => {
    if (!store) return;
    const resume = () => {
      const open = sessionRef.current;
      if (open && document.visibilityState === "visible") {
        void syncCloud(store, open.id);
      }
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [store, syncCloud]);

  React.useEffect(() => {
    let cancelled = false;
    let run = routeRun.current;
    const stale = () => cancelled || run !== routeRun.current;
    openPreparedStore()
      .then(async ({ store: opened, ready }) => {
        if (cancelled) return;
        run = ++routeRun.current;
        const shared = sharedTarget(location.pathname, location.hash);
        const search = new URLSearchParams(location.search);
        const copied = featuredMaps.find(
          (item) => item.id === search.get("copy"),
        );
        const isNew = search.has("new");
        // The secret stays out of the address bar and history once read, and
        // a reload doesn't ask for the copy or a new map again.
        if (shared || copied || isNew) {
          history.replaceState(null, "", location.pathname);
        }
        const parsed = parseRoute(location.pathname);
        const play = parsed.kind !== "home" && parsed.play && !coopEntry();
        // Next.js sets the address after the first render when a link opens
        // the app a second time.
        setView(viewOfPath());
        if (parsed.kind === "featured") {
          setFeaturedId(knownFeatured(parsed.map));
        }
        setStore(opened);
        const badSlot = /^\/episodes\/([^/]+)\/[^/]+\/?$/.exec(
          location.pathname,
        );
        const named =
          parsed.kind === "episode" || parsed.kind === "map"
            ? parsed.id
            : badSlot
              ? decodeURIComponent(badSlot[1])
              : null;
        const found =
          named === null
            ? null
            : findEpisode(await opened.listEpisodes(), named);
        const missing = named !== null && !found;
        const route =
          found && (parsed.kind === "episode" || parsed.kind === "map")
            ? { ...parsed, id: found.id }
            : parsed;
        const wanted = found?.id ?? ready.episodeId;
        selectEpisode(wanted);
        if (location.pathname === "/editor") setHomeId(wanted);
        await refresh(opened, wanted);
        if (stale()) return;
        const { game } = currentContext();
        const linked = shared
          ? await openShared(opened, shared, wanted, game)
          : copied
            ? await openFeaturedCopy(opened, copied, wanted, game)
            : null;
        if (linked) {
          if (stale()) return;
          if (typeof linked === "string") setMessage(linked);
          else {
            await refresh(opened, linked.episodeId);
            if (stale()) return;
            startSession(opened, linked);
          }
        } else if (missing) {
          setMessage(
            "That episode isn't in this browser. Episodes are saved per browser, so import its backup to bring it here.",
          );
        } else if (route.kind === "home" && badSlot) {
          setMessage(
            `That isn't a map slot. Slots run from MAP01 to ${mapSlots.at(-1)}.`,
          );
        } else if (
          route.kind === "home" &&
          location.pathname.startsWith("/join/")
        ) {
          setMessage(
            "That invite link isn't valid. Ask the host for a new one.",
          );
        } else if (route.kind === "home" && location.pathname !== "/editor") {
          setMessage("That address doesn't match a page in Wadsmith.");
        } else if (route.kind === "home") {
          const entry = ready.entry && (await opened.getMap(ready.entry.id));
          if (stale()) return;
          if (entry && !entry.broken) startSession(opened, entry, true);
          if (isNew) setMapDialog("new");
        } else if (route.kind === "map") {
          const entry = (await opened.listMaps(route.id)).find(
            (item) => item.slot === route.slot && !item.broken,
          );
          if (stale()) return;
          if (entry) {
            startSession(opened, entry);
            if (play && playable(entry.map)) setMapPlaying(true);
          } else setMessage(`${route.slot} isn't in this episode.`);
        } else if (route.kind === "episode" && play) {
          const started = await episodeGame(
            await opened.listMaps(route.id),
            currentContext(),
          );
          if (stale() || !started) return;
          if (started.problem) setMessage(started.problem);
          else setEpisodePlay(started.levels);
        } else if (route.kind === "featured" && play) {
          const entry = soloFeatured(route.map);
          if (entry) setPlaying({ entry, hosted: null });
        }
      })
      .catch(() => {
        if (!cancelled) setMessage("Your episodes couldn't be opened.");
      })
      .finally(() => {
        if (stale()) return;
        settling.current = false;
        settleCount.current += 1;
        historySettle.current = settleCount.current;
        setSettles(settleCount.current);
      });
    return () => {
      cancelled = true;
    };
  }, [refresh, selectEpisode, startSession]);

  React.useEffect(() => {
    if (!store?.durable || typeof BroadcastChannel === "undefined") return;
    const opened = new BroadcastChannel(channelName);
    channel.current = opened;
    const onMessage = async ({ data }: MessageEvent<{ mapId?: string }>) => {
      const active = sessionRef.current;
      if (!active) {
        await refresh(store, episodeIdRef.current);
        return;
      }
      if (data.mapId && data.mapId !== active.id) return;
      const entry = await store.getMap(active.id);
      if (sessionRef.current !== active) return;
      if (!entry) {
        await closeSession(store, "This map was deleted in another tab.");
        return;
      }
      if (entry.broken) return;
      setDetails(detailsOf(entry));
      // Each tab's live link brings it the same edits, so it doesn't take
      // another tab's copy of them as well.
      if (
        entry.mapRevision > active.saver.revision &&
        !active.saver.busy &&
        !active.saver.failed &&
        live.current?.mapId !== active.id
      ) {
        active.saver.adopt(entry);
        for (const listener of externalListeners.current) listener(entry.map);
      }
    };
    const listener = (event: MessageEvent<{ mapId?: string }>) =>
      void onMessage(event).catch(() => {});
    opened.addEventListener("message", listener);
    return () => {
      opened.close();
      channel.current = null;
    };
  }, [closeSession, refresh, store]);

  const whenSaved = async (next: () => void | Promise<void>) => {
    const active = sessionRef.current;
    const saved = !active || (await active.saver.flush());
    if (sessionRef.current !== active) return;
    if (saved) await next();
    else setBlockedLeave(() => () => void next());
  };

  const openMap = async (entry: EpisodeMap) => {
    if (!store) return;
    try {
      const latest = await store.getMap(entry.id);
      if (!latest || latest.broken) {
        setMessage(`${entry.slot} couldn't be opened.`);
        return;
      }
      await store.setSetting(lastMapKey, latest.id);
      await store.setSetting(lastEpisodeKey, latest.episodeId);
      setMessage(null);
      startSession(store, latest);
      await refresh(store, latest.episodeId);
    } catch {
      setMessage(saveFailure);
    }
  };

  const endPlay = () => {
    playing?.hosted?.close();
    setPlaying(null);
  };

  const playEpisode = async (list: EpisodeMap[]) => {
    const run = routeRun.current;
    const episodeAt = episodeIdRef.current;
    const checking = "Checking that every map builds…";
    if (list.some((entry) => knownBuildProblem(entry) === undefined)) {
      setMessage(checking);
    }
    const started = await episodeGame(list, context);
    if (!started) return;
    if (
      run !== routeRun.current ||
      episodeAt !== episodeIdRef.current ||
      sessionRef.current
    ) {
      setMessage((shown) => (shown === checking ? null : shown));
      return;
    }
    setMessage(started.problem);
    if (!started.problem) setEpisodePlay(started.levels);
  };

  // Routes from history change state over several awaits. The URL is already
  // right, so syncing pauses until they settle to keep history unchanged.
  const routeTo = async (target: Route, fromHistory = false) => {
    if (!store) return;
    const found =
      target.kind === "episode" || target.kind === "map"
        ? findEpisode(episodes, target.id)
        : null;
    const route = found ? { ...target, id: found.id } : target;
    setHomeId(route.kind === "home" ? episodeIdRef.current : null);
    const run = ++routeRun.current;
    const current = () => run === routeRun.current;
    const play = route.kind !== "home" && Boolean(route.play);
    playPushed.current = play;
    setMessage(null);
    setBuildingEpisode(null);
    if (fromHistory) settling.current = true;
    try {
      const active = sessionRef.current;
      if (
        route.kind === "map" &&
        active?.episodeId === route.id &&
        details?.slot === route.slot
      ) {
        setMapPlaying(play && playable(active.saver.map));
        return;
      }
      setEpisodePlay(null);
      wadRun.current += 1;
      importRun.current += 1;
      setWadImport(null);
      setWadPick(null);
      setWadPlay(null);
      endPlay();
      await whenSaved(async () => {
        if (route.kind === "map") {
          const entry = (await store.listMaps(route.id)).find(
            (item) => item.slot === route.slot,
          );
          if (!current()) return;
          if (entry) {
            setView("episodes");
            await openMap(entry);
            if (
              current() &&
              play &&
              sessionRef.current?.id === entry.id &&
              playable(entry.map)
            ) {
              setMapPlaying(true);
            }
            return;
          }
        }
        if (sessionRef.current) await closeSession(store);
        if (!current()) return;
        setView(route.kind === "featured" ? "featured" : "episodes");
        if (route.kind === "featured") {
          setFeaturedId(knownFeatured(route.map));
          const entry = play ? soloFeatured(route.map) : null;
          if (entry) setPlaying({ entry, hosted: null });
        }
        if (route.kind === "episode" || route.kind === "map") {
          selectEpisode(route.id);
          void store.setSetting(lastEpisodeKey, route.id).catch(() => {});
          await refresh(store, route.id).catch(() => setMessage(saveFailure));
          if (route.kind === "episode" && play) {
            const list = await store.listMaps(route.id);
            if (current()) await playEpisode(list);
          }
        }
      });
    } finally {
      if (current()) {
        settleCount.current += 1;
        if (fromHistory) historySettle.current = settleCount.current;
        settling.current = false;
        setSettles(settleCount.current);
      }
    }
  };

  const applyRoute = React.useEffectEvent(
    (route: Route) => void routeTo(route, true),
  );

  const page: { key: string; route: Route } | null =
    !store || !episodeId
      ? null
      : session && details
        ? {
            key: `map:${session.id}`,
            route: {
              kind: "map",
              id: session.episodeId,
              slot: details.slot,
              play: mapPlaying,
            },
          }
        : view === "featured"
          ? {
              key: "featured",
              route: {
                kind: "featured",
                map: playing?.entry.id ?? featuredId ?? undefined,
                play: Boolean(playing),
              },
            }
          : {
              key: `episode:${episodeId}`,
              route:
                episodeId === homeId && !episodePlay
                  ? { kind: "home" }
                  : { kind: "episode", id: episodeId, play: !!episodePlay },
            };
  const wantedPath = page ? pathOf(page.route) : null;
  const wantedPlay = page?.route.kind !== "home" && Boolean(page?.route.play);
  const pageKey = page?.key ?? null;
  const coop = mapPlaying ? coopPlaying : Boolean(playing?.hosted);

  const holdUnsaved = React.useEffectEvent((event: PopStateEvent) => {
    if (!sessionRef.current?.saver.failed) return;
    event.stopImmediatePropagation();
    history.pushState(null, "", wantedPath);
    setBlockedLeave(() => () => {
      sessionRef.current = null;
      history.back();
    });
  });

  React.useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      if (location.pathname === "/") {
        holdUnsaved(event);
        return;
      }
      const route = parseRoute(location.pathname);
      if (route.kind !== "home" && route.play && coopEntry()) {
        const page = { ...route, play: false };
        history.replaceState(null, "", pathOf(page));
        applyRoute(page);
      } else applyRoute(route);
    };
    // Capturing runs this before Next.js, which would open the landing page.
    window.addEventListener("popstate", onPop, true);
    return () => window.removeEventListener("popstate", onPop, true);
  }, []);

  // Changes within one page, such as a slot rename, keep their history entry.
  // Leaving a game the app pushed goes back rather than adding an entry.
  React.useEffect(() => {
    if (settling.current || !wantedPath || !pageKey) return;
    const last = synced.current;
    const samePage = last?.key === pageKey;
    if (wantedPath !== location.pathname) {
      if (samePage && last.play && !wantedPlay && playPushed.current) {
        playPushed.current = false;
        history.back();
      } else if (
        !last ||
        settles === historySettle.current ||
        (samePage && (last.play === wantedPlay || !wantedPlay))
      ) {
        history.replaceState(null, "", wantedPath);
      } else {
        playPushed.current = wantedPlay && samePage;
        history.pushState(wantedPlay && coop ? { coop } : null, "", wantedPath);
      }
    }
    historySettle.current = -1;
    synced.current = { key: pageKey, play: wantedPlay };
  }, [settles, wantedPath, pageKey, wantedPlay, coop]);

  React.useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (sessionRef.current?.saver.failed) event.preventDefault();
    };
    // A remote edit's local copy waits a beat, so a closing tab writes it now.
    const save = () => void sessionRef.current?.saver.flush();
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pagehide", save);
    };
  }, []);

  // An edit goes out on the live link the moment it is made, so a remote edit
  // arriving while it saves can't come between.
  const onSave = React.useCallback((map: GameMap, options?: SaveOptions) => {
    const current = sessionRef.current;
    if (!current) return;
    const link = live.current?.mapId === current.id ? live.current.link : null;
    if (options?.remote) {
      current.saver.saveMap(map, {
        settledRevision: link?.idle ? link.revision : undefined,
        defer: true,
      });
      return;
    }
    if (isDropKept.current) {
      isDropKept.current = false;
      setCloudProblem(null);
    }
    if (!map.graph || isGraphSharing) link?.send(map, options);
    current.saver.saveMap(map);
  }, []);

  const watchRemote = React.useCallback(
    (listener: (patch: LivePatch) => void) => {
      remoteListeners.current.add(listener);
      return () => {
        remoteListeners.current.delete(listener);
      };
    },
    [],
  );

  const watchExternal = React.useCallback(
    (listener: (map: GameMap) => void) => {
      externalListeners.current.add(listener);
      return () => {
        externalListeners.current.delete(listener);
      };
    },
    [],
  );

  if (!store || episodes.length === 0 || settles === 0) {
    return message ? (
      <Alert variant="destructive" className="m-4">
        {message}
      </Alert>
    ) : (
      <div className="editor-loading" role="status">
        Loading episodes…
      </div>
    );
  }

  const episode = episodes.find((item) => item.id === episodeId) ?? episodes[0];

  const attempt = async (run: () => Promise<void>) => {
    try {
      await run();
      announce();
    } catch {
      setMessage(saveFailure);
    }
  };

  // Saves the version a clash didn't keep as a new map beside it, or as a
  // download when the episode has no free slot.
  const keepAside = async (
    mapId: string,
    map: GameMap,
    whose: "mine" | "theirs",
  ) => {
    if (!store) return;
    const entry = await store.getMap(mapId);
    if (!entry) return;
    const name = `${mapName(entry)} (${whose === "mine" ? "this browser" : "other device"})`;
    const [slot] = freeSlots(
      await store.listMaps(entry.episodeId),
      undefined,
      game,
    );
    if (!slot) {
      download(
        mapFileName(name),
        serializeMap({ ...map, name }),
        "application/json",
      );
      setCloudNote(
        `This episode has no free slot, so the version not kept was downloaded as ${mapFileName(name)}.`,
      );
      return;
    }
    await store.putMap(
      createMapEntry(
        entry.episodeId,
        slot,
        { ...structuredClone(map), name },
        entry,
      ),
    );
    await refresh(store, entry.episodeId);
    setCloudNote(`The version not kept was saved as ${slot}, ${name}.`);
  };

  const sidebar: SidebarProps = {
    episodes,
    counts,
    current:
      session && details
        ? { kind: "map", id: session.episodeId, slot: details.slot }
        : view === "featured"
          ? { kind: "featured" }
          : { kind: "episode", id: episode.id },
    durable: store.durable,
    game,
    onNavigate: (route) => void routeTo(route),
    onCreateEpisode: (name, start) => {
      const created = createEpisode(name);
      void attempt(async () => {
        const maps =
          start === "freedoom"
            ? await gameMaps(created.id)
            : episodeMaps(created.id, start);
        if (!maps) return;
        await store.addEpisode(created, maps);
        await store.setSetting(lastEpisodeKey, created.id);
        await routeTo({ kind: "episode", id: created.id });
      });
    },
  };

  const gameMaps = async (episodeId: string) => {
    const run = ++importRun.current;
    setMessage(`Loading ${game.label}…`);
    let loaded: Iwad;
    try {
      loaded = await loadIwad();
    } catch {
      if (run === importRun.current) {
        setMessage(
          `Couldn't load ${game.label}. Check your connection and try again.`,
        );
      }
      return null;
    }
    const found = readMaps([{ name: loaded.game.file, data: loaded.data }]);
    const maps: EpisodeMap[] = [];
    for (const [index, doom] of found.entries()) {
      setMessage(`Reading ${doom.slot}, ${index + 1} of ${found.length}…`);
      await new Promise((done) => setTimeout(done));
      if (run !== importRun.current) return null;
      // A Doom 1 game's E2M1 takes the editor's tenth slot, and maps past
      // the game's last slot have nowhere to go.
      const slot = lumpSlotIndex(doom.slot) ?? index + 1;
      if (slot > slotCount(loaded.game)) continue;
      maps.push(
        createMapEntry(
          episodeId,
          indexSlot(slot),
          decompileMap(doom, names).map,
          {
            description: `A level from ${loaded.game.label}.`,
          },
        ),
      );
    }
    setMessage(null);
    return maps;
  };

  const openCopy = (featured: FeaturedMap) =>
    void attempt(async () => {
      const slot = featuredSlot(
        featured,
        await store.listMaps(episode.id),
        game,
      );
      if (!slot) {
        setMessage(`All ${slotCount(game)} map slots are in use.`);
        return;
      }
      const entry = copyFeatured(featured, episode.id, slot);
      await store.putMap(entry);
      await openMap(entry);
    });

  const createMap = async (form: MapDetails) => {
    const entry = createMapEntry(
      episode.id,
      form.slot,
      withComplevel(
        form.featured
          ? { ...structuredClone(form.featured.map), name: form.name }
          : mapFromTemplate(form.template, form.name),
        form.complevel,
      ),
      form,
    );
    try {
      await store.putMap(entry);
    } catch (error) {
      await refresh(store, episode.id).catch(() => {});
      return problemOf(error, form.slot);
    }
    announce();
    setMapDialog(null);
    await whenSaved(() => void openMap(entry));
    return null;
  };

  const updateMap = async (id: string, form: MapDetails) => {
    try {
      const saved = await store.updateMap(id, (entry) => {
        const rest = { ...entry };
        delete rest.music;
        delete rest.sky;
        delete rest.intertext;
        return {
          ...rest,
          slot: form.slot,
          ...levelDetails(form),
          map: withComplevel({ ...entry.map, name: form.name }, form.complevel),
          editedAt: Date.now(),
          ...(entry.cloud && { cloud: { ...entry.cloud, pending: true } }),
        };
      });
      if (!saved) return "This map no longer exists.";
      await settled(saved, {
        name: saved.map.name ?? null,
        complevel: saved.map.complevel ?? null,
      });
      return null;
    } catch (error) {
      return problemOf(error, form.slot);
    }
  };

  // Tells the open editor, the live link and the online copy about new
  // settings, so the editor's next edit doesn't put the old ones back.
  const settled = async (saved: EpisodeMap, fields?: MapPatch["fields"]) => {
    const { id } = saved;
    announce(id);
    if (sessionRef.current?.id === id) {
      if (fields) {
        for (const listener of remoteListeners.current) listener({ fields });
      }
      if (live.current?.mapId === id) {
        live.current.link.rename(saved.map.name ?? "");
      }
    }
    if (saved.cloud && live.current?.mapId !== id) void syncCloud(store, id);
    if (sessionRef.current?.id === id) setDetails(detailsOf(saved));
    else await refresh(store, saved.episodeId);
  };

  // An agent in the editor named the map, as Map settings would.
  const renameMap = async (id: string, name: string) => {
    const saved = await store
      .updateMap(id, (entry) => ({
        ...entry,
        map: { ...entry.map, name },
        editedAt: Date.now(),
        ...(entry.cloud && { cloud: { ...entry.cloud, pending: true } }),
      }))
      .catch(() => null);
    // The editor shows the name already, and a later rename may follow.
    if (saved) await settled(saved);
    else setMessage(saveFailure);
  };

  // The editor's map panel changes one setting at a time, and an unset sky,
  // music or text comes off the entry.
  const updateSettings = async (id: string, patch: Partial<MapSettings>) => {
    try {
      const saved = await store.updateMap(id, (entry) => {
        const next: EpisodeMap = { ...entry, ...patch, editedAt: Date.now() };
        for (const key of ["music", "sky", "intertext"] as const) {
          if (key in patch && !patch[key]) delete next[key];
        }
        return {
          ...next,
          ...(entry.cloud && { cloud: { ...entry.cloud, pending: true } }),
        };
      });
      if (!saved) return "This map no longer exists.";
      await settled(saved);
      if (patch.slot) await refresh(store, saved.episodeId);
      return null;
    } catch (error) {
      return problemOf(error, patch.slot ?? "That slot");
    }
  };

  const adoptIwad = async (file: File) => {
    try {
      const next = await adoptOwnIwad(
        file.name,
        new Uint8Array(await file.arrayBuffer()),
      );
      setMessage(
        `${next.label} is the game now. Its textures, sprites and levels stand in for Freedoom's, and the file stays in this browser.`,
      );
    } catch (error) {
      setMessage(
        error instanceof WadFileError
          ? `Couldn't use ${file.name}. ${error.message}`
          : `Couldn't read ${file.name}.`,
      );
    }
  };

  const addTextures = async (files: File[]) => {
    try {
      setMessage(texturesMessage(await addTextureFiles(files)));
    } catch {
      setMessage("Couldn't add those textures.");
    }
  };

  // A WAD that is already a resource, by name and size, isn't added twice.
  const keepTextures = async (files: GameFile[]) => {
    const known = iwad?.resources ?? [];
    const added: string[] = [];
    for (const file of files) {
      if (
        known.some(
          (resource) =>
            resource.name === file.name &&
            resource.data.length === file.data.length,
        )
      ) {
        continue;
      }
      await addResource(file.name, file.data);
      added.push(file.name);
    }
    return added;
  };

  const dropIwad = async () => {
    try {
      await restoreBundledIwad();
      setMessage("Freedoom is the game again.");
    } catch {
      setMessage("Couldn't put your IWAD away.");
    }
  };

  const openWads = async (picked: File[]) => {
    const run = ++wadRun.current;
    if (picked.length === 1 && (await getIsIwad(picked[0]))) {
      await adoptIwad(picked[0]);
      return;
    }
    try {
      const files = await readGameFiles(picked);
      if (run !== wadRun.current) return;
      setMessage(null);
      setWadPick({
        title: (
          picked.find((file) => !/\.(deh|bex)$/i.test(file.name)) ?? picked[0]
        ).name.replace(/\.[^.]+$/, ""),
        summary: inspectWads(files, game),
      });
    } catch (error) {
      if (run !== wadRun.current) return;
      setMessage(
        error instanceof WadFileError
          ? `Couldn't play that WAD. ${error.message}`
          : "Couldn't open those files.",
      );
    }
  };

  // Freedoom's levels lean on Boom; the original games were made for vanilla.
  const playGame = () =>
    setWadPlay({
      title: game.label,
      files: {
        wads: [],
        dehacked: [],
        complevel: game.id.startsWith("freedoom") ? "boom" : "vanilla",
        warp: 1,
      },
      skill: "medium",
    });

  const importWadMaps = async (picked: File[]) => {
    const run = ++importRun.current;
    const episodeAt = episode.id;
    const label = picked.length === 1 ? picked[0].name : "those files";
    try {
      const skipped: string[] = [];
      const read = await readGameFiles(picked, skipped);
      const files = read.filter((file) => getIsWad(file.data));
      if (files.length === 0) {
        throw new WadFileError("Choose a map file, a WAD or a zip.");
      }
      const textures = files.filter(getHasOwnTextures);
      // A WAD of textures with no maps in it is a resource, not an import.
      if (textures.length > 0 && !files.some(getHasMaps)) {
        const added = await keepTextures(textures);
        if (run !== importRun.current) return;
        setMessage(
          added.length > 0
            ? `${added.join(", ")} ${added.length === 1 ? "was" : "were"} added to the textures. The texture picker lists what's in ${added.length === 1 ? "it" : "them"} under Custom.`
            : "Those textures were already added.",
        );
        return;
      }
      // The maps are read with their own textures in reach, so walls keep
      // the names the WAD gave them.
      let withGame = textures.length > 0 ? iwad : null;
      if (textures.length > 0 && !withGame) {
        setMessage(`Loading ${game.label}…`);
        withGame = await loadIwad().catch(() => null);
        if (run !== importRun.current) return;
      }
      const importNames = withGame
        ? readWadAssets(withGame.data, [
            ...texturesOf(withGame).resources,
            ...textures.map((file) => file.data),
          ]).names
        : names;
      const found = readMaps(files);
      const converted: ImportedMap[] = [];
      const refused: string[] = [];
      for (const [index, doom] of found.entries()) {
        setMessage(`Reading ${doom.slot}, ${index + 1} of ${found.length}…`);
        // Big WADs take a while, so the page gets a frame between maps.
        await new Promise((done) => setTimeout(done));
        if (run !== importRun.current) return;
        const imported = convertMap(doom, importNames);
        const roomsProblem =
          imported.levelProblem ?? storageProblem(imported.map);
        const kept = savableGraphImport(doom, files);
        if (!roomsProblem) {
          converted.push({ slot: doom.slot, ...imported, graph: kept });
        } else if (kept) {
          converted.push({
            slot: doom.slot,
            map: kept.map,
            report: kept.report,
            graph: kept,
            roomsProblem,
          });
        } else {
          refused.push(
            found.length === 1 ? roomsProblem : `${doom.slot}: ${roomsProblem}`,
          );
        }
      }
      const refusal = refused.length
        ? `Couldn't import ${found.length === 1 ? label : `${refused.length} of the maps in ${label}`}. ${refused.join(" ")}`
        : null;
      if (converted.length === 0) {
        setMessage(refusal ?? `Couldn't import ${label}.`);
        return;
      }
      const slots = freeSlots(await store.listMaps(episodeAt), undefined, game);
      if (run !== importRun.current) return;
      if (slots.length === 0) {
        setMessage(
          [`All ${slotCount(game)} map slots are in use.`, refusal]
            .filter(Boolean)
            .join(" "),
        );
        return;
      }
      setMessage(refusal);
      setWadImport({
        episodeId: episodeAt,
        fileName:
          files.length === 1
            ? files[0].name
            : `${files[0].name} and ${files.length - 1} more`,
        maps: converted,
        leftOut: [
          ...leftOutLumps(files, (file) => textures.includes(file)),
          ...[
            ...read
              .filter((file) => !files.includes(file))
              .map(({ name }) => name),
            ...skipped,
          ].map((file) => ({ file, lumps: null })),
        ],
        slots,
        textures,
      });
    } catch (error) {
      if (run !== importRun.current) return;
      setMessage(
        error instanceof WadFileError
          ? `Couldn't import ${label}. ${error.message}`
          : `Couldn't import ${label}.`,
      );
    }
  };

  const saveImported = async (
    fileName: string,
    picked: {
      map: GameMap;
      slot: string;
      imported: ImportedFrom | null;
      level: LevelDetails;
    }[],
    textures: GameFile[],
  ) => {
    setWadImport(null);
    const base = fileName.replace(/\.[^.]+( and \d+ more)?$/, "");
    const nameOf = (map: GameMap) =>
      /^MAP\d\d$/.test(map.name ?? "") ? `${base} ${map.name}` : map.name;
    try {
      await keepTextures(textures);
      for (const { map, slot, imported, level } of picked) {
        await store.putMap({
          ...createMapEntry(
            episode.id,
            slot,
            { ...map, name: nameOf(map) },
            level,
          ),
          ...(imported ? { imported } : {}),
        });
      }
      announce();
      setMessage(
        picked.length === 1
          ? `${nameOf(picked[0].map)} was added as ${picked[0].slot}.`
          : `${picked.length} maps were added as ${picked[0].slot} to ${picked[picked.length - 1].slot}.`,
      );
    } catch (error) {
      setMessage(
        getIsSlotConflict(error)
          ? "A slot was just taken. Try again."
          : "Couldn't save the imported maps.",
      );
    }
    await refresh(store, episode.id);
  };

  const importFiles = async (picked: File[]) => {
    const maps = picked.filter((file) => /\.json$/i.test(file.name));
    for (const file of maps) await importMap(file);
    const images = picked.filter(getIsImage);
    if (images.length > 0) await addTextures(images);
    const rest: File[] = [];
    for (const file of picked) {
      if (maps.includes(file) || images.includes(file)) continue;
      if (await getIsIwad(file)) await adoptIwad(file);
      else rest.push(file);
    }
    if (rest.length > 0) await importWadMaps(rest);
  };

  const importMap = async (file: File) => {
    try {
      if (file.size > maxFileBytes) {
        throw new MapFileError("The file is too large.");
      }
      const map = parseMapFile(await file.text());
      const latest = await store.listMaps(episode.id);
      const slot = freeSlots(latest, undefined, game)[0];
      if (!slot)
        throw new MapFileError(`All ${slotCount(game)} map slots are in use.`);
      const entry = createMapEntry(episode.id, slot, {
        ...map,
        name: map.name ?? file.name.replace(/\.json$/i, ""),
      });
      await store.putMap(entry);
      announce();
      setMessage(`${mapName(entry)} was added as ${slot}.`);
      await refresh(store, episode.id);
    } catch (error) {
      setMessage(
        error instanceof MapFileError
          ? `Couldn't import ${file.name}. ${error.message}`
          : getIsSlotConflict(error)
            ? "That slot was just taken. Try again."
            : `Couldn't import ${file.name}.`,
      );
    }
  };

  const importEpisode = async (file: File) => {
    let backup;
    try {
      if (file.size > maxBackupBytes) {
        throw new MapFileError("The file is too large.");
      }
      backup = parseEpisodeBackup(await file.text());
    } catch (error) {
      setMessage(
        error instanceof MapFileError
          ? `Couldn't import ${file.name}. ${error.message}`
          : `Couldn't read ${file.name}.`,
      );
      return;
    }
    const { episode: imported, maps: importedMaps } = backup;
    const missing = missingDependencies(importedMaps, context);
    await attempt(async () => {
      await store.addEpisode(imported, importedMaps);
      selectEpisode(imported.id);
      await refresh(store, imported.id);
      setMessage(
        missing.length > 0
          ? `${imported.name} was imported without what it uses from other files. ${missing.map(missingText).join(" ")} Add the files they come from with Textures on Featured maps.`
          : `${imported.name} was imported.`,
      );
    });
  };

  // Why these maps can't be published yet, or null when they can.
  const publishProblem = (ordered: EpisodeMap[]) => {
    if (ordered.length === 0) return "This episode has no maps.";
    const problems = ordered.map((entry) => knownBuildProblem(entry));
    const blocked = blockedOf(ordered, problems, context);
    return blocked.length > 0
      ? `Fix ${blocked.join(", ")} before publishing.`
      : null;
  };

  // Builds the maps into one WAD, as Build WAD does, and publishes it with
  // the file it came from.
  const publishLevels = async (
    ordered: EpisodeMap[],
    kind: "map" | "episode",
    form: { title: string; author: string; listed: boolean },
    source: () => string,
  ) => {
    const wad = compileEpisode(
      ordered.map((entry) => ({
        ...entry,
        slot: engineSlot(entry.slot, game),
        lumps: knownLumps(entry),
      })),
      game,
      iwad ? texturesOf(iwad) : undefined,
    );
    if (form.author.trim()) saveName(form.author.trim());
    return publish({
      kind,
      title: form.title,
      author: form.author,
      listed: form.listed,
      game: game.id,
      complevel: inspectWads([{ name: "map.wad", data: wad }], game).complevel,
      warp: slotIndex(ordered[0].slot),
      maps: ordered.map((entry) => ({
        slot: engineSlot(entry.slot, game),
        name: mapName(entry),
      })),
      wad,
      source: source(),
    });
  };

  const buildEpisode = (fileName: string) => {
    const ordered = bySlot(maps);
    const problems = ordered.map((entry) => knownBuildProblem(entry));
    if (blockedOf(ordered, problems, context).length > 0)
      return "Fix the maps listed above first.";
    try {
      download(
        fileName,
        compileEpisode(
          ordered.map((entry) => ({
            ...entry,
            slot: engineSlot(entry.slot, game),
            lumps: knownLumps(entry),
          })),
          game,
          iwad ? texturesOf(iwad) : undefined,
        ).slice().buffer,
        "application/octet-stream",
      );
      setBuildingEpisode(null);
      setMessage(`Downloaded ${fileName}.`);
      return null;
    } catch (error) {
      return `Couldn't build the episode. ${(error as Error).message}`;
    }
  };

  const dependencies = (entries: EpisodeMap[]) =>
    dependenciesOf(entries, iwad?.resources ?? [], iwad?.data ?? null);

  // A backup that leaves something out says what before it downloads.
  const exportEpisode = () => {
    if (
      maps.some((entry) => entry.broken) ||
      dependencies(maps.filter((entry) => !entry.broken)).length > 0
    ) {
      setBackingUp(episode.id);
      return;
    }
    void downloadBackup();
  };

  // Reading a big backup back takes a few seconds, so the page shows that it
  // has started first.
  const downloadBackup = async () => {
    const broken = maps.filter((entry) => entry.broken);
    setBackingUp(null);
    setMessage("Checking the backup…");
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    const backup = backUpEpisode(episode, maps);
    if ("problem" in backup) {
      setMessage(backup.problem);
      return;
    }
    download(
      `${wadFileName(episode.name.toLowerCase()).replace(/\.wad$/, "")}-backup.json`,
      backup.text,
      "application/json",
    );
    setMessage(
      broken.length > 0
        ? `${broken.map((entry) => entry.slot).join(", ")} couldn't be read and were left out.`
        : null,
    );
  };

  if (session && details) {
    const tooBigToKeep = blockedLeave
      ? storageProblem(session.saver.map)
      : null;
    const openDialog = (dialog: "new" | "settings") =>
      void whenSaved(() => {
        void refresh(store, session.episodeId)
          .then(() => setMapDialog(dialog))
          .catch(() => setMessage(saveFailure));
      });
    const current = maps.find((entry) => entry.id === session.id);
    return (
      <>
        <EditorScreen
          key={session.id}
          isHomeEntry={session.isHomeEntry}
          initialMap={session.initialMap}
          mapName={details.name}
          slot={details.slot}
          par={details.par}
          music={details.music}
          sky={details.sky}
          intertext={details.intertext}
          description={details.description}
          imported={maps.find((entry) => entry.id === session.id)?.imported}
          saveStatus={store.durable ? saveStatus : "session"}
          onSave={onSave}
          watchExternal={watchExternal}
          watchRemote={watchRemote}
          peers={peers}
          onlineNotice={cloudProblem ?? cloudNote}
          connectionNotice={
            cloudProblem === reconnectingNotice ? cloudProblem : null
          }
          onPointer={(at) => live.current?.link.cursor(at)}
          onOpenEpisodes={() =>
            void whenSaved(() => {
              setView("episodes");
              void closeSession(store);
            })
          }
          navigation={(drawer) => <SidebarDrawer {...sidebar} {...drawer} />}
          onNewMap={() => openDialog("new")}
          onMapSettings={() => openDialog("settings")}
          onRename={(name) => void renameMap(session.id, name)}
          onShare={
            cloudApi
              ? () => {
                  if (session.saver.map.graph && !isGraphSharing) {
                    setMessage(graphShareNotice);
                  } else setSharing(true);
                }
              : undefined
          }
          modelBlocked={current?.cloud ? sharedModelNotice : null}
          isGraphShared={isGraphSharing && Boolean(current?.cloud)}
          onPublish={
            publishBase ? () => setPublishing({ kind: "map" }) : undefined
          }
          onSettingsChange={(patch) => updateSettings(session.id, patch)}
          playing={mapPlaying}
          onPlayingChange={(next, hosted) => {
            setMapPlaying(next);
            setCoopPlaying(next && hosted);
          }}
          episode={{
            name: episode.name,
            maps: bySlot(maps).map((entry) => ({
              id: entry.id,
              slot: entry.slot,
              name: mapName(entry),
              // The editor shows its own map's errors from its own checks.
              hasError:
                entry.id !== session.id &&
                mapStatus(
                  entry,
                  checks.problem(entry),
                  context,
                  checks.vanilla(entry),
                ).kind === "error",
            })),
            currentId: session.id,
            canAddMap: freeSlots(maps, undefined, game).length > 0,
            onOpenMap: (id) => {
              const entry = maps.find((item) => item.id === id);
              if (entry) void whenSaved(() => void openMap(entry));
            },
          }}
        />
        {mapDialog === "new" ? (
          <MapDialog
            maps={maps}
            game={game}
            onClose={() => setMapDialog(null)}
            onSubmit={createMap}
          />
        ) : null}
        {publishing?.kind === "map" && current ? (
          <PublishDialog
            kind="map"
            title={details.name}
            author={loadName()}
            maps={[current]}
            dependencies={dependencies([current])}
            blocked={publishProblem([current])}
            onPublish={async (form) => {
              await session.saver.flush();
              const latest = (await store.getMap(session.id)) ?? current;
              return publishLevels([latest], "map", form, () =>
                serializeMap({ ...latest.map, name: form.title }),
              );
            }}
            onClose={() => setPublishing(null)}
          />
        ) : null}
        {sharing && current ? (
          <ShareDialog
            name={details.name}
            link={current.cloud ?? null}
            problem={cloudProblem}
            onShare={async () => {
              if (!cloudApi) return;
              await session.saver.flush();
              const latest = await store.getMap(session.id);
              if (!latest) throw new Error("This map no longer exists.");
              if (latest.map.graph && !isGraphSharing) {
                throw new Error(graphShareNotice);
              }
              const made = await cloudApi.create(latest.map);
              await store.updateMap(session.id, (entry) => ({
                ...entry,
                // Edits made while the copy was made still have to follow.
                cloud: {
                  ...made,
                  ...(entry.mapRevision !== latest.mapRevision && {
                    pending: true,
                  }),
                },
              }));
              announce(session.id);
              await refresh(store, session.episodeId);
              stopLive();
              void syncCloud(store, session.id);
            }}
            onStop={() =>
              void attempt(async () => {
                stopLive();
                await store.updateMap(session.id, (entry) => ({
                  ...entry,
                  cloud: undefined,
                }));
                setCloudProblem(null);
                setCloudNote(null);
                setClash(null);
                await refresh(store, session.episodeId);
              })
            }
            onClose={() => setSharing(false)}
          />
        ) : null}
        {askingLiveName && !sharing && !clash ? (
          <LiveNameDialog
            onSave={(name) => {
              saveName(name);
              markLiveNameAsked();
              live.current?.link.setName(name);
              setAskingLiveName(false);
            }}
            onClose={() => {
              markLiveNameAsked();
              setAskingLiveName(false);
            }}
          />
        ) : null}
        {clash ? (
          <AlertDialog open>
            <AlertDialogContent className="w-115">
              <AlertDialogTitle>
                This map changed on another device
              </AlertDialogTitle>
              <AlertDialogDescription>
                It was edited there and here since this browser last saw the
                online copy. Pick the version to keep editing. The other is
                saved as a new map in this episode, or downloaded when the
                episode is full, so no work is lost.
              </AlertDialogDescription>
              <AlertDialogFooter>
                <Button
                  onClick={() => {
                    const theirs = clash;
                    setClash(null);
                    void attempt(async () => {
                      await session.saver.flush();
                      await keepAside(session.id, session.saver.map, "mine");
                      const saved = await store.updateMap(
                        session.id,
                        (entry) => ({
                          ...entry,
                          map: theirs.map,
                          mapRevision: entry.mapRevision + 1,
                          editedAt: Date.now(),
                          cloud: entry.cloud && {
                            ...entry.cloud,
                            revision: theirs.revision,
                            pending: undefined,
                          },
                        }),
                      );
                      if (!saved) return;
                      announce(saved.id);
                      if (sessionRef.current?.id !== saved.id) return;
                      session.saver.adopt(saved);
                      setDetails(detailsOf(saved));
                      for (const listener of externalListeners.current) {
                        listener(saved.map);
                      }
                      cloudSteps.current.goLive(store, saved);
                    });
                  }}
                >
                  Use the other device's
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    const theirs = clash;
                    setClash(null);
                    void attempt(async () => {
                      await keepAside(session.id, theirs.map, "theirs");
                      await store.updateMap(session.id, (entry) => ({
                        ...entry,
                        cloud: entry.cloud && {
                          ...entry.cloud,
                          revision: theirs.revision,
                          pending: true,
                        },
                      }));
                      await syncCloud(store, session.id);
                    });
                  }}
                >
                  Keep this one
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
        {mapDialog === "settings" && current ? (
          <MapDialog
            maps={maps}
            entry={current}
            game={game}
            onClose={() => setMapDialog(null)}
            onSubmit={(form) => updateMap(session.id, form)}
          />
        ) : null}
        {blockedLeave ? (
          <AlertDialog
            open
            onOpenChange={(open) => {
              if (!open) setBlockedLeave(null);
            }}
          >
            <AlertDialogContent className="w-115">
              <AlertDialogTitle>
                Your latest changes aren't saved
              </AlertDialogTitle>
              <AlertDialogDescription>
                {tooBigToKeep
                  ? `${tooBigToKeep} Stay and remove some to save it.`
                  : "Your browser couldn't store them. Download the map to keep a copy before you leave."}
              </AlertDialogDescription>
              <AlertDialogFooter>
                <Button onClick={() => setBlockedLeave(null)}>Stay here</Button>
                <Button
                  onClick={() => {
                    const leave = blockedLeave;
                    setBlockedLeave(null);
                    leave();
                  }}
                >
                  Leave without saving
                </Button>
                {tooBigToKeep ? null : (
                  <Button
                    variant="primary"
                    onClick={() =>
                      download(
                        mapFileName(details.name),
                        serializeMap({
                          ...session.saver.map,
                          name: details.name,
                        }),
                        "application/json",
                      )
                    }
                  >
                    Download map
                  </Button>
                )}
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
      </>
    );
  }

  if (episodePlay) {
    const [first] = episodePlay;
    return (
      <GameView
        map={first.map}
        title={first.title}
        slot={first.slot}
        par={first.par}
        episode={episodePlay}
        exit="episode"
        onExit={() => setEpisodePlay(null)}
      />
    );
  }

  if (wadPlay) {
    return (
      <GameView
        map={null}
        files={wadPlay.files}
        title={wadPlay.title}
        slot={slotName(wadPlay.files.warp, game.episodes > 0)}
        par={null}
        skill={wadPlay.skill}
        exit="maps"
        onExit={() => setWadPlay(null)}
      />
    );
  }

  if (playing) {
    const { entry, hosted } = playing;
    return (
      <GameView
        map={entry.map}
        title={entry.title}
        slot={entry.slot}
        par={entry.par}
        sky={entry.sky}
        coop={hosted?.session ?? null}
        exit="maps"
        onExit={endPlay}
      />
    );
  }

  if (view === "featured") {
    return (
      <>
        <FeaturedMaps
          sidebar={sidebar}
          message={message}
          onPlaySolo={(entry) => {
            setFeaturedId(entry.id);
            setPlaying({ entry, hosted: null });
          }}
          onPlayTogether={setLobby}
          onOpenCopy={openCopy}
          onPlayWad={(files) => void openWads(files)}
          onPlayGame={playGame}
          onOpenGame={() => sidebar.onCreateEpisode?.(game.label, "freedoom")}
          game={game}
          ownIwad={iwad?.own ?? false}
          onUseIwad={(file) => void adoptIwad(file)}
          onUseBundledIwad={() => void dropIwad()}
          resources={iwad?.resources.length ?? 0}
          onOpenTextures={() => setTexturesOpen(true)}
          selectedId={featuredId}
          onSelect={setFeaturedId}
        />
        {texturesOpen ? (
          <ResourcesDialog
            resources={iwad?.resources ?? []}
            onAdd={(files) => void addTextures(files)}
            onRemove={(id) => void removeResource(id)}
            onClose={() => setTexturesOpen(false)}
          />
        ) : null}
        {wadPick ? (
          <WadPlayDialog
            title={wadPick.title}
            summary={wadPick.summary}
            game={game}
            onPlay={(files, skill) => {
              setWadPlay({ title: wadPick.title, files, skill });
              setWadPick(null);
            }}
            onClose={() => setWadPick(null)}
          />
        ) : null}
        {lobby ? (
          <PlayTogether
            map={lobby.map}
            title={lobby.title}
            slot={lobby.slot}
            par={lobby.par}
            sky={lobby.sky}
            initialMode={lobby.mode === "deathmatch" ? "deathmatch" : "coop"}
            onStart={(hosted) => {
              setFeaturedId(lobby.id);
              setPlaying({ entry: lobby, hosted });
              setLobby(null);
            }}
            onClose={() => setLobby(null)}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      {wadImport?.episodeId === episode.id ? (
        <WadImportDialog
          fileName={wadImport.fileName}
          maps={wadImport.maps}
          leftOut={wadImport.leftOut}
          slots={wadImport.slots}
          game={game}
          onImport={(picked) =>
            void saveImported(wadImport.fileName, picked, wadImport.textures)
          }
          onClose={() => setWadImport(null)}
        />
      ) : null}
      {publishing?.kind === "episode" && publishing.id === episode.id ? (
        <PublishDialog
          kind="episode"
          title={episode.name}
          author={loadName()}
          maps={bySlot(maps)}
          dependencies={dependencies(bySlot(maps))}
          blocked={publishProblem(bySlot(maps))}
          onPublish={(form) =>
            publishLevels(bySlot(maps), "episode", form, () =>
              serializeEpisode({ ...episode, name: form.title }, maps),
            )
          }
          onClose={() => setPublishing(null)}
        />
      ) : null}
      {backingUp === episode.id ? (
        <BackupDialog
          name={episode.name}
          maps={bySlot(maps)}
          dependencies={dependencies(maps.filter((entry) => !entry.broken))}
          onDownload={() => void downloadBackup()}
          onClose={() => setBackingUp(null)}
        />
      ) : null}
      {buildingEpisode === episode.id ? (
        <EpisodeBuildDialog
          name={episode.name}
          maps={bySlot(maps)}
          game={game}
          context={context}
          onBuild={buildEpisode}
          onOpenMap={(entry) => {
            setBuildingEpisode(null);
            void openMap(entry);
          }}
          onClose={() => setBuildingEpisode(null)}
        />
      ) : null}
      <EpisodeHome
        sidebar={sidebar}
        episode={episode}
        maps={maps}
        game={game}
        context={context}
        message={message}
        onRenameEpisode={(name) =>
          void attempt(async () => {
            await store.putEpisode({ ...episode, name });
            await refresh(store, episodeIdRef.current);
          })
        }
        onDeleteEpisode={() =>
          void attempt(async () => {
            await store.deleteEpisode(episode.id);
            for (const entry of maps) void forgetPlaytest(entry.id);
            const [next] = await store.listEpisodes();
            selectEpisode(next.id);
            await store.setSetting(lastEpisodeKey, next.id);
            await refresh(store, next.id);
          })
        }
        onExportEpisode={exportEpisode}
        onImportEpisode={(file) => void importEpisode(file)}
        onImportFiles={(files) => void importFiles(files)}
        onBuildEpisode={() => setBuildingEpisode(episode.id)}
        onPublishEpisode={
          publishBase
            ? () => setPublishing({ kind: "episode", id: episode.id })
            : undefined
        }
        onPlayEpisode={() => void playEpisode(maps)}
        onOpenMap={(entry) => void openMap(entry)}
        isCreatingMap={mapDialog === "new"}
        onCreatingMapChange={(isOpen) => setMapDialog(isOpen ? "new" : null)}
        onCreateMap={createMap}
        onUpdateMap={(entry, form) => updateMap(entry.id, form)}
        onDuplicateMap={(entry) =>
          void attempt(async () => {
            const latest = await store.listMaps(entry.episodeId);
            const slot = freeSlots(latest, undefined, game)[0];
            if (!slot) {
              setMessage(`All ${slotCount(game)} map slots are in use.`);
              return;
            }
            await store.putMap(
              createMapEntry(
                entry.episodeId,
                slot,
                {
                  ...structuredClone(entry.map),
                  name: `${mapName(entry)} copy`,
                },
                entry,
              ),
            );
            await refresh(store, entry.episodeId);
          })
        }
        onReorderMaps={(order) =>
          attempt(async () => {
            await store.moveMaps(slotMoves(maps, order));
            await refresh(store, episodeIdRef.current);
          })
        }
        onDeleteMap={(entry) =>
          void attempt(async () => {
            await store.deleteMap(entry.id);
            void forgetPlaytest(entry.id);
            announce(entry.id);
            await refresh(store, entry.episodeId);
          })
        }
      />
    </>
  );
}

let openedStore: Promise<EpisodeStore> | null = null;

async function openPreparedStore() {
  openedStore ??= openEpisodeStore();
  try {
    return await prepared(await openedStore);
  } catch {
    const memory = createMemoryStore();
    openedStore = Promise.resolve(memory);
    return prepared(memory);
  }
}

async function prepared(store: EpisodeStore) {
  return { store, ready: await prepareEpisodes(store) };
}

function viewOfPath(): HomeView {
  return parseRoute(location.pathname).kind === "featured"
    ? "featured"
    : "episodes";
}

function knownFeatured(id: string | undefined) {
  return id !== undefined && featuredMaps.some((item) => item.id === id)
    ? id
    : null;
}

// A deleted map's last playtest goes with it.
function forgetPlaytest(mapId: string) {
  return clearPlaytest(mapId).catch(() => undefined);
}

function detailsOf(entry: EpisodeMap): SessionDetails {
  return {
    name: mapName(entry),
    slot: entry.slot,
    par: entry.par,
    music: entry.music,
    sky: entry.sky,
    intertext: entry.intertext,
    description: entry.description,
  };
}

// A co-op game can't survive a reload, so its history entry is marked.
function coopEntry() {
  return Boolean((history.state as { coop?: boolean } | null)?.coop);
}

function playable(map: GameMap) {
  if (validateMap(map).length > 0) return false;
  try {
    compileMap(map);
    return true;
  } catch {
    return false;
  }
}

async function episodeGame(list: EpisodeMap[], context: CheckContext) {
  const ordered = bySlot(list);
  if (ordered.length === 0) return null;
  const problems = await Promise.all(
    ordered.map((entry) =>
      entry.broken ? Promise.resolve(null) : checkBuild(entry),
    ),
  );
  const blocked = blockedOf(ordered, problems, context);
  return blocked.length > 0
    ? { problem: `Fix ${blocked.join(", ")} before playing.`, levels: [] }
    : { problem: null, levels: levelsOf(ordered) };
}

function blockedOf(
  ordered: EpisodeMap[],
  problems: (string | null | undefined)[],
  context: CheckContext,
) {
  return ordered
    .filter(
      (entry, index) =>
        mapStatus(entry, problems[index], context).kind === "error",
    )
    .map((entry) => entry.slot);
}

function levelsOf(ordered: EpisodeMap[]): Level[] {
  return ordered.map((entry) => ({
    map: entry.map,
    title: mapName(entry),
    slot: entry.slot,
    par: entry.par,
    music: entry.music,
    sky: entry.sky,
    intertext: entry.intertext,
    lumps: knownLumps(entry),
  }));
}

// The map a shared link names: the one this browser already keeps for it, or
// a new one in the episode last open. An edit link keeps the new map tied to
// the online copy, and a view link makes a copy of its own.
async function openShared(
  store: EpisodeStore,
  target: { id: string; secret?: string },
  episodeId: string,
  game?: GameInfo,
): Promise<EpisodeMap | string> {
  if (!cloudApi) return "This copy of Wadsmith has no server for online maps.";
  for (const episode of await store.listEpisodes()) {
    const known = (await store.listMaps(episode.id)).find(
      (entry) => entry.cloud?.id === target.id && !entry.broken,
    );
    if (!known) continue;
    if (!target.secret || known.cloud?.secret === target.secret) return known;
    if (known.cloud?.secret) continue;
    const upgraded = await store.updateMap(known.id, (entry) => ({
      ...entry,
      cloud: entry.cloud && { ...entry.cloud, secret: target.secret },
    }));
    return upgraded ?? "That map couldn't be opened.";
  }
  let online: Awaited<ReturnType<typeof cloudApi.read>>;
  try {
    online = await cloudApi.read(target.id);
  } catch (error) {
    return (error as Error).message;
  }
  if (!online) return "That shared map no longer exists.";
  const [slot] = freeSlots(await store.listMaps(episodeId), undefined, game);
  if (!slot) {
    return "This episode has no free slot for the shared map. Open another episode and try the link again.";
  }
  const entry = {
    ...createMapEntry(episodeId, slot, online.map),
    ...(target.secret && {
      cloud: {
        id: target.id,
        secret: target.secret,
        revision: online.revision,
      },
    }),
  };
  await store.putMap(entry);
  return entry;
}

function soloFeatured(id: string | undefined) {
  const entry = featuredMaps.find((item) => item.id === id);
  return entry && entry.mode !== "deathmatch" ? entry : null;
}

function problemOf(error: unknown, slot: string) {
  return getIsSlotConflict(error) ? `${slot} is already in use.` : saveFailure;
}

// A game IWAD becomes the game rather than something to play or import.
async function getIsIwad(file: File) {
  if (!/\.wad$/i.test(file.name)) return false;
  try {
    identifyIwad(file.name, new Uint8Array(await file.arrayBuffer()));
    return true;
  } catch {
    return false;
  }
}

function getIsImage(file: File) {
  return (
    file.type.startsWith("image/") ||
    /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name)
  );
}

function getHasMaps(file: GameFile) {
  try {
    return readLumps(file).some((lump) => getIsMapLump(lump.name));
  } catch {
    return false;
  }
}

function getHasOwnTextures(file: GameFile) {
  try {
    return getHasTextures(file.data);
  } catch {
    return false;
  }
}

function texturesMessage({
  images,
  flats,
  holed,
  wads,
  patches,
  skipped,
}: AddedTextures) {
  const parts: string[] = [];
  if (patches.length > 0) {
    parts.push(
      `${patches.join(", ")} added. Its numbered things are under Custom in Thing mode.`,
    );
  }
  const open = images.filter(
    (name) => holed.includes(name) && !flats.includes(name),
  );
  const listed = images.filter((name) => !open.includes(name));
  if (listed.length > 0) {
    parts.push(
      `${listed.join(", ")} ${listed.length === 1 ? "is" : "are"} in the texture picker under Custom.`,
    );
  }
  if (open.length > 0) {
    parts.push(
      `${open.join(", ")} ${open.length === 1 ? "has see-through parts, so it is" : "have see-through parts, so they are"} offered for open lines only.`,
    );
  }
  if (wads.length > 0) {
    parts.push(
      `${wads.join(", ")} ${wads.length === 1 ? "was" : "were"} added to the textures.`,
    );
  }
  for (const { name, reason } of skipped) {
    parts.push(`${name} was left out. ${reason}`);
  }
  return parts.join(" ") || "There was nothing to add.";
}

async function readGameFiles(picked: File[], skipped: string[] = []) {
  const files = await Promise.all(
    picked.map(async (file): Promise<GameFile[]> => {
      const data = new Uint8Array(await file.arrayBuffer());
      return getIsZip(data)
        ? unzip({ name: file.name, data }, skipped)
        : [{ name: file.name, data }];
    }),
  );
  return files.flat();
}

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const liveNameAskedKey = "wadsmith:live-name-asked";

function getWasLiveNameAsked() {
  try {
    return localStorage.getItem(liveNameAskedKey) === "1";
  } catch {
    return false;
  }
}

function markLiveNameAsked() {
  try {
    localStorage.setItem(liveNameAskedKey, "1");
  } catch {
    // Storage may be blocked.
  }
}

function missingText({ slot, textures, things }: MissingDependencies) {
  const parts = [
    ...(textures.length > 0
      ? [
          `${textures.length === 1 ? "texture" : "textures"} ${textures.join(", ")}`,
        ]
      : []),
    ...(things.length > 0
      ? [`${things.length === 1 ? "thing" : "things"} ${things.join(", ")}`]
      : []),
  ];
  return `${slot} uses ${parts.join(" and ")}, which this browser doesn't have.`;
}

// Why the online copy of a map that keeps its linedefs and sectors turned an
// edit away, naming the records in its way.
function graphDropNotice(reason: string, keys: string[]) {
  const named = describeGraphKeys(keys);
  const them = named || "the same records";
  if (reason === "clash") {
    return `Someone else changed ${them} first, so your edit was taken back.`;
  }
  if (reason === "taken") {
    return `Someone added ${them} at the same moment, so your edit was taken back.`;
  }
  if (reason === "broken") {
    return `That edit would have left ${them} on something someone else removed, so it was taken back.`;
  }
  if (reason === "stale") {
    return "The online copy restarted since that step, so it can't be undone any more.";
  }
  if (reason === "too-big") {
    return "That edit would make the map too big to keep online, so it was taken back.";
  }
  return named
    ? `The online copy turned away your edit to ${named}, so it was taken back.`
    : "The online copy turned an edit away, so it was taken back.";
}
