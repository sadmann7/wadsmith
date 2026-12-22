"use client";

import {
  announce,
  ariaKeyshortcuts,
  createLocalStorage,
  formatShortcut,
  matchesShortcut,
} from "@ui-sdk/core";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import {
  Bot,
  ChevronLeft,
  CircleCheck,
  CircleX,
  Ellipsis,
  Loader,
  Move,
  PanelRight,
  Play,
  Redo2,
  ScanEye,
  Share2,
  TriangleAlert,
  Undo2,
  Users,
  X,
} from "lucide-react";
import * as React from "react";

import type { ProblemScope } from "@/lib/editor/selection-problems";
import type { LivePatch, LivePeer, LiveSendOptions } from "@/lib/episodes/live";
import type {
  GameMap,
  LineActionKind,
  MapNote,
  Point,
  Sector,
  ThingCategory,
  ThingKind,
} from "@/lib/map/types";
import type { ImportedFrom } from "@/lib/wad/import-losses";

import { useTouchOnly } from "@/components/device-notice";
import { GameView, type PlayerSpot } from "@/components/play/play-panel";
import { type HostedGame, PlayTogether } from "@/components/play/play-together";
import { ThemeSubmenu } from "@/components/theme-menu";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KbdText } from "@/components/ui/kbd";
import {
  createMenuController,
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuContextTrigger,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import { Toggle, toggleVariants } from "@/components/ui/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useEditorKeys } from "@/hooks/use-editor-keys";
import { useInputMode } from "@/hooks/use-input-mode";
import { useIwad } from "@/hooks/use-iwad";
import { useMapChecks } from "@/hooks/use-map-checks";
import { usePlusKey } from "@/hooks/use-plus-key";
import { useThingPanel } from "@/hooks/use-thing-panel";
import { useVanillaLimits } from "@/hooks/use-vanilla-limits";
import { actForPerson, agentSession } from "@/lib/editor/agent";
import { agentStepSummary, deepDoorNotice } from "@/lib/editor/agent-actions";
import { getHasAgentCard, idleAgentSession } from "@/lib/editor/agent-session";
import {
  dropFragment,
  heldFragment,
  holdFragment,
  originOf,
} from "@/lib/editor/clipboard";
import {
  createEditHistory,
  type RestoredStep,
} from "@/lib/editor/edit-history";
import { endsFieldEdit, mapKeys, notTyping } from "@/lib/editor/field-keys";
import { keysIn } from "@/lib/editor/keymap";
import {
  parseLayout,
  type SavedLayout,
  serializeLayout,
  type ViewLayout,
} from "@/lib/editor/layout";
import {
  type MapTarget,
  normalizeControlClick,
  pointOfTarget,
  targetExists,
  targetForIssue,
  targetForKeys,
  targetForSurface,
  viewOfTarget,
  wallMiddle,
} from "@/lib/editor/map-target";
import {
  clearPlaytest,
  loadPlaytest,
  savePlaytest,
} from "@/lib/editor/playtests";
import { setSectionOpen } from "@/lib/editor/sections";
import { selectionHeading } from "@/lib/editor/selection-heading";
import {
  type EditorShortcut,
  editorShortcuts,
  shiftedKeys,
} from "@/lib/editor/shortcuts";
import { defaultGame, defaultSky, engineSlot } from "@/lib/engine/game";
import { texturesOf } from "@/lib/engine/iwad";
import { buildForPlay } from "@/lib/episodes/build-checks";
import { freeSlots, withComplevel } from "@/lib/episodes/episode-data";
import { joinOnMap, mergeOnMap } from "@/lib/graph/graph-edits";
import { convertToGraph, roomsBeforeConversion } from "@/lib/graph/model";
import { graphMapNote, landRoomEdit } from "@/lib/graph/room-edits";
import {
  floorTextures,
  getIsPlayerStart,
  thingCatalog,
  thingKinds,
  wallTextures,
} from "@/lib/map/catalog";
import {
  type CheckedIssue,
  fixIssue,
  issueText,
  storageCheck,
} from "@/lib/map/checks";
import {
  addExitSwitch,
  addNote,
  addPlayerStarts,
  addSwitch,
  defaultDoor,
  duplicateThings,
  freeWallAt,
  gridSize,
  gridSizes,
  landTeleport,
  removeNote,
  roomKeyPrefix,
  type RoomSide,
  setDoorTexture,
  setLinesTarget,
  setLineTarget,
  setRoomDoor,
  setRoomLift,
  setRoomWalls,
  shiftRooms,
  switchKeyPrefix,
  thingKeyPrefix,
  updateLine,
  updateLineSide,
  updateSector,
  updateSwitch,
  updateThings,
  wallKeyPrefix,
  withPlayerStart,
} from "@/lib/map/edit";
import {
  type CopiedPiece,
  copyParts,
  partKeys,
  pasteParts,
  pickedRooms,
  removeParts,
  selectedParts,
  type Transform,
  transformKeepingDoors,
} from "@/lib/map/fragment";
import {
  loopEdges,
  sectorAt,
  sectorLoops,
  sectorVertices,
  wallKey,
  wallOwners,
} from "@/lib/map/geometry";
import {
  describeLine,
  getIsTeleport,
  lineActions,
  switchTarget,
} from "@/lib/map/lines";
import { lineLinks, type MapLink, sectorLinks } from "@/lib/map/links";
import { gradient, gradientEnds, type SurfaceLook } from "@/lib/map/look";
import {
  paintWalls,
  setWallsAction,
  setWallsTag,
  updateWalls,
  updateWallSides,
} from "@/lib/map/many-lines";
import {
  keepRun,
  type PlaytestRun,
  type SavedPlaytest,
} from "@/lib/map/playtest";
import { rebaseEdit } from "@/lib/map/rebase-edit";
import { removeSelection } from "@/lib/map/remove-selection";
import { joinRooms } from "@/lib/map/reshape";
import { type DrawShape, polygonSides } from "@/lib/map/shapes";
import {
  type FindKind,
  findWallSurfaces,
  replaceFound,
  type ReplaceKind,
} from "@/lib/map/similar";
import { soundReach } from "@/lib/map/sound";
import { standingSpot } from "@/lib/map/standing";
import {
  MapFileError,
  maxFileBytes,
  parseMapFile,
  serializeMap,
  storageProblem,
  unsavedEdit,
} from "@/lib/map/storage";
import {
  describeSurface,
  paintSurface,
  parseSurface,
  surfaceKey,
} from "@/lib/map/surfaces";
import {
  alignWalls,
  countTexture,
  replaceTexture,
  type TextureKind,
} from "@/lib/map/texture-tools";
import { flatUse, wallUse } from "@/lib/map/textures";
import { newProblems } from "@/lib/map/validate";
import { addWallDoor, getIsSharedWall } from "@/lib/map/wall-door";
import {
  curveWalls,
  flipWalls,
  splitIntoSteps,
  stairRooms,
  swapWallSides,
} from "@/lib/map/wall-tools";
import { glideMs } from "@/lib/preview/glide";
import { SceneCamera } from "@/lib/preview/scene-camera";
import {
  sceneRendererFrom,
  type SceneRendererKind,
} from "@/lib/preview/scene-renderer";
import { createFlatAssets, readWadAssets } from "@/lib/wad/assets";
import { compileMap, type Lump } from "@/lib/wad/compile";
import {
  type CustomThings,
  customThingsOf,
  getUsesCustomThings,
  thingCategory,
  thingLabel,
} from "@/lib/wad/custom-things";
import { importIssues } from "@/lib/wad/import-losses";

import type {
  AgentReport,
  EditMode,
  MapGrab,
  MapTool,
  MapViewStatus,
  ZoomRequest,
} from "./map-editor";

import { AgentCard } from "./agent-card";
import { BuildDialog, mapFileName } from "./build-dialog";
import { MapContextMenu, selectionTransforms } from "./context-menu";
import { FindDialog } from "./find-dialog";
import { GradientPanel } from "./gradient-panel";
import {
  LineInspector,
  LinesInspector,
  RoomsInspector,
  SectorInspector,
  SwitchInspector,
  ThingInspector,
} from "./inspector";
import { MapCanvas } from "./map-canvas";
import { MapCheckSection, SelectionProblems } from "./map-check";
import { MapFocusContext } from "./map-focus";
import {
  MapHeader,
  type MapSettings,
  MapSettingsSection,
  SkillBalanceSection,
} from "./map-home";
import { type EpisodeEntry, MapSwitcher } from "./map-switcher";
import { type MapMode, MapTools, modeNames } from "./map-tools";
import { GridControls, ZoomControl } from "./map-view-controls";
import { type ModelChange, ModelDialog } from "./model-dialog";
import { NewMapPanel } from "./new-map-panel";
import { PlayerDock } from "./player-dock";
import { PlaytestPanel } from "./playtest-panel";
import { PrefabsDialog } from "./prefabs-dialog";
import {
  type DraftSource,
  SceneCanvas,
  type SceneView,
  startView,
} from "./scene-editor";
import { CurveDialog, StairsDialog } from "./shape-dialogs";
import { ShortcutSheet } from "./shortcut-sheet";
import { SoundPanel } from "./sound-panel";
import { SpeedTestDialog } from "./speed-test-dialog";
import { SurfacePanel } from "./surface-panel";
import { TexturePicker } from "./texture-picker";
import {
  defaultThingTab,
  ThingLibrary,
  ThingLibraryHandle,
  type ThingPick,
  withRecentThing,
} from "./thing-library";
import { TransformDialog } from "./transform-dialog";

const followTitle =
  "Move the 3D view to each room, wall or thing selected on the map";

const modeHints: Record<EditMode, string> = {
  vertices:
    "Drag a corner, a wall or a room to move it. Drag from empty space, or Shift-drag, to select a box.",
  lines:
    "Click a wall to change its textures or what it does. Drag a wall or a room to move it.",
  sectors:
    "Click a room to select it, and drag it to move it. Shift-click adds a room, and Shift-drag selects a box.",
  things:
    "Click a thing to select it, or pick one from the Things list to place it.",
};

const toolHints: Record<Exclude<MapTool, "select">, string> = {
  draw: "Click corners, or use arrows and Enter/Space; Enter on the first closes. Esc stops. A room against a wall shares corners.",
  line: "Click points in a room, or use arrows and Enter/Space; Enter finishes. Esc stops. A line holds a middle texture or action.",
  thing:
    "Click a floor to place it, or press Enter in 3D to place it ahead. Esc, or picking the thing again, stops placing.",
  switch:
    "Click a solid wall to add a switch, then drag from it to a door. Esc cancels.",
};

const shapeHints: Record<Exclude<DrawShape, "outline">, string> = {
  rectangle: "Click one corner, then the opposite one. Esc stops drawing.",
  polygon: "Click the middle, then where one corner goes. Esc stops drawing.",
  ellipse:
    "Click one corner of the box round it, then the opposite one. Esc stops drawing.",
  grid: "Click one corner, then the opposite one, for rooms about 128 across. Esc stops drawing.",
};

const noLinks: MapLink[] = [];
const noNotes: MapNote[] = [];
const zoomPresets = [0.5, 1, 2];

// The same ranges the inspector's fields keep a single room within.
const roomSides: RoomSide[] = ["north", "east", "south", "west"];

type SinglePane = Exclude<ViewLayout, "split">;

const thingCategoryLabels: Record<ThingCategory, string> = {
  start: "Start",
  enemy: "Enemy",
  item: "Item",
  key: "Key",
  decor: "Decor",
};

const savedLayout = createLocalStorage("wadsmith:layout");
// How long after the 3D view copies a look the page's copy event still
// belongs to it.
const lookCopyMs = 250;
// Below this width, two panes can't hold the map controls and a usable 3D view.
const narrowQuery = "(max-width: 1100px)";
// Below this width, the grid and zoom pill runs into the centered mode bar.
const wideMapWidth = 620;

interface GridSetting {
  size: number;
  snap: boolean;
  merge: boolean;
}

const savedGrid = createLocalStorage("wadsmith:grid");
const savedRenderer = createLocalStorage("wadsmith:scene-renderer");
const savedCamera = createLocalStorage("wadsmith:map-camera");
const noCallouts: { id: string; x: number; y: number; text: string }[] = [];

// A remote edit saves here without going out again. Others go out with the
// undo step they belong to.
export type SaveOptions = LiveSendOptions & { remote?: boolean };

export interface NavigationDrawer {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shortcut: string;
}

interface AppProps {
  isHomeEntry?: boolean;
  initialMap: GameMap;
  mapName: string;
  slot: string;
  par: number | null;
  music?: string;
  sky?: string;
  intertext?: string;
  description?: string;
  imported?: ImportedFrom;
  saveStatus: "saving" | "saved" | "failed" | "session";
  onSave: (map: GameMap, options?: SaveOptions) => void;
  watchExternal: (listener: (map: GameMap) => void) => () => void;
  // Edits other people make to the map at the same time, as patches.
  watchRemote?: (listener: (patch: LivePatch) => void) => () => void;
  // Everyone else editing the map, with where their pointers are.
  peers?: LivePeer[];
  // What happened with the map's online copy that the person should know.
  onlineNotice?: string | null;
  // The part of onlineNotice that lasts until the link is back.
  connectionNotice?: string | null;
  onPointer?: (at: Point | null) => void;
  onOpenEpisodes: () => void;
  navigation: (drawer: NavigationDrawer) => React.ReactNode;
  onNewMap: () => void;
  onMapSettings: () => void;
  // An agent named the map, which then goes through its settings.
  onRename?: (name: string) => void;
  onShare?: () => void;
  onPublish?: () => void;
  // Why the map can't switch between rooms and linedefs here, if it can't.
  modelBlocked?: string | null;
  // Whether others edit this map's linedefs and sectors at the same time.
  isGraphShared?: boolean;
  // Saves the map's slot, par, sky, music and texts, or says why it can't.
  onSettingsChange: (patch: Partial<MapSettings>) => Promise<string | null>;
  playing: boolean;
  onPlayingChange: (playing: boolean, coop: boolean) => void;
  episode: {
    name: string;
    maps: EpisodeEntry[];
    currentId: string;
    canAddMap: boolean;
    onOpenMap: (id: string) => void;
  };
}

interface PlayedGame {
  map: GameMap;
  lumps?: Lump[] | null;
  coop: HostedGame | null;
  // Started where the 3D camera stood and not at the player start.
  fromCamera?: boolean;
}

const saveLabels: Record<AppProps["saveStatus"], string> = {
  saving: "Saving…",
  saved: "Saved in this browser",
  failed: "Not saved: storage is unavailable",
  session: "Browser storage is off: saved for this session only",
};

interface SelectionGroup {
  mode: EditMode;
  keys: string[];
  sector: string | null;
}

export function EditorScreen({
  isHomeEntry,
  initialMap,
  mapName,
  slot,
  par,
  music,
  sky,
  intertext,
  description = "",
  imported,
  saveStatus,
  onSave,
  watchExternal,
  watchRemote,
  peers,
  onlineNotice,
  connectionNotice,
  onPointer,
  onOpenEpisodes,
  navigation,
  onNewMap,
  onMapSettings,
  onRename,
  onShare,
  onPublish,
  modelBlocked,
  isGraphShared = false,
  onSettingsChange,
  playing,
  onPlayingChange,
  episode,
}: AppProps) {
  useInputMode();
  const [map, setMap] = React.useState(initialMap);
  // The map as last shown, which a remote edit lands on before the next
  // render.
  const mapRef = React.useRef(initialMap);
  const agentEdit = React.useRef<number | undefined>(undefined);
  const isPersonActing = React.useRef(false);
  const [tool, setTool] = React.useState<MapTool>(() =>
    initialMap.sectors.length === 0 && loadLayout().view !== "scene"
      ? "draw"
      : "select",
  );
  const [gridSetting, setGridSetting] = React.useState(loadGrid);
  // Snapping off still lands on whole units, which is all the engine stores.
  const grid = gridSetting.snap ? gridSetting.size : 1;
  const changeGrid = (next: GridSetting) => {
    setGridSetting(next);
    savedGrid.set(JSON.stringify(next));
  };
  const stepGrid = (direction: 1 | -1) => {
    const at = gridSizes.indexOf(
      gridSetting.size as (typeof gridSizes)[number],
    );
    const next = gridSizes[at + direction];
    if (next !== undefined)
      changeGrid({ ...gridSetting, size: next, snap: true });
  };
  const [recentThings, setRecentThings] = React.useState<ThingPick[]>([
    { kind: "imp" },
  ]);
  const { kind: thingKind, type: thingType } = recentThings[0] ?? {
    kind: "imp",
  };
  const pickThing = (pick: ThingPick) =>
    setRecentThings((recent) => withRecentThing(recent, pick));
  const [activeSector, setActiveSector] = React.useState<string | null>(null);
  const [selection, setSelection] = React.useState<string[]>([]);
  const [game, setGame] = React.useState<PlayedGame | null>(() =>
    playing ? { map: initialMap, coop: null } : null,
  );
  const [followed, setFollowed] = React.useState(playing);
  const [coopLobby, setCoopLobby] = React.useState(false);
  if (followed !== playing) {
    setFollowed(playing);
    setGame(playing ? (game ?? { map, coop: null }) : null);
  }
  // The last playtest of this map, and whether the map shows it.
  const [playtest, setPlaytest] = React.useState<SavedPlaytest | null>(null);
  const [showTrail, setShowTrail] = React.useState(true);
  const mapId = episode.currentId;
  React.useEffect(() => {
    let stale = false;
    void loadPlaytest(mapId).then((saved) => {
      if (!stale && saved) setPlaytest((current) => current ?? saved);
    });
    return () => {
      stale = true;
    };
  }, [mapId]);
  const hosted = game?.coop ?? null;
  React.useEffect(() => () => hosted?.close(), [hosted]);
  const [mapVersion, setMapVersion] = React.useState(0);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [sound, setSound] = React.useState<{
    doorsOpen: boolean;
    floorsMoved: boolean;
  } | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const [notice, setNotice] = React.useState("");
  const [undoToast, setUndoToast] = React.useState<{
    id: number;
    text: string;
  } | null>(null);
  const undoToastTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(undoToastTimer.current), []);
  const showUndoToast = (text: string) => {
    clearTimeout(undoToastTimer.current);
    setUndoToast((current) => ({ id: (current?.id ?? 0) + 1, text }));
    announce(text);
    undoToastTimer.current = setTimeout(() => setUndoToast(null), 2600);
  };
  const undoToastPill = undoToast ? (
    <div
      key={undoToast.id}
      aria-hidden="true"
      data-slot="undo-toast"
      className="pointer-events-none absolute bottom-16 left-1/2 z-20 -translate-x-1/2 rounded-full border border-border bg-popover px-3 py-1.5 text-xs font-medium whitespace-nowrap text-foreground shadow-md"
    >
      {undoToast.text}
    </div>
  ) : null;
  const [isNudgingTextures, setIsNudgingTextures] = React.useState(false);
  const [refusal, setRefusal] = React.useState<{
    status: string;
    at: number;
  } | null>(null);
  const refusedNotice = React.useRef("");
  const clearRefusal = React.useCallback(() => {
    const refused = refusedNotice.current;
    refusedNotice.current = "";
    setRefusal(null);
    if (refused) setNotice((current) => (current === refused ? "" : current));
  }, []);
  // A dialog opened from a room's menu keeps what the menu worked on, which
  // the selection alone may not say once the menu has closed.
  const [transforming, setTransforming] = React.useState<string[] | null>(null);
  const [finding, setFinding] = React.useState(false);
  const [foundSelection, setFoundSelection] = React.useState<{
    keys: string[];
    sector: string | null;
    notice: string;
    surfaces: string[] | null;
  } | null>(null);
  const [curving, setCurving] = React.useState<string[] | null>(null);
  const [stairs, setStairs] = React.useState<string[] | null>(null);
  const [replacing, setReplacing] = React.useState<{
    kind: TextureKind;
    from: string;
  } | null>(null);
  // The look last picked up, from a wall's menu on the map or by copying a
  // surface in the 3D view.
  const [look, setLook] = React.useState<SurfaceLook | null>(null);
  const lookCopy = React.useRef({ texture: "", at: -Infinity });
  // Whether a piece was copied after the look, so the 3D view's paste key
  // pastes the piece and not the look.
  const [pieceNewer, setPieceNewer] = React.useState(false);
  const [scenePicked, setScenePicked] = React.useState<string[]>([]);
  const [sceneView, setSceneView] = React.useState<SceneView>(startView);
  const [sceneRenderer, setSceneRenderer] =
    React.useState<SceneRendererKind>(loadRenderer);
  const changeRenderer = (next: SceneRendererKind) => {
    setSceneRenderer(next);
    savedRenderer.set(next);
  };
  const [showCamera, setShowCamera] = React.useState(loadShowCamera);
  const changeShowCamera = (next: boolean) => {
    setShowCamera(next);
    savedCamera.set(next ? "shown" : "hidden");
  };
  const handleCanvasFindCamera = React.useCallback(() => {
    setShowCamera(true);
    savedCamera.set("shown");
  }, []);
  const [drawShape, setDrawShape] = React.useState<DrawShape>("outline");
  const [drawSides, setDrawSides] = React.useState(8);
  const [prefabsAt, setPrefabsAt] = React.useState<{
    point: Point | null;
    selected: GameMap | null;
  } | null>(null);
  const viewStatus = React.useRef<MapViewStatus | null>(null);
  const [initialLayout] = React.useState(loadLayout);
  const [layout, setLayout] = React.useState(initialLayout.view);
  const [findCameraRequest, setFindCameraRequest] = React.useState(0);
  const [fitRequest, setFitRequest] = React.useState(0);
  const [fitSelectionRequest, setFitSelectionRequest] = React.useState(0);
  const [zoomRequest, setZoomRequest] = React.useState<ZoomRequest | null>(
    null,
  );
  const [selectAllRequest, setSelectAllRequest] = React.useState<{
    id: number;
    invert: boolean;
  } | null>(null);
  const [groups, setGroups] = React.useState<Record<string, SelectionGroup>>(
    {},
  );
  const [lastPrefab, setLastPrefab] = React.useState<GameMap | null>(null);
  const [focusRequest, setFocusRequest] = React.useState<{
    id: number;
    point: Point;
  } | null>(null);
  const [drawRequest, setDrawRequest] = React.useState<{
    id: number;
    point: Point;
  } | null>(null);
  const [menu] = React.useState(() => createMenuController());
  const [menubarMenus] = React.useState(() => [
    createMenuController(),
    createMenuController(),
    createMenuController(),
    createMenuController(),
  ]);
  const menubarTriggers = React.useRef<(HTMLButtonElement | null)[]>([]);
  const [menubarIndex, setMenubarIndex] = React.useState(0);
  const moveMenubar = (next: number, open: boolean) => {
    const count = menubarMenus.length;
    const target = ((next % count) + count) % count;
    if (open) {
      menubarTriggers.current[target]?.focus();
      setMenubarIndex(target);
      for (let i = 0; i < count; i += 1) {
        if (i !== target && menubarMenus[i].isOpen()) menubarMenus[i].close();
      }
      void menubarMenus[target].open({ focus: "first" });
    } else {
      setMenubarIndex(target);
      menubarTriggers.current[target]?.focus();
    }
  };
  const onMenubarTriggerKeyDown =
    (index: number) => (event: React.KeyboardEvent) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        moveMenubar(index + 1, false);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        moveMenubar(index - 1, false);
      } else if (event.key === "Home") {
        event.preventDefault();
        moveMenubar(0, false);
      } else if (event.key === "End") {
        event.preventDefault();
        moveMenubar(menubarMenus.length - 1, false);
      }
    };
  const onMenubarContentKeyDown =
    (index: number) => (event: React.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || !event.currentTarget.contains(target)) return;
      if (event.key === "ArrowRight") {
        if (target.closest('[aria-haspopup="menu"]')) return;
        event.preventDefault();
        moveMenubar(index + 1, true);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        moveMenubar(index - 1, true);
      }
    };
  const onMenubarTriggerHover = (index: number) => () => {
    const openIndex = menubarMenus.findIndex((controller) =>
      controller.isOpen(),
    );
    if (openIndex >= 0 && openIndex !== index) moveMenubar(index, true);
  };
  const [menuTarget, setMenuTarget] = React.useState<MapTarget | null>(null);
  const [menuScope, setMenuScope] = React.useState<"map" | "scene">("map");
  const menuTargetRef = React.useRef<MapTarget | null>(null);
  const menuOpen = React.useRef(false);
  const [contextMenuOpen, setContextMenuOpen] = React.useState(false);
  const [building, setBuilding] = React.useState(false);
  const [modelChange, setModelChange] = React.useState<ModelChange | null>(
    null,
  );
  const [showShortcuts, setShowShortcuts] = React.useState(false);
  const [isSpeedTesting, setIsSpeedTesting] = React.useState(false);
  const [draftCorners, setDraftCorners] = React.useState<Point[]>([]);
  const [showDock, setShowDock] = React.useState(initialLayout.dock);
  const [isDockCollapsed, setIsDockCollapsed] = React.useState(
    initialLayout.isDockCollapsed,
  );
  const [isPanelCollapsed, setIsPanelCollapsed] = React.useState(
    initialLayout.isPanelCollapsed,
  );
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(false);
  const [editMode, setEditMode] = React.useState<EditMode>("vertices");
  const pointerStatus = React.useRef<HTMLSpanElement>(null);
  const zoomStatus = React.useRef<HTMLSpanElement>(null);
  const [mapPane, setMapPane] = React.useState<HTMLElement | null>(null);
  const [isMapWide, setIsMapWide] = React.useState(false);
  const mapCheck = React.useRef<HTMLDivElement>(null);
  const splitSizes = React.useRef(initialLayout.sizes);
  const hoveredPane = React.useRef<SinglePane | null>(null);
  const focusedPane = React.useRef<SinglePane>("map");
  const mapPointer = React.useRef<{ clientX: number; clientY: number } | null>(
    null,
  );
  const [lookAtRequest, setLookAtRequest] = React.useState<{
    id: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const narrow = React.useSyncExternalStore(subscribeNarrow, getIsNarrow);
  const touchOnly = useTouchOnly();
  const visibleLayout = narrow && layout === "split" ? "map" : layout;
  const [surface, setSurface] = React.useState<string | null>(null);
  const [drafts] = React.useState(createDraftChannel);
  const [grabs] = React.useState(createGrabChannel);
  const [camera] = React.useState(() => new SceneCamera(initialMap));
  const [history] = React.useState(() =>
    createEditHistory({ limit: 200, groupDelay: 500 }),
  );
  const [undoable, setUndoable] = React.useState(() => ({
    undo: false,
    redo: false,
    done: history.getDoneIds(),
  }));
  const syncUndoable = React.useCallback(
    () =>
      setUndoable({
        undo: history.canUndo(),
        redo: history.canRedo(),
        done: history.getDoneIds(),
      }),
    [history],
  );

  const iwad = useIwad();
  const shortcutKeys = useEditorKeys();
  const assets = React.useMemo(() => {
    if (!iwad) return createFlatAssets();
    try {
      return readWadAssets(iwad.data, texturesOf(iwad).resources);
    } catch {
      return createFlatAssets();
    }
  }, [iwad]);
  const iwadGame = iwad?.game ?? defaultGame;
  const customThings = React.useMemo(
    () => customThingsOf(iwad ? texturesOf(iwad).resources : []),
    [iwad],
  );
  const customSprites = React.useMemo(
    () =>
      new Map([...customThings].map(([type, thing]) => [type, thing.sprite])),
    [customThings],
  );
  const placingType = thingKind === "custom" ? thingType : undefined;
  const placingLabel = thingLabel(
    { kind: thingKind, type: placingType },
    customThings,
  );
  const context = React.useMemo(
    () => ({
      game: iwad?.game,
      names: iwad ? assets.names : undefined,
      custom: customThings,
    }),
    [assets, customThings, iwad],
  );
  // Doom II's things don't exist in a Doom 1 game.
  const placeable = iwadGame.doom2
    ? thingKinds
    : thingKinds.filter((kind) => !thingCatalog[kind].doom2);
  const limits = useVanillaLimits(map);
  const limitIssues = limits.issues;
  const mapChecks = useMapChecks(map, context);
  const isChecking = mapChecks === null;
  const checkedMap = mapChecks?.map ?? null;
  const storageIssue = React.useMemo(() => storageCheck(map), [map]);
  const hasCustomThings = getUsesCustomThings([map]);
  const sourceIssues = React.useMemo(
    () =>
      importIssues(imported, { par, music, sky }, hasCustomThings, (target) =>
        Boolean(targetForIssue(map, target)),
      ),
    [imported, par, music, sky, hasCustomThings, map],
  );
  const checks = React.useMemo(
    () => [
      ...(storageIssue ? [storageIssue] : []),
      ...(mapChecks?.issues ?? []),
      ...limitIssues,
      ...sourceIssues,
    ],
    [storageIssue, mapChecks, limitIssues, sourceIssues],
  );
  // A join fix reshapes rooms, too slow to redo on every render of a big map.
  const shownChecks = React.useMemo(
    () =>
      checks.slice(0, 8).map((issue) => ({
        issue,
        fixed: checkedMap ? fixIssue(checkedMap, issue) : null,
      })),
    [checkedMap, checks],
  );
  const checkRows = shownChecks.map((check) => ({
    ...check,
    canShow: Boolean(
      (check.issue.target && targetForIssue(map, check.issue.target)) ||
      check.issue.view,
    ),
  }));
  const issues = checks.filter((issue) => issue.severity === "error");
  const canPlay = checkedMap === map && issues.length === 0;
  const tooBig = saveStatus === "failed" ? storageProblem(map) : null;
  const errorSummary = `${issues.length} ${issues.length === 1 ? "error" : "errors"}`;
  const warningCount = checks.length - issues.length;
  const checkSummary =
    checks.length === 0
      ? "No problems"
      : [
          issues.length > 0 ? errorSummary : null,
          warningCount > 0
            ? `${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`
            : null,
        ]
          .filter(Boolean)
          .join(" · ");
  const mapStatus =
    issues.length > 0 ? errorSummary : isChecking ? "Checking…" : "Ready";
  const callouts = React.useMemo(() => {
    const next = checks
      .filter((issue) => issue.severity === "error")
      .slice(0, 5)
      .flatMap((issue) => {
        const target = issue.target ? targetForIssue(map, issue.target) : null;
        const point = target ? pointOfTarget(map, target) : null;
        return point
          ? [{ id: issue.id, ...point, text: issueText(issue).title }]
          : [];
      });
    return next.length > 0 ? next : noCallouts;
  }, [checks, map]);
  const sector = map.sectors.find((item) => item.id === activeSector);
  const selectedThingKey = selection.find((key) =>
    key.startsWith(thingKeyPrefix),
  );
  const thing = map.things.find(
    (item) => `${thingKeyPrefix}${item.id}` === selectedThingKey,
  );
  const selectedThings = map.things.filter((item) =>
    selection.includes(`${thingKeyPrefix}${item.id}`),
  );

  const selectedSwitch = map.switches.find((item) =>
    selection.includes(`${switchKeyPrefix}${item.id}`),
  );
  const doors = map.sectors.filter((item) => item.door || item.lift);

  const showMap = (next: GameMap, sent?: LiveSendOptions) => {
    clearRefusal();
    mapRef.current = next;
    setMap(next);
    onSave(next, sent);
    syncUndoable();
  };

  const refuseGraphEdit = (problem: string) => {
    refusedNotice.current = problem;
    setNotice(problem);
    setRefusal({ status: "Nothing changed.", at: performance.now() });
  };

  const commit = (
    edited: GameMap,
    group?: string,
    { label, ...options }: { isModelChange?: boolean; label?: string } = {},
  ) => {
    // An edit is made from the map as last drawn. When another landed since,
    // in the same press or from someone else, this one goes on top of it.
    const rebased =
      mapRef.current === map ? edited : rebaseEdit(map, edited, mapRef.current);
    const landed = landRoomEdit(mapRef.current, rebased, options);
    if ("problem" in landed) {
      refuseGraphEdit(landed.problem);
      return false;
    }
    const next = landed.map;
    const refused = unsavedEdit(mapRef.current, next);
    if (refused) {
      refusedNotice.current = refused;
      setNotice(refused);
      setRefusal({
        status: storageProblem(mapRef.current)
          ? "Too big to save. Remove some first."
          : "Too big to save, so nothing changed.",
        at: performance.now(),
      });
      return false;
    }
    // The person's own edit ends what a browser agent was doing.
    agentSession.endRequest();
    const step = history.record(mapRef.current, next, { group, label });
    showMap(next, step === undefined ? undefined : { step });
    return true;
  };

  const restore = (
    step: RestoredStep | undefined,
    verb?: "Undid" | "Redid",
  ) => {
    syncUndoable();
    if (!step) return;
    showMap(step.map, step.sent);
    setSelection([]);
    if (verb) showUndoToast(`${verb}: ${step.label}`);
  };
  const takeStep = (verb: "Undid" | "Redid") => {
    const options = {
      isModelFixed: Boolean(modelBlocked),
      isShared: isGraphShared,
    };
    const found =
      verb === "Undid"
        ? history.undoStep(mapRef.current, options)
        : history.redoStep(mapRef.current, options);
    if (found?.isRefused) {
      if (modelBlocked) setNotice(modelBlocked);
      return;
    }
    restore(found, verb);
  };
  const undo = () => takeStep("Undid");
  const redo = () => takeStep("Redid");

  const clearSelection = () => {
    setSurface(null);
    setActiveSector(null);
    setSelection([]);
    setScenePicked([]);
  };

  const selectedThingIds = selection
    .filter((key) => key.startsWith(thingKeyPrefix))
    .map((key) => key.slice(thingKeyPrefix.length));
  const selectedWalls = selection
    .filter((key) => key.startsWith(wallKeyPrefix))
    .map((key) => key.slice(wallKeyPrefix.length))
    .filter((wall) => wall.split("|").every((id) => map.vertices[id]));
  const activeFound =
    foundSelection &&
    foundSelection.keys.length === selection.length &&
    foundSelection.keys.every((key, index) => key === selection[index]) &&
    (foundSelection.keys.length > 0 || foundSelection.sector === activeSector)
      ? foundSelection
      : null;
  const matchedWallSurfaces = activeFound?.surfaces ?? null;
  const shownNotice = notice || activeFound?.notice || "";

  // The rooms and things the selection stands for, which copy, cut, paste
  // and the transforms work on.
  // A selected wall isn't its room, and a room left active in another mode
  // isn't what that mode works on. A room's own menu works on that room.
  const pickedRoom =
    contextMenuOpen && menuTarget?.kind === "room"
      ? menuTarget.sector
      : (editMode === "vertices" || editMode === "sectors") &&
          (surface ? parseSurface(surface)?.kind !== "wall" : true)
        ? activeSector
        : null;
  const { parts, canCopy, transformKeys } = React.useMemo(() => {
    const parts = selectedParts(map, selection, pickedRoom);
    const picked = new Set(parts.things);
    return {
      parts,
      canCopy:
        parts.sectors.length > 0 ||
        map.things.some(
          (item) => picked.has(item.id) && !getIsPlayerStart(item.kind),
        ),
      transformKeys: [
        ...new Set([
          ...selection.flatMap((key) =>
            key.startsWith(wallKeyPrefix)
              ? key.slice(wallKeyPrefix.length).split("|")
              : map.vertices[key] || key.startsWith(thingKeyPrefix)
                ? [key]
                : [],
          ),
          ...partKeys(map, parts),
        ]),
      ],
    };
  }, [map, pickedRoom, selection]);

  // The rooms picked themselves, without the rooms drawn inside them, which
  // the inspector edits together.
  const selectedRooms = React.useMemo(() => {
    const picked = pickedRooms(map, selection, pickedRoom);
    return map.sectors.filter((item) => picked.includes(item.id));
  }, [map, pickedRoom, selection]);

  const selectPasted = (keys: string[]) => {
    setSurface(null);
    setActiveSector(null);
    setSelection(keys);
  };

  const pasteFragment = (piece: CopiedPiece | null, at: Point | null) => {
    const pasted =
      piece &&
      pasteParts(
        map,
        piece.fragment,
        at,
        grid,
        piece.origin === originOf(episode.currentId),
      );
    if (!pasted) {
      setNotice("There is nothing to paste. Copy a room or a thing first.");
      return;
    }
    setNotice("");
    if (commit(pasted.map)) selectPasted(pasted.keys);
  };

  // Under the pointer when it is over the map, and in the middle of the view
  // otherwise.
  const pastePoint = () => {
    const status = viewStatus.current;
    if (!status) return null;
    return (
      status.pointer ?? {
        x: (status.view.left + status.view.right) / 2,
        y: (status.view.top + status.view.bottom) / 2,
      }
    );
  };

  const cutFragment = (fragment: GameMap) => {
    commit(
      removeParts(map, {
        sectors: parts.sectors,
        things: fragment.things.map((item) => item.id),
      }),
    );
    selectPasted([]);
  };

  const copySelection = (cut: boolean) => {
    const fragment = copyParts(map, parts);
    if (!fragment) return;
    const text = holdFragment(fragment, episode.currentId);
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    setPieceNewer(true);
    if (cut) cutFragment(fragment);
  };

  const duplicateSelection = () => {
    const fragment = parts.sectors.length > 0 ? copyParts(map, parts) : null;
    if (fragment) {
      pasteFragment({ fragment, origin: originOf(episode.currentId) }, null);
      return;
    }
    const copies = duplicateThings(map, selectedThingIds);
    if (copies.ids.length === 0 || !commit(copies.map)) return;
    selectPasted(copies.ids.map((id) => `${thingKeyPrefix}${id}`));
  };

  const transformSelection = (steps: Transform[], keys = transformKeys) => {
    if (keys.length === 0 || steps.length === 0) return;
    const {
      map: next,
      problems,
      warnings,
      stranded,
    } = transformKeepingDoors(map, keys, steps, grid, context);
    if (!next) {
      setNotice(
        "That would press two corners of a room together, or change nothing.",
      );
      return;
    }
    const [problem] = problems;
    if (problem) {
      setNotice(`That would give the map a new problem. ${problem.message}`);
      return;
    }
    const doors = map.sectors
      .filter((sector) => stranded.includes(sector.id))
      .map((sector) => sector.name);
    setNotice(
      [
        doors.length === 0
          ? ""
          : `${new Intl.ListFormat("en").format(doors)} couldn't move with the room, so ${doors.length === 1 ? "its depth" : "their depths"} changed.`,
        warnings[0]
          ? `That gave the map a new warning. ${warnings[0].message}`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
    if (!commit(next)) return;
    // Corners that met others on the way are gone, and so are the walls and
    // rooms they ended.
    setSelection(
      selection.filter(
        (key) =>
          next.vertices[key] ||
          key.startsWith(thingKeyPrefix) ||
          key.startsWith(switchKeyPrefix) ||
          (key.startsWith(wallKeyPrefix) &&
            key
              .slice(wallKeyPrefix.length)
              .split("|")
              .every((id) => next.vertices[id])) ||
          (key.startsWith(roomKeyPrefix) &&
            next.sectors.some(
              (sector) => `${roomKeyPrefix}${sector.id}` === key,
            )),
      ),
    );
  };

  // Copy and cut go through the browser's own events, so the piece lands on
  // the system clipboard without asking, and text selected on the page still
  // copies as text.
  const onClipboard = React.useEffectEvent((event: ClipboardEvent) => {
    if (
      !notTyping() ||
      document.activeElement?.closest('[role="dialog"]') ||
      document.querySelector(".game-stage")
    ) {
      return;
    }
    // A look copied in the 3D view a moment ago takes the clipboard, so a
    // piece copied before it can no longer be pasted over it.
    if (
      event.type === "copy" &&
      performance.now() - lookCopy.current.at < lookCopyMs &&
      document.activeElement?.closest(".scene")
    ) {
      event.preventDefault();
      event.clipboardData?.setData("text/plain", lookCopy.current.texture);
      dropFragment();
      return;
    }
    if (event.type === "paste") {
      const fragment = heldFragment(event.clipboardData?.getData("text/plain"));
      if (!fragment) return;
      event.preventDefault();
      pasteFragment(fragment, pastePoint());
      return;
    }
    // Text selected elsewhere on the page copies as text, unless the map is
    // what has the focus.
    if (
      window.getSelection()?.toString() &&
      !document.activeElement?.closest('[aria-roledescription="map editor"]')
    ) {
      return;
    }
    const fragment = copyParts(map, parts);
    if (!fragment) return;
    event.preventDefault();
    event.clipboardData?.setData(
      "text/plain",
      holdFragment(fragment, episode.currentId),
    );
    setPieceNewer(true);
    if (event.type === "cut") cutFragment(fragment);
  });

  React.useEffect(() => {
    const kinds = ["copy", "cut", "paste"] as const;
    for (const kind of kinds) window.addEventListener(kind, onClipboard);
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, onClipboard);
    };
  }, []);

  useShortcut(shortcutKeys.undo, undo, shortcut("undo", notTyping));
  useShortcut(shortcutKeys.redo, redo, shortcut("redo", notTyping));
  useShortcut(
    shortcutKeys.duplicate,
    duplicateSelection,
    shortcut(
      "duplicate",
      () =>
        notTyping() &&
        (selectedThingIds.length > 0 || parts.sectors.length > 0),
    ),
  );
  const canTransform = () => modeKeys() && transformKeys.length > 0;
  useShortcut(
    shortcutKeys.rotateRight,
    () => transformSelection([{ kind: "rotate", degrees: 90 }]),
    shortcut("rotateRight", canTransform),
  );
  useShortcut(
    shortcutKeys.rotateLeft,
    () => transformSelection([{ kind: "rotate", degrees: -90 }]),
    shortcut("rotateLeft", canTransform),
  );
  useShortcut(
    shortcutKeys.flipAcross,
    () => transformSelection([{ kind: "mirror", axis: "horizontal" }]),
    shortcut("flipAcross", canTransform),
  );
  useShortcut(
    shortcutKeys.flipOver,
    () => transformSelection([{ kind: "mirror", axis: "vertical" }]),
    shortcut("flipOver", canTransform),
  );

  // What a search found, selected in the mode that works on it.
  const selectFound = (kind: FindKind, keys: string[], value: string) => {
    const foundNotice = `Selected ${keys.length} ${keys.length === 1 ? "match" : "matches"}.`;
    setNotice("");
    if (kind === "wall" || kind === "action") {
      setEditMode("lines");
      const [first] = keys;
      const wall = first?.slice(wallKeyPrefix.length);
      const owner = wall ? wallOwners(map).get(wall)?.[0] : undefined;
      setSurface(
        wall && owner
          ? surfaceKey({ kind: "wall", sector: owner.id, wall, part: "middle" })
          : null,
      );
      setActiveSector(owner?.id ?? null);
      setSelection(keys);
      setFoundSelection({
        keys,
        sector: owner?.id ?? null,
        notice: foundNotice,
        surfaces: kind === "wall" ? findWallSurfaces(map, value) : null,
      });
      return;
    }
    setSurface(null);
    if (kind === "thing") {
      setEditMode("things");
      setActiveSector(null);
      setSelection(keys);
      setFoundSelection({
        keys,
        sector: null,
        notice: foundNotice,
        surfaces: null,
      });
      return;
    }
    setEditMode("sectors");
    // One room on its own is the active room, which the inspector edits.
    if (keys.length === 1) {
      const sectorId = keys[0].slice(roomKeyPrefix.length);
      setSelection([]);
      setActiveSector(sectorId);
      setFoundSelection({
        keys: [],
        sector: sectorId,
        notice: foundNotice,
        surfaces: null,
      });
      return;
    }
    setActiveSector(null);
    setSelection(keys);
    setFoundSelection({
      keys,
      sector: null,
      notice: foundNotice,
      surfaces: null,
    });
  };
  const applyFindReplace = (kind: ReplaceKind, from: string, to: string) => {
    const replaced = replaceFound(map, kind, from, to);
    if (replaced.surfaces === 0 || !commit(replaced.map)) return;
    setFoundSelection(null);
    selectNewSwitches(replaced.map);
    const labelOf = (value: string) => {
      if (kind === "thing") {
        if (value.startsWith("custom:")) {
          const type = Number(value.slice("custom:".length));
          return customThings.get(type)?.name ?? `Thing ${type}`;
        }
        return thingCatalog[value as ThingKind]?.label ?? value;
      }
      if (kind === "action") {
        if (value === "none") return "Nothing";
        if (value.startsWith("raw:")) return `Special ${value.slice(4)}`;
        return lineActions[value as LineActionKind]?.label ?? value;
      }
      return value;
    };
    const unit =
      kind === "wall"
        ? replaced.surfaces === 1
          ? "surface"
          : "surfaces"
        : kind === "floor"
          ? replaced.surfaces === 1
            ? "floor"
            : "floors"
          : kind === "ceiling"
            ? replaced.surfaces === 1
              ? "ceiling"
              : "ceilings"
            : kind === "thing"
              ? replaced.items === 1
                ? "thing"
                : "things"
              : replaced.items === 1
                ? "line"
                : "lines";
    setNotice(
      `Replaced ${labelOf(from)} with ${labelOf(to)} on ${replaced.surfaces} ${unit}.`,
    );
  };
  useShortcut(
    shortcutKeys.clearSelection,
    clearSelection,
    shortcut("clearSelection", modeKeys),
  );
  useShortcut(
    shortcutKeys.find,
    () => setFinding(true),
    shortcut("find", notTyping),
  );

  // The walls a wall's own tool works on: every selected wall when it is
  // one of them, or else just that one.
  const wallsWith = (wall: string) =>
    selectedWalls.includes(wall) ? selectedWalls : [wall];
  const selectedOrShown = () => {
    if (selectedWalls.length > 0) return selectedWalls;
    const shown = surface ? parseSurface(surface) : null;
    return shown?.kind === "wall" ? [shown.wall] : [];
  };

  // An edit from a tool lands unless it would give the map a problem it
  // didn't have, which the notice names instead.
  const commitTool = (next: GameMap, refusal: string) => {
    if (next === map) return false;
    if (newProblems(map, next).length > 0) {
      setNotice(refusal);
      return false;
    }
    setNotice("");
    return commit(next);
  };

  const flipSelection = (walls: string[], sides: boolean) => {
    const next = sides ? swapWallSides(map, walls) : flipWalls(map, walls);
    if (next === map) {
      setNotice(
        sides
          ? "Only a wall between two rooms, neither a door, swaps sides, and these already look the same."
          : "Only a wall between two rooms, neither a door, turns round.",
      );
      return;
    }
    commit(next);
  };
  useShortcut(
    shortcutKeys.flipWalls,
    () => flipSelection(selectedOrShown(), false),
    shortcut("flipWalls", () => modeKeys() && selectedOrShown().length > 0),
  );
  useShortcut(
    shortcutKeys.swapSides,
    () => flipSelection(selectedOrShown(), true),
    shortcut("swapSides", () => modeKeys() && selectedOrShown().length > 0),
  );

  const joinSelection = () => {
    const joined = joinRooms(
      map,
      selectedRooms.map((room) => room.id),
    );
    if (!joined) {
      setNotice(
        "Only rooms side by side with the same tag can join, and no doors.",
      );
      return;
    }
    setNotice("");
    if (!commit(joined.map)) return;
    setSurface(null);
    setSelection([]);
    setActiveSector(joined.id);
  };
  const combineSelection = (combine: typeof joinOnMap, done: string) => {
    const combined = combine(
      map,
      selectedRooms.map((room) => room.id),
    );
    if ("problem" in combined) {
      setNotice(combined.problem);
      return;
    }
    setNotice("");
    if (!commit(combined.map, undefined, { label: "join rooms" })) return;
    announce(`${selectedRooms.length} rooms ${done}.`);
    setSurface(null);
    setSelection([]);
    setActiveSector(combined.rooms[0] ?? null);
  };
  useShortcut(
    shortcutKeys.joinRooms,
    () =>
      map.graph ? combineSelection(mergeOnMap, "merged") : joinSelection(),
    shortcut("joinRooms", () => modeKeys() && selectedRooms.length > 1),
  );
  useShortcut(
    shortcutKeys.joinSectors,
    () => combineSelection(joinOnMap, "now move and light as one"),
    shortcut(
      "joinSectors",
      () => modeKeys() && Boolean(map.graph) && selectedRooms.length > 1,
    ),
  );

  // The registry skips key repeats, and holding mod+Z should keep stepping back.
  const onHeldKey = React.useEffectEvent((event: KeyboardEvent) => {
    if (
      !event.repeat ||
      !notTyping() ||
      document.activeElement?.closest('[role="dialog"]') ||
      document.querySelector(".game-stage")
    ) {
      return;
    }
    if (matchesShortcut(event, shortcutKeys.redo)) {
      event.preventDefault();
      redo();
    } else if (matchesShortcut(event, shortcutKeys.undo)) {
      event.preventDefault();
      undo();
    } else if (matchesShortcut(event, shortcutKeys.duplicate)) {
      event.preventDefault();
    }
  });

  // Esc stops placing things or drawing from wherever the focus is, such as
  // the button that picked the tool.
  const onPlacingEscape = React.useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      (tool !== "thing" && tool !== "draw" && tool !== "line") ||
      !notTyping() ||
      document.activeElement?.closest('[role="dialog"]') ||
      !mapKeys()
    ) {
      return;
    }
    event.preventDefault();
    setTool("select");
  });
  React.useEffect(() => {
    window.addEventListener("keydown", onPlacingEscape);
    return () => window.removeEventListener("keydown", onPlacingEscape);
  }, []);

  React.useEffect(() => {
    window.addEventListener("keydown", onHeldKey);
    return () => window.removeEventListener("keydown", onHeldKey);
  }, []);
  useShortcut(
    shortcutKeys.help,
    () => setShowShortcuts(true),
    shortcut("help"),
  );

  const surfaceInfo = describeSurface(map, surface);

  const saveView = (changes: Partial<SavedLayout>) => {
    savedLayout.set(
      serializeLayout({
        view: layout,
        sizes: splitSizes.current,
        dock: showDock,
        isDockCollapsed,
        isPanelCollapsed,
        ...changes,
      }),
    );
  };

  const changeLayout = (next: ViewLayout) => {
    setLayout(next);
    saveView({ view: next });
    if (next === "scene") {
      setTool((current) =>
        current === "draw" || current === "line" || current === "switch"
          ? "select"
          : current,
      );
    }
  };

  const mapMode: MapMode =
    tool === "draw" || tool === "line"
      ? tool
      : tool === "thing"
        ? "things"
        : tool === "switch"
          ? "lines"
          : editMode;
  const placingThings = editMode === "things" || tool === "thing";
  const thingPicked =
    tool === "thing" ? { kind: thingKind, type: placingType } : null;
  const thingPanel = useThingPanel({
    isPlacing: placingThings,
    getDefaultTab: () => defaultThingTab(map, thingPicked),
    onClose: () => returnFocus(),
  });
  const showLibrary = thingPanel.isShown;
  const thingPanelId = React.useId();
  const thingPanelState = showLibrary
    ? "open"
    : thingPanel.isCollapsed
      ? "closed"
      : undefined;

  const chooseMode = (mode: MapMode) => {
    if (mode === "draw" || mode === "line") {
      if (visibleLayout !== "scene") setTool(mode);
      return;
    }
    setEditMode(mode);
    setTool("select");
  };

  const reselectMode = (mode: MapMode) => {
    if (mode === "things") thingPanel.open();
  };

  const togglePane = (pane: SinglePane) => {
    if (narrow) return;
    changeLayout(visibleLayout === "split" ? pane : "split");
  };

  useShortcut(
    shortcutKeys.vertices,
    () => chooseMode("vertices"),
    shortcut("vertices", modeKeys),
  );
  useShortcut(
    shortcutKeys.lines,
    () => chooseMode("lines"),
    shortcut("lines", modeKeys),
  );
  useShortcut(
    shortcutKeys.sectors,
    () => chooseMode("sectors"),
    shortcut("sectors", modeKeys),
  );
  useShortcut(
    shortcutKeys.things,
    () => (mapMode === "things" ? thingPanel.open() : chooseMode("things")),
    shortcut("things", modeKeys),
  );
  useShortcut(
    shortcutKeys.draw,
    () => chooseMode("draw"),
    shortcut("draw", modeKeys),
  );
  useShortcut(
    shortcutKeys.drawLine,
    () => chooseMode("line"),
    shortcut("drawLine", modeKeys),
  );
  useShortcut(
    shortcutKeys.gridSmaller,
    () => stepGrid(-1),
    shortcut("gridSmaller", modeKeys),
  );
  useShortcut(
    shortcutKeys.gridLarger,
    () => stepGrid(1),
    shortcut("gridLarger", modeKeys),
  );
  useShortcut(
    shortcutKeys.snap,
    () => changeGrid({ ...gridSetting, snap: !gridSetting.snap }),
    shortcut("snap", modeKeys),
  );
  useShortcut(
    shortcutKeys.look,
    () => {
      const pointer = mapPointer.current;
      if (!pointer) return;
      setLookAtRequest((request) => ({
        ...pointer,
        id: (request?.id ?? 0) + 1,
      }));
    },
    shortcut("look", modeKeys),
  );
  useShortcut(
    shortcutKeys.pane,
    (event) => {
      const focused = (event.target as Element).closest?.<HTMLElement>(
        "[data-pane]",
      )?.dataset.pane as SinglePane | undefined;
      togglePane(
        hoveredPane.current ??
          focused ??
          (visibleLayout === "scene" ? "scene" : "map"),
      );
    },
    shortcut("pane", paneKeys),
  );

  useShortcut(
    shortcutKeys.fitSelection,
    () => setFitSelectionRequest((request) => request + 1),
    shortcut("fitSelection", () => modeKeys() && visibleLayout !== "scene"),
  );

  useShortcut(
    shortcutKeys.fitMap,
    () => setFitRequest((request) => request + 1),
    shortcut("fitMap", () => modeKeys() && visibleLayout !== "scene"),
  );

  const runZoomAction = (action: string) => {
    if (action === "fit") setFitRequest((request) => request + 1);
    else if (action === "in" || action === "out") {
      zoomMap(action === "in" ? 1 : -1);
    } else if (action === "selection") {
      setFitSelectionRequest((request) => request + 1);
    } else {
      setZoomRequest((request) => ({
        id: (request?.id ?? 0) + 1,
        zoom: Number(action),
      }));
    }
  };

  const zoomMap = (steps: number) => {
    const pointer = mapPointer.current;
    setZoomRequest((request) => ({
      id: (request?.id ?? 0) + 1,
      steps,
      at: pointer && { x: pointer.clientX, y: pointer.clientY },
    }));
  };
  const zoomKeys = () => modeKeys() && visibleLayout !== "scene";
  useShortcut(shortcutKeys.zoomIn, () => zoomMap(1), {
    ...shortcut("zoomIn", zoomKeys),
    repeat: true,
  });
  useShortcut(shortcutKeys.zoomOut, () => zoomMap(-1), {
    ...shortcut("zoomOut", zoomKeys),
    repeat: true,
  });
  usePlusKey(shortcutKeys.zoomIn === "=", () => {
    if (!shortcut("zoomIn", zoomKeys).when()) return false;
    zoomMap(1);
    return true;
  });

  const getIsDeepDoorRefused = (rooms: Sector[]) => {
    const refusal = deepDoorNotice(map, rooms);
    if (refusal) setNotice(refusal);
    return refusal !== null;
  };
  const toggleDoors = () => {
    const making = selectedRooms.some((room) => !room.door);
    if (making && getIsDeepDoorRefused(selectedRooms)) return;
    commitTool(
      selectedRooms.reduce(
        (next, room) =>
          making
            ? room.door
              ? next
              : setRoomDoor(next, room.id, defaultDoor, { rename: true })
            : setRoomDoor(next, room.id, undefined, { rename: true }),
        map,
      ),
      making
        ? "A door can't hold a player start, or be too big to open."
        : "These doors can't turn back into rooms here.",
    );
  };
  useShortcut(
    shortcutKeys.makeDoor,
    toggleDoors,
    shortcut("makeDoor", () => modeKeys() && selectedRooms.length > 0),
  );

  // Rooms in the order they were picked, which a gradient runs along.
  const pickOrder = (room: Sector) =>
    selection.findIndex(
      (key) =>
        key === `${roomKeyPrefix}${room.id}` || room.vertices.includes(key),
    );
  const roomsInPickOrder = () =>
    selectedRooms.toSorted((a, b) => pickOrder(a) - pickOrder(b));
  const slopeRooms = (kind: "floor" | "ceiling" | "light") => {
    const keys = roomsInPickOrder().map((room) =>
      surfaceKey({ kind: kind === "light" ? "floor" : kind, sector: room.id }),
    );
    const what = kind === "light" ? "light" : "height";
    const ends = gradientEnds(map, keys, what);
    if (!ends) return;
    const next = gradient(map, keys, what, ends[0], ends[1]);
    if (next === map) {
      setNotice("These rooms already make an even slope.");
      return;
    }
    setNotice("");
    commit(next);
  };
  const canSlope = () => notTyping() && modeKeys() && selectedRooms.length > 2;
  useShortcut(
    shortcutKeys.floorGradient,
    () => slopeRooms("floor"),
    shortcut("floorGradient", canSlope),
  );
  useShortcut(
    shortcutKeys.ceilingGradient,
    () => slopeRooms("ceiling"),
    shortcut("ceilingGradient", canSlope),
  );
  useShortcut(
    shortcutKeys.lightGradient,
    () => slopeRooms("light"),
    shortcut("lightGradient", canSlope),
  );

  useShortcut(
    shortcutKeys.placePrefab,
    () => {
      if (!lastPrefab) {
        setNotice("Place a prefab from the map's menu first.");
        return;
      }
      pasteFragment({ fragment: lastPrefab, origin: null }, pastePoint());
    },
    shortcut("placePrefab", () => modeKeys() && visibleLayout !== "scene"),
  );

  // An editor that opens on the 3D view takes the keys at once, so WASD walks
  // without a click first.
  const focusOpeningScene = React.useEffectEvent(() => {
    if (visibleLayout === "scene" && document.activeElement === document.body) {
      focusPane("scene");
    }
  });
  React.useEffect(() => focusOpeningScene(), []);

  // The 3D view goes back to the map layout it came from, and from the map
  // it starts where the pointer is, as switching to visual mode does in UDB.
  const leftLayout = React.useRef<ViewLayout>("map");
  React.useEffect(() => {
    if (visibleLayout !== "scene") leftLayout.current = visibleLayout;
  }, [visibleLayout]);
  useShortcut(
    shortcutKeys.switchView,
    () => {
      if (visibleLayout === "scene") {
        changeLayout(narrow ? "map" : leftLayout.current);
        focusPane("map");
        return;
      }
      const pointer = mapPointer.current;
      if (hoveredPane.current === "map" && pointer) {
        setLookAtRequest((request) => ({
          ...pointer,
          id: (request?.id ?? 0) + 1,
        }));
      }
      // The map reads the pointer against its own box, which it loses once
      // hidden, so the layout changes a frame later.
      requestAnimationFrame(() => {
        changeLayout("scene");
        focusPane("scene");
      });
    },
    shortcut("switchView", paneKeys),
  );

  const findCameraOnMap = () => {
    if (!showCamera) changeShowCamera(true);
    if (visibleLayout === "scene") changeLayout(narrow ? "map" : "split");
    setFindCameraRequest((request) => request + 1);
  };
  useShortcut(
    shortcutKeys.findCamera,
    findCameraOnMap,
    shortcut("findCamera", modeKeys),
  );
  useShortcut(
    shortcutKeys.showCamera,
    () => {
      if (showCamera) {
        document.activeElement
          ?.closest(".map-camera")
          ?.closest<HTMLElement>(".map")
          ?.focus();
      }
      changeShowCamera(!showCamera);
      setNotice(
        showCamera
          ? `Hid the 3D camera on the map.${shortcutKeys.showCamera ? ` ${keyText(shortcutKeys.showCamera)} shows it again.` : ""}`
          : "Showing the 3D camera on the map.",
      );
    },
    shortcut("showCamera", modeKeys),
  );

  const selectedKey = selection[0];
  const selectedSceneSwitch = selectedKey?.startsWith(switchKeyPrefix)
    ? map.switches.find(
        (entry) => `${switchKeyPrefix}${entry.id}` === selectedKey,
      )
    : undefined;
  const sceneSelection = surfaceInfo
    ? surface
    : selectedKey?.startsWith(thingKeyPrefix)
      ? selectedKey
      : selectedKey?.startsWith(switchKeyPrefix)
        ? selectedSceneSwitch
          ? surfaceKey({
              kind: "wall",
              sector: selectedSceneSwitch.sector,
              wall: wallKey(selectedSceneSwitch.from, selectedSceneSwitch.to),
              part: "middle",
            })
          : null
        : activeSector
          ? surfaceKey({ kind: "floor", sector: activeSector })
          : null;
  const sceneInfo = describeSurface(map, sceneSelection);
  const parsedSurface = surface ? parseSurface(surface) : null;
  const selectedWall =
    surfaceInfo && parsedSurface?.kind === "wall" ? parsedSurface : null;
  const line =
    selectedWall && !selectedSwitch && !thing
      ? describeLine(map, selectedWall.wall, selectedWall.sector)
      : null;
  const freeWall = line ? freeWallAt(map, line.wall) : null;
  const wallTakesDoor =
    line !== null &&
    getIsSharedWall(map, line.wall) &&
    !line.front.door &&
    !line.back?.door;
  const alignedMap = line
    ? alignWalls(
        map,
        line.sector.id,
        line.wall,
        (name) => assets.texture(name).width,
      )
    : map;
  const linkedWall = line?.wall;
  const links = React.useMemo(
    () =>
      linkedWall
        ? lineLinks(map, linkedWall)
        : pickedRoom
          ? sectorLinks(map, pickedRoom)
          : noLinks,
    [linkedWall, map, pickedRoom],
  );

  const selectSurface = (key: string | null) => {
    setSurface(key);
    // A thing placed in this same event isn't in this render's map yet.
    const parsed = key ? parseSurface(key) : null;
    if (parsed?.kind === "thing") {
      setActiveSector(null);
      setSelection([`${thingKeyPrefix}${parsed.thing}`]);
    } else {
      setSelection([]);
      setActiveSector(describeSurface(map, key)?.sector?.id ?? null);
    }
  };

  // Digits recall a saved selection, Shift adds it to the current one and
  // Alt saves the current one. Ctrl and ⌘ with a digit switch browser tabs.
  const onGroupKey = React.useEffectEvent((event: KeyboardEvent) => {
    const slot = /^Digit([1-9])$/.exec(event.code)?.[1];
    if (
      !slot ||
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      (event.altKey && event.shiftKey) ||
      event.defaultPrevented ||
      !notTyping() ||
      !modeKeys() ||
      document.activeElement?.closest('[role="dialog"]') ||
      document.querySelector(".game-stage")
    ) {
      return;
    }
    event.preventDefault();
    if (event.altKey) {
      const saved = { mode: editMode, keys: selection, sector: activeSector };
      setGroups((current) => ({ ...current, [slot]: saved }));
      setNotice(
        selection.length > 0 || activeSector
          ? `Saved the selection as group ${slot}.`
          : `Cleared group ${slot}.`,
      );
      return;
    }
    const group = groups[slot];
    const keys = group?.keys.filter((key) => getIsLiveKey(map, key)) ?? [];
    const sector =
      group?.sector && map.sectors.some((room) => room.id === group.sector)
        ? group.sector
        : null;
    if (!group || (keys.length === 0 && !sector)) {
      setNotice(`Group ${slot} is empty. Press Alt+${slot} to save one.`);
      return;
    }
    setNotice("");
    setScenePicked([]);
    chooseMode(group.mode);
    if (event.shiftKey && group.mode === editMode) {
      // A room picked on its own is held as the active room, so both rooms
      // join the selection as keys.
      const rooms = [pickedRoom, sector].flatMap((id) =>
        roomKeys(map, group.mode, id),
      );
      const merged = [...new Set([...selection, ...rooms, ...keys])];
      const [only] = merged;
      const single = merged.length === 1 && only.startsWith(roomKeyPrefix);
      setSurface(null);
      setActiveSector(single ? only.slice(roomKeyPrefix.length) : null);
      setSelection(single ? [] : merged);
      return;
    }
    const wall = keys
      .findLast((key) => key.startsWith(wallKeyPrefix))
      ?.slice(wallKeyPrefix.length);
    const owner = wall ? wallOwners(map).get(wall)?.[0] : undefined;
    if (group.mode === "lines" && wall && owner) {
      selectSurface(
        surfaceKey({ kind: "wall", sector: owner.id, wall, part: "middle" }),
      );
      setSelection(keys);
      return;
    }
    setSurface(null);
    setActiveSector(sector);
    setSelection(keys);
  });

  React.useEffect(() => {
    window.addEventListener("keydown", onGroupKey);
    return () => window.removeEventListener("keydown", onGroupKey);
  }, []);

  const selectTarget = (target: MapTarget) => {
    if (target.keepSelection) return;
    if (target.surface) {
      selectSurface(target.surface);
      return;
    }
    setSurface(null);
    if (target.kind === "room") {
      setSelection([]);
      setActiveSector(target.sector);
      return;
    }
    setActiveSector(null);
    if (target.kind === "things") {
      setSelection(target.ids.map((id) => `${thingKeyPrefix}${id}`));
    } else if (target.kind === "corners") {
      setSelection(target.ids);
    } else if (target.kind === "switch") {
      setSelection([`${switchKeyPrefix}${target.id}`]);
    } else {
      setSelection([]);
    }
  };

  const reportMenuTarget = (
    target: MapTarget | null,
    scope: "map" | "scene" = "map",
  ) => {
    menuTargetRef.current = target;
    setMenuTarget(target);
    setMenuScope(scope);
    if (!menuOpen.current) return;
    if (target) selectTarget(target);
    else menu.close();
  };

  const reportSceneTarget = (
    key: string | null,
    point: Point | null,
    keyboard: boolean,
  ) => {
    const picked = key ? parseSurface(key) : null;
    const pressed =
      picked?.kind === "thing" ? `${thingKeyPrefix}${picked.thing}` : null;
    const group =
      keyboard || (pressed && selection.includes(pressed)) ? selection : [];
    const fromSelection =
      group.length > 0
        ? targetForKeys(group, point, pressed ?? undefined)
        : null;
    reportMenuTarget(
      fromSelection ?? (key ? targetForSurface(map, key, point) : null),
      "scene",
    );
  };

  const applyMenuSelection = ({
    keys,
    sector: nextSector,
    wall,
  }: {
    keys?: string[];
    sector?: string | null;
    wall?: { sector: string; wall: string };
  }) => {
    setSurface(
      wall ? surfaceKey({ kind: "wall", ...wall, part: "middle" }) : null,
    );
    if (keys) setSelection(keys);
    if (nextSector !== undefined) setActiveSector(nextSector);
  };

  const showTarget = (target: MapTarget) => {
    selectTarget({ ...target, keepSelection: false });
    const point = pointOfTarget(map, target);
    if (visibleLayout === "scene") changeLayout(narrow ? "map" : "split");
    if (point) {
      setFocusRequest((request) => ({ id: (request?.id ?? 0) + 1, point }));
    }
  };

  // A view a check found goes to the 3D view too, standing where it was seen.
  const showIssue = (issue: CheckedIssue) => {
    const target = issue.target ? targetForIssue(map, issue.target) : null;
    if (target) showTarget(target);
    const { view } = issue;
    if (!view || !camera.placeAt(map, view, view.angle)) return;
    revealScene();
  };

  const revealScene = () => {
    if (narrow) changeLayout("scene");
    else if (visibleLayout === "map") {
      if (!showDock) changeLayout("split");
      else if (isDockCollapsed) collapseDock(false);
    }
  };

  const showInScene = (target: MapTarget) => {
    const view = viewOfTarget(map, target);
    if (!view) return false;
    camera.lookAt(map, view.from, view.at);
    revealScene();
    return true;
  };

  const selectionTarget = (): MapTarget | null => {
    const [room] = selectedRooms;
    if (room) return { kind: "room", sector: room.id, point: null };
    const picked = targetForKeys(selection, null);
    if (picked) return picked;
    const shown = surface ? parseSurface(surface) : null;
    if (shown?.kind === "wall") {
      return {
        kind: "wall",
        sector: shown.sector,
        wall: shown.wall,
        point: null,
      };
    }
    const [wall] = selectedWalls;
    const owner = wall ? wallOwners(map).get(wall)?.[0] : undefined;
    return wall && owner
      ? { kind: "wall", sector: owner.id, wall, point: null }
      : null;
  };
  useShortcut(
    shortcutKeys.showSelection,
    () => {
      const target = selectionTarget();
      if (!target || !showInScene(target)) {
        setNotice("Select a room, a wall or a thing to show it in 3D.");
      }
    },
    shortcut("showSelection", modeKeys),
  );

  const [isFollowing, setIsFollowing] = React.useState(false);
  // Moves the editor makes itself, which don't stop following.
  const steering = React.useRef(false);
  const pickedOnMap = React.useRef(false);

  React.useEffect(() => {
    steer(steering, () => camera.sync(map));
  }, [camera, map]);

  const followTarget = selectionTarget();
  const followKey = followTarget ? JSON.stringify(followTarget) : null;
  React.useEffect(() => () => camera.stopGlide(), [camera]);
  const lookAtSelection = () => {
    const view = followTarget ? viewOfTarget(map, followTarget) : null;
    const to = view ? camera.viewFrom(map, view.from, view.at) : null;
    if (!to) return;
    steer(steering, () => camera.glideTo(to, getIsStill() ? 0 : glideMs));
  };
  const followSelection = React.useEffectEvent(lookAtSelection);
  const changeFollowing = (next: boolean) => {
    setIsFollowing(next);
    if (next) lookAtSelection();
    else camera.stopGlide();
  };
  useShortcut(
    shortcutKeys.followSelection,
    () => {
      changeFollowing(!isFollowing);
      setNotice(
        isFollowing
          ? "The 3D view stopped following the selection."
          : "The 3D view follows the selection on the map.",
      );
    },
    shortcut("followSelection", modeKeys),
  );
  React.useEffect(() => {
    if (isFollowing && followKey && pickedOnMap.current) followSelection();
  }, [isFollowing, followKey]);
  React.useEffect(() => {
    pickedOnMap.current = false;
  });

  const stopFollowing = React.useEffectEvent(() => {
    if (!isFollowing || steering.current || camera.isGliding) return;
    setIsFollowing(false);
    setNotice("The 3D view stopped following the selection.");
  });
  React.useEffect(() => camera.subscribe(() => stopFollowing()), [camera]);

  const scene = (
    <MenuContextTrigger
      controller={menu}
      className="contents"
      onContextMenuCapture={normalizeControlClick}
    >
      <SceneCanvas
        // A canvas keeps the kind of drawing it started with, so another
        // renderer needs a new one.
        key={sceneRenderer}
        renderer={sceneRenderer}
        aria-label={sceneLabel(shortcutKeys)}
        className="screen scene"
        map={map}
        assets={assets}
        camera={camera}
        draftSource={drafts.subscribe}
        selected={surfaceInfo ? surface : null}
        linked={sceneInfo ? sceneSelection : null}
        placing={tool === "thing" ? thingKind : null}
        placingType={placingType}
        customSprites={customSprites}
        sky={sky ?? defaultSky(slot, iwadGame)}
        grid={grid}
        renderWidth={640}
        renderHeight={400}
        look={look}
        pasteLook={!pieceNewer}
        onLookChange={(next) => {
          setLook(next);
          setPieceNewer(false);
          lookCopy.current = { texture: next.texture, at: performance.now() };
          setNotice(
            `Copied ${next.texture}. Paste it with the paste key, paint it with Alt and a click${next.kind === "wall" ? ", or flood it along joined walls with F" : ""}.`,
          );
        }}
        picked={scenePicked}
        onPickedChange={setScenePicked}
        onMapChange={(next, details) =>
          commit(next, sceneGroups[details.reason])
        }
        onSelectedChange={selectSurface}
        onDelete={() => {
          // The 3D view shows only things and switches as selected, and its
          // active room is where a surface was last clicked.
          const isShown = selection.every(
            (key) =>
              key.startsWith(switchKeyPrefix) || key.startsWith(thingKeyPrefix),
          );
          if (!isShown) return false;
          const next = removeSelection(map, selection, null, false);
          if (next === map || !commit(next)) return false;
          setSelection([]);
          setActiveSector(null);
          return true;
        }}
        view={sceneView}
        onViewChange={setSceneView}
        nudgeTextures={isNudgingTextures}
        onContextSurface={reportSceneTarget}
        contextMenuOpen={contextMenuOpen}
      />
    </MenuContextTrigger>
  );

  // The surfaces picked together that are still on the map, with what each
  // one is.
  const pickedSurfaces = scenePicked.flatMap((key) => {
    const info = describeSurface(map, key);
    return info?.sector ? [{ key, info }] : [];
  });
  const pickedKeys = pickedSurfaces.map((item) => item.key);

  const sceneKeys = (
    <p className="scene-keys m-0" aria-hidden="true">
      {sceneView.flying ? "Flying" : "Walking"}
      {shortcutKeys.sceneFly
        ? ` · ${keyText(shortcutKeys.sceneFly)} ${sceneView.flying ? "walk" : "fly"}`
        : ""}{" "}
      · WASD move · Right-drag look · Wheel height ·{" "}
      {isNudgingTextures ? "Arrows texture" : "Arrows move"} · Shift or Alt+A
      align
    </p>
  );

  const sceneStatus = (
    <p className="scene-status" role="status">
      {pickedSurfaces.length > 1
        ? `${pickedSurfaces.length} surfaces picked. Shift-click adds or removes one.`
        : sceneInfo
          ? `Selected: ${sceneInfo.thing ? thingLabel(sceneInfo.thing, customThings) : sceneInfo.label}${sceneInfo.texture ? ` · ${sceneInfo.texture}` : ""}${sceneInfo.height !== null ? ` · height ${sceneInfo.height}` : ""}`
          : "Click a floor, ceiling, wall or thing. Drag a wall to move its texture."}
    </p>
  );

  React.useEffect(
    () =>
      watchExternal((next) => {
        // The steps were taken on a map that is gone now.
        history.clear();
        clearRefusal();
        mapRef.current = next;
        setMap(next);
        setSelection([]);
        setSurface(null);
        syncUndoable();
      }),
    [clearRefusal, history, syncUndoable, watchExternal],
  );

  // Someone else's edit, or a new name, lands on the map as it stands,
  // without an undo step, and saves locally without sending anything back.
  const showPatch = (patch: LivePatch) => {
    const next = history.applyRemote(mapRef.current, patch);
    if (patch.answered) syncUndoable();
    if (next === mapRef.current) return;
    camera.keep(next);
    clearRefusal();
    mapRef.current = next;
    setMap(next);
    onSave(next, { remote: true });
  };
  const takeRemote = React.useEffectEvent(showPatch);
  React.useEffect(
    () => watchRemote?.((patch) => takeRemote(patch)),
    [watchRemote],
  );

  React.useEffect(() => {
    if (menuOpen.current && menuTarget && !targetExists(map, menuTarget)) {
      menu.close();
    }
  }, [map, menu, menuTarget]);

  const starting = React.useRef(false);
  const shownMap = React.useRef<GameMap | null>(map);
  React.useEffect(() => {
    shownMap.current = map;
    return () => {
      shownMap.current = null;
    };
  }, [map]);
  // Building a big map's nodes takes longer than a frame, so a game starts
  // from the build the vanilla check already made, or builds off the page. A
  // build that lands after the map was edited or left starts nothing.
  const buildToPlay = async (played: GameMap) => {
    if (starting.current) return null;
    starting.current = true;
    const pressed = map;
    const built =
      limits.build?.map === played ? limits.build : await buildForPlay(played);
    starting.current = false;
    if (shownMap.current !== pressed) return null;
    if (built.problem !== null) {
      setFileError(`Couldn't build the map. ${built.problem}`);
      return null;
    }
    setFileError(null);
    return built;
  };

  const lineCount = wallOwners(map).size;

  const showMapCheck = () => {
    clearSelection();
    if (isPanelCollapsed) collapsePanel(false);
    if (tool === "thing") setTool("select");
    setSectionOpen("map check", true);
    requestAnimationFrame(() => {
      const trigger = mapCheck.current?.querySelector("button");
      trigger?.scrollIntoView({ block: "nearest" });
      trigger?.focus();
    });
  };

  const selectRoom = (id: string) => {
    chooseMode("sectors");
    selectTarget({ kind: "room", sector: id, point: null });
  };

  const updateViewStatus = (status: MapViewStatus) => {
    const { pointer, zoom } = status;
    viewStatus.current = status;
    onPointer?.(pointer);
    if (pointerStatus.current) {
      pointerStatus.current.textContent = pointer
        ? `X ${pointer.x}  Y ${-pointer.y}`
        : "X -  Y -";
    }
    if (zoomStatus.current) {
      zoomStatus.current.textContent = zoomText(zoom);
    }
  };

  const gridTitle = `Grid size and snapping${keyHint(
    [shortcutKeys.gridSmaller, shortcutKeys.gridLarger, shortcutKeys.snap]
      .filter(Boolean)
      .map((keys) => formatShortcut(keys))
      .join(" "),
    false,
  )}`;
  const gridMenu = (
    <MenuContent align="end">
      <MenuRadioGroup
        value={String(gridSetting.size)}
        onValueChange={(value) =>
          changeGrid({
            ...gridSetting,
            size: Number(value),
            snap: true,
          })
        }
      >
        {gridSizes.map((size) => (
          <MenuRadioItem key={size} value={String(size)} closeOnSelect>
            Grid {size}
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
      <MenuSeparator />
      <MenuCheckboxItem
        value="snap"
        shortcut={shortcutKeys.snap}
        checked={gridSetting.snap}
        onCheckedChange={(snap) => changeGrid({ ...gridSetting, snap })}
        closeOnSelect
      >
        Snap to grid
      </MenuCheckboxItem>
      <MenuCheckboxItem
        value="merge"
        checked={gridSetting.merge}
        onCheckedChange={(merge) => changeGrid({ ...gridSetting, merge })}
        closeOnSelect
      >
        Join what's dropped on a wall
      </MenuCheckboxItem>
    </MenuContent>
  );
  const zoomMenu = (
    <MenuContent align="end">
      <MenuItem value="fit" shortcut={shortcutKeys.fitMap}>
        Fit map
      </MenuItem>
      <MenuItem value="selection" shortcut={shortcutKeys.fitSelection}>
        Fit selection
      </MenuItem>
      <MenuSeparator />
      <MenuItem value="in" shortcut={shortcutKeys.zoomIn}>
        Zoom in
      </MenuItem>
      <MenuItem value="out" shortcut={shortcutKeys.zoomOut}>
        Zoom out
      </MenuItem>
      <MenuSeparator />
      {zoomPresets.map((zoom) => (
        <MenuItem
          key={zoom}
          value={String(zoom)}
          shortcut={zoom === 1 ? "0" : undefined}
        >
          {zoom * 100}%
        </MenuItem>
      ))}
    </MenuContent>
  );
  const showZoom = (node: HTMLSpanElement | null) => {
    zoomStatus.current = node;
    if (node) node.textContent = zoomText(viewStatus.current?.zoom ?? 1);
  };

  React.useEffect(() => {
    if (!mapPane) return;
    const observer = new ResizeObserver(([entry]) => {
      setIsMapWide(entry.contentRect.width >= wideMapWidth);
    });
    observer.observe(mapPane);
    return () => observer.disconnect();
  }, [mapPane]);

  const toggleDock = () => {
    setShowDock(!showDock);
    saveView({ dock: !showDock });
  };

  const collapseDock = (next: boolean) => {
    setIsDockCollapsed(next);
    saveView({ isDockCollapsed: next });
  };

  const collapsePanel = (next: boolean) => {
    if (next && document.activeElement?.closest("#editor-panel")) {
      returnFocus();
    }
    setIsPanelCollapsed(next);
    saveView({ isPanelCollapsed: next });
  };

  const togglePanel = () => collapsePanel(!isPanelCollapsed);
  const toggleSidebar = () => setIsSidebarOpen((open) => !open);
  useShortcut(shortcutKeys.togglePanel, togglePanel, shortcut("togglePanel"));
  useShortcut(shiftedKeys(shortcutKeys.togglePanel), togglePanel, {
    when: shortcut("togglePanel").when,
  });
  useShortcut(
    shortcutKeys.toggleSidebar,
    toggleSidebar,
    shortcut("toggleSidebar"),
  );
  useShortcut(shiftedKeys(shortcutKeys.toggleSidebar), toggleSidebar, {
    when: shortcut("toggleSidebar").when,
  });

  const runViewAction = (action: string) => {
    if (action === "shortcuts") setShowShortcuts(true);
    else if (action === "dock") toggleDock();
    else if (action === "collapseDock") collapseDock(!isDockCollapsed);
    else if (action === "camera") findCameraOnMap();
    else if (action === "speedTest") setIsSpeedTesting(true);
    else if (action === "sound") {
      setSound((current) =>
        current ? null : { doorsOpen: false, floorsMoved: false },
      );
    }
  };

  const runEditAction = (action: string) => {
    const step = selectionTransforms.find((item) => item.value === action);
    if (step) transformSelection([step.transform]);
    else if (action === "undo") undo();
    else if (action === "redo") redo();
    else if (action === "cut") copySelection(true);
    else if (action === "copy") copySelection(false);
    else if (action === "paste") pasteFragment(heldFragment(), pastePoint());
    else if (action === "duplicate") duplicateSelection();
    else if (action === "transform") setTransforming(transformKeys);
    else if (action === "selectAll" || action === "invertSelection") {
      setSelectAllRequest((request) => ({
        id: (request?.id ?? 0) + 1,
        invert: action === "invertSelection",
      }));
    } else if (action === "find") setFinding(true);
  };

  const runMapAction = (action: string) => {
    if (action === "check") showMapCheck();
    else if (action === "play") play();
    else if (action === "playHere") playFromCamera();
    else if (action === "coop") openCoop();
  };

  // A shot is heard from the selected room, or else from the player start.
  const playerStart = map.things.find((item) => item.kind === "player");
  const soundRoom =
    map.sectors.find((room) => room.id === activeSector) ??
    (playerStart ? sectorAt(map, playerStart) : undefined);
  const soundReached = React.useMemo(
    () =>
      sound && soundRoom
        ? soundReach(map, soundRoom.id, assets, {
            ...sound,
            custom: customThings,
          })
        : null,
    [map, soundRoom, assets, sound, customThings],
  );

  const thingRoom = thing ? sectorAt(map, thing) : null;
  const thingMeta = thing
    ? [
        thingCategoryLabels[thingCategory(thing, customThings)],
        ...(thingRoom ? [thingRoom.name] : []),
      ].join(" · ")
    : "";
  const roomSelected =
    !selectedSwitch &&
    !thing &&
    selectedThings.length < 2 &&
    !line &&
    !(surfaceInfo && !surfaceInfo.thing) &&
    !placingThings;
  const runQuickBuild = (action: string) => {
    if (!sector) return;
    // Two rooms can share a name, so the room goes by its id.
    if (action === "imp") void runAgent("placeThing", ["imp", sector.id]);
    else if (action === "door") void runAgent("makeDoor", [sector.id, "use"]);
    else void runAgent("addConnectedRoom", [sector.id, action, 192]);
  };
  const { title: selectionTitle, meta: selectionMeta } = selectionHeading({
    switchTarget: selectedSwitch
      ? switchTarget(map, selectedSwitch)
      : undefined,
    things: selectedThings.length,
    thing: thing
      ? { name: thingLabel(thing, customThings), meta: thingMeta }
      : undefined,
    lines: selectedWalls.length,
    line: line
      ? {
          name:
            line.back === line.front
              ? "Line inside a room"
              : line.back
                ? "Wall between rooms"
                : "Wall",
          meta: `${line.length} long · ${
            line.back && line.back !== line.front
              ? `${line.front.name} to ${line.back.name}`
              : line.front.name
          }`,
        }
      : undefined,
    surface: surfaceInfo && !surfaceInfo.thing ? surfaceInfo.label : undefined,
    placing: placingThings
      ? tool === "thing"
        ? `Placing ${placingLabel}`
        : "Pick a thing to place"
      : undefined,
    rooms: selectedRooms.length,
    room: sector
      ? {
          name: sector.name,
          meta: `${sector.door ? "Door" : sector.lift ? "Lift" : "Sector"} · ${sectorLoops(sector).flatMap(loopEdges).length} walls`,
        }
      : undefined,
  });

  const hasSelection =
    Boolean(selectedSwitch || thing || line) ||
    selectedThings.length > 0 ||
    selectedWalls.length > 1 ||
    selectedRooms.length > 1 ||
    pickedSurfaces.length > 1 ||
    Boolean(surfaceInfo && !surfaceInfo.thing) ||
    Boolean(sector && !placingThings);
  const isHome = !hasSelection && tool !== "thing";
  const hasCheckError = issues.length > 0;
  const mapCheckSection = (
    <MapCheckSection
      checks={checkRows}
      summary={isChecking && checks.length === 0 ? "Checking" : checkSummary}
      isChecking={isChecking}
      canFix={checkedMap === map}
      sectionRef={mapCheck}
      onFix={(fixed) => commit(fixed)}
      onShow={showIssue}
    />
  );
  const problemScope: ProblemScope | null = selectedSwitch
    ? { kind: "targets", ids: [selectedSwitch.id] }
    : selectedThings.length > 0
      ? { kind: "targets", ids: selectedThings.map((item) => item.id) }
      : line
        ? { kind: "targets", ids: [line.wall] }
        : selectedWalls.length > 1
          ? { kind: "targets", ids: selectedWalls }
          : selectedRooms.length > 1
            ? { kind: "rooms", ids: selectedRooms.map((room) => room.id) }
            : sector && !placingThings && !surfaceInfo
              ? { kind: "rooms", ids: [sector.id] }
              : null;
  const partOf =
    line && !selectedSwitch
      ? { label: "Part of", room: line.sector }
      : thing && selectedThings.length === 1 && thingRoom
        ? { label: "In", room: thingRoom }
        : null;

  const play = () => {
    if (canPlay) {
      void buildToPlay(map).then((built) => {
        if (!built) return;
        setGame({ map, lumps: built.lumps, coop: null });
        onPlayingChange(true, false);
      });
    }
  };

  const playFromCamera = () => {
    const { x, y, angle } = camera.position;
    // The camera can stand against a wall, where a player would be stuck.
    const spot = standingSpot(map, { x, y });
    if (!spot) {
      setNotice(
        "A player has no room to stand there. Walk the 3D view into a room to play from it.",
      );
      return;
    }
    if (!canPlay) return;
    const played = withPlayerStart(map, spot, angle);
    void buildToPlay(played).then((built) => {
      if (!built) return;
      setGame({
        map: played,
        lumps: built.lumps,
        coop: null,
        fromCamera: true,
      });
      onPlayingChange(true, false);
    });
  };

  useShortcut(shortcutKeys.play, play, shortcut("play"));
  useShortcut(shortcutKeys.playHere, playFromCamera, shortcut("playHere"));

  const keepPlaytest = (run: PlaytestRun) => {
    const saved = keepRun(playtest, run, !game?.fromCamera);
    setPlaytest(saved);
    setShowTrail(true);
    void savePlaytest(mapId, saved).catch(() => undefined);
  };

  const canPlayCoop = canPlay;

  const openCoop = () => {
    if (!canPlayCoop) return;
    void buildToPlay(map).then((built) => {
      if (built) setCoopLobby(true);
    });
  };

  const editPlayedSpot = ({ angle, ...point }: PlayerSpot) => {
    setGame(null);
    onPlayingChange(false, false);
    camera.placeAt(map, point, angle);
    const room = sectorAt(map, point);
    showTarget(
      room
        ? { kind: "room", sector: room.id, point }
        : { kind: "empty", point },
    );
    revealScene();
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(".map")?.focus(),
    );
  };

  const returnFocus = () =>
    focusPane(visibleLayout === "split" ? focusedPane.current : visibleLayout);

  const library = (
    <>
      {thingPanel.isCollapsed ? (
        <ThingLibraryHandle
          panelId={thingPanelId}
          shortcut={shortcutKeys.things}
          onOpen={thingPanel.open}
        />
      ) : null}
      <React.Activity mode={showLibrary ? "visible" : "hidden"}>
        <ThingLibrary
          id={thingPanelId}
          className="thing-panel"
          data-agent-hidden
          data-map-control
          map={map}
          picked={thingPicked}
          kinds={placeable}
          custom={customThings}
          query={thingPanel.query}
          tab={thingPanel.tab}
          searchRef={thingPanel.searchRef}
          onKeyDownCapture={(event) => {
            if (endsFieldEdit(event.nativeEvent, event.currentTarget)) {
              returnFocus();
            }
          }}
          onPick={(pick) => {
            if (!pick) {
              setTool("select");
              return;
            }
            pickThing(pick);
            setEditMode("things");
            setTool("thing");
          }}
          onQueryChange={thingPanel.setQuery}
          onTabChange={thingPanel.setTab}
          onClose={(reason) => {
            if (reason === "escape" && tool === "thing") setTool("select");
            thingPanel.close();
          }}
        />
      </React.Activity>
    </>
  );

  const exitGame = () => {
    setGame(null);
    onPlayingChange(false, false);
    returnFocus();
  };

  const replaceMap = (next: GameMap) => {
    if (next.graph && modelBlocked) {
      setFileError(modelBlocked);
      return;
    }
    commit(next, undefined, { isModelChange: true });
    setSelection([]);
    setScenePicked([]);
    // The last playtest was of the map this one takes the place of.
    setPlaytest(null);
    void clearPlaytest(mapId).catch(() => undefined);
    setActiveSector(null);
    setSurface(null);
    setFileError(null);
    setNotice("");
    setDraftCorners([]);
    steer(steering, () => camera.reset(next));
    setMapVersion((version) => version + 1);
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > maxFileBytes) {
        throw new MapFileError("The file is too large.");
      }
      replaceMap(parseMapFile(await file.text()));
    } catch (error) {
      setFileError(
        error instanceof MapFileError
          ? `Couldn't open ${file.name}. ${error.message}`
          : `Couldn't read ${file.name}.`,
      );
    }
  };

  const saveMapFile = () =>
    downloadFile(
      mapFileName(mapName),
      serializeMap({ ...map, name: mapName }),
      "application/json",
    );
  useShortcut(shortcutKeys.save, saveMapFile, shortcut("save"));

  const switchModel = (next: GameMap) => {
    if (!commit(next, undefined, { isModelChange: true })) return;
    setSelection([]);
    setActiveSector(null);
    setSurface(null);
    setDraftCorners([]);
    setMapVersion((version) => version + 1);
  };

  const changeModel = (change: ModelChange) => {
    if (change === "rooms") {
      const rooms = roomsBeforeConversion(mapRef.current);
      if (rooms) {
        const { name, complevel, notes } = mapRef.current;
        switchModel({ ...rooms, name, complevel, notes });
      }
      return;
    }
    const converted = convertToGraph(mapRef.current);
    if ("problem" in converted) setNotice(converted.problem);
    else switchModel(converted.map);
  };

  const runFileAction = (action: string) => {
    if (action === "convert" || action === "rooms") {
      if (modelBlocked) setNotice(modelBlocked);
      else setModelChange(action);
      return;
    }
    if (action === "new") onNewMap();
    else if (action === "episodes") onOpenEpisodes();
    else if (action === "settings") onMapSettings();
    else if (action === "share") onShare?.();
    else if (action === "publish") onPublish?.();
    else if (action === "open") fileInput.current?.click();
    else if (action === "save") saveMapFile();
    else if (action === "wad") setBuilding(true);
  };

  const runAgent = async (action: string, args: unknown[]) => {
    isPersonActing.current = true;
    const result = await actForPerson(action, args).finally(() => {
      isPersonActing.current = false;
    });
    const failure =
      typeof result.error === "string" ? result.error : result.error?.message;
    // An edit that landed has logged itself already.
    if (!result.ok) setNotice(failure ?? `${action} was refused.`);
  };

  const agentState = React.useSyncExternalStore(
    agentSession.subscribe,
    agentSession.getSnapshot,
    () => idleAgentSession,
  );
  const hasAgentCard = getHasAgentCard(agentState, undoable.done);
  const showMapDock = visibleLayout === "map" && showDock && !narrow;
  const agentAsk = agentState.question
    ? agentStepSummary(
        map,
        agentState.question.action,
        agentState.question.args,
        null,
        customThings,
      )
    : null;
  // Each of a browser agent's edits is its own undo step, and Undo all takes
  // back its whole request.
  const commitAgentEdit = (edited: GameMap, label?: string) => {
    const request = agentSession.currentRequest();
    if (request === null) return commit(edited, undefined, { label });
    const landed = landRoomEdit(mapRef.current, edited);
    if ("problem" in landed) {
      refuseGraphEdit(landed.problem);
      return false;
    }
    const next = landed.map;
    agentEdit.current = history.record(mapRef.current, next, {
      batch: `agent-${request}`,
      label,
    });
    showMap(
      next,
      agentEdit.current === undefined ? undefined : { step: agentEdit.current },
    );
  };
  const undoAgentRequest = () => {
    const request = agentState.request;
    if (!request) return;
    const working = agentSession.getIsCalling();
    agentSession.stop();
    const batch = `agent-${request.id}`;
    if (!history.hasBatch(batch)) {
      if (working) agentSession.clearTrail();
      else agentSession.dismiss();
      setNotice("The agent's changes are too far back to undo any more.");
      return;
    }
    const next = history.undoBatch(batch, mapRef.current, {
      isShared: isGraphShared,
    });
    restore(next ? { map: next, label: "agent changes" } : undefined, "Undid");
    // A request stopped mid-way stays, so the rest of its calls are refused.
    if (next && working) agentSession.clearTrail();
    else if (next) agentSession.dismiss();
    else {
      setNotice(
        isGraphShared && mapRef.current.graph
          ? "On a shared map that keeps its linedefs and sectors, the agent's changes go back one at a time. Use Undo."
          : "The agent's changes can't be undone together any more. Undo them one at a time.",
      );
    }
  };
  React.useEffect(() => () => agentSession.reset(), []);

  // The visible trail of what an agent did, whoever the agent is. A browser
  // agent's edits go to its card instead.
  const logAgentAction = (action: string, report: AgentReport) => {
    const edit = agentEdit.current;
    agentEdit.current = undefined;
    const traced = agentSession.record(
      action,
      report.todo,
      (args) =>
        agentStepSummary(
          mapRef.current,
          action,
          args,
          report.result,
          customThings,
        ),
      edit,
    );
    if (!traced) logBridgeAction(action, report, isPersonActing.current);
  };
  const logBridgeAction = (
    action: string,
    { fixed, todo }: AgentReport,
    isPerson: boolean,
  ) =>
    setNotice(
      [
        isPerson ? "" : `${action} ran through the agent bridge.`,
        fixed.length > 0 ? `Fixed on the way: ${fixed.join(" ")}` : "",
        todo.length > 0 ? `Still to do: ${todo.join(" ")}` : "",
      ]
        .filter(Boolean)
        .join(" "),
    );

  // Keeping canvas callbacks stable lets unrelated renders like save status
  // and worker checks skip the map canvas and its thousands of parts.
  const canvasActions = React.useRef<{
    onWallSelect: NonNullable<
      React.ComponentProps<typeof MapCanvas>["onWallSelect"]
    >;
    onViewChange: NonNullable<
      React.ComponentProps<typeof MapCanvas>["onViewChange"]
    >;
    onMapChange: NonNullable<
      React.ComponentProps<typeof MapCanvas>["onMapChange"]
    >;
    onAgentAction: NonNullable<
      React.ComponentProps<typeof MapCanvas>["onAgentAction"]
    >;
    onRename: NonNullable<React.ComponentProps<typeof MapCanvas>["onRename"]>;
    onRefuse: NonNullable<React.ComponentProps<typeof MapCanvas>["onRefuse"]>;
    onSelectionChange: NonNullable<
      React.ComponentProps<typeof MapCanvas>["onSelectionChange"]
    >;
    onMapSelect: NonNullable<
      React.ComponentProps<typeof MapCanvas>["onMapSelect"]
    >;
    onDraftMapChange: NonNullable<
      React.ComponentProps<typeof MapCanvas>["onDraftMapChange"]
    >;
    onContextTarget: NonNullable<
      React.ComponentProps<typeof MapCanvas>["onContextTarget"]
    >;
  }>({
    onWallSelect: () => {},
    onViewChange: () => {},
    onMapChange: () => {},
    onAgentAction: () => {},
    onRename: () => {},
    onRefuse: () => {},
    onSelectionChange: () => {},
    onMapSelect: () => {},
    onDraftMapChange: () => {},
    onContextTarget: () => {},
  });
  const wallClickRef = React.useRef<{ wall: string; point: Point } | null>(
    null,
  );
  const clickedOn = (wall: string) =>
    wallClickRef.current?.wall === wall ? wallClickRef.current.point : null;
  const selectSwitches = (ids: string[]) => {
    wallClickRef.current = null;
    setSurface(null);
    setSelection(ids.map((id) => `${switchKeyPrefix}${id}`));
  };
  // The walls an edit cut switches into are gone, so the switches take over
  // the selection.
  const selectNewSwitches = (next: GameMap) => {
    const added = next.switches.slice(map.switches.length);
    if (added.length > 0) selectSwitches(added.map((item) => item.id));
  };
  React.useLayoutEffect(() => {
    canvasActions.current = {
      onWallSelect: (wallSector, wall, walls, point) => {
        pickedOnMap.current = true;
        wallClickRef.current = point ? { wall, point } : null;
        selectSurface(
          surfaceKey({
            kind: "wall",
            sector: wallSector,
            wall,
            part: "middle",
          }),
        );
        setSelection(walls);
      },
      onViewChange: updateViewStatus,
      onMapChange: (next, details) => {
        if (details.reason === "agent") {
          commitAgentEdit(next);
          return;
        }
        if (details.reason === "agent-join") {
          commitAgentEdit(next, "join rooms");
          return;
        }
        commit(
          next,
          details.reason === "move-key"
            ? "nudge"
            : details.reason === "height-key"
              ? "heights"
              : undefined,
        );
      },
      onAgentAction: logAgentAction,
      onRename: (name) => {
        showPatch({ fields: { name } });
        onRename?.(name);
      },
      onRefuse: refuseGraphEdit,
      onSelectionChange: (next) => {
        pickedOnMap.current = true;
        setSelection(next);
        setScenePicked([]);
      },
      onMapSelect: () => setSurface(null),
      onDraftMapChange: (draft) => drafts.publish(draft),
      onContextTarget: (target) => reportMenuTarget(target),
    };
  });
  const handleCanvasWallSelect = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onWallSelect"]>
  >(
    (wallSector, wall, walls, point) =>
      canvasActions.current.onWallSelect(wallSector, wall, walls, point),
    [],
  );
  const handleCanvasViewChange = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onViewChange"]>
  >((status) => canvasActions.current.onViewChange(status), []);
  const handleCanvasMapChange = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onMapChange"]>
  >((next, details) => canvasActions.current.onMapChange(next, details), []);
  const handleCanvasAgentAction = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onAgentAction"]>
  >(
    (action, report) => canvasActions.current.onAgentAction(action, report),
    [],
  );
  const handleCanvasRename = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onRename"]>
  >((name) => canvasActions.current.onRename(name), []);
  const handleCanvasRefuse = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onRefuse"]>
  >((problem) => canvasActions.current.onRefuse(problem), []);
  const handleCanvasSelectionChange = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onSelectionChange"]>
  >(
    (next, details) => canvasActions.current.onSelectionChange(next, details),
    [],
  );
  const handleCanvasActiveSectorChange = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onActiveSectorChange"]>
  >((sector) => {
    pickedOnMap.current = true;
    setActiveSector(sector);
  }, []);
  const handleCanvasMapSelect = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onMapSelect"]>
  >(() => canvasActions.current.onMapSelect(), []);
  const handleCanvasDraftMapChange = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onDraftMapChange"]>
  >((draft) => canvasActions.current.onDraftMapChange(draft), []);
  const handleCanvasContextTarget = React.useCallback<
    NonNullable<React.ComponentProps<typeof MapCanvas>["onContextTarget"]>
  >((target) => canvasActions.current.onContextTarget(target), []);

  return (
    <>
      <div className="app" inert={Boolean(game)}>
        {/* Only the map takes an agent's steps, so the controls around it stay
            out of what a browser agent sees. */}
        <header className="topbar" data-agent-hidden>
          <h1 className="sr-only">
            {slot} {mapName}
          </h1>
          {navigation({
            open: isSidebarOpen,
            onOpenChange: setIsSidebarOpen,
            shortcut: shortcutKeys.toggleSidebar,
          })}
          <MapSwitcher
            episodeName={episode.name}
            maps={episode.maps.map((entry) =>
              entry.id === episode.currentId
                ? { ...entry, slot, name: mapName, hasError: issues.length > 0 }
                : entry,
            )}
            currentId={episode.currentId}
            canAddMap={episode.canAddMap}
            onOpenMap={episode.onOpenMap}
            onAddMap={onNewMap}
            onEpisodeHome={onOpenEpisodes}
          />
          <span className="separator" aria-hidden="true" />
          <div
            role="menubar"
            aria-label="Editor menus"
            className="flex items-center gap-0.5"
          >
            <Menu
              controller={menubarMenus[0]}
              onAction={(action) => runFileAction(action)}
            >
              <TopMenuTrigger
                triggerRef={(el) => {
                  menubarTriggers.current[0] = el;
                }}
                tabIndex={menubarIndex === 0 ? 0 : -1}
                onFocus={() => setMenubarIndex(0)}
                onKeyDown={onMenubarTriggerKeyDown(0)}
                onPointerEnter={onMenubarTriggerHover(0)}
              >
                File
              </TopMenuTrigger>
              <MenuContent onKeyDown={onMenubarContentKeyDown(0)}>
                <MenuItem value="episodes">Episode home</MenuItem>
                <MenuItem value="new">New map…</MenuItem>
                <MenuItem value="settings">Map settings…</MenuItem>
                {onShare ? <MenuItem value="share">Share…</MenuItem> : null}
                <MenuItem value="open">Replace with map file…</MenuItem>
                {map.graph ? (
                  map.graph.rooms ? (
                    <MenuItem value="rooms">Go back to rooms…</MenuItem>
                  ) : null
                ) : (
                  <MenuItem value="convert">
                    Convert to linedefs and sectors…
                  </MenuItem>
                )}
                <MenuItem value="save" shortcut={shortcutKeys.save}>
                  Save map file
                </MenuItem>
                <MenuSeparator />
                <MenuItem value="wad">Build WAD…</MenuItem>
                {onPublish ? (
                  <MenuItem value="publish">Publish…</MenuItem>
                ) : null}
              </MenuContent>
            </Menu>
            <Menu
              controller={menubarMenus[1]}
              onAction={(action) => runEditAction(action)}
            >
              <TopMenuTrigger
                triggerRef={(el) => {
                  menubarTriggers.current[1] = el;
                }}
                tabIndex={menubarIndex === 1 ? 0 : -1}
                onFocus={() => setMenubarIndex(1)}
                onKeyDown={onMenubarTriggerKeyDown(1)}
                onPointerEnter={onMenubarTriggerHover(1)}
              >
                Edit
              </TopMenuTrigger>
              <MenuContent onKeyDown={onMenubarContentKeyDown(1)}>
                <MenuItem
                  value="undo"
                  shortcut={shortcutKeys.undo}
                  disabled={!undoable.undo}
                >
                  Undo
                </MenuItem>
                <MenuItem
                  value="redo"
                  shortcut={shortcutKeys.redo}
                  disabled={!undoable.redo}
                >
                  Redo
                </MenuItem>
                <MenuSeparator />
                <MenuItem value="cut" shortcut="mod+x" disabled={!canCopy}>
                  Cut
                </MenuItem>
                <MenuItem value="copy" shortcut="mod+c" disabled={!canCopy}>
                  Copy
                </MenuItem>
                <MenuItem value="paste" shortcut="mod+v">
                  Paste
                </MenuItem>
                <MenuItem
                  value="duplicate"
                  shortcut={shortcutKeys.duplicate}
                  disabled={!canCopy}
                >
                  Duplicate
                </MenuItem>
                <MenuSeparator />
                {selectionTransforms.map(({ value, label, shortcut }) => (
                  <MenuItem
                    key={value}
                    value={value}
                    shortcut={shortcut ? shortcutKeys[shortcut] : undefined}
                    disabled={transformKeys.length === 0}
                  >
                    {label}
                  </MenuItem>
                ))}
                <MenuItem
                  value="transform"
                  disabled={transformKeys.length === 0}
                >
                  Turn or resize by…
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  value="selectAll"
                  shortcut={shortcutKeys.selectAll}
                  disabled={layout === "scene" || tool !== "select"}
                >
                  Select all
                </MenuItem>
                <MenuItem
                  value="invertSelection"
                  shortcut={shortcutKeys.invertSelection}
                  disabled={layout === "scene" || tool !== "select"}
                >
                  Invert selection
                </MenuItem>
                <MenuItem value="find" shortcut={shortcutKeys.find}>
                  Find and replace…
                </MenuItem>
              </MenuContent>
            </Menu>
            <Menu
              controller={menubarMenus[2]}
              onAction={(action) => runViewAction(action)}
            >
              <TopMenuTrigger
                triggerRef={(el) => {
                  menubarTriggers.current[2] = el;
                }}
                tabIndex={menubarIndex === 2 ? 0 : -1}
                onFocus={() => setMenubarIndex(2)}
                onKeyDown={onMenubarTriggerKeyDown(2)}
                onPointerEnter={onMenubarTriggerHover(2)}
              >
                View
              </TopMenuTrigger>
              <MenuContent onKeyDown={onMenubarContentKeyDown(2)}>
                <MenuRadioGroup
                  value={visibleLayout}
                  onValueChange={changeLayout}
                >
                  <MenuRadioItem value="map" closeOnSelect>
                    Map
                  </MenuRadioItem>
                  <MenuRadioItem value="split" disabled={narrow} closeOnSelect>
                    Split
                  </MenuRadioItem>
                  <MenuRadioItem value="scene" closeOnSelect>
                    3D
                  </MenuRadioItem>
                </MenuRadioGroup>
                <MenuSeparator />
                <MenuItem value="dock">
                  {showDock ? "Hide player view" : "Show player view"}
                </MenuItem>
                <MenuItem value="collapseDock" disabled={!showMapDock}>
                  {isDockCollapsed
                    ? "Expand player view"
                    : "Collapse player view"}
                </MenuItem>
                <MenuItem value="camera" shortcut={shortcutKeys.findCamera}>
                  Find camera on map
                </MenuItem>
                <MenuCheckboxItem
                  value="followSelection"
                  checked={isFollowing}
                  onCheckedChange={changeFollowing}
                  shortcut={shortcutKeys.followSelection}
                  closeOnSelect
                >
                  Follow selection in 3D
                </MenuCheckboxItem>
                <MenuCheckboxItem
                  value="showCamera"
                  checked={showCamera}
                  onCheckedChange={changeShowCamera}
                  shortcut={shortcutKeys.showCamera}
                  closeOnSelect
                >
                  Show 3D camera on map
                </MenuCheckboxItem>
                <MenuItem value="sound">
                  {sound ? "Hide sound" : "Show sound"}
                </MenuItem>
                <MenuCheckboxItem
                  value="perspective"
                  checked={sceneRenderer === "webgl"}
                  onCheckedChange={(checked) =>
                    changeRenderer(checked ? "webgl" : "columns")
                  }
                  closeOnSelect
                >
                  True perspective in 3D (WebGL)
                </MenuCheckboxItem>
                <MenuItem value="speedTest">3D speed test…</MenuItem>
                <MenuSeparator />
                <ThemeSubmenu />
                <MenuItem value="shortcuts" shortcut={shortcutKeys.help}>
                  Keyboard shortcuts
                </MenuItem>
              </MenuContent>
            </Menu>
            <Menu
              controller={menubarMenus[3]}
              onAction={(action) => runMapAction(action)}
            >
              <TopMenuTrigger
                triggerRef={(el) => {
                  menubarTriggers.current[3] = el;
                }}
                tabIndex={menubarIndex === 3 ? 0 : -1}
                onFocus={() => setMenubarIndex(3)}
                onKeyDown={onMenubarTriggerKeyDown(3)}
                onPointerEnter={onMenubarTriggerHover(3)}
              >
                Map
              </TopMenuTrigger>
              <MenuContent onKeyDown={onMenubarContentKeyDown(3)}>
                <MenuItem value="check" disabled={checks.length === 0}>
                  Check map
                </MenuItem>
                <MenuItem
                  value="play"
                  shortcut={shortcutKeys.play}
                  disabled={!canPlay}
                >
                  Play
                </MenuItem>
                <MenuItem
                  value="playHere"
                  shortcut={shortcutKeys.playHere}
                  disabled={!canPlay}
                >
                  Play from the 3D camera
                </MenuItem>
                <MenuItem value="coop" disabled={!canPlayCoop}>
                  Play together…
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
          <span data-agent-hidden role="status">
            {agentState.status === "idle" ? null : (
              <span className="flex h-7 items-center gap-2 rounded-[3px] border border-input bg-card pr-2.5 pl-2 text-sm">
                <Bot size={14} aria-hidden="true" />
                <span className="font-medium">Agent</span>
                <span className="text-muted-foreground">
                  {agentState.status === "asking"
                    ? "waiting for you"
                    : "working…"}
                </span>
                {agentState.status === "working" ? (
                  <Button
                    variant="text"
                    className="ml-1 text-foreground"
                    onClick={() => agentSession.stop()}
                  >
                    Stop
                  </Button>
                ) : null}
              </span>
            )}
          </span>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="Open map file"
            onChange={(event) => {
              void openFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <div className="topbar-end">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Undo"
              aria-keyshortcuts={ariaKeys(shortcutKeys.undo)}
              title={`Undo${keyHint(shortcutKeys.undo)}`}
              disabled={!undoable.undo}
              onClick={undo}
            >
              <Undo2 size={16} aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Redo"
              aria-keyshortcuts={ariaKeys(shortcutKeys.redo)}
              title={`Redo${keyHint(shortcutKeys.redo)}`}
              disabled={!undoable.redo}
              onClick={redo}
            >
              <Redo2 size={16} aria-hidden="true" />
            </Button>
            {issues.length === 0 ? (
              <span className={buttonVariants({ variant: "ghost" })}>
                <span className="sr-only">Map check: </span>
                {isChecking ? (
                  <Loader
                    size={15}
                    className="text-muted-foreground motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <CircleCheck
                    size={15}
                    className="text-success"
                    aria-hidden="true"
                  />
                )}
                <span className="max-xl:sr-only">{mapStatus}</span>
              </span>
            ) : (
              <Button
                variant="ghost"
                title="Open map check"
                aria-label={`Map check: ${mapStatus}`}
                onClick={showMapCheck}
              >
                <TriangleAlert
                  size={15}
                  className="text-destructive"
                  aria-hidden="true"
                />
                <span className="max-xl:sr-only">{mapStatus}</span>
              </Button>
            )}
            {onShare ? (
              <Button title="Share" onClick={onShare}>
                <Share2 size={14} aria-hidden="true" />
                <span className="max-xl:sr-only">Share</span>
              </Button>
            ) : null}
            <Button
              disabled={!canPlayCoop}
              title="Play together"
              onClick={openCoop}
            >
              <Users size={14} aria-hidden="true" />
              <span className="max-xl:sr-only">Play together</span>
            </Button>
            <Button
              variant="primary"
              disabled={!canPlay}
              aria-keyshortcuts={ariaKeys(shortcutKeys.play)}
              title={`Play${keyHint(shortcutKeys.play)}`}
              onClick={play}
            >
              <Play size={14} aria-hidden="true" />
              Play
            </Button>
            {isPanelCollapsed && !isHome ? (
              <button
                type="button"
                className="inspect-hint"
                onClick={() => collapsePanel(false)}
              >
                Inspect
              </button>
            ) : null}
            <Tooltip type="label" shortcut={shortcutKeys.togglePanel}>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-expanded={!isPanelCollapsed}
                    aria-controls="editor-panel"
                    onClick={togglePanel}
                  />
                }
              >
                <PanelRight size={16} aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {isPanelCollapsed ? "Show panel" : "Hide panel"}
                {shortcutKeys.togglePanel ? (
                  <TooltipShortcut>
                    <KbdText keys={shortcutKeys.togglePanel} />
                  </TooltipShortcut>
                ) : null}
              </TooltipContent>
            </Tooltip>
          </div>
        </header>
        <div data-agent-hidden>{isHomeEntry ? <EditorHint /> : null}</div>

        <main
          className="workspace"
          data-panel={isPanelCollapsed ? "hidden" : undefined}
        >
          <div className="views" data-layout={visibleLayout}>
            <SegmentedControl
              aria-label="Main view"
              data-agent-hidden
              className="view-switch"
              value={visibleLayout}
              onValueChange={(next, details) => {
                changeLayout(next as ViewLayout);
                if (next === "scene" && details.source !== "keyboard") {
                  focusPane("scene");
                }
              }}
            >
              <SegmentedControlItem value="map" className={viewSwitchItem}>
                Map
              </SegmentedControlItem>
              <SegmentedControlItem
                value="split"
                disabled={narrow}
                className={viewSwitchItem}
              >
                Split
              </SegmentedControlItem>
              <SegmentedControlItem value="scene" className={viewSwitchItem}>
                3D
              </SegmentedControlItem>
            </SegmentedControl>
            <ResizablePanelGroup
              className="views-group"
              defaultLayout={initialLayout.sizes}
              onLayoutCommit={(sizes) => {
                splitSizes.current = sizes;
                saveView({ sizes });
              }}
            >
              <ResizablePanel className="view-panel map-panel" minSize="340px">
                <section
                  ref={setMapPane}
                  className="pane map-pane"
                  aria-label="Top-down map"
                  data-pane="map"
                  data-thing-panel={
                    visibleLayout === "scene" ? undefined : thingPanelState
                  }
                  onFocus={() => {
                    focusedPane.current = "map";
                  }}
                  onPointerEnter={() => {
                    hoveredPane.current = "map";
                  }}
                  onPointerMove={({ clientX, clientY, target }) => {
                    mapPointer.current = (target as Element).closest(
                      ".player-dock, [data-map-control]",
                    )
                      ? null
                      : { clientX, clientY };
                  }}
                  onPointerLeave={() => {
                    hoveredPane.current = null;
                    mapPointer.current = null;
                  }}
                >
                  {visibleLayout === "scene" ? null : library}
                  <MenuContextTrigger
                    controller={menu}
                    className="contents"
                    onContextMenuCapture={normalizeControlClick}
                  >
                    <MapCanvas
                      key={mapVersion}
                      map={map}
                      tool={tool}
                      editMode={editMode}
                      grid={grid}
                      gridSize={gridSetting.size}
                      autoMerge={gridSetting.merge}
                      onWallSelect={handleCanvasWallSelect}
                      onViewChange={handleCanvasViewChange}
                      onGrabChange={grabs.publish}
                      thingKind={thingKind}
                      thingType={placingType}
                      customThings={customThings}
                      activeSector={activeSector}
                      selection={selection}
                      onMapChange={handleCanvasMapChange}
                      onAgentAction={handleCanvasAgentAction}
                      onRename={onRename ? handleCanvasRename : undefined}
                      onRefuse={handleCanvasRefuse}
                      checkContext={context}
                      onToolChange={setTool}
                      onActiveSectorChange={handleCanvasActiveSectorChange}
                      onSelectionChange={handleCanvasSelectionChange}
                      onMapSelect={handleCanvasMapSelect}
                      onDraftMapChange={handleCanvasDraftMapChange}
                      camera={camera}
                      findCameraKeys={shortcutKeys.findCamera}
                      fitMapKeys={shortcutKeys.fitMap}
                      onFindCamera={handleCanvasFindCamera}
                      cameraLook={
                        !showCamera ? "hidden" : isFollowing ? "faint" : "shown"
                      }
                      highlightedWall={
                        parsedSurface?.kind === "wall"
                          ? parsedSurface.wall
                          : null
                      }
                      findCameraRequest={findCameraRequest}
                      fitRequest={fitRequest}
                      fitSelectionRequest={fitSelectionRequest}
                      zoomRequest={zoomRequest}
                      fitAround={[
                        hasAgentCard && "[data-agent-card]",
                        showMapDock && ".player-dock",
                        ".map-tools",
                        isMapWide && ".grid-controls",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                      selectAllRequest={selectAllRequest}
                      focusRequest={focusRequest}
                      callouts={callouts}
                      links={links}
                      trail={showTrail ? (playtest?.run ?? null) : null}
                      peers={peers}
                      agentAt={
                        agentState.status === "idle"
                          ? null
                          : (agentAsk?.at ?? agentState.request?.at ?? null)
                      }
                      drawShape={drawShape}
                      drawSides={drawSides}
                      drawRequest={drawRequest}
                      lookAtRequest={lookAtRequest}
                      onContextTarget={handleCanvasContextTarget}
                      onDrawingChange={setDraftCorners}
                      contextMenuOpen={contextMenuOpen}
                      sound={soundReached}
                    />
                  </MenuContextTrigger>
                  <ZoomControl
                    keys={shortcutKeys}
                    zoomMenu={zoomMenu}
                    zoomRef={showZoom}
                    onZoomAction={runZoomAction}
                  />
                  {sound && soundRoom && soundReached ? (
                    <SoundPanel
                      reach={soundReached}
                      source={soundRoom.name}
                      doorsOpen={sound.doorsOpen}
                      floorsMoved={sound.floorsMoved}
                      onDoorsOpenChange={(doorsOpen) =>
                        setSound({ ...sound, doorsOpen })
                      }
                      onFloorsMovedChange={(floorsMoved) =>
                        setSound({ ...sound, floorsMoved })
                      }
                      onClose={() => setSound(null)}
                    />
                  ) : null}
                  <AgentCard
                    session={agentState}
                    map={map}
                    customThings={customThings}
                    doneEdits={undoable.done}
                    onAnswer={(yes, always) =>
                      agentSession.answer(yes, { always })
                    }
                    onStop={() => agentSession.stop()}
                    onUndoAll={undoAgentRequest}
                    onDismiss={() => agentSession.dismiss()}
                  />
                  {showMapDock ? (
                    <PlayerDock
                      isCollapsed={isDockCollapsed}
                      isDrawing={draftCorners.length > 0}
                      onCollapsedChange={collapseDock}
                      actions={
                        <Toggle
                          className="size-6 min-h-0 px-0"
                          aria-label="Follow selection"
                          title={followTitle}
                          pressed={isFollowing}
                          onPressedChange={changeFollowing}
                        >
                          <ScanEye size={14} aria-hidden="true" />
                        </Toggle>
                      }
                    >
                      {scene}
                    </PlayerDock>
                  ) : null}
                  {visibleLayout === "scene" ? null : (
                    <>
                      {undoToastPill}
                      <MapTools
                        value={mapMode}
                        isThingPanelClosed={thingPanel.isCollapsed}
                        keys={shortcutKeys}
                        onValueChange={chooseMode}
                        onReselect={reselectMode}
                      />
                    </>
                  )}
                  {isMapWide ? (
                    <GridControls
                      gridSize={gridSetting.size}
                      gridMenu={gridMenu}
                      isSnapping={gridSetting.snap}
                      keys={shortcutKeys}
                      onSnapChange={(snap) =>
                        changeGrid({ ...gridSetting, snap })
                      }
                    />
                  ) : null}
                </section>
              </ResizablePanel>
              <ResizableHandle
                className="view-handle"
                aria-label="Resize map and 3D view"
                data-agent-hidden
              />
              <ResizablePanel
                className="view-panel scene-panel"
                minSize="280px"
              >
                <section
                  className="pane scene-pane"
                  data-agent-hidden
                  aria-label="3D view"
                  data-pane="scene"
                  onFocus={() => {
                    focusedPane.current = "scene";
                  }}
                  onPointerEnter={() => {
                    hoveredPane.current = "scene";
                  }}
                  onPointerLeave={() => {
                    hoveredPane.current = null;
                  }}
                >
                  <div
                    className="scene-frame"
                    data-thing-panel={
                      visibleLayout === "scene" ? thingPanelState : undefined
                    }
                  >
                    {visibleLayout === "scene" ? library : null}
                    {visibleLayout === "map" ? null : scene}
                    {visibleLayout === "scene" ? (
                      <>
                        {undoToastPill}
                        <MapTools
                          value={mapMode}
                          isDrawDisabled
                          isThingPanelClosed={thingPanel.isCollapsed}
                          keys={shortcutKeys}
                          onValueChange={chooseMode}
                          onReselect={reselectMode}
                        />
                      </>
                    ) : null}
                  </div>
                  <div className="scene-bar">
                    {sceneStatus}
                    {sceneKeys}
                    <Toggle
                      variant="outline"
                      className="min-h-8 px-2.5"
                      title="Use arrow keys to nudge the selected wall's texture instead of moving the camera"
                      pressed={isNudgingTextures}
                      onPressedChange={setIsNudgingTextures}
                    >
                      <Move size={14} aria-hidden="true" />
                      Nudge texture
                    </Toggle>
                    <Toggle
                      variant="outline"
                      className="min-h-8 px-2.5"
                      title={followTitle}
                      pressed={isFollowing}
                      onPressedChange={changeFollowing}
                    >
                      <ScanEye size={14} aria-hidden="true" />
                      Follow selection
                    </Toggle>
                    {visibleLayout === "scene" ? (
                      <Button onClick={findCameraOnMap}>Find on map</Button>
                    ) : null}
                    <Button
                      disabled={!canPlay}
                      title="Play the map from where the 3D view stands"
                      onClick={playFromCamera}
                    >
                      <Play size={14} aria-hidden="true" />
                      Play from here
                    </Button>
                  </div>
                </section>
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>

          <aside
            id="editor-panel"
            className="side"
            tabIndex={-1}
            hidden={isPanelCollapsed}
            data-agent-hidden
            onKeyDownCapture={(event) => {
              if (endsFieldEdit(event.nativeEvent, event.currentTarget)) {
                returnFocus();
              }
            }}
          >
            <MapFocusContext value={returnFocus}>
              {isHome ? (
                <>
                  {hasCheckError ? mapCheckSection : null}
                  <MapHeader
                    name={mapName}
                    map={map}
                    onRename={onMapSettings}
                    onShare={onShare}
                    onPublish={onPublish}
                  />
                  {map.graph ? (
                    <p className="agent-log" role="note">
                      {graphMapNote}
                    </p>
                  ) : null}
                  {onlineNotice ? (
                    <p className="agent-log" role="status">
                      {onlineNotice}
                    </p>
                  ) : null}
                  {shownNotice ? (
                    <p className="agent-log" role="status">
                      {shownNotice}
                    </p>
                  ) : null}
                  {fileError ? (
                    <section className="inspector-section issues" role="alert">
                      <h2>Map problem</h2>
                      <p>{fileError}</p>
                    </section>
                  ) : null}

                  {hasCheckError ? null : mapCheckSection}
                  <NewMapPanel
                    map={map}
                    corners={draftCorners}
                    drawing={tool === "draw"}
                  />
                  <MapSettingsSection
                    settings={{ slot, par, sky, music, description, intertext }}
                    slots={freeSlots(
                      episode.maps.filter(
                        (entry) => entry.id !== episode.currentId,
                      ),
                      slot,
                      iwadGame,
                    )}
                    game={iwadGame}
                    complevel={map.complevel ?? "vanilla"}
                    onChange={onSettingsChange}
                    onComplevelChange={(level) =>
                      commit(withComplevel(map, level))
                    }
                  />
                  <SkillBalanceSection map={map} custom={customThings} />
                  <PlaytestPanel
                    saved={playtest}
                    notes={map.notes ?? noNotes}
                    shown={showTrail}
                    par={par}
                    onShownChange={setShowTrail}
                    onParChange={(next) => void onSettingsChange({ par: next })}
                    onClear={() => {
                      setPlaytest(null);
                      void clearPlaytest(mapId).catch(() => undefined);
                    }}
                    onShowNote={(note) =>
                      showTarget({ kind: "empty", point: note })
                    }
                    onDeleteNote={(note) => commit(removeNote(map, note.id))}
                  />
                </>
              ) : (
                <>
                  <div className="panel-top-row">
                    <button
                      type="button"
                      className="panel-back"
                      aria-label={`Back to ${mapName}`}
                      onClick={() => {
                        clearSelection();
                        if (tool === "thing") setTool("select");
                        returnFocus();
                      }}
                    >
                      <ChevronLeft size={14} aria-hidden="true" />
                      <span className="truncate">{mapName}</span>
                    </button>
                    {issues.length > 0 ? (
                      <button
                        type="button"
                        className="check-pill"
                        aria-label={`Map check: ${errorSummary}`}
                        onClick={showMapCheck}
                      >
                        <CircleX size={12} aria-hidden="true" />
                        {errorSummary}
                      </button>
                    ) : null}
                  </div>
                  <header className="selection-header">
                    <div className="min-w-0 flex-1">
                      {roomSelected && sector ? (
                        <Input
                          aria-label="Room name"
                          variant="ghost"
                          className="-mx-1.5 -mt-0.5 text-[18px] font-semibold"
                          maxLength={80}
                          value={sector.name}
                          onValueChange={(name) =>
                            commit(
                              updateSector(map, sector.id, { name }),
                              `sector:${sector.id}`,
                            )
                          }
                        />
                      ) : (
                        <h2>{selectionTitle}</h2>
                      )}
                      <p>{selectionMeta}</p>
                    </div>
                    {sector ? (
                      <Menu onAction={(action) => runQuickBuild(action)}>
                        <MenuTrigger
                          className={buttonVariants({
                            variant: "ghost",
                            size: "icon",
                            className: "shrink-0",
                          })}
                          aria-label={`Quick build around ${sector.name}`}
                          title="Quick build"
                        >
                          <Ellipsis size={16} aria-hidden="true" />
                        </MenuTrigger>
                        <MenuContent align="end">
                          {roomSides.map((side) => (
                            <MenuItem key={side} value={side}>
                              Add a room to the {side}
                            </MenuItem>
                          ))}
                          <MenuSeparator />
                          <MenuItem value="imp">Add an imp</MenuItem>
                          <MenuItem value="door">Make a door</MenuItem>
                        </MenuContent>
                      </Menu>
                    ) : null}
                    {selectedRooms.length > 1 ? (
                      <ul
                        aria-label="Selected rooms"
                        className="m-0 flex w-full list-none flex-wrap gap-1.5 p-0"
                      >
                        {selectedRooms.map((room) => (
                          <li key={room.id}>
                            <button
                              type="button"
                              className="room-chip"
                              aria-label={`Select only ${room.name}`}
                              onClick={() => selectRoom(room.id)}
                            >
                              {room.name}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <SelectionProblems
                      map={map}
                      scope={problemScope}
                      issues={checks}
                      checks={checkRows}
                      canFix={checkedMap === map}
                      onFix={(fixed) => commit(fixed)}
                      onShow={showIssue}
                    />
                  </header>
                  {onlineNotice ? (
                    <p className="agent-log" role="status">
                      {onlineNotice}
                    </p>
                  ) : null}
                  {shownNotice ? (
                    <p className="agent-log" role="status">
                      {shownNotice}
                    </p>
                  ) : null}
                  {fileError ? (
                    <section className="inspector-section issues" role="alert">
                      <h2>Map problem</h2>
                      <p>{fileError}</p>
                    </section>
                  ) : null}

                  {pickedSurfaces.length > 1 ? (
                    <GradientPanel
                      key={pickedKeys.join()}
                      count={pickedSurfaces.length}
                      heights={gradientEnds(map, pickedKeys, "height")}
                      lights={gradientEnds(map, pickedKeys, "light")}
                      onApply={(what, from, to) => {
                        const next = gradient(map, pickedKeys, what, from, to);
                        if (next !== map) commit(next);
                      }}
                    />
                  ) : null}

                  {surface &&
                  surfaceInfo &&
                  !surfaceInfo.thing &&
                  !selectedWall ? (
                    <section
                      className="inspector-section"
                      aria-label="Selected surface"
                    >
                      <h2>Surface</h2>
                      <SurfacePanel
                        key={surface}
                        info={surfaceInfo}
                        assets={assets}
                        onPaint={(texture, wholeRoom) =>
                          commit(paintSurface(map, surface, texture, wholeRoom))
                        }
                      />
                    </section>
                  ) : null}

                  {selectedWalls.length > 1 ? (
                    <LinesInspector
                      map={map}
                      walls={selectedWalls}
                      onlySurfaces={matchedWallSurfaces}
                      assets={assets}
                      onPaint={(texture, part) =>
                        commit(
                          paintWalls(
                            map,
                            selectedWalls,
                            texture,
                            part
                              ? { part }
                              : matchedWallSurfaces
                                ? { only: matchedWallSurfaces }
                                : undefined,
                          ),
                        )
                      }
                      onOffset={(key, value, shift) =>
                        commit(
                          updateWallSides(map, selectedWalls, (side) => ({
                            [key]:
                              (shift ? (side[key] ?? 0) + value : value) ||
                              undefined,
                          })),
                          `lines:${selectedWalls.join()}`,
                        )
                      }
                      onFlag={(flag, on) =>
                        commit(
                          updateWalls(map, selectedWalls, {
                            [flag]: on || undefined,
                          }),
                        )
                      }
                      onAction={(kind) => {
                        const next = setWallsAction(map, selectedWalls, kind);
                        if (commit(next)) selectNewSwitches(next);
                      }}
                      onTag={(tag) =>
                        commit(
                          setWallsTag(map, selectedWalls, tag),
                          `lines:${selectedWalls.join()}`,
                        )
                      }
                      onTargetChange={(target) =>
                        commit(setLinesTarget(map, selectedWalls, target))
                      }
                      onFrontChange={(front) =>
                        commit(updateWalls(map, selectedWalls, { front }))
                      }
                    />
                  ) : line && selectedWall ? (
                    <LineInspector
                      key={`${line.wall}:${line.sector.id}`}
                      map={map}
                      wall={line.wall}
                      sector={line.sector.id}
                      assets={assets}
                      onAddSwitch={
                        freeWall
                          ? () => {
                              const added = addSwitch(
                                map,
                                freeWall,
                                clickedOn(line.wall) ??
                                  wallMiddle(map, line.wall),
                                null,
                                grid,
                              );
                              if (!commit(added.map)) return;
                              selectSwitches([added.id]);
                              focusPane(
                                visibleLayout === "scene" ? "scene" : "map",
                              );
                            }
                          : undefined
                      }
                      onMakeDoor={
                        wallTakesDoor
                          ? () => {
                              const added = addWallDoor(
                                map,
                                line.wall,
                                defaultDoor,
                              );
                              if ("reason" in added) {
                                setNotice(added.reason);
                                return;
                              }
                              if (!commit(added.map)) return;
                              setNotice("");
                              applyMenuSelection({
                                keys: [],
                                sector: added.id,
                              });
                              returnFocus();
                            }
                          : undefined
                      }
                      onSelectSide={(side) =>
                        selectSurface(
                          surfaceKey({ ...selectedWall, sector: side }),
                        )
                      }
                      onPaint={(part, texture, wholeRoom) =>
                        commit(
                          paintSurface(
                            map,
                            surfaceKey({ ...selectedWall, part }),
                            texture,
                            wholeRoom,
                          ),
                        )
                      }
                      onLineChange={(patch) => {
                        const next = updateLine(map, line.wall, patch);
                        const exit =
                          line.settings.action?.kind === "exit"
                            ? null
                            : addExitSwitch(
                                next,
                                line.wall,
                                clickedOn(line.wall),
                                grid,
                              );
                        if (exit) {
                          if (commit(exit.map)) selectSwitches([exit.id]);
                          return;
                        }
                        commit(
                          getIsTeleport(line.settings.action?.kind)
                            ? next
                            : landTeleport(next, line.wall),
                          `line:${line.wall}`,
                        );
                      }}
                      onSideChange={(patch) =>
                        commit(
                          updateLineSide(map, line.wall, line.sector.id, patch),
                          `line:${line.wall}:${line.sector.id}`,
                        )
                      }
                      onTargetChange={(target) =>
                        commit(setLineTarget(map, line.wall, target))
                      }
                      onAlign={
                        alignedMap === map
                          ? undefined
                          : () => commit(alignedMap)
                      }
                    />
                  ) : !selectedSwitch && thing ? (
                    <ThingInspector
                      map={map}
                      things={selectedThings}
                      custom={customThings}
                      grid={grid}
                      onChange={(patch) =>
                        commit(
                          updateThings(
                            map,
                            selectedThings.map((item) => item.id),
                            patch,
                          ),
                          `thing:${selectedThings.map((item) => item.id).join()}`,
                        )
                      }
                    />
                  ) : selectedRooms.length > 1 &&
                    !selectedSwitch &&
                    !thing &&
                    !placingThings ? (
                    <RoomsInspector
                      map={map}
                      rooms={selectedRooms}
                      assets={assets}
                      onChange={(patch) =>
                        commit(
                          selectedRooms.reduce((next, room) => {
                            if (patch.wallTexture) {
                              return setRoomWalls(
                                next,
                                room.id,
                                patch.wallTexture,
                              );
                            }
                            // A door has no ceiling height of its own.
                            return updateSector(
                              next,
                              room.id,
                              room.door && "ceiling" in patch ? {} : patch,
                            );
                          }, map),
                          `rooms:${selectedRooms.map((room) => room.id).join()}`,
                        )
                      }
                      onDoor={(change) =>
                        !(
                          change === true && getIsDeepDoorRefused(selectedRooms)
                        ) &&
                        commit(
                          selectedRooms.reduce((next, room) => {
                            if (change === true) {
                              return room.door
                                ? next
                                : setRoomDoor(next, room.id, defaultDoor, {
                                    rename: true,
                                  });
                            }
                            if (change === false) {
                              return setRoomDoor(next, room.id, undefined, {
                                rename: true,
                              });
                            }
                            if (!room.door) return next;
                            if (typeof change === "function") {
                              return setRoomDoor(
                                next,
                                room.id,
                                change(room.door, room),
                              );
                            }
                            const opened = setRoomDoor(next, room.id, {
                              ...room.door,
                              ...change,
                            });
                            return change.texture
                              ? setDoorTexture(opened, room.id, change.texture)
                              : opened;
                          }, map),
                          `rooms:${selectedRooms.map((room) => room.id).join()}`,
                        )
                      }
                      onShift={(key, delta) => {
                        const next = shiftRooms(
                          map,
                          selectedRooms.map((room) => room.id),
                          key,
                          delta,
                        );
                        if (next !== map) {
                          commit(
                            next,
                            `rooms:${selectedRooms.map((room) => room.id).join()}`,
                          );
                        }
                      }}
                    />
                  ) : sector && !selectedSwitch && !thing && !placingThings ? (
                    <SectorInspector
                      key={sector.id}
                      map={map}
                      sector={sector}
                      assets={assets}
                      onChange={(patch) =>
                        !(
                          "door" in patch &&
                          patch.door &&
                          getIsDeepDoorRefused([sector])
                        ) &&
                        commit(
                          "door" in patch
                            ? patch.door &&
                              patch.door.texture !== sector.door?.texture &&
                              patch.door.key === sector.door?.key &&
                              patch.door.opensBy === sector.door?.opensBy
                              ? setDoorTexture(
                                  setRoomDoor(map, sector.id, patch.door, {
                                    rename: true,
                                  }),
                                  sector.id,
                                  patch.door.texture,
                                )
                              : setRoomDoor(map, sector.id, patch.door, {
                                  rename: true,
                                })
                            : "lift" in patch
                              ? setRoomLift(map, sector.id, patch.lift)
                              : patch.wallTexture
                                ? setRoomWalls(
                                    map,
                                    sector.id,
                                    patch.wallTexture,
                                  )
                                : updateSector(map, sector.id, patch),
                          `sector:${sector.id}`,
                        )
                      }
                    />
                  ) : (
                    <section className="inspector-section">
                      <h2>{selectedSwitch ? "Switch" : "Inspector"}</h2>
                      {selectedSwitch ? (
                        <SwitchInspector
                          key={selectedSwitch.id}
                          map={map}
                          item={selectedSwitch}
                          doors={doors}
                          assets={assets}
                          light={
                            map.sectors.find(
                              (item) => item.id === selectedSwitch.sector,
                            )?.light ?? 255
                          }
                          onChange={(patch) =>
                            commit(updateSwitch(map, selectedSwitch.id, patch))
                          }
                        />
                      ) : (
                        <p className="text-muted-foreground">
                          {placingThings
                            ? "Pick a thing from the Things list, then click a floor to place it."
                            : "Click a room or thing on the map."}
                        </p>
                      )}
                    </section>
                  )}

                  {partOf ? (
                    <p className="part-of">
                      <span className="min-w-0 truncate">
                        {partOf.label} {partOf.room.name}
                      </span>
                      <button
                        type="button"
                        aria-label={`Select room ${partOf.room.name}`}
                        onClick={() => selectRoom(partOf.room.id)}
                      >
                        Select room
                      </button>
                    </p>
                  ) : null}
                  <NewMapPanel
                    map={map}
                    corners={draftCorners}
                    drawing={tool === "draw"}
                  />
                </>
              )}
            </MapFocusContext>
          </aside>
        </main>
        <footer className="status-bar" data-agent-hidden>
          <p className="status-hint">
            <strong>{modeNames[mapMode]}</strong>
            {refusal ? (
              <span key={refusal.at} role="alert" className="text-destructive">
                {refusal.status}
              </span>
            ) : connectionNotice ? (
              <span className="text-warning">{connectionNotice}</span>
            ) : touchOnly && tool === "select" ? (
              visibleLayout === "scene" ? (
                "Tap a surface to select it."
              ) : (
                "Drag to pan. Pinch to zoom."
              )
            ) : touchOnly && tool === "switch" ? (
              "Tap a wall, then choose what the switch opens."
            ) : tool === "select" ? (
              <GrabHint
                grabs={grabs}
                map={map}
                customThings={customThings}
                fallback={modeHints[editMode]}
              />
            ) : tool === "thing" ? (
              `Placing ${placingLabel}. ${toolHints.thing}`
            ) : tool === "draw" && drawShape !== "outline" ? (
              shapeHints[drawShape]
            ) : (
              toolHints[tool]
            )}
          </p>
          <div>
            {tool === "draw" ? (
              <Menu>
                <MenuTrigger
                  className={buttonVariants({
                    variant: "text",
                    className: "min-h-5 px-1 font-mono text-[11px]",
                  })}
                  title="The shape a new room is drawn as"
                >
                  Shape {shapeLabel(drawShape, drawSides)}
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuRadioGroup
                    value={
                      drawShape === "polygon" ? String(drawSides) : drawShape
                    }
                    onValueChange={(value) => {
                      const sides = Number(value);
                      if (Number.isFinite(sides)) {
                        setDrawShape("polygon");
                        setDrawSides(sides);
                      } else {
                        setDrawShape(value as DrawShape);
                      }
                    }}
                  >
                    {[
                      "outline",
                      "rectangle",
                      "ellipse",
                      "grid",
                      ...polygonSides.map(String),
                    ].map((value) => (
                      <MenuRadioItem key={value} value={value} closeOnSelect>
                        {Number.isFinite(Number(value))
                          ? shapeLabel("polygon", Number(value))
                          : shapeLabel(value as DrawShape, 0)}
                      </MenuRadioItem>
                    ))}
                  </MenuRadioGroup>
                </MenuContent>
              </Menu>
            ) : null}
            <span className="max-2xl:hidden">
              {countOf(Object.keys(map.vertices).length, "vertex", "vertices")}{" "}
              · {countOf(lineCount, "line", "lines")}
            </span>
            <span>
              {countOf(map.sectors.length, "sector", "sectors")} ·{" "}
              {countOf(map.things.length, "thing", "things")}
            </span>
            <span ref={pointerStatus} title="Doom coordinates, Y grows north">
              X - Y -
            </span>
            {isMapWide ? null : (
              <Menu>
                <MenuTrigger
                  className={buttonVariants({
                    variant: "text",
                    className: "min-h-5 px-1 font-mono text-[11px]",
                  })}
                  title={gridTitle}
                >
                  Grid {gridSetting.size} · Snap{" "}
                  {gridSetting.snap ? "on" : "off"}
                </MenuTrigger>
                {gridMenu}
              </Menu>
            )}
            {tooBig ? (
              <span role="alert" className="text-destructive">
                Not saved: {tooBig} Remove some to save again.
              </span>
            ) : (
              <span role="status">{saveLabels[saveStatus]}</span>
            )}
          </div>
        </footer>
      </div>
      <MapContextMenu
        controller={menu}
        keys={keysIn(shortcutKeys, menuScope)}
        map={map}
        target={menuTarget}
        customThings={customThings}
        things={{
          recent: recentThings,
          kinds: placeable,
          onPlace: pickThing,
          onBrowse: () => {
            if (mapMode !== "things") chooseMode("things");
            thingPanel.setTab(
              defaultThingTab(map, { kind: thingKind, type: placingType }),
            );
            thingPanel.open();
          },
        }}
        grid={grid}
        editMode={editMode}
        edit={{
          canCopy,
          canTransform: transformKeys.length > 0,
          onCopy: () => copySelection(false),
          onCut: () => copySelection(true),
          onPaste: (point) => pasteFragment(heldFragment(), point),
          onDuplicate: duplicateSelection,
          onTransform: (transform) => transformSelection([transform]),
          onTransformBy: () => setTransforming(transformKeys),
          onPrefabs: (point) =>
            setPrefabsAt({ point, selected: copyParts(map, parts) }),
          onCurve: (wall) => setCurving(wallsWith(wall)),
          onFlip: (wall, sides) => flipSelection(wallsWith(wall), sides),
          onStairs: (room) =>
            setStairs(
              selectedRooms.some((item) => item.id === room) &&
                selectedRooms.length > 1
                ? selectedRooms.map((item) => item.id)
                : [room],
            ),
        }}
        textures={{
          picked: look?.kind === "wall" ? look.texture : null,
          widthOf: (name) => assets.texture(name).width,
          onPick: (name) => {
            setLook({ kind: "wall", texture: name });
            setPieceNewer(false);
            setNotice(`Picked up ${name}. Right-click a wall to apply it.`);
          },
          onReplace: (kind, from) => setReplacing({ kind, from }),
        }}
        onOpenChange={(open, details) => {
          const target = menuTargetRef.current;
          if (open && !target) {
            details.cancel();
            return;
          }
          menuOpen.current = open;
          setContextMenuOpen(open);
          if (open && target) selectTarget(target);
        }}
        onCommit={(next, selected) => {
          if (!commit(next)) return;
          setNotice("");
          if (selected) applyMenuSelection(selected);
        }}
        onSelect={applyMenuSelection}
        onMoveCamera={(point) => camera.moveTo(map, point)}
        onTurnCamera={(point) => camera.turnTo(point)}
        onShow={showInScene}
        onFindCamera={findCameraOnMap}
        onFitMap={() => setFitRequest((request) => request + 1)}
        onDrawRoom={(point) =>
          setDrawRequest((request) => ({
            id: (request?.id ?? 0) + 1,
            point,
          }))
        }
      />
      {showShortcuts ? (
        <ShortcutSheet onClose={() => setShowShortcuts(false)} />
      ) : null}
      {replacing ? (
        <TexturePicker
          kind={replacing.kind}
          title={`Replace ${replacing.from} everywhere`}
          context={`${countTexture(map, replacing.from, replacing.kind)} in this map`}
          value={replacing.from}
          common={replacing.kind === "flat" ? floorTextures : wallTextures}
          use={replacing.kind === "flat" ? flatUse(map) : wallUse(map)}
          picture={replacing.kind === "flat" ? assets.flat : assets.texture}
          assets={assets}
          light={255}
          onApply={(to) => {
            const replaced = replaceTexture(
              map,
              replacing.from,
              to,
              replacing.kind,
            );
            if (replaced.count === 0 || !commit(replaced.map)) return;
            setNotice(
              `Replaced ${replacing.from} with ${to} in ${replaced.count} ${replaced.count === 1 ? "place" : "places"}.`,
            );
          }}
          onClose={() => setReplacing(null)}
        />
      ) : null}
      {curving ? (
        <CurveDialog
          walls={curving.length}
          onApply={(segments, distance) => {
            const curved = curveWalls(map, curving, segments, distance);
            if (curved === map) {
              setNotice("Those walls can't bend that way, or carry a switch.");
              return;
            }
            // The walls picked are now runs of new ones.
            if (
              commitTool(
                curved,
                "That curve would cross another wall. Try a smaller bulge.",
              )
            ) {
              setSurface(null);
              setSelection([]);
            }
          }}
          onClose={() => setCurving(null)}
        />
      ) : null}
      {stairs ? (
        <StairsDialog
          rooms={stairs.length}
          onApply={(steps, height, ceilings) => {
            if (stairs.length > 1) {
              const stepped = stairRooms(map, stairs, height, ceilings);
              if (!stepped) {
                setNotice(
                  "Stairs need rooms in one run, each joined to the next, without branches.",
                );
                return;
              }
              commitTool(
                stepped,
                "Those steps would leave a room with its ceiling below its floor.",
              );
              return;
            }
            const cut = splitIntoSteps(map, stairs[0], steps, height, ceilings);
            if (!cut) {
              setNotice(
                "That room can't be cut into steps without reaching into another.",
              );
              return;
            }
            if (
              commitTool(
                cut.map,
                "Those steps would leave a room with its ceiling below its floor.",
              )
            ) {
              setSurface(null);
              setActiveSector(null);
              setSelection(cut.rooms.map((id) => `${roomKeyPrefix}${id}`));
            }
          }}
          onClose={() => setStairs(null)}
        />
      ) : null}
      {finding ? (
        <FindDialog
          map={map}
          assets={assets}
          custom={customThings}
          onSelect={selectFound}
          onReplace={applyFindReplace}
          onClose={() => setFinding(false)}
        />
      ) : null}
      {isSpeedTesting ? (
        <SpeedTestDialog
          map={map}
          mapName={mapName}
          assets={assets}
          sky={sky ?? defaultSky(slot, iwadGame)}
          customSprites={customSprites}
          onClose={() => setIsSpeedTesting(false)}
        />
      ) : null}
      {transforming ? (
        <TransformDialog
          onApply={(steps) => transformSelection(steps, transforming)}
          onClose={() => setTransforming(null)}
        />
      ) : null}
      {prefabsAt ? (
        <PrefabsDialog
          selected={prefabsAt.selected}
          suggestedName={prefabsAt.selected?.sectors[0]?.name ?? "Prefab"}
          onPlace={(fragment) => {
            setLastPrefab(fragment);
            pasteFragment(
              { fragment, origin: null },
              prefabsAt.point ?? pastePoint(),
            );
          }}
          onClose={() => setPrefabsAt(null)}
        />
      ) : null}
      {modelChange ? (
        <ModelDialog
          change={modelChange}
          onConfirm={() => changeModel(modelChange)}
          onClose={() => setModelChange(null)}
        />
      ) : null}
      {building ? (
        <BuildDialog
          map={map}
          name={mapName}
          slot={slot}
          game={iwadGame}
          context={context}
          limits={limits}
          imported={imported}
          level={{ par, music, sky }}
          onBuild={(fileName) => {
            try {
              downloadWad(
                map,
                engineSlot(slot, iwadGame),
                fileName,
                { par, music, sky, intertext },
                iwad ? texturesOf(iwad) : undefined,
              );
            } catch (error) {
              return `Couldn't build the map. ${(error as Error).message}`;
            }
            setBuilding(false);
            setNotice(`Downloaded ${fileName}.`);
            return null;
          }}
          onShow={(issue) => {
            setBuilding(false);
            showIssue(issue);
          }}
          onClose={() => setBuilding(false)}
        />
      ) : null}
      {coopLobby ? (
        <PlayTogether
          map={map}
          title={mapName}
          slot={slot}
          par={par}
          music={music}
          sky={sky}
          intertext={intertext}
          onAddStarts={(players) =>
            commit(addPlayerStarts(map, players, customThings))
          }
          onStart={(hosted) => {
            setCoopLobby(false);
            setGame({ map, coop: hosted });
            onPlayingChange(true, true);
          }}
          onClose={() => setCoopLobby(false)}
        />
      ) : null}
      {game ? (
        <GameView
          coop={game.coop?.session ?? null}
          map={game.map}
          lumps={game.lumps}
          title={mapName}
          slot={slot}
          par={par}
          music={music}
          sky={sky}
          intertext={intertext}
          onExit={exitGame}
          onAddNote={(point, text, moment) =>
            commit(addNote(map, point, text, moment))
          }
          onEditSpot={editPlayedSpot}
          onRun={keepPlaytest}
        />
      ) : null}
    </>
  );
}

const savedHint = createLocalStorage("wadsmith:editor-hint");

function EditorHint() {
  const [dismissed, setDismissed] = React.useState(
    () => savedHint.get() !== null,
  );
  if (dismissed) return null;
  return (
    <div className="flex items-center justify-center gap-2 border-b border-border bg-card px-2 py-1 text-sm">
      <span>
        Wadsmith is a Doom map editor. Press <strong>Play</strong> to try this
        map.
      </span>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Dismiss editor hint"
        onClick={() => {
          savedHint.set("1");
          setDismissed(true);
        }}
      >
        <X size={14} aria-hidden="true" />
      </Button>
    </div>
  );
}

function loadGrid(): GridSetting {
  try {
    const saved = JSON.parse(savedGrid.get() ?? "null");
    return {
      size: (gridSizes as readonly number[]).includes(saved?.size)
        ? (saved.size as number)
        : gridSize,
      snap: saved?.snap !== false,
      merge: saved?.merge !== false,
    };
  } catch {
    return { size: gridSize, snap: true, merge: true };
  }
}

function loadRenderer() {
  return sceneRendererFrom(savedRenderer.get());
}

function loadShowCamera() {
  return savedCamera.get() !== "hidden";
}

function loadLayout() {
  return parseLayout(savedLayout.get());
}

function subscribeNarrow(listener: () => void) {
  const query = matchMedia(narrowQuery);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

function getIsNarrow() {
  return matchMedia(narrowQuery).matches;
}

interface GrabHintProps {
  grabs: ReturnType<typeof createGrabChannel>;
  map: GameMap;
  customThings: CustomThings;
  fallback: string;
}

function GrabHint({ grabs, map, customThings, fallback }: GrabHintProps) {
  const grab = React.useSyncExternalStore(grabs.subscribe, grabs.get, noGrab);
  return grab ? grabText(grab, map, customThings) : fallback;
}

function grabText(grab: MapGrab, map: GameMap, customThings: CustomThings) {
  if (grab.kind === "selection") return "Drag to move the selection.";
  if (grab.kind === "corner") return "Drag to move the corner.";
  if (grab.kind === "wall") return "Drag to move the wall.";
  if (grab.kind === "room") {
    const id = grab.key.slice(roomKeyPrefix.length);
    const room = map.sectors.find((sector) => sector.id === id);
    return `Drag to move ${room?.name ?? "the room"}, or Alt-drag to copy it.`;
  }
  const thing = map.things.find(
    (item) => `${thingKeyPrefix}${item.id}` === grab.key,
  );
  return thing
    ? `Drag to move the ${thingLabel(thing, customThings).toLowerCase()}.`
    : "Drag to move the thing.";
}

function noGrab() {
  return null;
}

function createGrabChannel() {
  let grab: MapGrab | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => grab,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    publish: (next: MapGrab | null) => {
      grab = next;
      for (const listener of listeners) listener();
    },
  };
}

function createDraftChannel() {
  const listeners = new Set<(map: GameMap | null) => void>();
  const subscribe: DraftSource = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const publish = (map: GameMap | null) => {
    for (const listener of listeners) listener(map);
  };
  return { subscribe, publish };
}

function shapeLabel(shape: DrawShape, sides: number) {
  if (shape === "outline") return "Outline";
  if (shape === "rectangle") return "Rectangle";
  if (shape === "ellipse") return "Ellipse";
  if (shape === "grid") return "Grid of rooms";
  return `${sides} sides`;
}

function keyText(keys: string) {
  return formatShortcut(keys).replace(/[\u2066\u2069]/g, "");
}

function sceneLabel(keys: Record<EditorShortcut, string>) {
  const clauses = [
    "W, A, S and D walk",
    keys.sceneFly &&
      `${keyText(keys.sceneFly)} switches between walking and flying`,
    "Space and C fly up and down",
    `dragging with the right button${keys.sceneLook ? ` or pressing ${keyText(keys.sceneLook)}` : ""} looks around`,
    keys.sceneNext &&
      keys.scenePrevious &&
      `${keyText(keys.sceneNext)} and ${keyText(keys.scenePrevious)} step through surfaces`,
    keys.sceneOpen &&
      `${keyText(keys.sceneOpen)} works the door, lift or moving floor under the pointer`,
  ].filter(Boolean);
  return `3D view. Click a surface to select it, drag a wall to move its texture, and use the arrows or W, A, S and D to move. ${clauses.join(", ")}.`;
}

const viewSwitchItem = toggleVariants({
  variant: "ghost",
  size: "sm",
  className:
    "font-medium data-checked:bg-transparent hover:data-checked:bg-transparent",
});

function zoomText(zoom: number) {
  return `${Math.round(zoom * 100)}%`;
}

function ariaKeys(keys: string) {
  return keys ? ariaKeyshortcuts(keys) : undefined;
}

function keyHint(keys: string, format = true) {
  if (!keys) return "";
  return ` (${format ? formatShortcut(keys) : keys})`;
}

// Any key can be given a modifier, which the registry lets through in a text
// field, so only these few still work while typing.
const typingShortcuts = new Set<EditorShortcut>([
  "help",
  "play",
  "playHere",
  "save",
]);

function shortcut(name: EditorShortcut, when?: () => boolean) {
  return {
    description: editorShortcuts[name].description,
    when: () =>
      !document.querySelector(".game-stage") &&
      (typingShortcuts.has(name) || notTyping()) &&
      (when?.() ?? true),
  };
}

// Edits from the 3D view that join one undo step while they keep coming, like
// a held key's repeats.
const sceneGroups: Partial<Record<string, string>> = {
  wheel: "scene-wheel",
  "offset-key": "scene-offsets",
  "height-key": "scene-heights",
};

function getIsLiveKey(map: GameMap, key: string) {
  if (key.startsWith(wallKeyPrefix)) {
    return key
      .slice(wallKeyPrefix.length)
      .split("|")
      .every((id) => map.vertices[id]);
  }
  if (key.startsWith(roomKeyPrefix)) {
    const id = key.slice(roomKeyPrefix.length);
    return map.sectors.some((room) => room.id === id);
  }
  if (key.startsWith(thingKeyPrefix)) {
    const id = key.slice(thingKeyPrefix.length);
    return map.things.some((thing) => thing.id === id);
  }
  if (key.startsWith(switchKeyPrefix)) {
    const id = key.slice(switchKeyPrefix.length);
    return map.switches.some((item) => item.id === id);
  }
  return Boolean(map.vertices[key]);
}

function roomKeys(map: GameMap, mode: EditMode, id: string | null) {
  const room = map.sectors.find((sector) => sector.id === id);
  if (!room) return [];
  if (mode === "sectors") return [`${roomKeyPrefix}${room.id}`];
  return mode === "vertices" ? sectorVertices(room) : [];
}

function getIsStill() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function steer(steering: React.RefObject<boolean>, move: () => void) {
  steering.current = true;
  try {
    move();
  } finally {
    steering.current = false;
  }
}

// A pane shown by a key takes the keys that follow, once it has rendered.
function focusPane(pane: SinglePane) {
  requestAnimationFrame(() => {
    document
      .querySelector<HTMLElement>(
        pane === "scene"
          ? '[data-pane="scene"] [aria-roledescription="3D map editor"]'
          : '[aria-roledescription="map editor"]',
      )
      ?.focus({ preventScroll: true });
  });
}

function paneKeys() {
  return mapKeys() && !document.activeElement?.closest("#editor-panel");
}

function modeKeys() {
  return mapKeys() && !document.activeElement?.closest(".scene, #editor-panel");
}

function downloadWad(
  map: GameMap,
  slot: string,
  fileName: string,
  level: Parameters<typeof compileMap>[2],
  textures: Parameters<typeof compileMap>[3],
) {
  downloadFile(
    fileName,
    compileMap(map, slot, level, textures).slice().buffer,
    "application/octet-stream",
  );
}

function downloadFile(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function countOf(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

interface TopMenuTriggerProps {
  children: React.ReactNode;
  triggerRef?: React.Ref<HTMLButtonElement>;
  tabIndex?: number;
  onFocus?: React.FocusEventHandler<HTMLButtonElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLButtonElement>;
  onPointerEnter?: React.PointerEventHandler<HTMLButtonElement>;
}

function TopMenuTrigger({
  children,
  triggerRef,
  tabIndex,
  onFocus,
  onKeyDown,
  onPointerEnter,
}: TopMenuTriggerProps) {
  return (
    <MenuTrigger
      ref={triggerRef}
      role="menuitem"
      tabIndex={tabIndex}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onPointerEnter={onPointerEnter}
      className={buttonVariants({
        variant: "ghost",
        className:
          "h-[24px] min-h-0 px-2 py-0 text-muted-foreground hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
      })}
    >
      <span className="[text-box:trim-both_cap_alphabetic]">{children}</span>
    </MenuTrigger>
  );
}
