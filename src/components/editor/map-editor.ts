import {
  announce,
  bindDrag,
  type ChangeDetails,
  type ConnectDraft,
  createChange,
  createConnect,
  createMove,
  createViewport,
  css,
  definePrimitive,
  dragThreshold,
  live,
  matchesShortcut,
  type MoveDraft,
  nearestInDirection,
  selects,
  type Viewport,
} from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";
import * as React from "react";

import type { StrokeEffect } from "@/lib/graph/commands";
import type { GameMap, Point, Sector, ThingKind } from "@/lib/map/types";
import type { CheckContext } from "@/lib/map/validate";
import type { Camera } from "@/lib/preview/render";
import type { SceneCamera } from "@/lib/preview/scene-camera";

import { defined } from "@/lib/defined";
import {
  agentActionNames,
  type AgentOutcome,
  runAgentAction,
} from "@/lib/editor/agent-actions";
import { boundsOf, fitView } from "@/lib/editor/fit-view";
import { currentKeys } from "@/lib/editor/keymap";
import {
  estimateLabelWidth,
  labelPoint,
  type LabelSpot,
} from "@/lib/editor/map-labels";
import {
  getIsDragging,
  getIsKeyboardMenu,
  getIsSecondaryPress,
  type MapTarget,
  openMenuFromKey,
  targetForKeys,
  wallTarget,
} from "@/lib/editor/map-target";
import {
  createPinchZoom,
  createWheelZoom,
  furthestZoom,
  maxZoom,
  minZoom,
  restingZoom,
  steppedZoom,
  type View,
  viewBetween,
  zoomedView,
  zoomStep,
} from "@/lib/editor/zoom";
import { drawOnMap, dropOnMap, strokeOnMap } from "@/lib/graph/graph-edits";
import { dropRooms, planRoomDrop, type RoomDrop } from "@/lib/map/drop";
import {
  addSwitch,
  addThing,
  applyPositions,
  doorKeyPrefix,
  freeWallNear,
  gridSize,
  positionsOf,
  roomCenter,
  roomKeyPrefix,
  shiftRooms,
  snapPoint,
  splitWall,
  startFacing,
  switchKeyPrefix,
  thingKeyPrefix,
  updateSwitch,
  wallKeyPrefix,
  wallNear,
} from "@/lib/map/edit";
import { partKeys, pickedRooms, selectedParts } from "@/lib/map/fragment";
import {
  type Box,
  boxOf,
  holeAt,
  loopsPath,
  roomPoint,
  sectorAt,
  sectorLoops,
  sectorVertices,
  wallKey,
  wallOwners,
} from "@/lib/map/geometry";
import { removeSelection } from "@/lib/map/remove-selection";
import { drawLines, drawRoom } from "@/lib/map/reshape";
import { type DrawShape, gridCells, shapeCorners } from "@/lib/map/shapes";

interface ZoomDetails {
  reason: "wheel" | "zoom-key";
  event?: Event;
}

const zoomKey: ZoomDetails = { reason: "zoom-key" };
const zoomDuration = 120;
const pinchRest = 150;
const notchFrame = 16;

export type MapTool = "select" | "draw" | "line" | "thing" | "switch";
export type EditMode = "vertices" | "lines" | "sectors" | "things";
export interface ZoomRequest {
  id: number;
  steps?: number;
  zoom?: number;
  at?: Point | null;
}

export interface MapViewStatus {
  pointer: Point | null;
  zoom: number;
  view: { left: number; top: number; right: number; bottom: number };
}

type MapChangeReason =
  | "drag"
  | "move-key"
  | "height-key"
  | "imperative"
  | "draw"
  | "place"
  | "delete"
  | "connect-key"
  | "agent"
  | "agent-join";

const joinActions = new Set(["joinRooms", "joinSectors", "mergeSectors"]);

export type AgentReport = Omit<AgentOutcome, "map">;

export interface MapGrab {
  kind: "room" | "wall" | "corner" | "thing" | "selection";
  key: string;
}

interface MapEditorOptions {
  map?: GameMap;
  tool?: MapTool;
  editMode?: EditMode;
  // A wall picked as the one the inspector shows, with every wall now
  // selected alongside it.
  onWallSelect?: (
    sector: string,
    wall: string,
    selection: string[],
    point?: Point,
  ) => void;
  onViewChange?: (status: MapViewStatus) => void;
  // What a drag from the pointer would move, or null when it would box in.
  onGrabChange?: (grab: MapGrab | null) => void;
  thingHitRadius?: number;
  thingKind?: ThingKind;
  // The editor number a custom thing is placed with.
  thingType?: number;
  activeSector?: string | null;
  selection?: string[];
  onMapChange?: (map: GameMap, details: ChangeDetails<MapChangeReason>) => void;
  onToolChange?: (tool: MapTool, details: ChangeDetails<"draw">) => void;
  onActiveSectorChange?: (
    sector: string | null,
    details: ChangeDetails<"select">,
  ) => void;
  onSelectionChange?: (
    selection: string[],
    details: ChangeDetails<"select">,
  ) => void;
  onDraftMapChange?: (map: GameMap | null) => void;
  onMapSelect?: () => void;
  camera?: SceneCamera;
  highlightedWall?: string | null;
  findCameraRequest?: number;
  fitRequest?: number;
  fitSelectionRequest?: number;
  zoomRequest?: ZoomRequest | null;
  // A selector for what lies over the map, like a card, which a fit keeps the
  // map clear of.
  fitAround?: string;
  selectAllRequest?: { id: number; invert: boolean } | null;
  drawRequest?: { id: number; point: Point } | null;
  focusRequest?: { id: number; point: Point } | null;
  lookAtRequest?: { id: number; clientX: number; clientY: number } | null;
  onContextTarget?: (target: MapTarget | null) => void;
  // An agent's edit landed: which action, what was fixed on the way and what
  // the map still needs.
  onAgentAction?: (action: string, outcome: AgentReport) => void;
  // An agent named the map.
  onRename?: (name: string) => void;
  // The game's texture names, so an agent's edit can't use one it lacks.
  checkContext?: CheckContext;
  // An edit on the map was refused, and why.
  onRefuse?: (problem: string) => void;
  onDrawingChange?: (corners: Point[]) => void;
  contextMenuOpen?: boolean;
  grid?: number;
  drawShape?: DrawShape;
  drawSides?: number;
  // Whether a corner or wall dropped on a wall joins it.
  autoMerge?: boolean;
}

interface Landing extends RoomDrop {
  isCopy: boolean;
}

interface MapEditorState {
  map: GameMap;
  positions: Record<string, Point>;
  viewport: Viewport;
  moving: MoveDraft | null;
  connecting: ConnectDraft | null;
  tool: MapTool;
  editMode: EditMode;
  thingKind: ThingKind;
  activeSector: string | null;
  selection: string[];
  drawing: Point[];
  cursor: Point | null;
  cameraPosition: Camera | null;
  highlightedWall: string | null;
  marquee: Box | null;
  drawShape: DrawShape;
  drawSides: number;
  grid: number;
  hoverWall: string | null;
  hoverRooms: string[];
  grab: string | null;
  snapWalls: string[];
  dropBlocked: boolean;
  copying: boolean;
}

const emptyMap: GameMap = {
  vertices: {},
  sectors: [],
  things: [],
  switches: [],
};

const clickSlop = 4;
const switchReach = 32;
const cameraNudge = 16;
const arrowSteps: Record<string, Point> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};
const wallReach = 14;
const holdKeys = new Set(["Shift", "Control", "Meta", " "]);
const lightStep = 16;
const heightKeys: Record<string, 1 | -1> = {
  PageUp: 1,
  PageDown: -1,
  Home: 1,
  End: -1,
};
const defaultSides = 8;

interface LiveApi {
  viewport: ReturnType<typeof createViewport<MapEditorState>>;
  move: ReturnType<typeof createMove<MapEditorState>>;
  connect: ReturnType<typeof createConnect<MapEditorState>>;
}

interface KeyedProps {
  value: string;
}
interface SectorProps {
  value: string;
  corners: string[];
  holes?: string[][];
  door: boolean;
}
interface WallProps {
  value: string;
  from: string;
  to: string;
}
interface CaptionProps {
  value: string;
  corners: string[];
  holes?: string[][];
}

const none: readonly never[] = [];

// A key a slot reads in full, so every change to it reaches all of its parts.
const whole = { values: () => none, moved: () => true };

// Every state key, as one a slot's parts never read. A slot's `selects` starts
// from this and names the keys its parts do read, and how, so a pan wakes no
// part and a drag wakes the parts of what it moves.
const readsNothing = {
  map: none,
  positions: none,
  viewport: none,
  moving: none,
  connecting: none,
  tool: none,
  editMode: none,
  thingKind: none,
  activeSector: none,
  selection: none,
  drawing: none,
  cursor: none,
  cameraPosition: none,
  highlightedWall: none,
  marquee: none,
  drawShape: none,
  drawSides: none,
  grid: none,
  hoverWall: none,
  hoverRooms: none,
  grab: none,
  snapWalls: none,
  dropBlocked: none,
  copying: none,
} satisfies Record<keyof MapEditorState, readonly never[]>;

type BoxMode = "replace" | "add" | "remove";

// Keys a focused button uses itself, or that would edit the selection.
const controlKeys = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Insert",
  "Delete",
  "Backspace",
  "Enter",
  " ",
]);

export const mapEditor = definePrimitive({
  name: "map-editor",
  options: {
    map: "value",
    tool: "string",
    editMode: "string",
    onWallSelect: "callback",
    onViewChange: "callback",
    onGrabChange: "callback",
    thingHitRadius: "number",
    thingKind: "string",
    thingType: "value",
    activeSector: "value",
    selection: "value",
    onMapChange: "callback",
    onToolChange: "callback",
    onActiveSectorChange: "callback",
    onSelectionChange: "callback",
    onDraftMapChange: "callback",
    onMapSelect: "callback",
    camera: "value",
    highlightedWall: "value",
    findCameraRequest: "number",
    fitRequest: "number",
    fitSelectionRequest: "number",
    zoomRequest: "value",
    fitAround: "string",
    selectAllRequest: "value",
    drawRequest: "value",
    focusRequest: "value",
    lookAtRequest: "value",
    onContextTarget: "callback",
    onAgentAction: "callback",
    onRename: "callback",
    onRefuse: "callback",
    checkContext: "value",
    onDrawingChange: "callback",
    contextMenuOpen: "boolean",
    grid: "number",
    drawShape: "string",
    drawSides: "number",
    autoMerge: "boolean",
  },
  controlled: ["map", "tool", "activeSector", "selection"],
  state: (options: MapEditorOptions): MapEditorState => {
    const map = options.map ?? emptyMap;
    return {
      map,
      positions: positionsOf(map),
      viewport: { x: 0, y: 0, zoom: 1 },
      moving: null,
      connecting: null,
      tool: options.tool ?? "select",
      editMode: options.editMode ?? "vertices",
      thingKind: options.thingKind ?? "imp",
      activeSector: options.activeSector ?? null,
      selection: options.selection ?? [],
      drawing: [],
      cursor: null,
      cameraPosition: options.camera?.position ?? null,
      highlightedWall: options.highlightedWall ?? null,
      marquee: null,
      drawShape: options.drawShape ?? "outline",
      drawSides: options.drawSides ?? defaultSides,
      grid: options.grid ?? gridSize,
      hoverWall: null,
      hoverRooms: [],
      grab: null,
      snapWalls: [],
      dropBlocked: false,
      copying: false,
    };
  },
  sync: (options) => ({
    ...(options.map
      ? { map: options.map, positions: positionsOf(options.map) }
      : {}),
    ...(options.tool ? { tool: options.tool } : {}),
    ...(options.editMode ? { editMode: options.editMode } : {}),
    ...(options.thingKind ? { thingKind: options.thingKind } : {}),
    ...(options.activeSector !== undefined
      ? { activeSector: options.activeSector }
      : {}),
    ...(options.selection ? { selection: options.selection } : {}),
    highlightedWall: options.highlightedWall ?? null,
    drawShape: options.drawShape ?? "outline",
    drawSides: options.drawSides ?? defaultSides,
    grid: options.grid ?? gridSize,
  }),
  live: [
    "viewport",
    "moving",
    "connecting",
    "cursor",
    "drawing",
    "cameraPosition",
    "marquee",
    "snapWalls",
    "dropBlocked",
    "copying",
  ],
  api: (context) => {
    const { store } = context;
    const change = createChange(context);
    const root = () => context.element("root");

    const viewport = createViewport<MapEditorState>(context, {
      key: "viewport",
      surface: root,
      minZoom: () => Math.min(furthestMapZoom(), store.get().viewport.zoom),
      maxZoom: () => maxZoom,
    });

    const grid = () => context.options().grid ?? gridSize;

    // A drop lands the pressed item on the grid and carries the rest of the
    // selection by the same offset, so a shape drawn on a finer grid keeps its
    // form. The helper would round every item on its own.
    let dropping: string[] | null = null;
    // Where a dragged room lands, worked out while it's dragged.
    let landing: Landing | null = null;
    let planned: Landing | null = null;
    const snappedDrafts = new WeakSet<MoveDraft>();
    // What a press on a selected room drags: its corners, the rooms inside it
    // and the things standing in them, whether or not each is selected.
    let carried: string[] | null = null;
    let carriedRooms: string[] = [];
    const move = createMove<MapEditorState>(context, {
      key: "positions",
      draft: "moving",
      step: () => (dropping ? 1 : grid()),
      largeStep: () => grid() * 8,
      scale: () => store.get().viewport.zoom,
      disabled: (key) =>
        store.get().tool !== "select" || key.startsWith(switchKeyPrefix),
      group: (key) => {
        if (carried?.[0] === key) return carried;
        const { selection } = store.get();
        return selection.includes(key)
          ? [key, ...selection.filter((item) => item !== key)]
          : [key];
      },
      set: (positions, details) => {
        const keys = dropping;
        const plan = landing;
        dropping = null;
        landing = null;
        const current = store.get().positions;
        const anchor = keys?.[0];
        let next = positions;
        if (details.reason === "drag" && plan?.isBlocked) {
          announce("Rooms can't overlap, so the room stayed where it was.");
          return false;
        }
        if (
          details.reason === "drag" &&
          !plan &&
          keys &&
          anchor &&
          current[anchor]
        ) {
          const at = snapPoint(positions[anchor], grid());
          const dx = at.x - current[anchor].x;
          const dy = at.y - current[anchor].y;
          if (dx === 0 && dy === 0) return false;
          next = { ...positions };
          for (const key of keys) {
            const from = current[key];
            if (from) next[key] = { x: from.x + dx, y: from.y + dy };
          }
        }
        const { map } = store.get();
        const isDrop = details.reason === "drag" && keys !== null;
        const placed = plan?.isCopy
          ? null
          : dropOnMap(map, next, {
              join: !isDrop
                ? "nothing"
                : context.options().autoMerge === false
                  ? "corners"
                  : "walls",
            });
        if (placed && "problem" in placed) {
          context.options().onRefuse?.(placed.problem);
          return false;
        }
        if (placed) {
          const done = change("map", placed.map, details);
          isDropped = isDrop && done;
          const isJoined = keys?.some((key) => !(key in placed.map.vertices));
          if (isDropped && isJoined) select([]);
          return done;
        }
        const moved = applyPositions(map, next);
        if (details.reason !== "drag" || !keys) {
          return change("map", moved, details);
        }
        // A corner dropped onto another, or onto a wall, joins it.
        const landed = dropRooms(map, moved, keys, {
          copy: plan?.isCopy ?? false,
          join: context.options().autoMerge !== false,
        });
        if (!landed) return false;
        const done = change("map", landed.map, details);
        isDropped = done;
        if (done && plan?.isCopy) select(landed.keys);
        else if (done && landed.map !== moved) select([]);
        return done;
      },
    });

    const connect = createConnect<MapEditorState>(context, {
      slot: "port",
      draft: "connecting",
      canConnect: (from, to) =>
        from.startsWith(switchKeyPrefix) && to.startsWith(doorKeyPrefix),
      point: (x, y) => viewport.toCanvas(x, y),
      label: (key) => {
        const { map } = store.get();
        if (key.startsWith(switchKeyPrefix)) return "Switch";
        const id = key.slice(doorKeyPrefix.length);
        return map.sectors.find((sector) => sector.id === id)?.name ?? "Door";
      },
      connect: (from, to, details) =>
        change(
          "map",
          updateSwitch(store.get().map, from.slice(switchKeyPrefix.length), {
            door: to.slice(doorKeyPrefix.length),
          }),
          details,
        ),
    });

    let lastCorners = store.get().drawing;
    const stopCorners = store.subscribe(() => {
      const corners = store.get().drawing;
      if (corners === lastCorners) return;
      lastCorners = corners;
      context.options().onDrawingChange?.(corners);
    });
    context.onDestroy(stopCorners);

    // The glow, red outline and copy state to show for a plan, or null when
    // they already show it.
    const dropPatch = (plan: Landing | null) => {
      planned = plan;
      const walls = plan?.walls ?? none;
      const { snapWalls, dropBlocked, copying } = store.get();
      const isBlocked = plan?.isBlocked ?? false;
      const isCopy = plan?.isCopy ?? false;
      if (
        dropBlocked === isBlocked &&
        copying === isCopy &&
        snapWalls.length === walls.length &&
        snapWalls.every((wall, index) => wall === walls[index])
      ) {
        return null;
      }
      return {
        snapWalls: walls.length === 0 ? [] : [...walls],
        dropBlocked: isBlocked,
        copying: isCopy,
      };
    };
    let altHeld = false;
    const snapDraft = (moving: MoveDraft) => {
      const { map, positions, viewport: view } = store.get();
      const from = positions[moving.keys[0]];
      if (!from) return { draft: moving, patch: dropPatch(null) };
      const at = snapPoint(
        { x: from.x + moving.dx, y: from.y + moving.dy },
        grid(),
      );
      const plan = planRoomDrop(
        map,
        moving.keys,
        { x: at.x - from.x, y: at.y - from.y },
        wallReach / view.zoom,
        altHeld,
      );
      return {
        draft: plan
          ? { ...moving, dx: plan.offset.x, dy: plan.offset.y }
          : moving,
        patch: dropPatch(plan && { ...plan, isCopy: altHeld }),
      };
    };
    const holdAlt = (held: boolean) => {
      if (held === altHeld) return;
      altHeld = held;
      const { moving } = store.get();
      if (moving) store.set({ moving: { ...moving } });
    };

    let lastDraft: MoveDraft | null = null;
    let lastPositions = store.get().positions;
    let lastMap = store.get().map;
    // Where the dragged items started, so an edit from someone else to them
    // doesn't add to the drag, and the drop lands where the pointer let go.
    let dragFrom: Record<string, Point> | null = null;
    let isHeld = false;
    let isDropped = false;
    const endDrag = (lost: string | null) => {
      lastDraft = null;
      carried = null;
      carriedRooms = [];
      dragFrom = null;
      isHeld = false;
      if (lost) {
        announce(
          `Someone else deleted the ${lost} you were dragging, so the drag stopped.`,
        );
      }
      store.set({ moving: null, ...dropPatch(null) });
      context.options().onDraftMapChange?.(null);
    };
    const stopWatching = store.subscribe(() => {
      const { moving, map, positions } = store.get();
      const isRemapped = positions !== lastPositions;
      const isEdited = map !== lastMap;
      lastPositions = positions;
      lastMap = map;
      // Someone editing with you can delete what you're dragging. A deleted
      // room can leave every corner behind when its neighbors share them.
      if (moving && isEdited && carriedRooms.length > 0) {
        const lost = lostRooms(map, carriedRooms);
        if (lost) {
          endDrag(lost);
          return;
        }
      }
      if (moving === lastDraft && !(moving && isRemapped)) return;
      if (moving?.keys.some((key) => !(key in positions))) {
        const keys = moving.keys.filter((key) => key in positions);
        const lost =
          carriedRooms.length > 0 ? null : lostThings(moving.keys, positions);
        if (keys.length > 0 && !lost) {
          store.set({ moving: { ...moving, keys } });
          return;
        }
        endDrag(lost);
        return;
      }
      // A dragged room lands on the grid, flush against a wall it comes near,
      // so the draft is moved there before anything draws it. An edit from
      // someone else can open or close the spot it lands on.
      if (moving && !dragFrom) {
        dragFrom = Object.fromEntries(
          moving.keys.map((key) => [key, positions[key]]),
        );
      }
      if (moving && dragFrom && isRemapped) {
        const from = dragFrom;
        const moved = moving.keys.filter((key) => {
          const start = from[key];
          const at = positions[key];
          return start && (start.x !== at.x || start.y !== at.y);
        });
        if (moved.length > 0) {
          const held = { ...positions };
          for (const key of moved) held[key] = from[key];
          isHeld = true;
          store.set({ positions: held });
          return;
        }
      }
      if (moving && (!snappedDrafts.has(moving) || isRemapped)) {
        const { draft, patch } = snapDraft(moving);
        snappedDrafts.add(draft);
        if (draft !== moving || patch) {
          lastDraft = null;
          store.set({ ...patch, moving: draft });
          return;
        }
      }
      // The drop commits right after the draft clears; a canceled drag
      // commits nothing, so the keys are let go once that moment has passed.
      if (!moving && lastDraft) {
        dropping = lastDraft.keys;
        landing = planned;
        carried = null;
        dragFrom = null;
        isDropped = false;
        queueMicrotask(() => {
          dropping = null;
          landing = null;
          if (isHeld && !isDropped) {
            store.set({ positions: positionsOf(store.get().map) });
          }
          isHeld = false;
        });
      }
      lastDraft = moving;
      const { onDraftMapChange } = context.options();
      if (!moving) {
        const patch = dropPatch(null);
        if (patch) store.set(patch);
        onDraftMapChange?.(null);
        return;
      }
      const draft = Object.fromEntries(
        moving.keys.map((key) => [
          key,
          {
            x: positions[key].x + moving.dx,
            y: positions[key].y + moving.dy,
          },
        ]),
      );
      onDraftMapChange?.(applyPositions(map, { ...positions, ...draft }));
    });
    context.onDestroy(stopWatching);

    let press: { x: number; y: number } | null = null;
    let fitted = false;
    let fittedView: Viewport | null = null;
    let reportPointer: ((point: Point | null) => void) | undefined;
    let watchOverlays: (() => void) | undefined;
    let findAfterFit = false;
    let focusAfterFit: Point | null = null;
    let stopCameraDrag: (() => void) | undefined;
    let findRequest = context.options().findCameraRequest ?? 0;
    let lookRequest = context.options().lookAtRequest?.id ?? 0;
    let fitRequest = context.options().fitRequest ?? 0;
    let fitSelectionRequest = context.options().fitSelectionRequest ?? 0;
    let zoomRequest = context.options().zoomRequest?.id ?? 0;
    const readWheel = createWheelZoom();
    const readPinch = createPinchZoom();
    let fitAround = context.options().fitAround ?? "";
    let selectAllRequest = context.options().selectAllRequest?.id ?? 0;
    let drawRequest = context.options().drawRequest?.id ?? 0;
    let focusRequest = context.options().focusRequest?.id ?? 0;
    let touchPress: PointerEvent | null = null;
    let ignoreClick = false;
    let drawPointer: number | null = null;
    let stopDrawRelease: (() => void) | undefined;

    const findCamera = () => {
      if (!fitted) {
        findAfterFit = true;
        return;
      }
      const surface = root();
      const camera = store.get().cameraPosition;
      if (!surface || !camera) return;
      const zoom = zooming?.to.zoom ?? store.get().viewport.zoom;
      stopZooming();
      viewport.setViewport({
        x: surface.clientWidth / 2 - camera.x * zoom,
        y: surface.clientHeight / 2 - camera.y * zoom,
        zoom,
      });
    };

    context.onOptions((options) => {
      const request = options.findCameraRequest ?? 0;
      if (request === findRequest) return;
      findRequest = request;
      requestAnimationFrame(findCamera);
    });
    context.onOptions(({ lookAtRequest }) => {
      if (!lookAtRequest || lookAtRequest.id === lookRequest) return;
      lookRequest = lookAtRequest.id;
      moveCamera(
        viewport.toCanvas(lookAtRequest.clientX, lookAtRequest.clientY),
      );
    });
    context.onOptions((options) => {
      const request = options.fitRequest ?? 0;
      if (request === fitRequest) return;
      fitRequest = request;
      fitMap(true);
    });
    context.onOptions((options) => {
      const request = options.fitSelectionRequest ?? 0;
      if (request === fitSelectionRequest) return;
      fitSelectionRequest = request;
      fitSelection();
    });
    let zooming: { frame: number; to: View } | null = null;
    let pinchEnd: ReturnType<typeof setTimeout> | undefined;
    const stopZooming = () => {
      if (zooming) cancelAnimationFrame(zooming.frame);
      zooming = null;
      clearTimeout(pinchEnd);
    };
    context.onDestroy(stopZooming);
    const animateTo = (to: View, details: ZoomDetails) => {
      stopZooming();
      if (getIsStill()) {
        viewport.setViewport(to, details);
        return;
      }
      const from = viewport.get();
      let shown = from;
      let start: number | null = null;
      const tick = (now: number) => {
        const view = viewport.get();
        if (
          view.x !== shown.x ||
          view.y !== shown.y ||
          view.zoom !== shown.zoom
        ) {
          zooming = null;
          return;
        }
        start ??= now;
        const t = Math.min(1, (now - start) / zoomDuration);
        viewport.setViewport(
          t === 1 ? to : viewBetween(from, to, 1 - (1 - t) ** 3),
          details,
        );
        shown = viewport.get();
        zooming = t === 1 ? null : { frame: requestAnimationFrame(tick), to };
      };
      zooming = { frame: requestAnimationFrame(tick), to };
    };
    const surfacePoint = (at?: Point) => {
      const box = root()?.getBoundingClientRect();
      if (!box) return { x: 0, y: 0 };
      return {
        x: (at?.x ?? box.left + box.width / 2) - box.left,
        y: (at?.y ?? box.top + box.height / 2) - box.top,
      };
    };
    // A map that shrank, or a pane that grew, can leave the view further out
    // than the furthest zoom, and zooming out from there stays put.
    const nearestZoom = (from: View) => Math.min(furthestMapZoom(), from.zoom);
    const animateZoom = (zoom: number, at?: Point, details = zoomKey) => {
      const from = zooming?.to ?? viewport.get();
      const next = Math.min(maxZoom, Math.max(nearestZoom(from), zoom));
      if (next === from.zoom) return;
      animateTo(zoomedView(from, next, surfacePoint(at)), details);
    };
    const stepZoom = (steps: number, at?: Point, details = zoomKey) => {
      const from = zooming?.to ?? viewport.get();
      animateZoom(
        steppedZoom(from.zoom, steps, nearestZoom(from)),
        at,
        details,
      );
    };
    // The zoom shortcuts step around the pointer, so the viewport keeps only
    // its reset key, which this animates too.
    const resetZoomKey = (event: KeyboardEvent) => {
      if (event.key !== "0" || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      event.preventDefault();
      animateZoom(1, undefined, { reason: "zoom-key", event });
      announce("Zoom 100%");
    };
    let lastNotch = Number.NEGATIVE_INFINITY;
    const settlePinch = (at: Point) => {
      const { zoom } = viewport.get();
      const rest = restingZoom(zoom);
      if (rest !== zoom) animateZoom(rest, at);
    };
    const touches = new Map<number, PointerEvent>();
    let pinchFrom = 1;
    let pinchCenter: Point | null = null;
    const pan = (event: PointerEvent) => {
      stopZooming();
      viewport.pointerdown(event);
      const surface = root();
      if (event.pointerType !== "touch" || !surface) return;
      if (touches.size === 0) {
        pinchFrom = viewport.get().zoom;
        pinchCenter = null;
      }
      touches.set(event.pointerId, event);
      const lift = (up: PointerEvent) => {
        if (up.pointerId !== event.pointerId) return;
        surface.removeEventListener("pointerup", lift);
        surface.removeEventListener("pointercancel", lift);
        if (touches.size === 2) {
          const [a, b] = [...touches.values()];
          pinchCenter = viewport.toCanvas(
            (a.clientX + b.clientX) / 2,
            (a.clientY + b.clientY) / 2,
          );
        }
        touches.delete(up.pointerId);
        if (
          touches.size === 0 &&
          pinchCenter &&
          viewport.get().zoom !== pinchFrom
        ) {
          settlePinch(viewport.toScreen(pinchCenter));
        }
      };
      surface.addEventListener("pointerup", lift);
      surface.addEventListener("pointercancel", lift);
    };
    context.onOptions(({ zoomRequest: request }) => {
      if (!request || request.id === zoomRequest) return;
      zoomRequest = request.id;
      if (request.zoom !== undefined) animateZoom(request.zoom);
      else stepZoom(request.steps ?? 0, request.at ?? undefined);
    });
    context.onOptions((options) => {
      const around = options.fitAround ?? "";
      if (around === fitAround) return;
      fitAround = around;
      watchOverlays?.();
      if (fitted && getIsFitView()) fitMap();
    });
    context.onOptions(({ contextMenuOpen }) => {
      if (!contextMenuOpen || !touchPress) return;
      const event = touchPress;
      touchPress = null;
      ignoreClick = true;
      event.target?.dispatchEvent(
        new PointerEvent("pointercancel", {
          bubbles: true,
          pointerId: event.pointerId,
          pointerType: "touch",
        }),
      );
    });
    const centerOn = (point: Point) => {
      const surface = root();
      if (!surface) return;
      const zoom = zooming?.to.zoom ?? store.get().viewport.zoom;
      stopZooming();
      viewport.setViewport({
        x: surface.clientWidth / 2 - point.x * zoom,
        y: surface.clientHeight / 2 - point.y * zoom,
        zoom,
      });
    };
    context.onOptions(({ focusRequest: request }) => {
      if (!request || request.id === focusRequest) return;
      focusRequest = request.id;
      const surface = root();
      if (!fitted || !surface || !getHasSize(surface)) {
        focusAfterFit = request.point;
        return;
      }
      if (getIsFitView()) fitMap();
      centerOn(request.point);
    });
    // A half-drawn outline belongs to the tool it was drawn with.
    let shownTool = context.options().tool;
    context.onOptions(({ tool }) => {
      if (!tool || tool === shownTool) return;
      const left = shownTool;
      shownTool = tool;
      if (
        (left === "draw" || left === "line") &&
        store.get().drawing.length > 0
      ) {
        store.set({ drawing: [], cursor: null });
      }
    });
    context.onOptions(({ drawRequest: request }) => {
      if (!request || request.id === drawRequest) return;
      drawRequest = request.id;
      shownTool = "draw";
      store.set({ drawing: [snapPoint(request.point, grid())], cursor: null });
      change("tool", "draw", { reason: "draw" });
    });
    context.onDestroy(() => stopCameraDrag?.());

    const moveCamera = (point: Point) =>
      context
        .options()
        .camera?.moveTo(store.get().map, snapPoint(point, grid()));

    const select = (selection: string[], sector: string | null = null) => {
      change("selection", selection, { reason: "select" });
      change("activeSector", sector, { reason: "select" });
      context.options().onMapSelect?.();
    };

    const selectHandle = (key: string, adding: boolean) => {
      const { selection } = store.get();
      if (adding) {
        select(
          selection.includes(key)
            ? selection.filter((item) => item !== key)
            : [...selection, key],
        );
      } else if (!selection.includes(key)) select([key]);
    };

    const pressHandle = (event: PointerEvent, key: string, el: HTMLElement) => {
      if (event.pointerType === "touch") return;
      if (event.button !== 0 || getIsSecondaryPress(event)) return;
      const { tool } = store.get();
      if (tool === "thing" && key.startsWith(thingKeyPrefix)) {
        change("tool", "select", { reason: "draw" });
      } else if (tool !== "select") return;
      selectHandle(key, event.shiftKey);
      if (!event.shiftKey) move.pointerdown(event, key, el);
    };

    const pointFromEvent = (event: MouseEvent) => {
      const { x, y } = viewport.toCanvas(event.clientX, event.clientY);
      return snapPoint({ x, y }, grid());
    };

    const mapKeyAt = (event: MouseEvent) => {
      const target = event.target as Partial<Element> | null;
      const key =
        target?.closest?.<HTMLElement>("[data-map-key]")?.dataset.mapKey;
      const radius = context.options().thingHitRadius;
      const { map, editMode, viewport: view } = store.get();
      if (
        !radius ||
        editMode === "lines" ||
        editMode === "sectors" ||
        key?.startsWith(doorKeyPrefix) ||
        key?.startsWith(switchKeyPrefix) ||
        target?.closest?.("[data-map-control], [data-camera-turn]")
      )
        return key;
      const at = viewport.toCanvas(event.clientX, event.clientY);
      // The browser intersects the pointer's CSS pixel with each round button
      // in reverse paint order, including a pixel that only clips the edge.
      const distance = (offset: number) =>
        Math.max(0, Math.abs(offset * view.zoom - 0.5) - 0.5);
      const hit = map.things.findLast(
        ({ x, y }) =>
          distance(x - at.x) ** 2 + distance(y - at.y) ** 2 <= radius ** 2,
      );
      return hit ? `${thingKeyPrefix}${hit.id}` : key;
    };

    const pressedPoint = (event: MouseEvent) => {
      const key = mapKeyAt(event);
      return (key && store.get().positions[key]) || pointFromEvent(event);
    };

    const releaseDraw = (event: PointerEvent) => {
      if (event.pointerId !== drawPointer) return;
      stopDrawRelease?.();
      drawPointer = null;
      ignoreClick = Boolean(root()?.contains(event.target as Node));
      if (event.type === "pointercancel") {
        store.set({ drawing: [], cursor: null });
        return;
      }
      const moved =
        press &&
        Math.abs(event.clientX - press.x) + Math.abs(event.clientY - press.y) >
          clickSlop;
      const { tool, drawing } = store.get();
      if (!moved || drawing.length !== 1) return;
      const point = pressedPoint(event);
      if (tool === "draw") clickDraw(point);
      else if (tool === "line") clickLine(point);
    };
    const watchDrawRelease = () => {
      stopDrawRelease?.();
      window.addEventListener("pointerup", releaseDraw, true);
      window.addEventListener("pointercancel", releaseDraw, true);
      stopDrawRelease = () => {
        window.removeEventListener("pointerup", releaseDraw, true);
        window.removeEventListener("pointercancel", releaseDraw, true);
        stopDrawRelease = undefined;
      };
    };
    context.onDestroy(() => stopDrawRelease?.());

    const addDrawnRoom = (corners: Point[]) => {
      keyboardDrawing = false;
      const room = drawRoom(store.get().map, corners, {}, 1);
      store.set({ drawing: [], cursor: null });
      change("map", room.map, { reason: "draw" });
      select([], room.id);
      const created = room.map.sectors.find((sector) => sector.id === room.id);
      announce(
        `Drew ${created?.name ?? "room"} with ${corners.length} corners.`,
      );
    };

    // A grid of rooms is drawn a cell at a time, each sharing the walls of
    // the ones before it.
    const addDrawnGrid = (from: Point, to: Point) => {
      let next = store.get().map;
      const ids: string[] = [];
      for (const cell of gridCells(from, to, grid())) {
        const room = drawRoom(next, cell, {}, 1);
        next = room.map;
        ids.push(room.id);
      }
      store.set({ drawing: [], cursor: null });
      change("map", next, { reason: "draw" });
      select(ids.map((id) => `${roomKeyPrefix}${id}`));
    };

    const finishRoom = () => {
      const { drawing, drawShape } = store.get();
      if (drawShape === "outline" && drawing.length >= 3) addDrawnRoom(drawing);
    };

    // A line that no room can hold stays as a draft to adjust or throw away.
    const finishLine = () => {
      const { drawing, map } = store.get();
      const stroke = drawOnMap(map, drawing);
      if (stroke) {
        keyboardDrawing = false;
        store.set({ drawing: [], cursor: null });
        change("map", stroke.map, { reason: "draw" });
        select([], stroke.rooms[0] ?? null);
        announce(strokeDone[stroke.effect]);
        return true;
      }
      if (map.graph) {
        if (drawing.length >= 2) {
          announce(
            strokeOnMap(map, drawing) === "blocked"
              ? "That line doesn't fit here. It would leave a room open or cut off a sliver."
              : "That line closes nothing yet.",
          );
        }
        return false;
      }
      const added = drawing.length >= 2 ? drawLines(map, drawing, 1) : null;
      if (!added) {
        if (keyboardDrawing && drawing.length >= 2) {
          announce("Draw lines inside a room.");
        }
        return false;
      }
      keyboardDrawing = false;
      store.set({ drawing: [], cursor: null });
      change("map", added.map, { reason: "draw" });
      select([], added.rooms[0] ?? null);
      announce(`Drew line with ${drawing.length} points.`);
      return true;
    };

    const clickLine = (point: Point) => {
      const { drawing, map } = store.get();
      const last = drawing.at(-1);
      if (last && last.x === point.x && last.y === point.y) {
        finishLine();
        return;
      }
      // A line on linedefs and sectors can meet itself, and ends where it began.
      if (map.graph) {
        store.set({ drawing: [...drawing, point] });
        const [first] = drawing;
        if (
          drawing.length >= 3 &&
          first.x === point.x &&
          first.y === point.y &&
          !finishLine()
        ) {
          store.set({ drawing });
        }
        return;
      }
      if (drawing.some((item) => item.x === point.x && item.y === point.y)) {
        return;
      }
      store.set({ drawing: [...drawing, point] });
    };

    const clickDraw = (point: Point) => {
      const { drawing, drawShape, drawSides } = store.get();
      const first = drawing[0];
      // A rectangle and a polygon take two clicks: where they start, and how
      // far they reach.
      if (drawShape !== "outline") {
        const corners =
          first && shapeCorners(drawShape, drawSides, first, point, grid());
        if (corners && drawShape === "grid") addDrawnGrid(first, point);
        else if (corners) addDrawnRoom(corners);
        else if (!first) store.set({ drawing: [point] });
        return;
      }
      if (
        first &&
        drawing.length >= 3 &&
        first.x === point.x &&
        first.y === point.y
      ) {
        finishRoom();
        return;
      }
      if (drawing.some((item) => item.x === point.x && item.y === point.y)) {
        return;
      }
      store.set({ drawing: [...drawing, point] });
    };

    let keyboardDrawing = false;

    const surfaceCenter = (): [number, number] => {
      const box = root()?.getBoundingClientRect();
      return box
        ? [box.left + box.width / 2, box.top + box.height / 2]
        : [0, 0];
    };

    const showPoint = (point: Point) => {
      const surface = root();
      if (!surface) return;
      const view = viewport.get();
      const x = point.x * view.zoom + view.x;
      const y = point.y * view.zoom + view.y;
      const margin = 48;
      if (
        x >= margin &&
        y >= margin &&
        x <= surface.clientWidth - margin &&
        y <= surface.clientHeight - margin
      ) {
        return;
      }
      stopZooming();
      viewport.setViewport({
        x: surface.clientWidth / 2 - point.x * view.zoom,
        y: surface.clientHeight / 2 - point.y * view.zoom,
        zoom: view.zoom,
      });
    };

    const startingDrawCursor = () => {
      const { cursor, drawing } = store.get();
      if (cursor) return snapPoint(cursor, grid());
      const last = drawing.at(-1);
      if (last) return snapPoint(last, grid());
      const surface = root();
      const center =
        surface && surface.clientWidth > 0 && surface.clientHeight > 0
          ? viewport.toCanvas(...surfaceCenter())
          : { x: 0, y: 0 };
      return snapPoint(center, grid());
    };

    const commitDrawPoint = (key: "Enter" | " ") => {
      const { tool, drawing, drawShape } = store.get();
      if (tool !== "draw" && tool !== "line") return;
      keyboardDrawing = true;
      const point = startingDrawCursor();
      store.set({ cursor: point });
      reportPointer?.(point);
      if (tool === "draw") {
        const first = drawing[0];
        const onFirst =
          first !== undefined &&
          first.x === point.x &&
          first.y === point.y &&
          drawing.length >= 3;
        if (key === "Enter" && drawShape === "outline" && onFirst) {
          finishRoom();
          return;
        }
        if (key === " " && drawShape === "outline" && onFirst) {
          announce("On the first corner. Press Enter to close the room.");
          return;
        }
        const before = drawing.length;
        clickDraw(point);
        const placed = store.get().drawing;
        if (placed.length > before) {
          const count = placed.length;
          if (count === 1) {
            announce(`Corner 1 at ${point.x}, ${point.y}.`);
          } else {
            const prev = placed[count - 2];
            const length = Math.round(
              Math.hypot(point.x - prev.x, point.y - prev.y),
            );
            announce(`Corner ${count}, wall ${length}.`);
          }
        } else if (
          placed.length === before &&
          before > 0 &&
          drawShape === "outline"
        ) {
          announce("Move with the arrow keys before placing the next corner.");
        }
        return;
      }
      const before = drawing.length;
      const last = drawing.at(-1);
      if (
        key === "Enter" &&
        before >= 2 &&
        last &&
        last.x === point.x &&
        last.y === point.y
      ) {
        finishLine();
        return;
      }
      clickLine(point);
      const placed = store.get().drawing;
      if (placed.length > before) {
        const count = placed.length;
        if (count === 1) {
          announce(`Point 1 at ${point.x}, ${point.y}.`);
        } else {
          const prev = placed[count - 2];
          const length = Math.round(
            Math.hypot(point.x - prev.x, point.y - prev.y),
          );
          announce(`Point ${count}, wall ${length}.`);
        }
      }
    };

    const drawKeydown = (event: KeyboardEvent) => {
      const { tool, drawing, drawShape } = store.get();
      if (tool !== "draw" && tool !== "line") return false;
      const unit = tool === "line" ? "point" : "corner";
      const units = tool === "line" ? "points" : "corners";
      const direction = arrowSteps[event.key];
      if (direction && !event.altKey && !event.ctrlKey && !event.metaKey) {
        keyboardDrawing = true;
        const current = startingDrawCursor();
        const step = event.shiftKey ? grid() * 8 : grid();
        const next = snapPoint(
          {
            x: current.x + direction.x * step,
            y: current.y + direction.y * step,
          },
          grid(),
        );
        store.set({ cursor: next });
        showPoint(next);
        reportPointer?.(next);
        const last = drawing.at(-1);
        const first = drawing[0];
        if (!last) {
          announce(`Cursor at ${next.x}, ${next.y}.`);
        } else {
          const length = Math.round(
            Math.hypot(next.x - last.x, next.y - last.y),
          );
          const count = drawing.length;
          if (
            tool === "draw" &&
            drawShape === "outline" &&
            count >= 3 &&
            first &&
            next.x === first.x &&
            next.y === first.y
          ) {
            announce(
              `First corner, ${count} corners, wall ${length}. Press Enter to close the room.`,
            );
          } else {
            const doing = strokeText({ ...store.get(), cursor: next });
            announce(
              `${count} ${count === 1 ? unit : units}, wall ${length}.${doing ? ` ${doing}.` : ""}`,
            );
          }
        }
        return true;
      }
      if (event.key === "Enter") {
        if (event.repeat) return true;
        if (!keyboardDrawing) {
          if (
            tool === "draw" &&
            drawShape === "outline" &&
            drawing.length >= 3
          ) {
            finishRoom();
            return true;
          }
          if (tool === "line" && drawing.length >= 2) {
            finishLine();
            return true;
          }
        }
        commitDrawPoint("Enter");
        return true;
      }
      if (event.key === "Escape") {
        keyboardDrawing = false;
        if (drawing.length > 0) {
          store.set({ drawing: [], cursor: null });
          announce("Stopped drawing.");
        } else {
          change("tool", "select", { reason: "draw" });
        }
        return true;
      }
      if (event.key === "Backspace" && drawing.length > 0) {
        const remaining = drawing.slice(0, -1);
        store.set({ drawing: remaining });
        announce(
          `${tool === "line" ? "Point" : "Corner"} removed, ${remaining.length} ${remaining.length === 1 ? unit : units} left.`,
        );
        return true;
      }
      if (event.key === "Delete" && drawing.length === 0 && deleteSelection()) {
        return true;
      }
      return false;
    };

    const nudgeSelection = (event: KeyboardEvent) => {
      const direction = arrowSteps[event.key];
      if (!direction || event.altKey || event.ctrlKey || event.metaKey) {
        return false;
      }
      const { map, selection, positions } = store.get();
      // A room picked whole, or the active room, moves with its corners and
      // what stands in it.
      const rooms = selection.filter((key) => key.startsWith(roomKeyPrefix));
      const active = pickedRoom();
      const keys = [
        ...new Set([
          ...movableKeys(selection, positions),
          ...(rooms.length > 0 || active
            ? partKeys(map, selectedParts(map, rooms, active))
            : []),
        ]),
      ];
      if (keys.length === 0) return false;
      const by = event.shiftKey ? grid() * 8 : grid();
      move.moveBy(keys, direction.x * by, direction.y * by, {
        reason: "move-key",
        event,
      });
      return true;
    };

    let pendingPick: string | null = null;
    const pickNearby = (event: KeyboardEvent) => {
      const direction = arrowSteps[event.key];
      if (
        !direction ||
        !event.altKey ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return false;
      }
      const state = store.get();
      // Alt+Left is the browser's Back on Windows and Linux, so every Alt and
      // arrow over the map is kept from it.
      if (state.connecting) {
        if (!connect.keydown(event)) event.preventDefault();
        return true;
      }
      event.preventDefault();
      if (state.moving) return true;
      if (state.tool !== "select") {
        announce("Pick works with the select tool");
        return true;
      }
      const targets = pickTargets(state);
      const current = currentTarget(state, targets);
      const from = current?.at ?? viewport.toCanvas(...surfaceCenter());
      const others = targets.filter((target) => target.key !== current?.key);
      const key = nearestInDirection(
        { left: from.x, right: from.x, top: from.y, bottom: from.y },
        others.map((target) => ({
          key: target.key,
          rect: {
            left: target.at.x,
            right: target.at.x,
            top: target.at.y,
            bottom: target.at.y,
          },
        })),
        [direction.x, direction.y],
      );
      // Items on one spot, like a stack of things, take turns before the
      // search moves on, since none of them lies ahead of another.
      const stacked = current
        ? targets.filter(
            (item) => item.at.x === current.at.x && item.at.y === current.at.y,
          )
        : [];
      const target =
        stacked[stacked.findIndex((item) => item === current) + 1] ??
        others.find((item) => item.key === key);
      if (!target) {
        announce("Nothing that way");
        return true;
      }
      if (target.room) select([], target.room);
      else if (target.wall) pickWalls([target.wall.wall], target.wall);
      else select([target.key]);
      showPoint(target.at);
      const element =
        context.element("handle", target.key) ??
        context.element("port", target.key);
      pendingPick = null;
      if (element) {
        element.focus({ preventScroll: true });
      } else if (
        context.options().thingHitRadius &&
        target.key.startsWith(thingKeyPrefix)
      ) {
        // The selected mark gains its button on the next render. Focusing
        // the map in between would read its instructions on every arrow.
        const previous = document.activeElement;
        pendingPick = target.key;
        requestAnimationFrame(() => {
          if (pendingPick !== target.key) return;
          pendingPick = null;
          const active = document.activeElement;
          if (active !== previous && active !== document.body) return;
          const button = context.element("handle", target.key);
          if (button && store.get().selection.includes(target.key)) {
            button.focus({ preventScroll: true });
          } else {
            root()?.focus({ preventScroll: true });
            announce(target.label);
          }
        });
      } else {
        root()?.focus({ preventScroll: true });
        announce(target.label);
      }
      return true;
    };

    // A selected line isn't its room, and a room left active in another mode
    // isn't what that mode works on.
    const pickedRoom = () => {
      const { activeSector, highlightedWall, editMode } = store.get();
      return !highlightedWall &&
        (editMode === "vertices" || editMode === "sectors")
        ? activeSector
        : null;
    };
    const pickedParts = () => {
      const { map, selection } = store.get();
      return selectedParts(map, selection, pickedRoom());
    };

    // Adding to a selection keeps the active room in it: as a whole room in
    // sector mode, and as its corners in corner mode.
    const withPickedRoom = () => {
      const { map, selection, editMode } = store.get();
      const room = map.sectors.find((sector) => sector.id === pickedRoom());
      if (!room) return selection;
      return [
        ...new Set([
          ...selection,
          ...(editMode === "sectors"
            ? [`${roomKeyPrefix}${room.id}`]
            : sectorVertices(room)),
        ]),
      ];
    };

    const deleteSelection = () => {
      const { map, selection, editMode } = store.get();
      const next = removeSelection(
        map,
        selection,
        pickedRoom(),
        editMode === "vertices",
      );
      if (next === map) return false;
      change("map", next, { reason: "delete" });
      select([]);
      return true;
    };

    // A corner added on the wall nearest the point, in corner and line mode.
    const insertCorner = (point: Point) => {
      const { map, editMode, viewport: view } = store.get();
      if (editMode !== "vertices" && editMode !== "lines") return false;
      const wall = wallNear(map, point, wallReach / view.zoom);
      const split = wall && splitWall(map, wall.wall, point, grid());
      if (!split) return false;
      change("map", split.map, { reason: "draw" });
      select([split.id]);
      return true;
    };
    const insertThing = (point: Point) => {
      const { map, editMode, tool, thingKind } = store.get();
      if (editMode !== "things" && tool !== "thing") return false;
      const at = snapPoint(point, grid());
      const placed = addThing(
        map,
        thingKind,
        at,
        startFacing(map, thingKind, at),
        1,
        context.options().thingType,
      );
      change("map", placed.map, { reason: "place" });
      select([`${thingKeyPrefix}${placed.id}`]);
      return true;
    };
    let pointer: Point | null = null;
    let spaceHeld = false;
    let spacePanned = false;
    let pressing = false;

    // What a drag from a point moves: the thing or corner under it, then a
    // wall in corner and line mode, then the room around it, with the rest of
    // the selection when that holds it.
    const roomDrag = (room: Sector) => {
      const { map, selection, positions, editMode } = store.get();
      const alone = partKeys(map, selectedParts(map, [], room.id));
      const parts = pickedParts();
      const held = editMode !== "lines" && parts.sectors.includes(room.id);
      if (!held) return { held, keys: alone, alone, rooms: [room.id] };
      const keys = [
        ...new Set([
          ...partKeys(map, parts),
          ...movableKeys(selection, positions),
        ]),
      ];
      return { held, keys, alone, rooms: parts.sectors };
    };
    const wallDrag = (wall: string) => {
      const { selection, positions, editMode } = store.get();
      const corners = wall.split("|");
      if (editMode === "lines") {
        const walls = selectedWalls();
        const group = walls.includes(wall) ? walls : [wall];
        return [...new Set(group.flatMap((item) => item.split("|")))];
      }
      return corners.every((corner) => selection.includes(corner))
        ? [...new Set([...corners, ...movableKeys(selection, positions)])]
        : corners;
    };
    const grabKeyAt = (at: Point, key: string | undefined) => {
      const { map, editMode, positions, viewport: view } = store.get();
      if (key) {
        return key in positions && !key.startsWith(switchKeyPrefix)
          ? key
          : null;
      }
      if (editMode === "vertices" || editMode === "lines") {
        const wall = wallNear(map, at, wallReach / view.zoom);
        if (wall) return `${wallKeyPrefix}${wall.wall}`;
      }
      if (editMode === "things") return null;
      const room = sectorAt(map, at);
      return room ? `${roomKeyPrefix}${room.id}` : null;
    };
    const describeGrab = (key: string): MapGrab => {
      const { map, selection } = store.get();
      if (key.startsWith(roomKeyPrefix)) {
        const room = defined(
          map.sectors.find(
            (sector) => sector.id === key.slice(roomKeyPrefix.length),
          ),
        );
        const { keys, alone } = roomDrag(room);
        return { kind: keys.length > alone.length ? "selection" : "room", key };
      }
      if (key.startsWith(wallKeyPrefix)) {
        const keys = wallDrag(key.slice(wallKeyPrefix.length));
        return { kind: keys.length > 2 ? "selection" : "wall", key };
      }
      const many = selection.includes(key) && selection.length > 1;
      return {
        kind: many
          ? "selection"
          : key.startsWith(thingKeyPrefix)
            ? "thing"
            : "corner",
        key,
      };
    };
    // What a drag moves depends on these as well as on the key under the
    // pointer, so the status is described again when any of them changes.
    let reported: unknown[] = [null];
    const reportGrab = (key: string | null) => {
      const { map, selection, activeSector, editMode, highlightedWall } =
        store.get();
      const next = key
        ? [key, map, selection, activeSector, editMode, highlightedWall]
        : [null];
      if (
        next.length === reported.length &&
        next.every((value, index) => value === reported[index])
      ) {
        return;
      }
      reported = next;
      context.options().onGrabChange?.(key ? describeGrab(key) : null);
    };
    context.onDestroy(() => reportGrab(null));

    // What a press would pick or drag, drawn highlighted: the wall in line
    // mode, with the rooms its action works on, and what a drag would move,
    // which is nothing while Shift, Ctrl, Cmd or Space makes it a box or pan.
    let hoverKey: string | undefined;
    const hover = (at: Point | null, key?: string, boxing = false) => {
      hoverKey = key;
      const { map, editMode, tool, marquee, positions } = store.get();
      let wall: string | null = null;
      let rooms: string[] = [];
      let grab: string | null = null;
      if (at && tool === "select" && !marquee) {
        const under = grabKeyAt(at, key);
        grab = boxing || spaceHeld ? null : under;
        if (under?.startsWith(wallKeyPrefix)) {
          wall = under.slice(wallKeyPrefix.length);
        }
        const tag = editMode === "lines" && wall ? taggedBy(map, wall) : 0;
        rooms = tag
          ? map.sectors
              .filter((sector) => sector.tag === tag)
              .map((sector) => sector.id)
          : [];
      }
      reportGrab(grab);
      const shown = grab && !(grab in positions) ? grab : null;
      const { hoverWall, hoverRooms, grab: before } = store.get();
      if (
        hoverWall !== wall ||
        before !== shown ||
        hoverRooms.length !== rooms.length ||
        hoverRooms.some((id, index) => id !== rooms[index])
      ) {
        store.set({ hoverWall: wall, hoverRooms: rooms, grab: shown });
      }
    };

    const holdKey = (event: KeyboardEvent) => {
      if (!pointer || !holdKeys.has(event.key) || pressing) return;
      hover(
        pointer,
        hoverKey,
        event.shiftKey || event.ctrlKey || event.metaKey,
      );
    };

    const selectedWalls = () =>
      store
        .get()
        .selection.filter((key) => key.startsWith(wallKeyPrefix))
        .map((key) => key.slice(wallKeyPrefix.length));

    // The walls in the selection, with one of them shown in the inspector:
    // the one pressed, from the side of it that was pressed, or else the one
    // shown before.
    const pickWalls = (
      walls: string[],
      primary: { wall: string; sector: string } | null,
      point?: Point,
    ) => {
      const { map, highlightedWall, activeSector } = store.get();
      const keys = walls.map((wall) => `${wallKeyPrefix}${wall}`);
      select(keys);
      const before =
        highlightedWall && walls.includes(highlightedWall) && activeSector
          ? { wall: highlightedWall, sector: activeSector }
          : null;
      const last = walls.at(-1);
      const owner = last && wallOwners(map).get(last)?.[0];
      const shown =
        primary && walls.includes(primary.wall)
          ? primary
          : (before ??
            (last && owner ? { wall: last, sector: owner.id } : null));
      if (shown) {
        context
          .options()
          .onWallSelect?.(
            shown.sector,
            shown.wall,
            keys,
            shown === primary ? point : undefined,
          );
      }
    };

    // Page Up and Page Down raise and lower the floors of the picked rooms, or
    // of the room under the pointer, Home and End their ceilings, and with
    // Alt they change the light. Shift takes three steps.
    const shiftHeights = (event: KeyboardEvent) => {
      const way = heightKeys[event.key];
      if (!way || event.ctrlKey || event.metaKey) return false;
      const { map, selection, editMode } = store.get();
      if (editMode === "things") return false;
      let rooms = pickedRooms(map, selection, pickedRoom());
      if (rooms.length === 0 && pointer) {
        const under = sectorAt(map, pointer);
        rooms = under ? [under.id] : [];
      }
      if (rooms.length === 0) return false;
      const ends = event.key === "Home" || event.key === "End";
      if (event.altKey && ends) return false;
      const key = event.altKey ? "light" : ends ? "ceiling" : "floor";
      const step = key === "light" ? lightStep : grid();
      const next = shiftRooms(
        map,
        rooms,
        key,
        way * step * (event.shiftKey ? 3 : 1),
      );
      if (next !== map) change("map", next, { reason: "height-key", event });
      return true;
    };

    // Select all picks everything the mode works on, and inverting swaps
    // what is picked for what isn't.
    const everything = () => {
      const { map, positions, editMode } = store.get();
      return boxedKeys(map, positions, editMode, null);
    };
    const selectEverything = (invert: boolean) => {
      const { map, editMode, selection } = store.get();
      const all = everything();
      let current = new Set(withPickedRoom());
      // A room is in or out as a whole, however it came to be picked.
      if (editMode === "sectors") {
        current = new Set([
          ...selection.filter((key) => key.startsWith(thingKeyPrefix)),
          ...pickedRooms(map, selection, pickedRoom()).map(
            (id) => `${roomKeyPrefix}${id}`,
          ),
        ]);
      }
      applyPicked(invert ? all.filter((key) => !current.has(key)) : all);
    };
    context.onOptions((options) => {
      const request = options.selectAllRequest;
      if (!request || request.id === selectAllRequest) return;
      selectAllRequest = request.id;
      if (store.get().tool === "select") selectEverything(request.invert);
    });

    // Selects these keys, through the inspector's wall when they are walls.
    const applyPicked = (keys: string[]) => {
      const { editMode } = store.get();
      if (editMode === "lines") {
        const walls = keys.filter((key) => key.startsWith(wallKeyPrefix));
        if (walls.length > 0) {
          pickWalls(
            walls.map((key) => key.slice(wallKeyPrefix.length)),
            null,
          );
        } else select([]);
        return;
      }
      // One room on its own is the active room, which the inspector edits.
      if (
        editMode === "sectors" &&
        keys.length === 1 &&
        keys[0].startsWith(roomKeyPrefix)
      ) {
        select([], keys[0].slice(roomKeyPrefix.length));
        return;
      }
      select(keys);
    };

    // A drag over the map boxes in what the mode works on: corners and
    // things, whole rooms and things, walls with both ends inside, or things.
    // A plain box replaces the selection, Shift adds and Ctrl or Cmd takes
    // away.
    let stopMarquee: (() => void) | undefined;
    const startMarquee = (event: PointerEvent, how: BoxMode) => {
      const surface = root();
      if (!surface) return;
      const from = viewport.toCanvas(event.clientX, event.clientY);
      stopMarquee = bindDrag(surface, event, {
        threshold: dragThreshold,
        cancelOnEscape: true,
        onMove: ({ x, y }) => {
          store.set({ marquee: boxOf([from, viewport.toCanvas(x, y)]) });
        },
        onEnd: (_end, canceled) => {
          stopMarquee = undefined;
          const { marquee, map, positions, editMode } = store.get();
          store.set({ marquee: null });
          if (canceled || !marquee) return;
          const picked = boxedKeys(map, positions, editMode, marquee);
          if (how === "replace") {
            applyPicked(picked);
            return;
          }
          const current = withPickedRoom();
          const { highlightedWall } = store.get();
          // The wall the inspector shows counts as selected.
          const held =
            editMode === "lines" && highlightedWall
              ? [...new Set([...current, `${wallKeyPrefix}${highlightedWall}`])]
              : current;
          const removed = new Set(
            editMode === "sectors"
              ? picked.flatMap((key) =>
                  key.startsWith(roomKeyPrefix)
                    ? [key, ...roomCornerKeys(map, key)]
                    : [key],
                )
              : picked,
          );
          applyPicked(
            how === "add"
              ? [...new Set([...held, ...picked])]
              : held.filter((key) => !removed.has(key)),
          );
        },
      });
    };
    context.onDestroy(() => stopMarquee?.());

    // Shift and a click on a room adds it to the selection, or takes it out
    // when it is in: as a whole room in sector mode, as its corners in corner
    // mode.
    const toggleRoom = (room: Sector) => {
      const { map, editMode } = store.get();
      const selection = withPickedRoom();
      if (editMode === "sectors") {
        const key = `${roomKeyPrefix}${room.id}`;
        const rooms = pickedRooms(map, selection, null);
        if (!rooms.includes(room.id)) {
          applyPicked([...selection, key]);
          return;
        }
        // Corners the other picked rooms still need stay.
        const kept = new Set(
          map.sectors
            .filter((sector) => sector !== room && rooms.includes(sector.id))
            .flatMap(sectorVertices),
        );
        const own = new Set(sectorVertices(room));
        applyPicked(
          selection.filter(
            (item) => item !== key && !(own.has(item) && !kept.has(item)),
          ),
        );
        return;
      }
      const corners = [...new Set(sectorVertices(room))];
      const picked = room.vertices.every((id) => selection.includes(id));
      select(
        picked
          ? selection.filter((key) => !corners.includes(key))
          : [...new Set([...selection, ...corners])],
      );
    };

    const fitPoints = (
      points: Point[],
      most: number,
      parts: Point[][] = [points],
    ): View | null => {
      const surface = root();
      if (points.length === 0 || !surface || !getHasSize(surface)) return null;
      const box = surface.getBoundingClientRect();
      const around = context.options().fitAround;
      const overlays = around
        ? [...document.querySelectorAll(around)].map((element) => {
            const { left, top, right, bottom } =
              element.getBoundingClientRect();
            return {
              left: left - box.left,
              top: top - box.top,
              right: right - box.left,
              bottom: bottom - box.top,
            };
          })
        : [];
      return fitView(
        boundsOf(points),
        box,
        { padding: 56, minZoom, maxZoom: most },
        overlays,
        parts.map(boundsOf),
      );
    };
    const mapFitView = () => {
      const { map, positions } = store.get();
      const points = Object.values(positions);
      const rooms = map.sectors.map(sectorVertices);
      const inRooms = new Set(rooms.flat());
      const parts = [
        ...rooms.map((room) => room.flatMap((key) => positions[key] ?? [])),
        ...Object.keys(positions)
          .filter((key) => !inRooms.has(key))
          .map((key) => [positions[key]]),
      ].filter((part) => part.length > 0);
      return fitPoints(points, 1.25, parts);
    };
    let furthest: {
      positions: Record<string, Point>;
      width: number;
      height: number;
      zoom: number;
    } | null = null;
    const furthestMapZoom = () => {
      const { positions } = store.get();
      const width = root()?.clientWidth ?? 0;
      const height = root()?.clientHeight ?? 0;
      if (width === 0 || height === 0) return minZoom;
      if (
        furthest?.positions !== positions ||
        furthest.width !== width ||
        furthest.height !== height
      ) {
        furthest = {
          positions,
          width,
          height,
          zoom: furthestZoom(mapFitView()?.zoom ?? 1),
        };
      }
      return furthest.zoom;
    };
    const fitMap = (animate = false) => {
      const view = mapFitView();
      if (!view) return;
      if (animate) {
        animateTo(view, zoomKey);
        fittedView = view;
        return;
      }
      stopZooming();
      viewport.setViewport(view);
      fittedView = store.get().viewport;
    };
    const getIsFitView = () => {
      const { x, y, zoom } = store.get().viewport;
      return (
        fittedView !== null &&
        fittedView.x === x &&
        fittedView.y === y &&
        fittedView.zoom === zoom
      );
    };
    const fitSelection = () => {
      const { map, positions, selection } = store.get();
      const { sectors, things } = pickedParts();
      const keys = [
        ...selection.flatMap((key) =>
          key.startsWith(wallKeyPrefix)
            ? key.slice(wallKeyPrefix.length).split("|")
            : [key],
        ),
        ...map.sectors
          .filter((sector) => sectors.includes(sector.id))
          .flatMap(sectorVertices),
        ...things.map((id) => `${thingKeyPrefix}${id}`),
      ];
      const points = keys.flatMap((key) => positions[key] ?? []);
      const view = points.length > 0 ? fitPoints(points, maxZoom) : null;
      if (view) animateTo(view, zoomKey);
      else fitMap(true);
    };

    const selectedTarget = (): MapTarget => {
      const { selection, activeSector, highlightedWall, map } = store.get();
      const rooms = pickedRooms(
        map,
        selection.filter((key) => key.startsWith(roomKeyPrefix)),
        null,
      );
      if (rooms[0]) {
        return {
          kind: "room",
          sector: rooms[0],
          point: null,
          keepSelection: true,
        };
      }
      const picked = targetForKeys(selection, null);
      if (picked) return picked;
      if (highlightedWall) {
        const item = map.switches.find(
          (entry) => wallKey(entry.from, entry.to) === highlightedWall,
        );
        if (item) return { kind: "switch", id: item.id, point: null };
        const owner = map.sectors.find((sector) => sector.id === activeSector);
        if (owner) return wallTarget(owner.id, highlightedWall, null);
      }
      return activeSector
        ? { kind: "room", sector: activeSector, point: null }
        : { kind: "empty", point: null };
    };

    const targetAt = (event: MouseEvent): MapTarget | null => {
      const state = store.get();
      if (
        state.tool === "draw" ||
        state.moving ||
        state.connecting ||
        stopCameraDrag ||
        getIsDragging(event)
      ) {
        return null;
      }
      const element = event.target as Element;
      if (element.closest("[data-map-control]")) return null;
      const keyboard = getIsKeyboardMenu(event);
      const key = keyboard
        ? element.closest<HTMLElement>("[data-map-key]")?.dataset.mapKey
        : mapKeyAt(event);
      if (keyboard && (!key || key === "camera")) return selectedTarget();
      const at = viewport.toCanvas(event.clientX, event.clientY);
      const point = keyboard ? null : snapPoint(at, grid());
      if (key?.startsWith(doorKeyPrefix)) {
        return {
          kind: "room",
          sector: key.slice(doorKeyPrefix.length),
          point,
        };
      }
      if (key && key !== "camera") {
        const group = state.selection.includes(key) ? state.selection : [key];
        return targetForKeys(group, state.positions[key] ?? point, key);
      }
      const wall = wallNear(state.map, at, wallReach / state.viewport.zoom);
      if (wall) {
        const item = state.map.switches.find(
          (entry) => wallKey(entry.from, entry.to) === wall.wall,
        );
        if (item) {
          return targetForKeys([`${switchKeyPrefix}${item.id}`], point);
        }
        const target = wallTarget(wall.sector, wall.wall, point);
        // A wall that is one of several selected keeps the rest selected.
        return selectedWalls().length > 1 &&
          state.selection.includes(`${wallKeyPrefix}${wall.wall}`)
          ? { ...target, keepSelection: true }
          : target;
      }
      const room = sectorAt(state.map, at);
      if (room) {
        // A room that is one of several selected keeps the rest selected.
        const keepSelection =
          state.selection.length > 0 && pickedParts().sectors.includes(room.id);
        return { kind: "room", sector: room.id, point, keepSelection };
      }
      const hole = holeAt(state.map, at);
      return hole
        ? { kind: "hole", sector: hole.sector.id, index: hole.index, point }
        : { kind: "empty", point };
    };

    // A rename reaches the map option a render or more later, so the steps
    // until then see it here.
    let renaming: { name: string; from: GameMap | undefined } | null = null;
    context.onOptions((options) => {
      if (renaming && options.map !== renaming.from) renaming = null;
    });
    // Every agent action is a method here, so a bridge step reaches it by
    // name. A read returns what it found, and an edit lands as one change
    // that already passed the map's checks.
    const agentMethods = Object.fromEntries(
      agentActionNames.map((name) => [
        name,
        (...args: unknown[]) => {
          const shown = store.get().map;
          const map = renaming ? { ...shown, name: renaming.name } : shown;
          const { onRename } = context.options();
          if (name === "setMapDetails" && !onRename && args.some(getHasName)) {
            throw new Error("Rename the map from Map settings in the editor.");
          }
          const { map: edited, ...outcome } = runAgentAction(
            map,
            name,
            args,
            context.options().checkContext,
          );
          // A name goes through the map's settings, so the episode and
          // everyone editing the map see it.
          const renamed = edited.name !== map.name ? edited.name : undefined;
          if (renamed !== undefined) {
            renaming = { name: renamed ?? "", from: context.options().map };
            onRename?.(renamed ?? "");
          }
          const next =
            renamed !== undefined && edited.complevel === map.complevel
              ? map
              : edited;
          if (next !== map) {
            change("map", next, {
              reason: joinActions.has(name) ? "agent-join" : "agent",
            });
          }
          if (next === map && renamed === undefined) return outcome.result;
          const made = next.sectors.find(
            (sector) =>
              sector.id === outcome.result &&
              !map.sectors.some((item) => item.id === sector.id),
          );
          if (made) select([], made.id);
          context.options().onAgentAction?.(name, outcome);
          return outcome;
        },
      ]),
    );

    return {
      viewport,
      move,
      connect,
      findCamera,
      attach(element: HTMLElement) {
        const stopCamera = context.options().camera?.subscribe(() =>
          store.set({
            cameraPosition: context.options().camera?.position ?? null,
          }),
        );
        let pointerAt: Point | null = null;
        const reportView = () => {
          const { x, y, zoom } = store.get().viewport;
          context.options().onViewChange?.({
            pointer: pointerAt,
            zoom,
            view: {
              left: -x / zoom,
              top: -y / zoom,
              right: (element.clientWidth - x) / zoom,
              bottom: (element.clientHeight - y) / zoom,
            },
          });
        };
        reportPointer = (point) => {
          pointerAt = point;
          reportView();
        };
        const stopView = store.subscribe(reportView);
        let overlays: Element[] = [];
        // A hidden pane has no size to fit until it is first shown. After
        // that, the map is fitted again until the view is panned or zoomed.
        const observer = new ResizeObserver(() => {
          watchOverlays?.();
          reportView();
          if (!getHasSize(element)) return;
          if (!fitted) {
            fitMap();
            fitted = true;
            if (findAfterFit) findCamera();
          } else if (getIsFitView() && store.get().drawing.length === 0) {
            fitMap();
          }
          if (focusAfterFit) {
            centerOn(focusAfterFit);
            focusAfterFit = null;
          }
        });
        watchOverlays = () => {
          const around = context.options().fitAround;
          const next = around ? [...document.querySelectorAll(around)] : [];
          for (const overlay of overlays) {
            if (!next.includes(overlay)) observer.unobserve(overlay);
          }
          for (const overlay of next) {
            if (!overlays.includes(overlay)) observer.observe(overlay);
          }
          overlays = next;
        };
        observer.observe(element);
        watchOverlays();
        // A mode can hide the focused handle, and a removed one blurs before it
        // leaves, so the map keeps the keys that follow.
        const keepFocus = (event: FocusEvent) => {
          const handle = event.target;
          if (event.relatedTarget || handle === element || pendingPick) return;
          queueMicrotask(() => {
            if (
              handle instanceof HTMLElement &&
              handle.isConnected &&
              handle.checkVisibility()
            ) {
              return;
            }
            if (
              (document.activeElement === document.body ||
                document.activeElement === null) &&
              element.checkVisibility()
            ) {
              element.focus({ preventScroll: true });
            }
          });
        };
        element.addEventListener("focusout", keepFocus);
        return () => {
          stopCamera?.();
          stopView();
          watchOverlays = undefined;
          observer.disconnect();
          element.removeEventListener("focusout", keepFocus);
        };
      },
      lookHere() {
        const target = lookTarget(store.get());
        if (target) moveCamera(target);
      },
      doubleClick(event: MouseEvent) {
        if (store.get().tool !== "select") return;
        if ((event.target as Element).closest("[data-map-control]")) return;
        const at = viewport.toCanvas(event.clientX, event.clientY);
        if (!insertCorner(at)) moveCamera(at);
      },
      pressCamera(event: PointerEvent, el: HTMLElement, forceTurn = false) {
        const camera = context.options().camera;
        if (
          !camera ||
          event.pointerType === "touch" ||
          event.button !== 0 ||
          getIsSecondaryPress(event) ||
          store.get().tool !== "select"
        ) {
          return;
        }
        const key = mapKeyAt(event);
        if (key?.startsWith(thingKeyPrefix)) {
          pressHandle(event, key, el);
          return;
        }
        const start = camera.position;
        const wasWalked = camera.walked;
        const turning = Boolean(
          forceTurn ||
          (event.target as Element).closest?.("[data-camera-turn]") ||
          event.shiftKey ||
          event.altKey,
        );
        stopCameraDrag = bindDrag(el, event, {
          threshold: forceTurn ? 0 : dragThreshold,
          cancelOnEscape: true,
          onMove: ({ x, y, event: moveEvent }) => {
            const at = viewport.toCanvas(x, y);
            if (turning) {
              camera.turnTo(at, moveEvent.shiftKey ? 15 : 0);
            } else {
              moveCamera(at);
            }
          },
          onEnd: (_end, canceled) => {
            stopCameraDrag = undefined;
            if (canceled) {
              camera.position = start;
              camera.walked = wasWalked;
            }
          },
        });
      },
      cameraKeydown(event: KeyboardEvent) {
        const camera = context.options().camera;
        const position = store.get().cameraPosition;
        if (!camera || !position) return;
        if (event.key === "," || event.key === ".") {
          event.preventDefault();
          const angle = camera.turnBy(event.key === "," ? 45 : -45);
          announce(`Facing ${Math.round(angle)} degrees.`);
          return;
        }
        if (
          event.shiftKey &&
          (event.key === "ArrowLeft" || event.key === "ArrowRight")
        ) {
          event.preventDefault();
          const angle = camera.turnBy(event.key === "ArrowLeft" ? 15 : -15);
          announce(`Facing ${Math.round(angle)} degrees.`);
          return;
        }
        const direction = arrowSteps[event.key];
        if (!direction) return;
        event.preventDefault();
        moveCamera({
          x: position.x + direction.x * cameraNudge,
          y: position.y + direction.y * cameraNudge,
        });
      },
      rooms: () =>
        store.get().map.sectors.map((sector) => ({
          value: sector.id,
          label: sector.name,
        })),
      fitMap,
      contextmenu(event: MouseEvent) {
        const { tool, drawing } = store.get();
        if ((tool === "draw" || tool === "line") && !getIsKeyboardMenu(event)) {
          store.set({ drawing: drawing.slice(0, -1) });
        }
        context.options().onContextTarget?.(targetAt(event));
      },
      ...agentMethods,
      pointerdown(event: PointerEvent) {
        press = { x: event.clientX, y: event.clientY };
        pressing = true;
        altHeld = event.altKey;
        // A second finger joins the press it follows and doesn't start one.
        if (event.isPrimary) {
          carried = null;
          carriedRooms = [];
        }
        root()?.focus({ preventScroll: true });
        touchPress = null;
        ignoreClick = false;
        if (event.isPrimary) drawPointer = null;
        if (getIsSecondaryPress(event)) return;
        const target = event.target as Element;
        if (event.pointerType === "touch") {
          context
            .options()
            .onContextTarget?.(event.isPrimary ? targetAt(event) : null);
        }
        if (target.closest("[data-map-control]")) return;
        if (event.pointerType === "touch") {
          if (event.isPrimary) touchPress = event;
          else ignoreClick = true;
          pan(event);
          return;
        }
        const { tool, editMode, map, viewport: view } = store.get();
        if (tool === "draw" || tool === "line") {
          if (event.button !== 0 || spaceHeld) {
            if (spaceHeld) spacePanned = true;
            ignoreClick = true;
            pan(event);
            return;
          }
          if (event.isPrimary && store.get().drawing.length === 0) {
            keyboardDrawing = false;
            const point = pressedPoint(event);
            store.set({ drawing: [point], cursor: point });
            drawPointer = event.pointerId;
            watchDrawRelease();
            event.preventDefault();
            return;
          }
        }
        if (target.closest("[data-map-key]")) return;
        const key = mapKeyAt(event);
        if (key && key.startsWith(thingKeyPrefix)) {
          pressHandle(event, key, defined(root()));
          return;
        }
        if (tool !== "select") return;
        if (event.button !== 0 || spaceHeld) {
          hover(null);
          pan(event);
          return;
        }
        const at = viewport.toCanvas(event.clientX, event.clientY);
        const surface = root();
        if (!surface) return;
        const adding = event.shiftKey || event.ctrlKey || event.metaKey;
        // A wall drags by its corners, in line mode with every selected wall
        // when it is one of them.
        const wall =
          !adding && (editMode === "lines" || editMode === "vertices")
            ? wallNear(map, at, wallReach / view.zoom)
            : undefined;
        if (wall) {
          if (editMode === "lines") {
            const walls = selectedWalls();
            if (!walls.includes(wall.wall) || walls.length === 1) {
              pickWalls([wall.wall], wall, at);
            }
          }
          carried = wallDrag(wall.wall);
          move.pointerdown(event, carried[0], surface);
          event.preventDefault();
          return;
        }
        // A room drags with everything picked, and a room not yet picked is
        // picked first, outside line mode, where a click on it picks nothing.
        const room =
          !adding && editMode !== "things" ? sectorAt(map, at) : undefined;
        if (room) {
          const { held, keys, rooms } = roomDrag(room);
          if (!held && editMode !== "lines") select([], room.id);
          carried = keys;
          carriedRooms = rooms;
          move.pointerdown(event, carried[0], surface);
          // The move turns away a press that is already canceled, so the
          // page's text selection is held off only after it has begun.
          event.preventDefault();
          return;
        }
        hover(null);
        // A pen has no Shift or middle button, so it pans.
        if (event.pointerType !== "mouse") {
          pan(event);
          return;
        }
        // The browser would stretch the page's text selection to here.
        event.preventDefault();
        startMarquee(
          event,
          event.shiftKey
            ? "add"
            : event.ctrlKey || event.metaKey
              ? "remove"
              : "replace",
        );
      },
      pointerleave() {
        pointer = null;
        hover(null);
        reportPointer?.(null);
      },
      pointermove(event: PointerEvent) {
        if (touches.has(event.pointerId)) touches.set(event.pointerId, event);
        if (store.get().moving) holdAlt(event.altKey);
        if (
          touchPress &&
          event.pointerType === "touch" &&
          press &&
          Math.abs(event.clientX - press.x) +
            Math.abs(event.clientY - press.y) >
            clickSlop
        ) {
          touchPress = null;
          ignoreClick = true;
          context.options().onContextTarget?.(null);
        }
        pointer = viewport.toCanvas(event.clientX, event.clientY);
        pressing = event.buttons !== 0;
        // A press keeps what it grabbed shown until it lets go.
        if (!pressing) {
          hover(
            pointer,
            mapKeyAt(event),
            event.shiftKey || event.ctrlKey || event.metaKey,
          );
        }
        reportPointer?.(pointFromEvent(event));
        const { tool } = store.get();
        if (
          (tool === "draw" || tool === "line") &&
          !keyboardDrawing &&
          !spaceHeld
        ) {
          store.set({ cursor: pointFromEvent(event) });
        }
      },
      click(event: MouseEvent) {
        carried = null;
        pressing = false;
        if (ignoreClick) {
          ignoreClick = false;
          return;
        }
        // Pointer capture sends a tap to the surface even over a handle.
        const target = (touchPress?.target ?? event.target) as Element;
        const tap = touchPress;
        touchPress = null;
        if (target.closest("[data-map-control]")) return;
        const moved =
          press &&
          Math.abs(event.clientX - press.x) +
            Math.abs(event.clientY - press.y) >
            clickSlop;
        const { tool, map, thingKind, viewport: view } = store.get();
        const key = mapKeyAt(tap ?? event);
        if (moved) return;
        if (tap && key && tool === "thing" && key.startsWith(thingKeyPrefix)) {
          change("tool", "select", { reason: "draw" });
          selectHandle(key, tap.shiftKey);
          return;
        }
        if (tap && key && tool === "select") {
          if (key.startsWith(doorKeyPrefix))
            select([], key.slice(doorKeyPrefix.length));
          else if (key.startsWith(switchKeyPrefix)) select([key]);
          else if (key !== "camera") selectHandle(key, tap.shiftKey);
          return;
        }
        const point =
          (key && store.get().positions[key]) || pointFromEvent(event);
        if (tool === "draw") {
          keyboardDrawing = false;
          clickDraw(point);
        } else if (tool === "line") {
          keyboardDrawing = false;
          clickLine(point);
        } else if (tool === "thing") {
          const placed = addThing(
            map,
            thingKind,
            point,
            startFacing(map, thingKind, point),
            1,
            context.options().thingType,
          );
          change("map", placed.map, { reason: "place" });
          select([`${thingKeyPrefix}${placed.id}`]);
        } else if (tool === "switch") {
          const at = viewport.toCanvas(event.clientX, event.clientY);
          const wall = freeWallNear(map, at, switchReach / view.zoom);
          if (!wall) return;
          const added = addSwitch(map, wall, at, null, grid());
          change("map", added.map, { reason: "place" });
          select([`${switchKeyPrefix}${added.id}`]);
          change("tool", "select", { reason: "draw" });
        } else if (!key) {
          const { editMode } = store.get();
          const at = viewport.toCanvas(event.clientX, event.clientY);
          const pressed =
            event.shiftKey &&
            (editMode === "vertices" || editMode === "sectors")
              ? sectorAt(map, at)
              : undefined;
          if (pressed) {
            toggleRoom(pressed);
          } else if (editMode === "lines") {
            const wall = wallNear(map, at, wallReach / view.zoom);
            if (!wall) {
              if (!event.shiftKey) select([]);
              return;
            }
            const walls = selectedWalls();
            const { highlightedWall } = store.get();
            const current =
              highlightedWall && !walls.includes(highlightedWall)
                ? [...walls, highlightedWall]
                : walls;
            if (!event.shiftKey) {
              pickWalls([wall.wall], wall, at);
              return;
            }
            const next = current.includes(wall.wall)
              ? current.filter((item) => item !== wall.wall)
              : [...current, wall.wall];
            if (next.length === 0) select([]);
            else pickWalls(next, next.includes(wall.wall) ? wall : null, at);
          } else {
            select(
              [],
              editMode === "things" ? null : (sectorAt(map, at)?.id ?? null),
            );
          }
        }
      },
      pickNearby,
      keydown(event: KeyboardEvent) {
        if (event.defaultPrevented || openMenuFromKey(event)) return;
        if (pickNearby(event)) return;
        if (
          controlKeys.has(event.key) &&
          (event.target as Element | null)?.closest?.("[data-map-control]")
        ) {
          return;
        }
        holdKey(event);
        // Alt held while a room is dragged copies it, and would otherwise
        // move focus to the browser's menu bar.
        if (event.key === "Alt" && store.get().moving) {
          holdAlt(true);
          event.preventDefault();
          return;
        }
        // Space held over the map pans with the pointer, though a focused
        // button inside it still presses.
        if (event.key === " " && event.target === root()) {
          if (!spaceHeld) {
            spaceHeld = true;
            spacePanned = false;
          }
          holdKey(event);
          event.preventDefault();
          return;
        }
        const { tool } = store.get();
        if (tool === "draw" || tool === "line") {
          if (drawKeydown(event)) {
            event.preventDefault();
            return;
          }
          resetZoomKey(event);
          return;
        }
        if ((tool === "thing" || tool === "switch") && event.key === "Escape") {
          change("tool", "select", { reason: "draw" });
          event.preventDefault();
          return;
        }
        if (tool === "select") {
          const all = matchesShortcut(event, currentKeys().selectAll);
          const invert = matchesShortcut(event, currentKeys().invertSelection);
          if (all || invert) {
            selectEverything(invert);
            event.preventDefault();
            return;
          }
          if (shiftHeights(event)) {
            event.preventDefault();
            return;
          }
          if (event.key === "Escape" && store.get().selection.length > 0) {
            select([]);
            event.preventDefault();
            return;
          }
        }
        if (
          ((event.key === "Delete" || event.key === "Backspace") &&
            deleteSelection()) ||
          (event.key === "Insert" &&
            pointer !== null &&
            ((tool === "select" && insertCorner(pointer)) ||
              ((tool === "select" || tool === "thing") &&
                insertThing(pointer)))) ||
          (tool === "select" && nudgeSelection(event))
        ) {
          event.preventDefault();
          return;
        }
        resetZoomKey(event);
      },
      wheel(event: WheelEvent) {
        const steps = readWheel(event);
        const at = { x: event.clientX, y: event.clientY };
        if (steps === null) {
          if (!event.ctrlKey && !event.metaKey) {
            stopZooming();
            viewport.wheel(event);
            return;
          }
          event.preventDefault();
          stopZooming();
          const unit =
            event.deltaMode === 1
              ? 16
              : event.deltaMode === 2
                ? (root()?.clientHeight ?? 1)
                : 1;
          viewport.zoomBy(readPinch(event, unit), at, {
            reason: "wheel",
            event,
          });
          clearTimeout(pinchEnd);
          pinchEnd = setTimeout(() => settlePinch(at), pinchRest);
          return;
        }
        event.preventDefault();
        // A fast spin sends several notches a frame, and each frame steps
        // once at most.
        if (steps === 0 || event.timeStamp - lastNotch < notchFrame) return;
        lastNotch = event.timeStamp;
        stepZoom(Math.sign(steps), at, { reason: "wheel", event });
      },
      keyup(event: KeyboardEvent) {
        if (event.key === " ") {
          const tapped = spaceHeld && !spacePanned;
          spaceHeld = false;
          spacePanned = false;
          const { tool } = store.get();
          if (tapped && (tool === "draw" || tool === "line")) {
            commitDrawPoint(" ");
          }
        }
        if (event.key === "Alt" && store.get().moving) {
          holdAlt(false);
          event.preventDefault();
        }
        holdKey(event);
      },
      pressPort(event: PointerEvent, key: string, el: HTMLElement) {
        if (event.pointerType === "touch") return;
        if (event.button !== 0 || getIsSecondaryPress(event)) return;
        if (store.get().tool !== "select") return;
        if (key.startsWith(doorKeyPrefix)) {
          select([], key.slice(doorKeyPrefix.length));
          return;
        }
        select([key]);
        connect.pointerdown(event, key, el);
      },
      portKeydown(event: KeyboardEvent, key: string) {
        if (connect.keydown(event)) return;
        if (
          event.key.toLowerCase() === "c" &&
          !event.ctrlKey &&
          !event.metaKey &&
          key.startsWith(switchKeyPrefix) &&
          connect.start(key)
        ) {
          event.preventDefault();
        }
      },
      pressHandle(event: PointerEvent, key: string, el: HTMLElement) {
        pressHandle(event, mapKeyAt(event) ?? key, el);
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        tabindex: "0",
        "aria-roledescription": "map editor",
        "data-tool": state.tool,
        "data-mode": state.editMode,
        "data-grab": state.grab?.startsWith(roomKeyPrefix)
          ? "room"
          : state.grab
            ? "wall"
            : undefined,
        ...dropAttrs(state),
        style: css({
          position: "relative",
          overflow: "clip",
          "touch-action": "none",
        }),
      }),
      live: live<MapEditorState, unknown, {}>(dropAttrs),
      bind: (el, { api }) => api.attach(el),
      on: {
        wheel: (event, { api }) => api.wheel(event),
        pointerdown: (event, { api }) => api.pointerdown(event),
        pointermove: (event, { api }) => api.pointermove(event),
        pointerleave: (_event, { api }) => api.pointerleave(),
        click: (event, { api }) => api.click(event),
        contextmenu: (event, { api }) => api.contextmenu(event),
        dblclick: (event, { api }) => api.doubleClick(event),
        keydown: (event, { api }) => api.keydown(event),
        keyup: (event, { api }) => api.keyup(event),
        blur: (_event, { api }) => api.keyup({ key: " " } as KeyboardEvent),
      },
    }),
    world: slot({
      attrs: () => ({
        style: css({ position: "absolute", left: "0", top: "0" }),
      }),
      live: live<MapEditorState, LiveApi, {}>((state, { api }) => ({
        style: api.viewport.style(state),
      })),
    }),
    shapes: slot({
      selects: selects<MapEditorState, unknown, {}>({
        ...readsNothing,
        tool: whole,
        editMode: whole,
        snapWalls: whole,
        dropBlocked: whole,
        copying: whole,
      }),
      attrs: (state) => ({
        "data-tool": state.tool,
        "data-mode": state.editMode,
        ...dropAttrs(state),
      }),
      live: live<MapEditorState, unknown, {}>(dropAttrs),
    }),
    sector: slot<SectorProps>({
      props: {
        value: "string",
        corners: "list",
        holes: "value",
        door: "boolean",
      },
      selects: selects<MapEditorState, unknown, SectorProps>({
        ...readsNothing,
        positions: ({ props }) => sectorCorners(props),
        moving: {
          values: ({ props }) => sectorCorners(props),
          moved: movedDraft,
        },
        activeSector: ({ key }) => [key],
        selection: ({ key, props }) => [
          ...props.corners,
          `${roomKeyPrefix}${key}`,
        ],
        hoverRooms: ({ key }) => [key],
        grab: ({ key }) => [`${roomKeyPrefix}${key}`],
      }),
      attrs: (state, { key, props }) => ({
        d: sectorPath(state, props.corners, props.holes),
        "data-moving": getIsMoving(state, props.corners) ? "" : undefined,
        "data-active": state.activeSector === key ? "" : undefined,
        "data-hover": state.hoverRooms.includes(key) ? "" : undefined,
        "data-grab": state.grab === `${roomKeyPrefix}${key}` ? "" : undefined,
        "data-selected":
          state.selection.includes(`${roomKeyPrefix}${key}`) ||
          props.corners.every((corner) => state.selection.includes(corner))
            ? ""
            : undefined,
        "data-door": props.door ? "" : undefined,
      }),
      live: live<MapEditorState, unknown, SectorProps>((state, { props }) => ({
        d: sectorPath(state, props.corners, props.holes),
        "data-moving": getIsMoving(state, props.corners) ? "" : undefined,
      })),
    }),
    wall: slot<WallProps>({
      props: { value: "string", from: "string", to: "string" },
      selects: selects<MapEditorState, unknown, WallProps>({
        ...readsNothing,
        positions: ({ props }) => [props.from, props.to],
        moving: {
          values: ({ props }) => [props.from, props.to],
          moved: movedDraft,
        },
        highlightedWall: ({ key }) => [key],
        selection: ({ key }) => [`${wallKeyPrefix}${key}`],
        hoverWall: ({ key }) => [key],
        snapWalls: ({ key }) => [key],
      }),
      attrs: (state, { key, props }) => ({
        ...wallAttrs(state, props.from, props.to),
        "data-snap": state.snapWalls.includes(key) ? "" : undefined,
        "data-selected":
          state.highlightedWall === key ||
          state.selection.includes(`${wallKeyPrefix}${key}`)
            ? ""
            : undefined,
        "data-hover": state.hoverWall === key ? "" : undefined,
      }),
      live: live<MapEditorState, unknown, WallProps>(
        (state, { key, props }) => ({
          ...wallAttrs(state, props.from, props.to),
          "data-snap": state.snapWalls.includes(key) ? "" : undefined,
        }),
      ),
    }),
    ghost: slot({
      attrs: (state) => ({ d: ghostPath(state) }),
      live: live<MapEditorState, unknown, {}>((state) => ({
        d: ghostPath(state),
      })),
    }),
    draft: slot({
      attrs: (state) => draftAttrs(state),
      live: live<MapEditorState, unknown, {}>((state) => draftAttrs(state)),
    }),
    marquee: slot({
      attrs: (state) => ({ style: marqueeStyle(state) }),
      live: live<MapEditorState, unknown, {}>((state) => ({
        style: marqueeStyle(state),
      })),
    }),
    measure: slot({
      selects: selects<MapEditorState, unknown, {}>({
        ...readsNothing,
        positions: whole,
        moving: whole,
        tool: whole,
        drawing: whole,
        cursor: whole,
        highlightedWall: whole,
        drawShape: whole,
        viewport: whole,
      }),
      attrs: (state) => measureAttrs(state),
      live: live<MapEditorState, unknown, {}>((state) => measureAttrs(state)),
    }),
    cursor: slot({
      selects: selects<MapEditorState, unknown, {}>({
        ...readsNothing,
        tool: whole,
        cursor: whole,
      }),
      attrs: (state) => cursorAttrs(state),
      live: live<MapEditorState, unknown, {}>((state) => cursorAttrs(state)),
    }),
    handle: slot<KeyedProps>({
      props: { value: "string" },
      selects: selects<MapEditorState, unknown, KeyedProps>({
        ...readsNothing,
        positions: ({ key }) => [key],
        moving: { values: ({ key }) => [key], moved: movedDraft },
        selection: ({ key }) => [key],
      }),
      attrs: (state, { key }) => {
        const at = state.positions[key] ?? { x: 0, y: 0 };
        return {
          type: "button",
          tabindex: "-1",
          "data-map-key": key,
          "data-selected": state.selection.includes(key) ? "" : undefined,
          style: css({
            position: "absolute",
            left: `${at.x}px`,
            top: `${at.y}px`,
            "touch-action": "none",
          }),
        };
      },
      live: live<MapEditorState, LiveApi, { value: string }>(
        (state, { api, key }) => ({
          style: api.move.style(state, key),
          "data-dragging": api.move.dragging(state, key) ? "" : undefined,
        }),
      ),
      on: {
        keydown: (event, { api, key }) =>
          api.pickNearby(event) || api.move.keydown(event, key),
        pointerdown: (event, { api, el, key }) =>
          api.pressHandle(event, key, defined(el)),
      },
    }),
    port: slot<KeyedProps>({
      props: { value: "string" },
      selects: selects<MapEditorState, unknown, KeyedProps>({
        ...readsNothing,
        map: whole,
        positions: whole,
        moving: whole,
        connecting: whole,
        selection: ({ key }) => [key],
      }),
      attrs: (state, { key }) => {
        const at = portPoint(state, key);
        return {
          type: "button",
          tabindex: "-1",
          "data-map-key": key,
          "data-selected": state.selection.includes(key) ? "" : undefined,
          style: css({
            position: "absolute",
            left: `${at.x}px`,
            top: `${at.y}px`,
            "touch-action": "none",
          }),
        };
      },
      live: live<MapEditorState, LiveApi, { value: string }>(
        (state, { api, key }) => {
          const at = portPoint(state, key);
          return {
            style: `left:${at.x}px;top:${at.y}px`,
            "data-connect": api.connect.role(state, key),
          };
        },
      ),
      on: {
        keydown: (event, { api, key }) =>
          api.pickNearby(event) || api.portKeydown(event, key),
        pointerdown: (event, { api, el, key }) =>
          api.pressPort(event, key, defined(el)),
      },
    }),
    wire: slot<WallProps>({
      props: { value: "string", from: "string", to: "string" },
      selects: selects<MapEditorState, unknown, WallProps>({
        ...readsNothing,
        map: whole,
        positions: whole,
        moving: whole,
      }),
      attrs: (state, { props }) =>
        lineAttrs(portPoint(state, props.from), portPoint(state, props.to)),
      live: live<MapEditorState, unknown, WallProps>((state, { props }) =>
        lineAttrs(portPoint(state, props.from), portPoint(state, props.to)),
      ),
    }),
    connecting: slot({
      attrs: (state) => connectingAttrs(state),
      live: live<MapEditorState, unknown, {}>((state) =>
        connectingAttrs(state),
      ),
    }),
    caption: slot<CaptionProps>({
      props: { value: "string", corners: "list", holes: "value" },
      selects: selects<MapEditorState, unknown, CaptionProps>({
        ...readsNothing,
        map: {
          values: () => none,
          moved: (before: GameMap, after: GameMap) =>
            before.things !== after.things,
        },
        positions: ({ props }) => sectorCorners(props),
        moving: {
          values: ({ props }) => sectorCorners(props),
          moved: movedDraft,
        },
        viewport: whole,
      }),
      attrs: (state, { props }) => {
        const at = captionPoint(state, props);
        return {
          "data-small": at.isSmall ? "" : undefined,
          "data-covered": at.isCovered ? "" : undefined,
          style: css({
            position: "absolute",
            left: `${at.x}px`,
            top: `${at.y}px`,
          }),
        };
      },
      live: live<MapEditorState, unknown, CaptionProps>((state, { props }) => {
        const at = captionPoint(state, props);
        return {
          "data-small": at.isSmall ? "" : undefined,
          "data-covered": at.isCovered ? "" : undefined,
          style: `left:${at.x}px;top:${at.y}px`,
        };
      }),
    }),
    marker: slot<{ value: string; x: number; y: number }>({
      props: { value: "string", x: "number", y: "number" },
      attrs: (_state, { props }) => ({
        style: css({
          position: "absolute",
          left: `${props.x}px`,
          top: `${props.y}px`,
        }),
      }),
    }),
    camera: slot({
      attrs: (state) => ({
        type: "button",
        "data-map-key": "camera",
        "data-on-thing": getIsCameraOnThing(state) ? "" : undefined,
        style: cameraStyle(state),
      }),
      live: live<MapEditorState, unknown, {}>((state) => ({
        "data-on-thing": getIsCameraOnThing(state) ? "" : undefined,
        style: cameraStyle(state),
      })),
      on: {
        keydown: (event, { api }) => api.cameraKeydown(event),
        pointerdown: (event, { api, el }) =>
          api.pressCamera(event, defined(el)),
      },
    }),
    cameraTurn: slot({
      attrs: (state) => ({
        "data-map-key": "camera",
        style: cameraStyle(state),
      }),
      live: live<MapEditorState, unknown, {}>((state) => ({
        style: cameraStyle(state),
      })),
      on: {
        pointerdown: (event, { api, el }) =>
          api.pressCamera(event, defined(el), true),
      },
    }),
    findCamera: slot({
      attrs: () => ({ type: "button", "data-map-control": "" }),
      press: ({ api }) => api.findCamera(),
    }),
    lookHere: slot({
      attrs: (state) => ({
        type: "button",
        "data-map-control": "",
        "aria-disabled": lookTarget(state) ? undefined : "true",
      }),
      press: ({ api }) => api.lookHere(),
    }),
    fit: slot({
      attrs: () => ({ type: "button", "data-map-control": "" }),
      press: ({ api }) => api.fitMap(true),
    }),
  }),
  agent: {
    actions: agentActionNames,
    items: (api) => api.rooms(),
  },
});

// The keys a mode works on, within a box or, without one, on the whole map.
function boxedKeys(
  map: GameMap,
  positions: Record<string, Point>,
  editMode: EditMode,
  box: Box | null,
) {
  const holds = (point: Point | undefined) =>
    point !== undefined &&
    (!box ||
      (point.x >= box.left &&
        point.x <= box.right &&
        point.y >= box.top &&
        point.y <= box.bottom));
  const things = Object.keys(positions).filter(
    (key) => key.startsWith(thingKeyPrefix) && holds(positions[key]),
  );
  if (editMode === "things") return things;
  if (editMode === "lines") {
    return [...wallOwners(map).keys()]
      .filter((wall) =>
        wall.split("|").every((corner) => holds(map.vertices[corner])),
      )
      .map((wall) => `${wallKeyPrefix}${wall}`);
  }
  if (editMode === "sectors") {
    return [
      ...map.sectors
        .filter((sector) =>
          sector.vertices.every((corner) => holds(map.vertices[corner])),
        )
        .map((sector) => `${roomKeyPrefix}${sector.id}`),
      ...things,
    ];
  }
  return [
    ...Object.keys(map.vertices).filter((key) => holds(map.vertices[key])),
    ...things,
  ];
}

// The selection's keys that move, with a selected wall moving by its corners.
function movableKeys(selection: string[], positions: Record<string, Point>) {
  return [
    ...new Set(
      selection.flatMap((key) =>
        key.startsWith(wallKeyPrefix)
          ? key.slice(wallKeyPrefix.length).split("|")
          : key in positions && !key.startsWith(switchKeyPrefix)
            ? [key]
            : [],
      ),
    ),
  ];
}

function roomCornerKeys(map: GameMap, key: string) {
  const id = key.slice(roomKeyPrefix.length);
  const room = map.sectors.find((sector) => sector.id === id);
  return room ? sectorVertices(room) : [];
}

function taggedBy(map: GameMap, wall: string) {
  const line = map.lines?.[wall];
  if (line?.action) return line.action.tag;
  return line?.raw?.special ? line.raw.tag : 0;
}

function getHasName(value: unknown, index: number) {
  return (
    (index === 0 && typeof value === "string") ||
    (typeof value === "object" && value !== null && "name" in value)
  );
}

function lookTarget(state: MapEditorState): Point | null {
  const { map, activeSector, selection } = state;
  if (selection.length > 0) {
    const thing = map.things.find(
      (item) => `${thingKeyPrefix}${item.id}` === selection[0],
    );
    const sector = thing ? sectorAt(map, thing) : null;
    return thing && sector && !sector.door ? { x: thing.x, y: thing.y } : null;
  }
  const sector = map.sectors.find((item) => item.id === activeSector);
  return sector && !sector.door ? roomCenter(map, sector) : null;
}

function sectorCorners({
  corners,
  holes = [],
}: Pick<SectorProps, "corners" | "holes">) {
  return [...corners, ...holes.flat()];
}

function sectorPath(
  state: MapEditorState,
  corners: readonly string[],
  holes: readonly string[][] = [],
) {
  return loopsPath(
    [corners, ...holes].map((loop) =>
      loop.map((vertex) => pointOf(state, vertex)),
    ),
  );
}

function movedDraft(
  before: MoveDraft | null,
  after: MoveDraft | null,
  notify: (key: string) => void,
) {
  for (const key of before?.keys ?? []) notify(key);
  if (after && after.keys !== before?.keys) {
    for (const key of after.keys) notify(key);
  }
}

function wallAttrs(state: MapEditorState, from: string, to: string) {
  return {
    ...lineAttrs(pointOf(state, from), pointOf(state, to)),
    "data-moving": getIsMoving(state, [from, to]) ? "" : undefined,
  };
}

function ghostPath(state: MapEditorState) {
  const { moving, copying, map, positions } = state;
  if (!moving || !copying) return "";
  const keys = movedKeys(moving);
  return loopsPath(
    map.sectors
      .filter((sector) => sector.vertices.every((id) => keys.has(id)))
      .flatMap(sectorLoops)
      .map((loop) => loop.map((id) => positions[id] ?? map.vertices[id])),
  );
}

function dropAttrs({ dropBlocked, snapWalls, copying }: MapEditorState) {
  return {
    "data-drop": dropBlocked
      ? "blocked"
      : snapWalls.length > 0
        ? "join"
        : undefined,
    "data-copy": copying ? "" : undefined,
  };
}

function getIsMoving(state: MapEditorState, corners: readonly string[]) {
  const { moving } = state;
  if (!moving || corners.length === 0) return false;
  const keys = movedKeys(moving);
  return corners.every((corner) => keys.has(corner));
}

function marqueeStyle({ marquee }: MapEditorState) {
  return css({
    position: "absolute",
    left: `${marquee?.left ?? 0}px`,
    top: `${marquee?.top ?? 0}px`,
    width: `${marquee ? marquee.right - marquee.left : 0}px`,
    height: `${marquee ? marquee.bottom - marquee.top : 0}px`,
    visibility: marquee ? undefined : "hidden",
    "pointer-events": "none",
  });
}

const strokeDone: Record<StrokeEffect, string> = {
  cut: "Split the room.",
  room: "Closed a room.",
  join: "Joined the walls.",
  line: "Drew a trigger line.",
  none: "Drew nothing.",
  blocked: "Drew nothing.",
};

const strokeTexts: Record<StrokeEffect, string> = {
  cut: "Splits the room",
  room: "Closes a room",
  join: "Joins the walls",
  line: "Trigger line",
  none: "Closes nothing yet",
  blocked: "Doesn't fit here",
};

function strokeText(state: MapEditorState) {
  const effect = strokeOf(state);
  return effect && strokeTexts[effect];
}

function draftAttrs(state: MapEditorState) {
  return {
    points: draftPoints(state),
    "data-effect": strokeOf(state) ?? undefined,
  };
}

// What the line being drawn would do to a map that keeps its linedefs and
// sectors. Several parts ask while the pointer stays on one spot.
let lastStroke: { map: GameMap; at: string; effect: StrokeEffect } | null =
  null;

function strokeOf({ map, tool, drawing, cursor }: MapEditorState) {
  if (tool !== "line" || !map.graph || !cursor || drawing.length === 0) {
    return null;
  }
  const points = [...drawing, cursor];
  const at = points.map(({ x, y }) => `${x},${y}`).join(" ");
  if (lastStroke?.map !== map || lastStroke.at !== at) {
    lastStroke = { map, at, effect: strokeOnMap(map, points) ?? "none" };
  }
  return lastStroke.effect;
}

function draftPoints(state: MapEditorState) {
  const shape = shapeDraft(state);
  const outline =
    state.tool === "draw" && state.drawShape !== "outline"
      ? shape
        ? [...shape, shape[0]]
        : []
      : state.cursor
        ? [...state.drawing, state.cursor]
        : state.drawing;
  return outline.map((point) => `${point.x},${point.y}`).join(" ");
}

// The corners a rectangle or a polygon would have with the pointer where it
// is, once its first point is down.
function shapeDraft(state: MapEditorState) {
  const { drawShape, drawSides, drawing, cursor, grid, tool } = state;
  if (tool !== "draw" || drawShape === "outline" || !drawing[0] || !cursor) {
    return null;
  }
  return shapeCorners(drawShape, drawSides, drawing[0], cursor, grid);
}

function cursorAttrs(state: MapEditorState) {
  const shown =
    (state.tool === "draw" || state.tool === "line") && state.cursor !== null;
  return {
    "aria-hidden": "true",
    style: css({
      position: "absolute",
      left: `${state.cursor?.x ?? 0}px`,
      top: `${state.cursor?.y ?? 0}px`,
      visibility: shown ? undefined : "hidden",
      "pointer-events": "none",
    }),
  };
}

function measureAttrs(state: MapEditorState) {
  const measure = measureOf(state);
  const { x, zoom } = state.viewport;
  return {
    "data-measure": measure?.text ?? "",
    style: css({
      position: "absolute",
      left: `${measure?.at.x ?? 0}px`,
      top: `${measure?.at.y ?? 0}px`,
      "--screen-x": `${(measure?.at.x ?? 0) * zoom + x}px`,
      visibility: measure ? undefined : "hidden",
      "pointer-events": "none",
    }),
  };
}

// What the measure shows: the stretch being drawn, a shape's size, or the
// selected wall, which it follows through a drag.
function measureOf(state: MapEditorState) {
  const { tool, drawing, cursor, drawShape, highlightedWall } = state;
  const last = drawing.at(-1);
  if ((tool === "draw" || tool === "line") && last && cursor) {
    if (tool === "line" || drawShape === "outline") {
      const doing = strokeText(state);
      const text = measureText(last, cursor);
      return { at: cursor, text: doing ? `${text} · ${doing}` : text };
    }
    const wide = Math.abs(cursor.x - last.x);
    const tall = Math.abs(cursor.y - last.y);
    return {
      at: cursor,
      text:
        drawShape === "rectangle" ||
        drawShape === "ellipse" ||
        drawShape === "grid"
          ? `${wide} × ${tall}`
          : `${Math.round(Math.hypot(wide, tall) * 2)} across`,
    };
  }
  if (tool !== "select" || !highlightedWall) return null;
  const [from, to] = highlightedWall.split("|");
  if (!state.positions[from] || !state.positions[to]) return null;
  const a = pointOf(state, from);
  const b = pointOf(state, to);
  return {
    at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    text: measureText(a, b),
  };
}

// A wall's length and the way it runs, counted like a thing's facing: from
// east, turning left.
function measureText(from: Point, to: Point) {
  const length = Math.round(Math.hypot(to.x - from.x, to.y - from.y));
  const turn = (Math.atan2(from.y - to.y, to.x - from.x) * 180) / Math.PI;
  return `${length} · ${Math.round((turn + 360) % 360)}°`;
}

const hiddenLine = { x1: "0", y1: "0", x2: "0", y2: "0" };

function connectingAttrs(state: MapEditorState) {
  const { connecting } = state;
  if (!connecting) return { "data-active": undefined, ...hiddenLine };
  const end = connecting.to
    ? portPoint(state, connecting.to)
    : { x: connecting.x, y: connecting.y };
  return {
    "data-active": "",
    ...lineAttrs(portPoint(state, connecting.from), end),
  };
}

interface PickTarget {
  key: string;
  at: Point;
  label: string;
  room?: string;
  wall?: { wall: string; sector: string };
}

function pickTargets(state: MapEditorState): PickTarget[] {
  const { map, positions, editMode } = state;
  if (editMode === "vertices") {
    return Object.keys(map.vertices).map((id) => ({
      key: id,
      at: positions[id] ?? map.vertices[id],
      label: `Corner ${id}`,
    }));
  }
  if (editMode === "things") {
    return [
      ...map.things.map((thing) => ({
        key: `${thingKeyPrefix}${thing.id}`,
        at: positions[`${thingKeyPrefix}${thing.id}`] ?? thing,
        label: thing.kind.replaceAll("-", " "),
      })),
      ...map.switches.map((item) => ({
        key: `${switchKeyPrefix}${item.id}`,
        at: portPoint(state, `${switchKeyPrefix}${item.id}`),
        label: `Switch ${item.id}`,
      })),
    ];
  }
  if (editMode === "sectors") {
    return map.sectors.map((sector) =>
      sector.door ||
      (sector.lift &&
        (sector.lift.trigger === "switch" || map.switches.length > 0))
        ? {
            key: `${doorKeyPrefix}${sector.id}`,
            at: portPoint(state, `${doorKeyPrefix}${sector.id}`),
            label: `${sector.lift ? "Lift" : "Door"}: ${sector.name}`,
            room: sector.id,
          }
        : {
            key: `${roomKeyPrefix}${sector.id}`,
            at: roomPoint(map, sector),
            label: `${sector.lift ? "Lift" : "Room"}: ${sector.name}`,
            room: sector.id,
          },
    );
  }
  return [...wallOwners(map)].flatMap(([wall, owners]) => {
    const [from, to] = wall.split("|");
    const owner = owners[0];
    if (!owner || !positions[from] || !positions[to]) return [];
    return [
      {
        key: `${wallKeyPrefix}${wall}`,
        at: {
          x: (positions[from].x + positions[to].x) / 2,
          y: (positions[from].y + positions[to].y) / 2,
        },
        label: `Wall of ${owner.name}`,
        wall: { wall, sector: owner.id },
      },
    ];
  });
}

function currentTarget(state: MapEditorState, targets: PickTarget[]) {
  const { selection, activeSector, highlightedWall } = state;
  const key =
    selection.length === 1
      ? selection[0]
      : highlightedWall
        ? `${wallKeyPrefix}${highlightedWall}`
        : null;
  return (
    targets.find((target) => target.key === key) ??
    (activeSector
      ? targets.find((target) => target.room === activeSector)
      : undefined)
  );
}

function portPoint(state: MapEditorState, key: string): Point {
  if (key.startsWith(switchKeyPrefix)) {
    const id = key.slice(switchKeyPrefix.length);
    const item = state.map.switches.find((entry) => entry.id === id);
    if (!item) return { x: 0, y: 0 };
    const a = pointOf(state, item.from);
    const b = pointOf(state, item.to);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  const id = key.slice(doorKeyPrefix.length);
  return centroid(state, sectorById(state.map, id)?.vertices ?? []);
}

function centroid(state: MapEditorState, corners: readonly string[]): Point {
  const points = corners.map((corner) => pointOf(state, corner));
  const count = points.length || 1;
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / count,
    y: points.reduce((sum, point) => sum + point.y, 0) / count,
  };
}

function pointOf(state: MapEditorState, key: string): Point {
  const base = state.positions[key] ?? { x: 0, y: 0 };
  const { moving } = state;
  return moving && movedKeys(moving).has(key)
    ? { x: base.x + moving.dx, y: base.y + moving.dy }
    : base;
}

const sectorIndexes = new WeakMap<GameMap, Map<string, Sector>>();

// Maps are replaced on every edit, never changed in place, so an index built
// for one stays right for as long as it's in use.
function sectorById(map: GameMap, id: string) {
  let index = sectorIndexes.get(map);
  if (!index) {
    index = new Map(map.sectors.map((sector) => [sector.id, sector]));
    sectorIndexes.set(map, index);
  }
  return index.get(id);
}

function lineAttrs(a: Point, b: Point) {
  return {
    x1: String(a.x),
    y1: String(a.y),
    x2: String(b.x),
    y2: String(b.y),
  };
}

// Every map edit brings new positions, so a name's spot is kept per positions
// and zoom step, and the frames of a zoom within one step reuse it. A drag
// moves corners without new positions, so it places names afresh.
const placedNames = new WeakMap<
  Record<string, Point>,
  Map<string, LabelSpot | null>
>();

// Placed at the zoom step the canvas hides overlapping names with, so both
// agree on where a name is.
function captionPoint(
  state: MapEditorState,
  props: CaptionProps,
): Point & Partial<LabelSpot> {
  const sector = sectorById(state.map, props.value);
  if (!sector) return centroid(state, props.corners);
  const step = zoomStep(state.viewport.zoom);
  let placed = state.moving ? undefined : placedNames.get(state.positions);
  if (!placed && !state.moving) {
    placed = new Map();
    placedNames.set(state.positions, placed);
  }
  const key = `${props.value} ${step}`;
  let at = placed?.get(key);
  if (at === undefined) {
    const loops = [props.corners, ...(props.holes ?? [])].map((loop) =>
      loop.map((corner) => pointOf(state, corner)),
    );
    at = labelPoint(
      loops,
      step,
      estimateLabelWidth(sector.name),
      state.map.things,
    );
    placed?.set(key, at);
  }
  if (at) return at;
  const spot = roomPoint(state.map, sector);
  const { moving } = state;
  if (!moving) return spot;
  const keys = movedKeys(moving);
  const corners = sectorCorners(props);
  const count = corners.filter((key) => keys.has(key)).length;
  if (count === 0) return spot;
  if (count === corners.length) {
    return { x: spot.x + moving.dx, y: spot.y + moving.dy };
  }
  return roomPoint(draftMap(state, moving), sector);
}

function lostRooms(map: GameMap, rooms: string[]) {
  const kept = new Set(map.sectors.map((sector) => sector.id));
  const lost = rooms.filter((id) => !kept.has(id));
  if (lost.length === 0) return null;
  return lost.length > 1 ? "rooms" : "room";
}

function lostThings(keys: string[], positions: Record<string, Point>) {
  const lost = keys.filter(
    (key) => key.startsWith(thingKeyPrefix) && !(key in positions),
  );
  if (lost.length === 0) return null;
  return lost.length > 1 ? "things" : "thing";
}

// A drag keeps one key list, and each frame is a new draft, so the names
// moved in a frame share one map, and with it the caches keyed by that map. A
// remote edit can replace the map partway through a drag.
const draftKeys = new WeakMap<MoveDraft["keys"], Set<string>>();

function movedKeys(moving: MoveDraft) {
  const cached = draftKeys.get(moving.keys);
  if (cached) return cached;
  const keys = new Set(moving.keys);
  draftKeys.set(moving.keys, keys);
  return keys;
}

const draftMaps = new WeakMap<GameMap, WeakMap<MoveDraft, GameMap>>();

function draftMap(state: MapEditorState, moving: MoveDraft) {
  const drafts = draftMaps.get(state.map) ?? new WeakMap<MoveDraft, GameMap>();
  draftMaps.set(state.map, drafts);
  const cached = drafts.get(moving);
  if (cached) return cached;
  const map = applyPositions(
    state.map,
    Object.fromEntries(
      moving.keys.map((key) => {
        const base = state.positions[key] ?? { x: 0, y: 0 };
        return [key, { x: base.x + moving.dx, y: base.y + moving.dy }];
      }),
    ),
  );
  drafts.set(moving, map);
  return map;
}

const cameraOverlap = 28;

function getIsCameraOnThing(state: MapEditorState) {
  const camera = state.cameraPosition;
  if (!camera || state.editMode === "lines" || state.editMode === "sectors") {
    return false;
  }
  const reach = cameraOverlap / state.viewport.zoom;
  return state.map.things.some((thing) => {
    const at = state.positions[`${thingKeyPrefix}${thing.id}`] ?? thing;
    return Math.hypot(at.x - camera.x, at.y - camera.y) < reach;
  });
}

function cameraStyle(state: MapEditorState) {
  const camera = state.cameraPosition;
  return css({
    position: "absolute",
    left: `${camera?.x ?? 0}px`,
    top: `${camera?.y ?? 0}px`,
    "--camera-angle": `${-(camera?.angle ?? 0)}deg`,
    visibility: camera ? undefined : "hidden",
    "touch-action": "none",
  });
}

const parts = createParts(mapEditor, {
  root: "div",
  world: "div",
  shapes: "svg",
  sector: "path",
  wall: "line",
  ghost: "path",
  draft: "polyline",
  marquee: "div",
  measure: "div",
  cursor: "div",
  handle: "button",
  port: "button",
  wire: "line",
  connecting: "line",
  caption: "div",
  marker: "div",
  camera: "button",
  cameraTurn: "div",
  findCamera: "button",
  lookHere: "button",
  fit: "button",
});

export const MapEditor = parts.Root;
export const MapWorld = parts.World;
export const MapShapes = parts.Shapes;
// Thousands of these render on a big map and an edit changes a few, so each
// renders again only when its own props change.
export const MapSector = React.memo(parts.Sector);
export const MapWall = React.memo(parts.Wall);
export const MapGhost = parts.Ghost;
export const MapDraft = parts.Draft;
export const MapMarquee = parts.Marquee;
export const MapMeasure = parts.Measure;
export const MapCursor = parts.Cursor;
export const MapHandle = React.memo(parts.Handle);
export const MapPort = React.memo(parts.Port);
export const MapWire = React.memo(parts.Wire);
export const MapConnecting = parts.Connecting;
export const MapFit = parts.Fit;
export const MapCaption = parts.Caption;
export const MapMarker = parts.Marker;
export const MapCamera = parts.Camera;
export const MapCameraTurn = parts.CameraTurn;
export const MapFindCamera = parts.FindCamera;
export const MapLookHere = parts.LookHere;

function getIsStill() {
  return (
    typeof requestAnimationFrame !== "function" ||
    typeof matchMedia !== "function" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function getHasSize(element: HTMLElement) {
  return element.clientWidth > 0 && element.clientHeight > 0;
}
