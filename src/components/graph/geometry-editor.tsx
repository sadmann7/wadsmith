"use client";

import * as React from "react";

import type { MapGraph } from "@/lib/graph/types";
import type { Point } from "@/lib/map/types";

import { GameView } from "@/components/play/play-panel";
import { Button } from "@/components/ui/button";
import {
  drawStroke,
  joinSectors,
  lineNear,
  linesOfSector,
  mergeSectors,
  moveProblem,
  moveSector,
  moveVertices,
  updateLine,
  updateSector,
  vertexNear,
} from "@/lib/graph/commands";
import { compileGraph } from "@/lib/graph/compile";
import { graphFromRooms } from "@/lib/graph/convert";
import { demoRooms } from "@/lib/graph/demo";
import { type MapSource, readMapDocument } from "@/lib/graph/document";
import {
  commit,
  type History,
  redo,
  startHistory,
  undo,
} from "@/lib/graph/history";
import {
  allRegions,
  getIsInside,
  insidePoint,
  type Region,
  regionAt,
} from "@/lib/graph/regions";
import { serializeGraph } from "@/lib/graph/storage";

type Tool = "select" | "draw";

interface Selection {
  sectors: string[];
  line: string | null;
}

interface Drag {
  kind: "vertex" | "sector";
  id: string;
  start: Point;
  base: MapGraph;
  preview: MapGraph;
}

interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}

const grid = 8;
const hitPixels = 7;

const emptySelection: Selection = { sectors: [], line: null };

export function GeometryEditor() {
  const [history, setHistory] = React.useState<History<MapGraph>>(() =>
    startHistory(graphFromRooms(demoRooms)),
  );
  const [source, setSource] = React.useState<MapSource>("rooms");
  const [tool, setTool] = React.useState<Tool>("select");
  const [selection, setSelection] = React.useState(emptySelection);
  const [stroke, setStroke] = React.useState<Point[]>([]);
  const [hover, setHover] = React.useState<Point | null>(null);
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const [view, setView] = React.useState(() => fitView(history.present));
  const [wad, setWad] = React.useState<Uint8Array | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [pixels, setPixels] = React.useState({ width: 1000, height: 600 });
  const [pan, setPan] = React.useState<{ from: Point; view: View } | null>(
    null,
  );
  const svgRef = React.useRef<SVGSVGElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const observeSvg = React.useCallback((svg: SVGSVGElement | null) => {
    svgRef.current = svg;
    if (!svg) return;
    const observer = new ResizeObserver(() => {
      const width = svg.clientWidth || 1;
      const height = svg.clientHeight || 1;
      setPixels((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height },
      );
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const scale = Math.max(
    view.width / pixels.width,
    view.height / pixels.height,
  );
  const graph = drag?.preview ?? history.present;
  const regions = allRegions(graph);
  const preview =
    tool === "draw" && stroke.length > 0 && hover
      ? drawStroke(history.present, [...stroke, hover])
      : null;

  const apply = (next: MapGraph | null, refusal?: string) => {
    if (!next) {
      setNotice(refusal ?? "Nothing changed.");
      return;
    }
    setNotice(null);
    setHistory((current) => commit(current, next));
  };

  const open = (next: MapGraph, from: MapSource) => {
    setHistory(startHistory(next));
    setSource(from);
    setSelection(emptySelection);
    setStroke([]);
    setView(fitView(next));
    setNotice(null);
  };

  const toMap = (event: { clientX: number; clientY: number }): Point => {
    const matrix = svgRef.current?.getScreenCTM()?.inverse();
    if (!matrix) return { x: 0, y: 0 };
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix,
    );
    return { x: point.x, y: point.y };
  };

  const snapped = (point: Point): Point => {
    const near = vertexNear(graph, point, hitPixels * scale);
    if (near) return graph.vertices[near];
    return {
      x: Math.round(point.x / grid) * grid,
      y: Math.round(point.y / grid) * grid,
    };
  };

  const finishStroke = () => {
    if (stroke.length < 2) {
      setStroke([]);
      return;
    }
    const result = drawStroke(history.present, stroke);
    setStroke([]);
    if (result.effect === "none") {
      setNotice("The stroke closes nothing.");
      return;
    }
    apply(result.graph);
    setSelection(
      result.effect === "cut" || result.effect === "room"
        ? { sectors: result.sectors, line: null }
        : { sectors: [], line: result.added.at(-1) ?? null },
    );
  };

  const startPan = (event: React.PointerEvent<SVGSVGElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setPan({ from: { x: event.clientX, y: event.clientY }, view });
  };

  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button === 1) {
      startPan(event);
      return;
    }
    if (event.button !== 0) return;
    const point = toMap(event);
    if (tool === "draw") {
      setNotice(null);
      const at = snapped(point);
      const last = stroke.at(-1);
      if (last && last.x === at.x && last.y === at.y) {
        finishStroke();
        return;
      }
      setStroke([...stroke, at]);
      return;
    }
    const reach = hitPixels * scale;
    const vertex = vertexNear(graph, point, reach);
    if (vertex && !event.shiftKey) {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({
        kind: "vertex",
        id: vertex,
        start: point,
        base: graph,
        preview: graph,
      });
      return;
    }
    const line = lineNear(graph, point, reach);
    if (line && !event.shiftKey) {
      setSelection({ sectors: [], line });
      return;
    }
    const sector = regionAt(regions, point)?.sector ?? null;
    if (!sector) {
      setSelection(emptySelection);
      startPan(event);
      return;
    }
    if (event.shiftKey) {
      setSelection((current) => ({
        line: null,
        sectors: current.sectors.includes(sector)
          ? current.sectors.filter((id) => id !== sector)
          : [...current.sectors, sector],
      }));
      return;
    }
    setSelection({ sectors: [sector], line: null });
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      kind: "sector",
      id: sector,
      start: point,
      base: graph,
      preview: graph,
    });
  };

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (pan) {
      setView({
        ...pan.view,
        x: pan.view.x - (event.clientX - pan.from.x) * scale,
        y: pan.view.y - (event.clientY - pan.from.y) * scale,
      });
      return;
    }
    const point = toMap(event);
    if (tool === "draw") {
      setHover(snapped(point));
      return;
    }
    if (!drag) return;
    if (drag.kind === "vertex") {
      const at = snappedExcept(drag.base, drag.id, point, hitPixels * scale);
      setDrag({
        ...drag,
        preview: moveVertices(drag.base, { [drag.id]: at }),
      });
      return;
    }
    const offset = {
      x: Math.round((point.x - drag.start.x) / grid) * grid,
      y: Math.round((point.y - drag.start.y) / grid) * grid,
    };
    setDrag({
      ...drag,
      preview:
        offset.x === 0 && offset.y === 0
          ? drag.base
          : moveSector(drag.base, drag.id, offset),
    });
  };

  const onPointerUp = () => {
    setPan(null);
    if (!drag) return;
    setDrag(null);
    if (drag.preview === drag.base) return;
    const moved =
      drag.kind === "vertex"
        ? [drag.id]
        : linesOfSector(drag.base, drag.id).flatMap(([, line]) => [
            line.from,
            line.to,
          ]);
    const problem = moveProblem(drag.base, drag.preview, moved);
    if (problem) {
      setNotice(problem);
      return;
    }
    apply(drag.preview);
  };

  const onKey = React.useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (wad || target?.closest("input, textarea, select")) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && (key === "z" || key === "y")) {
      event.preventDefault();
      setHistory((current) =>
        key === "y" || event.shiftKey ? redo(current) : undo(current),
      );
      setSelection(emptySelection);
      setStroke([]);
      setNotice(null);
    } else if (event.key === "Enter" && tool === "draw") {
      finishStroke();
    } else if (event.key === "Escape") {
      setStroke([]);
      setSelection(emptySelection);
      setNotice(null);
    } else if (!mod && key === "d") {
      setTool("draw");
      setNotice(null);
    } else if (!mod && key === "v") {
      setTool("select");
      setStroke([]);
      setNotice(null);
    }
  });

  React.useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    const at = toMap(event);
    const scale = event.deltaY > 0 ? 1.15 : 1 / 1.15;
    setView({
      x: at.x - (at.x - view.x) * scale,
      y: at.y - (at.y - view.y) * scale,
      width: view.width * scale,
      height: view.height * scale,
    });
  };

  const onOpenFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const opened = readMapDocument(await file.text());
      open(opened.graph, opened.source);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const onSave = () => {
    const blob = new Blob([serializeGraph(history.present)], {
      type: "application/json",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${history.present.name ?? "map"}.graph.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const onPlay = () => {
    try {
      setWad(compileGraph(history.present));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  };

  if (wad) {
    return (
      <div className="fixed inset-0 z-50 bg-void">
        <GameView
          map={null}
          files={{
            wads: [wad],
            dehacked: [],
            complevel: history.present.complevel ?? "vanilla",
            warp: 1,
          }}
          title={history.present.name ?? "Geometry prototype"}
          slot="MAP01"
          par={null}
          exit="editor"
          onExit={() => setWad(null)}
        />
      </div>
    );
  }

  const selectedSectors = new Set(selection.sectors);
  const selectedLine = selection.line ? graph.lines[selection.line] : null;
  const taggedSectors = new Set(
    selectedLine?.tag
      ? Object.entries(graph.sectors)
          .filter(([, sector]) => sector.tag === selectedLine.tag)
          .map(([id]) => id)
      : [],
  );
  const bySector = sectorGroups(regions);

  return (
    <div className="flex h-dvh flex-col bg-background text-sm text-foreground">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <h1 className="mr-2 font-semibold">Geometry prototype</h1>
        <span
          className="rounded-(--ui-radius) bg-muted px-2 py-0.5 text-xs text-muted-foreground"
          data-testid="source"
        >
          {source === "rooms" ? "Read from room JSON" : "Read from graph JSON"}
        </span>
        <div className="mx-2 flex gap-1" role="group" aria-label="Tool">
          <Button
            variant={tool === "select" ? "primary" : "outline"}
            aria-pressed={tool === "select"}
            onClick={() => {
              setTool("select");
              setStroke([]);
            }}
          >
            Select
          </Button>
          <Button
            variant={tool === "draw" ? "primary" : "outline"}
            aria-pressed={tool === "draw"}
            onClick={() => setTool("draw")}
          >
            Draw
          </Button>
        </div>
        <Button
          variant="outline"
          disabled={history.past.length === 0}
          onClick={() => setHistory(undo)}
        >
          Undo
        </Button>
        <Button
          variant="outline"
          disabled={history.future.length === 0}
          onClick={() => setHistory(redo)}
        >
          Redo
        </Button>
        <Button variant="ghost" onClick={() => setView(fitView(graph))}>
          Fit
        </Button>
        <div className="ml-auto flex gap-1">
          <Button
            variant="ghost"
            onClick={() => open(graphFromRooms(demoRooms), "rooms")}
          >
            Reset demo
          </Button>
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            Open…
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="Open a map file"
            onChange={onOpenFile}
          />
          <Button variant="outline" onClick={onSave}>
            Save
          </Button>
          <Button variant="primary" onClick={onPlay}>
            Play
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <svg
          ref={observeSvg}
          className="min-h-0 min-w-0 flex-1 touch-none bg-map-bg select-none"
          viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
          preserveAspectRatio="xMidYMid meet"
          aria-label="Map"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => setHover(null)}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          onDoubleClick={() => tool === "draw" && finishStroke()}
        >
          <g vectorEffect="non-scaling-stroke">
            {regions.map((region, index) => (
              <path
                key={`${region.sector}-${index}`}
                d={regionPath(region)}
                fillRule="evenodd"
                fill={sectorFill(
                  region.sector,
                  selectedSectors.has(region.sector),
                )}
                stroke={
                  selectedSectors.has(region.sector) ||
                  taggedSectors.has(region.sector)
                    ? "var(--color-primary)"
                    : "none"
                }
                strokeWidth={
                  selectedSectors.has(region.sector) ||
                  taggedSectors.has(region.sector)
                    ? 3
                    : 0
                }
                strokeDasharray={
                  taggedSectors.has(region.sector) ? "6 4" : undefined
                }
                vectorEffect="non-scaling-stroke"
                data-sector={region.sector}
              />
            ))}
            {[...bySector].map(([sector, list]) =>
              list.length < 2 ? null : (
                <polyline
                  key={`link-${sector}`}
                  points={list
                    .map((region) => {
                      const at = labelPoint(region);
                      return `${at.x},${at.y}`;
                    })
                    .join(" ")}
                  fill="none"
                  stroke="var(--color-foreground)"
                  strokeOpacity={0.75}
                  strokeWidth={2}
                  strokeDasharray="3 5"
                  vectorEffect="non-scaling-stroke"
                />
              ),
            )}
            {Object.entries(graph.lines).map(([id, line]) => {
              const a = graph.vertices[line.from];
              const b = graph.vertices[line.to];
              const front = graph.sides[line.front]?.sector;
              const back =
                line.back === null ? null : graph.sides[line.back]?.sector;
              const inner = back !== null && back === front;
              const selected = id === selection.line;
              return (
                <line
                  key={id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={
                    selected
                      ? "var(--color-primary)"
                      : line.special
                        ? "var(--color-brand)"
                        : back === null
                          ? "var(--color-foreground)"
                          : "var(--color-muted-foreground)"
                  }
                  strokeWidth={
                    selected ? 4 : back === null || line.special ? 2 : 1.25
                  }
                  strokeDasharray={inner && !line.special ? "5 4" : undefined}
                  vectorEffect="non-scaling-stroke"
                  data-line={id}
                />
              );
            })}
            {tool === "select" &&
              Object.entries(graph.vertices).map(([id, vertex]) => (
                <rect
                  key={id}
                  x={vertex.x - 2.5 * scale}
                  y={vertex.y - 2.5 * scale}
                  width={5 * scale}
                  height={5 * scale}
                  fill="var(--color-foreground)"
                  opacity={0.7}
                />
              ))}
            {regions.map((region, index) => {
              const at = labelPoint(region);
              const sector = graph.sectors[region.sector];
              return (
                <text
                  key={`label-${region.sector}-${index}`}
                  x={at.x}
                  y={at.y}
                  fontSize={11 * scale}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="var(--color-foreground)"
                  className="pointer-events-none"
                >
                  {sector?.name ?? region.sector}
                </text>
              );
            })}
            {tool === "draw" && stroke.length > 0 && (
              <polyline
                points={[...stroke, ...(hover ? [hover] : [])]
                  .map((point) => `${point.x},${point.y}`)
                  .join(" ")}
                fill="none"
                stroke={
                  preview?.effect === "cut" || preview?.effect === "room"
                    ? "var(--color-primary)"
                    : preview?.effect === "line" || preview?.effect === "join"
                      ? "var(--color-brand)"
                      : "var(--color-muted-foreground)"
                }
                strokeWidth={2.5}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </g>
        </svg>
        <aside className="flex max-h-[45%] shrink-0 flex-col gap-4 overflow-y-auto border-t border-border p-3 md:max-h-none md:w-80 md:border-t-0 md:border-l">
          <Inspector
            graph={graph}
            regions={bySector}
            selection={selection}
            onSector={(id, patch) =>
              apply(updateSector(history.present, id, patch))
            }
            onLine={(id, patch) =>
              apply(updateLine(history.present, id, patch))
            }
            onJoin={() => {
              const next = joinSectors(history.present, selection.sectors);
              apply(next, "Pick two or more sectors to join.");
              if (next)
                setSelection({
                  sectors: selection.sectors.slice(0, 1),
                  line: null,
                });
            }}
            onMerge={() => {
              const next = mergeSectors(history.present, selection.sectors);
              apply(
                next,
                "Merge needs sectors that share a line. Join keeps separate floors as one sector.",
              );
              if (next)
                setSelection({
                  sectors: selection.sectors.slice(0, 1),
                  line: null,
                });
            }}
          />
          <section
            aria-label="Status"
            className="mt-auto flex flex-col gap-1 text-xs text-muted-foreground"
          >
            {tool === "draw" && (
              <p data-testid="stroke-preview" className="text-foreground">
                {strokeText(graph, preview)}
              </p>
            )}
            {notice && (
              <p role="status" className="text-warning">
                {notice}
              </p>
            )}
            <p data-testid="counts">
              {Object.keys(graph.vertices).length} vertices ·{" "}
              {Object.keys(graph.lines).length} linedefs ·{" "}
              {Object.keys(graph.sides).length} sidedefs ·{" "}
              {Object.keys(graph.sectors).length} sectors · {regions.length}{" "}
              regions
            </p>
            <p>
              {history.past.length} undo · {history.future.length} redo
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

const walkLowerFloor = 38;

interface InspectorProps {
  graph: MapGraph;
  regions: Map<string, Region[]>;
  selection: Selection;
  onSector: (id: string, patch: Partial<MapGraph["sectors"][string]>) => void;
  onLine: (id: string, patch: { special?: number; tag?: number }) => void;
  onJoin: () => void;
  onMerge: () => void;
}

function Inspector({
  graph,
  regions,
  selection,
  onSector,
  onLine,
  onJoin,
  onMerge,
}: InspectorProps) {
  if (selection.line && graph.lines[selection.line]) {
    const id = selection.line;
    const line = graph.lines[id];
    const front = graph.sides[line.front]?.sector;
    const back = line.back === null ? null : graph.sides[line.back]?.sector;
    const name = (sector: string | null | undefined) =>
      sector ? (graph.sectors[sector]?.name ?? sector) : "nothing";
    return (
      <section aria-label="Linedef" className="flex flex-col gap-2">
        <h2 className="font-semibold">Linedef {id}</h2>
        <p className="text-muted-foreground">
          Front faces {name(front)}, back faces {name(back)}.
          {back !== null && back === front && " The same sector on both sides."}
        </p>
        <NumberField
          label="Special"
          isUnsigned
          value={line.special}
          onCommit={(special) => onLine(id, { special })}
        />
        <NumberField
          label="Tag"
          isUnsigned
          value={line.tag}
          onCommit={(tag) => onLine(id, { tag })}
        />
        <Button
          variant="outline"
          onClick={() => onLine(id, { special: walkLowerFloor })}
        >
          Walk over: lower floor to lowest neighbor
        </Button>
      </section>
    );
  }
  if (selection.sectors.length === 1 && graph.sectors[selection.sectors[0]]) {
    const id = selection.sectors[0];
    const sector = graph.sectors[id];
    const count = regions.get(id)?.length ?? 0;
    return (
      <section aria-label="Sector" className="flex flex-col gap-2">
        <h2 className="font-semibold">
          {sector.name ?? "Sector"}{" "}
          <span className="text-muted-foreground">{id}</span>
        </h2>
        <p className="text-muted-foreground" data-testid="regions">
          {count === 1 ? "1 region" : `${count} regions`}. Shift-click more
          sectors to join or merge them.
        </p>
        <NumberField
          label="Floor"
          value={sector.floor}
          onCommit={(floor) => onSector(id, { floor })}
        />
        <NumberField
          label="Ceiling"
          value={sector.ceiling}
          onCommit={(ceiling) => onSector(id, { ceiling })}
        />
        <NumberField
          label="Light"
          value={sector.light}
          onCommit={(light) => onSector(id, { light })}
        />
        <NumberField
          label="Tag"
          isUnsigned
          value={sector.tag}
          onCommit={(tag) => onSector(id, { tag })}
        />
      </section>
    );
  }
  if (selection.sectors.length > 1) {
    return (
      <section aria-label="Sectors" className="flex flex-col gap-2">
        <h2 className="font-semibold">{selection.sectors.length} sectors</h2>
        <p className="text-muted-foreground">
          {selection.sectors
            .map((id) => graph.sectors[id]?.name ?? id)
            .join(", ")}
        </p>
        <Button variant="primary" onClick={onJoin}>
          Join
        </Button>
        <p className="text-xs text-muted-foreground">
          One sector with the first one's heights and name, keeping the lines
          between them, so separate floors move as one.
        </p>
        <Button variant="outline" onClick={onMerge}>
          Merge
        </Button>
        <p className="text-xs text-muted-foreground">
          One sector with the first one's heights and name, taking out the lines
          between them.
        </p>
      </section>
    );
  }
  return (
    <section
      aria-label="Help"
      className="flex flex-col gap-2 text-muted-foreground"
    >
      <h2 className="font-semibold text-foreground">Nothing selected</h2>
      <p>
        Click a sector or a linedef. Drag a vertex or a sector to move it.
        Shift-click sectors to join or merge them.
      </p>
      <p>
        Draw (D) clicks points; Enter or a click on the last point finishes. A
        stroke across a sector cuts it, one that closes nothing stays a line for
        a walk-over action.
      </p>
    </section>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  isUnsigned?: boolean;
  onCommit: (value: number) => void;
}

// WAD fields are 16-bit words, so a value past one is held at its edge.
function NumberField({
  label,
  value,
  isUnsigned = false,
  onCommit,
}: NumberFieldProps) {
  const min = isUnsigned ? 0 : -32768;
  const max = isUnsigned ? 65535 : 32767;
  const commitText = (input: HTMLInputElement) => {
    const typed = input.value.trim() === "" ? Number.NaN : Number(input.value);
    const next = Number.isInteger(typed)
      ? Math.min(max, Math.max(min, typed))
      : value;
    input.value = String(next);
    if (next !== value) onCommit(next);
  };
  return (
    <label className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <input
        key={value}
        type="number"
        min={min}
        max={max}
        defaultValue={value}
        className="h-8 w-24 rounded-(--ui-radius) border border-input bg-card px-2 text-right"
        onBlur={(event) => commitText(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commitText(event.currentTarget);
          if (event.key === "Escape") {
            event.currentTarget.value = String(value);
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

function snappedExcept(
  graph: MapGraph,
  moving: string,
  point: Point,
  reach: number,
): Point {
  let best: Point | null = null;
  let bestDistance = reach;
  for (const [id, vertex] of Object.entries(graph.vertices)) {
    if (id === moving) continue;
    const distance = Math.hypot(vertex.x - point.x, vertex.y - point.y);
    if (distance <= bestDistance) {
      best = vertex;
      bestDistance = distance;
    }
  }
  return (
    best ?? {
      x: Math.round(point.x / grid) * grid,
      y: Math.round(point.y / grid) * grid,
    }
  );
}

function strokeText(
  graph: MapGraph,
  preview: ReturnType<typeof drawStroke> | null,
) {
  if (!preview) return "Click to start a stroke.";
  const names = (ids: string[]) =>
    ids.map((id) => graph.sectors[id]?.name ?? id).join(", ");
  if (preview.effect === "cut") {
    const cut = [
      ...new Set(
        preview.sectors.map((id) =>
          preview.graph.sectors[id]?.name?.replace(/ cut$/, ""),
        ),
      ),
    ].filter(Boolean);
    return `Cuts ${cut.join(", ") || names(preview.sectors)} in two.`;
  }
  if (preview.effect === "room") return "Closes a new sector.";
  if (preview.effect === "join") return "Joins the lines it touches.";
  if (preview.effect === "line") {
    const sides = new Set(
      preview.added.map(
        (id) => preview.graph.sides[preview.graph.lines[id].front].sector,
      ),
    );
    return `Draws a line inside ${names([...sides])}, for a walk-over action.`;
  }
  return "Closes nothing yet.";
}

function fitView(graph: MapGraph): View {
  const points = Object.values(graph.vertices);
  if (points.length === 0)
    return { x: -512, y: -512, width: 1024, height: 1024 };
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const pad = Math.max(width, height) * 0.08 + 16;
  return {
    x: left - pad,
    y: top - pad,
    width: width + pad * 2,
    height: height + pad * 2,
  };
}

function regionPath(region: Region) {
  return [region.outline, ...region.holes]
    .map(
      (loop) =>
        `M${loop.points.map((point) => `${point.x},${point.y}`).join("L")}Z`,
    )
    .join("");
}

// The sampled point farthest from every edge, so a label clears the holes.
function labelPoint(region: Region): Point {
  const loops = [region.outline, ...region.holes, ...region.loose];
  const points = region.outline.points;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const steps = 12;
  let best = insidePoint(region.outline);
  let bestClearance = 0;
  for (let row = 1; row < steps; row += 1) {
    for (let column = 1; column < steps; column += 1) {
      const point = {
        x: left + (width * column) / steps,
        y: top + (height * row) / steps,
      };
      if (
        !getIsInside(points, point) ||
        region.holes.some((hole) => getIsInside(hole.points, point))
      ) {
        continue;
      }
      const clearance = Math.min(
        ...loops.flatMap((loop) =>
          loop.points.map((a, index) => {
            const b = loop.points[(index + 1) % loop.points.length];
            return edgeDistance(point, a, b);
          }),
        ),
      );
      if (clearance > bestClearance) {
        best = point;
        bestClearance = clearance;
      }
    }
  }
  return best;
}

function edgeDistance(point: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy || 1;
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length),
  );
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

function sectorFill(sector: string, isSelected: boolean) {
  return `color-mix(in oklab, var(${sectorToken(sector)}) ${isSelected ? 55 : 32}%, transparent)`;
}

const sectorTokens = [
  "--color-info",
  "--color-success",
  "--color-warning",
  "--color-brand",
  "--color-destructive",
  "--color-primary",
];

function sectorToken(sector: string) {
  let hash = 0;
  for (const char of sector) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  return sectorTokens[hash % sectorTokens.length];
}

function sectorGroups(regions: Region[]) {
  const groups = new Map<string, Region[]>();
  for (const region of regions) {
    groups.set(region.sector, [...(groups.get(region.sector) ?? []), region]);
  }
  return groups;
}
