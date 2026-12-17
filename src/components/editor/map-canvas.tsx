import {
  Bot,
  Focus,
  LocateFixed,
  Maximize,
  MousePointer2,
  StickyNote,
} from "lucide-react";
import * as React from "react";

import type { LivePeer } from "@/lib/episodes/live";
import type { MapLink } from "@/lib/map/links";
import type { PlaytestRun, RunMark } from "@/lib/map/playtest";
import type { SoundReach } from "@/lib/map/sound";
import type { GameMap, LineSettings, Point, ThingKind } from "@/lib/map/types";

import { KbdText } from "@/components/ui/kbd";
import { toggleVariants } from "@/components/ui/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  clearLabels,
  estimateLabelWidth,
  labelPoint,
} from "@/lib/editor/map-labels";
import { thingIcons } from "@/lib/editor/thing-icons";
import { zoomStep } from "@/lib/editor/zoom";
import { playerColor } from "@/lib/engine/player-colors";
import { generalizedTrigger, getIsGeneralized } from "@/lib/map/boom";
import { doorKeyPrefix, switchKeyPrefix, thingKeyPrefix } from "@/lib/map/edit";
import {
  loopPolygon,
  paintOrder,
  roomPoint,
  wallOwners,
} from "@/lib/map/geometry";
import { actionForSpecial } from "@/lib/map/lines";
import { type CustomThings, thingLabel } from "@/lib/wad/custom-things";

import {
  type EditMode,
  MapCamera,
  MapCameraTurn,
  MapCaption,
  MapConnecting,
  MapCursor,
  MapDraft,
  MapEditor,
  MapFindCamera,
  MapFit,
  MapGhost,
  MapHandle,
  MapLookHere,
  MapMarker,
  MapMarquee,
  MapMeasure,
  MapPort,
  MapSector,
  MapWall,
  MapWire,
  MapWorld,
} from "./map-editor";
import { MapShapeLayer } from "./map-shapes";

const worldSize = 65536;
const gridGap = 6;
const crowdedRooms = 60;
const farZoom = 0.5;
const zoomSettleMs = 150;
const labelWidth = 80;
const noSelection: string[] = [];
const noPeers: LivePeer[] = [];
const nowhere = { left: 0, top: 0, right: -1, bottom: -1 };

interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const pickedInMode: Record<EditMode, string> = {
  vertices: "corner",
  sectors: "room or door",
  lines: "wall",
  things: "thing or switch",
};

const linkEnd = 4;
const markSize = 4;

interface MapCanvasProps extends React.ComponentProps<typeof MapEditor> {
  map: GameMap;
  callouts: { id: string; x: number; y: number; text: string }[];
  // From the selected line to what it acts on, or to the selected room from
  // the lines that act on it.
  links: MapLink[];
  // The last playtest's paths and marks, or null to leave them off the map.
  trail: PlaytestRun | null;
  // Other people editing the map, at their pointers.
  peers?: LivePeer[];
  // Where a browser's agent is working, while it works.
  agentAt?: Point | null;
  // The grid's spacing, drawn whether or not snapping is on.
  gridSize?: number;
  // Where a shot is heard, or null to leave the rooms as they are.
  sound?: SoundReach | null;
  // The things the added DEHACKED patches number, to name custom things by.
  customThings?: CustomThings;
  cameraLook?: "shown" | "faint" | "hidden";
  findCameraKeys?: string;
  fitMapKeys?: string;
  onFindCamera?: () => void;
}

export const MapCanvas = React.memo(function MapCanvas({
  map,
  sound = null,
  customThings = noCustomThings,
  callouts,
  links,
  trail,
  peers = noPeers,
  agentAt = null,
  gridSize = 64,
  cameraLook = "shown",
  findCameraKeys,
  fitMapKeys,
  onFindCamera,
  onViewChange,
  ...props
}: MapCanvasProps) {
  const [step, setStep] = React.useState(1);
  // The grid and the marks drawn at a fixed screen size follow every zoom
  // step at once, since redrawing them is cheap.
  const [drawStep, setDrawStep] = React.useState(1);
  const [zoomedOut, setZoomedOut] = React.useState(false);
  const [seen, setSeen] = React.useState<Area | null>(null);
  const zooming = React.useRef<{
    zoom: number;
    at: number;
    hasShown: boolean;
    timer?: ReturnType<typeof setTimeout>;
  }>({ zoom: 1, at: Number.NEGATIVE_INFINITY, hasShown: false });
  const viewChangeRef = React.useRef(onViewChange);
  React.useLayoutEffect(() => {
    viewChangeRef.current = onViewChange;
  });
  const handleViewChange = React.useCallback(
    (status: Parameters<NonNullable<MapCanvasProps["onViewChange"]>>[0]) => {
      // Placing a big map's names, icons and corners again can take longer
      // than a frame, so it waits behind the view the viewport is drawing,
      // and until a zoom has settled.
      const zoom = zooming.current;
      const hasSize = status.view.right > status.view.left;
      const showView = () =>
        React.startTransition(() => {
          setStep(zoomStep(status.zoom));
          setZoomedOut(status.zoom < farZoom);
          // A hidden pane reports no size, which says nothing about its view.
          if (hasSize) {
            const next = areaAround(status.view);
            setSeen((current) => (keepsArea(current, next) ? current : next));
          }
        });
      setDrawStep(zoomStep(status.zoom));
      clearTimeout(zoom.timer);
      const now = performance.now();
      if (status.zoom !== zoom.zoom) {
        zoom.zoom = status.zoom;
        zoom.at = now;
      }
      // A pane's first view and the fit that follows it in the same task
      // show at once. After that, every zoom waits until it has been still
      // for a moment.
      if (zoom.hasShown && now - zoom.at < zoomSettleMs) {
        zoom.timer = setTimeout(showView, zoom.at + zoomSettleMs - now);
      } else {
        if (hasSize) queueMicrotask(() => (zoom.hasShown = true));
        showView();
      }
      viewChangeRef.current?.(status);
    },
    [],
  );
  React.useEffect(() => {
    const zoom = zooming.current;
    return () => clearTimeout(zoom.timer);
  }, []);
  const crowded = map.sectors.length > crowdedRooms;
  // Zoomed out, a big map's corners and icons would bury its rooms, and every
  // mounted part updates on every pan and zoom.
  const far = crowded && zoomedOut;
  const corners =
    (props.editMode ?? "vertices") === "vertices" &&
    (!far || (props.tool ?? "select") !== "select");
  const labelStep = crowded ? step : Infinity;
  const area = crowded ? (seen ?? nowhere) : null;
  const selection = props.selection ?? noSelection;
  // Lines closer than a few pixels would turn the grid into a wash, so a fine
  // grid draws every second, fourth or further line when zoomed out.
  let fine = gridSize;
  while (fine * drawStep < gridGap) fine *= 2;
  const major = Math.max(64, fine * 8);

  const shapes = (
    <MapShapeLayer>
      {paintOrder(map).map((sector) => (
        <MapSector
          key={sector.id}
          value={sector.id}
          corners={sector.vertices}
          holes={sector.holes}
          door={!!sector.door}
          className="map-sector"
          data-sound={
            sound ? (sound.rooms.get(sector.id) ?? "silent") : undefined
          }
        />
      ))}
      {wallsOf(map).map((wall) => (
        <MapWall
          key={wall.key}
          value={wall.key}
          from={wall.from}
          to={wall.to}
          className="map-wall"
          data-portal={wall.shared ? "" : undefined}
          data-detail={wall.detail ? "" : undefined}
          data-trigger={wall.trigger}
        />
      ))}
    </MapShapeLayer>
  );

  const wires = map.switches.flatMap((item) =>
    item.door
      ? [
          <MapWire
            key={item.id}
            value={item.id}
            from={`${switchKeyPrefix}${item.id}`}
            to={`${doorKeyPrefix}${item.door}`}
            className="map-wire"
          />,
        ]
      : [],
  );

  const walked = trail?.paths.map((path, index) => (
    <polyline
      // oxlint-disable-next-line react/no-array-index-key -- A run's paths never change order.
      key={index}
      className="map-trail-path"
      style={{ stroke: playerColor(path.player).fill }}
      points={path.points.join(" ")}
    />
  ));

  const detailed = props.editMode === "sectors";
  const fadesThings = detailed || props.editMode === "lines";
  const rooms = map.sectors
    .filter((sector) => !sector.door)
    .map((sector, index) => ({ sector, index, box: boxOf(map, sector) }))
    .filter(
      ({ box }) =>
        (box.right - box.left) * labelStep >= labelWidth &&
        (!area ||
          (box.right >= area.left &&
            box.left <= area.right &&
            box.bottom >= area.top &&
            box.top <= area.bottom)),
    )
    .map(({ sector, index, box }) => {
      const spot = labelPoint(
        [sector.vertices, ...(sector.holes ?? [])].map((loop) =>
          loopPolygon(map, loop),
        ),
        step,
        estimateLabelWidth(sector.name),
        map.things,
      );
      return {
        sector,
        name: sector.name,
        detail: detailed
          ? `S${String(index + 1).padStart(2, "0")} ${sector.floor}/${sector.ceiling}`
          : undefined,
        box,
        at: spot ?? roomPoint(map, sector),
        isCovered: spot?.isCovered ?? false,
      };
    })
    .filter((room) => fadesThings || !room.isCovered);

  const labels = clearLabels(rooms, step).map(({ sector, detail, box }) => (
    <MapCaption
      key={sector.id}
      value={sector.id}
      corners={sector.vertices}
      holes={sector.holes}
      className="map-label"
      style={{ "--room-width": box.right - box.left } as React.CSSProperties}
    >
      <strong>{sector.name}</strong>
      {detail ? <span>{detail}</span> : null}
    </MapCaption>
  ));

  const handles = Object.entries(map.vertices)
    .filter(
      ([id, point]) =>
        (corners && inArea(area, point)) || selection.includes(id),
    )
    .map(([id]) => id)
    .map((id) => (
      <MapHandle
        key={id}
        value={id}
        className="map-vertex"
        aria-label={`Corner ${id}`}
      />
    ));

  const isBatched = map.things.length >= 1000 && props.editMode !== "things";
  const marks = isBatched
    ? map.things.filter(
        (thing) =>
          !thing.kind.startsWith("player") &&
          !selection.includes(`${thingKeyPrefix}${thing.id}`),
      )
    : [];
  const things = map.things
    .filter(
      (thing) =>
        !isBatched ||
        thing.kind.startsWith("player") ||
        selection.includes(`${thingKeyPrefix}${thing.id}`),
    )
    .filter(
      (thing) =>
        inArea(area, thing) ||
        selection.includes(`${thingKeyPrefix}${thing.id}`),
    )
    .map((thing) => {
      const label = thingLabel(thing, customThings);
      const { style, icon } = thingLook(thing.kind);
      const startNumber = /^player-(\d)$/.exec(thing.kind)?.[1];
      return (
        <MapHandle
          key={thing.id}
          value={`${thingKeyPrefix}${thing.id}`}
          className="map-thing"
          data-sound={
            sound?.woken.includes(thing.id)
              ? "woken"
              : sound?.deaf.includes(thing.id)
                ? "deaf"
                : undefined
          }
          aria-label={label}
          title={label}
          style={style}
        >
          {far ? null : (startNumber ?? icon)}
        </MapHandle>
      );
    });

  const ports = (
    <>
      {map.sectors
        .filter(
          (sector) =>
            sector.door ||
            (sector.lift &&
              (sector.lift.trigger === "switch" || map.switches.length > 0)),
        )
        .map((sector) => (
          <MapPort
            key={sector.id}
            value={`${doorKeyPrefix}${sector.id}`}
            className="map-port map-door"
            aria-label={`${sector.lift ? "Lift" : "Door"}: ${sector.name}`}
            title={sector.name}
          />
        ))}
      {map.switches.map((item) => (
        <MapPort
          key={item.id}
          value={`${switchKeyPrefix}${item.id}`}
          className="map-port map-switch"
          aria-label={`Switch ${item.id}. Drag to a door, or press C.`}
          title="Drag to a door"
        />
      ))}
    </>
  );

  return (
    <MapEditor
      aria-label="Map"
      aria-description={
        props.tool === "draw"
          ? "Arrow keys move the drawing cursor by the grid step. Enter or Space drops a corner, and Enter on the first corner closes the room. Backspace removes a corner, and Escape stops drawing."
          : props.tool === "line"
            ? "Arrow keys move the drawing cursor by the grid step. Enter or Space places a point, and Enter on the last point finishes the line. Escape stops drawing."
            : `Alt and an arrow key pick the nearest ${pickedInMode[props.editMode ?? "vertices"]} that way.${props.editMode === "sectors" ? "" : " Rooms are picked in sector mode."}`
      }
      className="map"
      map={map}
      data-crowded={crowded ? "" : undefined}
      data-far={far ? "" : undefined}
      onViewChange={handleViewChange}
      {...props}
    >
      <MapWorld className="map-world">
        <svg className="map-svg" width="1" height="1" aria-hidden="true">
          <defs>
            <pattern
              id="map-grid"
              width={fine}
              height={fine}
              patternUnits="userSpaceOnUse"
            >
              <path d={`M${fine} 0H0V${fine}`} className="map-grid-line" />
            </pattern>
            <pattern
              id="map-grid-major"
              width={major}
              height={major}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={`M${major} 0H0V${major}`}
                className="map-grid-line map-grid-major"
              />
            </pattern>
          </defs>
          <rect
            x={-worldSize / 2}
            y={-worldSize / 2}
            width={worldSize}
            height={worldSize}
            fill="url(#map-grid)"
          />
          <rect
            x={-worldSize / 2}
            y={-worldSize / 2}
            width={worldSize}
            height={worldSize}
            fill="url(#map-grid-major)"
          />
        </svg>
        {shapes}
        <svg className="map-svg" width="1" height="1" aria-hidden="true">
          {wires}
          {links.map(({ from, to }) => (
            <g key={`${from.x},${from.y},${to.x},${to.y}`}>
              <line
                className="map-link"
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
              />
              <circle
                className="map-link-end"
                cx={to.x}
                cy={to.y}
                r={linkEnd / drawStep}
              />
            </g>
          ))}
          {walked}
          {trail?.marks.map((mark, index) => (
            <TrailMark
              // oxlint-disable-next-line react/no-array-index-key -- A run's marks never change order.
              key={index}
              mark={mark}
              size={markSize / drawStep}
            />
          ))}
          <MapConnecting className="map-wire map-connecting" />
          <MapGhost className="map-ghost" />
          <MapDraft className="map-draft" />
        </svg>
        {labels}
        {handles}
        {marks.length > 0 ? (
          <ThingLayer marks={marks} faded={fadesThings} />
        ) : null}
        {things}
        {ports}
        <MapMarquee className="map-marquee" />
        <MapCursor className="pointer-events-none size-3 origin-center [transform:translate(-50%,-50%)_scale(calc(1/var(--canvas-zoom,1)))] rounded-full border-2 border-primary bg-background/80 shadow-sm" />
        <MapMeasure className="pointer-events-none origin-top-left [transform:scale(calc(1/var(--canvas-zoom,1)))_translate(12px,12px)] rounded-[3px] border border-border bg-popover px-1.5 py-0.5 font-mono text-xs whitespace-nowrap text-foreground after:content-[attr(data-measure)]" />
        {map.notes?.map((note) => (
          <MapMarker
            key={note.id}
            value={note.id}
            x={note.x}
            y={note.y}
            title={note.text}
            className="pointer-events-none flex size-5 origin-center [transform:translate(-50%,-50%)_scale(calc(1/var(--canvas-zoom,1)))] items-center justify-center rounded-[3px] bg-map-note text-primary-foreground"
          >
            <StickyNote size={12} aria-hidden="true" />
          </MapMarker>
        ))}
        {peers.map(({ peer, name, at }) =>
          at ? (
            <MapMarker
              key={`peer-${peer}`}
              value={`peer-${peer}`}
              x={at.x}
              y={at.y}
              data-peer={(peer - 1) % peerColors}
              className="map-peer pointer-events-none origin-top-left [transform:scale(calc(1/var(--canvas-zoom,1)))]"
            >
              <MousePointer2 size={16} aria-hidden="true" />
              <span className="map-peer-name">
                <span>{name || `Editor ${peer}`}</span>
              </span>
            </MapMarker>
          ) : null,
        )}
        {agentAt ? (
          <MapMarker
            value="agent"
            x={agentAt.x}
            y={agentAt.y}
            className="map-peer map-agent pointer-events-none origin-top-left [transform:scale(calc(1/var(--canvas-zoom,1)))]"
          >
            <MousePointer2 size={16} aria-hidden="true" />
            <span className="map-peer-name">
              <span className="flex items-center gap-1">
                <Bot size={11} aria-hidden="true" />
                Agent
              </span>
            </span>
          </MapMarker>
        ) : null}
        {callouts.map((callout) => (
          <MapMarker
            key={callout.id}
            value={callout.id}
            x={callout.x}
            y={callout.y}
            className="pointer-events-none origin-bottom-left [transform:translateY(-100%)_scale(calc(1/var(--canvas-zoom,1)))] border border-destructive bg-destructive/15 px-2 py-1 font-mono text-xs whitespace-nowrap text-foreground"
          >
            {callout.text}
          </MapMarker>
        ))}
        <MapCamera
          className="map-camera"
          data-look={cameraLook}
          hidden={cameraLook === "hidden"}
          aria-label="3D camera. Drag to move, drag the tip handle or use Shift+arrows to turn."
          title="3D camera (drag to move, drag the tip handle to turn)"
        >
          <span className="map-camera-cone" aria-hidden="true" />
          <span className="map-camera-arrow" aria-hidden="true" />
        </MapCamera>
        <MapCameraTurn
          className="map-camera-turn-wrap"
          data-look={cameraLook}
          hidden={cameraLook === "hidden"}
        >
          <span
            className="map-camera-turn"
            data-camera-turn=""
            aria-hidden="true"
            title="Drag to turn the 3D camera"
          />
        </MapCameraTurn>
      </MapWorld>
      <div
        role="group"
        aria-label="Map view"
        className="map-actions"
        data-map-control
      >
        <MapAction label="Look here" render={<MapLookHere />}>
          <Focus size={16} aria-hidden="true" />
        </MapAction>
        <MapAction
          label="Find camera"
          keys={findCameraKeys}
          render={<MapFindCamera onClick={onFindCamera} />}
        >
          <LocateFixed size={16} aria-hidden="true" />
        </MapAction>
        <MapAction label="Fit map" keys={fitMapKeys} render={<MapFit />}>
          <Maximize size={16} aria-hidden="true" />
        </MapAction>
      </div>
    </MapEditor>
  );
});

interface MapActionProps {
  label: string;
  keys?: string;
  render: React.ReactElement;
  children: React.ReactNode;
}

function MapAction({ label, keys, render, children }: MapActionProps) {
  return (
    <Tooltip type="label" shortcut={keys || undefined}>
      <TooltipTrigger
        render={render}
        aria-label={label}
        className={toggleVariants({
          variant: "floating",
          size: "float-top",
          className: "px-0",
        })}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {label}
        {keys ? (
          <TooltipShortcut>
            <KbdText keys={keys} />
          </TooltipShortcut>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
}

function wallsOf(map: GameMap) {
  return [...wallOwners(map)].map(([key, owners]) => {
    const [from, to] = key.split("|");
    return {
      key,
      from,
      to,
      shared: owners.length > 1,
      detail: owners.length === 2 && owners[0] === owners[1],
      trigger: triggerOf(map.lines?.[key]),
    };
  });
}

function triggerOf(line: LineSettings | undefined) {
  const raw = line?.raw?.special;
  const trigger =
    line?.action?.trigger ??
    (raw === undefined
      ? undefined
      : (actionForSpecial(raw)?.trigger ??
        (getIsGeneralized(raw) ? generalizedTrigger(raw).trigger : undefined)));
  return trigger === "door" ? "switch" : trigger;
}

function boxOf(map: GameMap, sector: GameMap["sectors"][number]): Area {
  const points = sector.vertices.map((id) => map.vertices[id]);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

function inArea(area: Area | null, { x, y }: { x: number; y: number }) {
  return (
    !area ||
    (x >= area.left && x <= area.right && y >= area.top && y <= area.bottom)
  );
}

interface ThingLayerProps {
  marks: GameMap["things"];
  faded: boolean;
}

function ThingLayer({ marks, faded }: ThingLayerProps) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const radius = 20;
  const xs = marks.map((mark) => mark.x);
  const ys = marks.map((mark) => mark.y);
  const left = Math.min(...xs) - radius;
  const top = Math.min(...ys) - radius;
  const width = Math.max(...xs) - left + radius;
  const height = Math.max(...ys) - top + radius;
  const scale = Math.min(1, 2048 / Math.max(width, height));
  React.useLayoutEffect(() => {
    const node = canvas.current;
    const ctx = node?.getContext("2d");
    if (!node || !ctx) return;
    const colors = new Map<ThingKind, string>();
    const style = getComputedStyle(node);
    ctx.reset();
    ctx.scale(scale, scale);
    for (const { x, y, kind } of marks) {
      let color = colors.get(kind);
      if (!color) {
        color = style.getPropertyValue(thingIcons[kind].color.slice(4, -1));
        colors.set(kind, color);
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x - left, y - top, radius, 0, 2 * Math.PI);
      ctx.fill();
    }
  }, [marks, left, top, scale]);
  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      width={Math.ceil(width * scale)}
      height={Math.ceil(height * scale)}
      style={{
        position: "absolute",
        pointerEvents: "none",
        left,
        top,
        width,
        height,
        opacity: faded ? 0.45 : 1,
      }}
    />
  );
}

const thingLooks = new Map<
  ThingKind,
  { style: React.CSSProperties; icon: React.ReactElement }
>();

// A thing part renders again only when a prop changes, so a kind's style and
// icon are made once and shared.
function thingLook(kind: ThingKind) {
  let look = thingLooks.get(kind);
  if (!look) {
    const { icon: Icon, color } = thingIcons[kind];
    look = {
      style: { "--thing-color": color } as React.CSSProperties,
      icon: <Icon size={13} aria-hidden="true" />,
    };
    thingLooks.set(kind, look);
  }
  return look;
}

const peerColors = 4;

// A hit's mark grows with the damage, up to this many times its size.
const heavyHit = 40;
const hitGrowth = 2;

interface TrailMarkProps {
  mark: RunMark;
  size: number;
}

function TrailMark({ mark, size }: TrailMarkProps) {
  const { kind, x, y, value } = mark;
  if (kind === "death") {
    return (
      <path
        className="map-trail-death"
        d={`M${x - size} ${y - size}L${x + size} ${y + size}M${x + size} ${y - size}L${x - size} ${y + size}`}
      />
    );
  }
  const grown =
    kind === "damage"
      ? 1 + (Math.min(value, heavyHit) / heavyHit) * (hitGrowth - 1)
      : 1;
  return (
    <circle className={`map-trail-${kind}`} cx={x} cy={y} r={size * grown} />
  );
}

// The view grown by a cell of at least half its size on every side and
// snapped to those cells, so panning renders again only after crossing one.
function areaAround(view: Area): Area {
  const cell =
    2 **
    Math.ceil(
      Math.log2(
        Math.max(view.right - view.left, view.bottom - view.top, 2) / 2,
      ),
    );
  return {
    left: (Math.floor(view.left / cell) - 1) * cell,
    top: (Math.floor(view.top / cell) - 1) * cell,
    right: (Math.ceil(view.right / cell) + 1) * cell,
    bottom: (Math.ceil(view.bottom / cell) + 1) * cell,
  };
}

// An area that still holds the view and its margin stays while it's at most
// a few times wider than they need, so zooming in mounts and unmounts nothing
// until it has gone that far.
function keepsArea(current: Area | null, next: Area) {
  return (
    current !== null &&
    current.left <= next.left &&
    current.top <= next.top &&
    current.right >= next.right &&
    current.bottom >= next.bottom &&
    current.right - current.left <= (next.right - next.left) * 4
  );
}

const noCustomThings: CustomThings = new Map();
