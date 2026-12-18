import { usePreference } from "@ui-sdk/react/preferences";
import * as React from "react";

import type { SoundReach } from "@/lib/map/sound";
import type { GameMap, Point, Thing } from "@/lib/map/types";

import { boundsOf, type Box } from "@/lib/editor/fit-view";
import { thingIcons } from "@/lib/editor/thing-icons";
import { thingKeyPrefix } from "@/lib/map/edit";
import { colorScheme } from "@/lib/theme";

export const denseThings = 1000;
const handleSize = 24;
const maxSide = 2048;
const nearLimit = 16;

export function keepsThingView(current: Box | null, next: Box) {
  if (!current) return false;
  const margin = (next.right - next.left) / 8;
  return (
    Math.abs(current.right - current.left - (next.right - next.left)) < 1 &&
    Math.abs(current.bottom - current.top - (next.bottom - next.top)) < 1 &&
    Math.abs(current.left - next.left) < margin &&
    Math.abs(current.top - next.top) < margin
  );
}

export function groupThings(
  things: Thing[],
  selection: string[],
  sound: SoundReach | null,
  view: Box | null,
  zoom: number,
) {
  const selected = new Set(selection);
  const isSelected = (thing: Thing) =>
    selected.has(`${thingKeyPrefix}${thing.id}`);
  if (!view) return { handles: things.filter(isSelected), marks: [] };

  const margin = Math.max(view.right - view.left, view.bottom - view.top) / 4;
  const inView = ({ x, y }: Point) =>
    x >= view.left - margin &&
    x <= view.right + margin &&
    y >= view.top - margin &&
    y <= view.bottom + margin;

  // Count how many full-size icons fit across the occupied part of the view.
  const visible = things.filter(inView);
  const bounds = boundsOf(visible);
  const columns = ((bounds.right - bounds.left) * zoom) / handleSize + 1;
  const rows = ((bounds.bottom - bounds.top) * zoom) / handleSize + 1;
  const batch = visible.length > Math.max(100, columns * rows);
  const highlighted = new Set([
    ...(sound?.woken ?? []),
    ...(sound?.deaf ?? []),
  ]);
  const handles: Thing[] = [];
  const marks: Thing[] = [];
  for (const thing of things) {
    if (isSelected(thing)) handles.push(thing);
    else if (inView(thing)) {
      if (
        !batch ||
        thing.kind.startsWith("player") ||
        highlighted.has(thing.id)
      )
        handles.push(thing);
      else marks.push(thing);
    }
  }
  return { handles, marks };
}

export function nearbyThings(
  marks: Thing[],
  view: Box | null,
  zoom: number,
  hover: string | null,
) {
  if (!view || !marks.length) return [];
  const target = marks.find((thing) => thing.id === hover);
  const center = target ?? {
    x: (view.left + view.right) / 2,
    y: (view.top + view.bottom) / 2,
  };
  const distance = (point: Point) =>
    (point.x - center.x) ** 2 + (point.y - center.y) ** 2;
  const near = marks
    .filter((point) => distance(point) <= (handleSize / zoom) ** 2)
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, nearLimit);
  if (target && !near.includes(target)) near.push(target);
  return near;
}

export type DrawThings = (draft: GameMap | null) => void;

interface ThingLayerProps {
  marks: Thing[];
  zoom: number;
  drawRef: React.RefObject<DrawThings | null>;
  onUnavailable: () => void;
}

export const ThingLayer = React.memo(function ThingLayer({
  marks,
  zoom,
  drawRef,
  onUnavailable,
}: ThingLayerProps) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const { resolved } = usePreference(colorScheme);
  React.useLayoutEffect(() => {
    const node = canvas.current;
    const ctx = node?.getContext("2d");
    if (!node || !ctx) {
      onUnavailable();
      return;
    }
    node.style.colorScheme = resolved;
    const ids = new Set(marks.map((thing) => thing.id));
    const colors = new Map<string, string>();
    let previous = marks;
    const draw = (draft: GameMap | null) => {
      const points = draft
        ? draft.things.filter(({ id }) => ids.has(id))
        : marks;
      if (draft && points.every((point, index) => point === previous[index]))
        return;
      if (!points.length) return;
      previous = points;
      const bounds = boundsOf(points);
      const radius = Math.min(20, 4 / zoom);
      const left = bounds.left - radius;
      const top = bounds.top - radius;
      const width = bounds.right - left + radius;
      const height = bounds.bottom - top + radius;
      const scale = Math.min(
        zoom * devicePixelRatio * 2,
        maxSide / Math.max(width, height),
      );
      node.width = Math.ceil(width * scale);
      node.height = Math.ceil(height * scale);
      Object.assign(node.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
      });
      ctx.scale(node.width / width, node.height / height);
      for (const { x, y, kind } of points) {
        ctx.fillStyle = colors.get(thingIcons[kind].color) ?? "currentColor";
        ctx.beginPath();
        ctx.arc(x - left, y - top, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawRef.current = draw;
    // Preferences applies the root theme in a parent layout effect.
    queueMicrotask(() => {
      if (drawRef.current !== draw) return;
      for (const swatch of node.querySelectorAll("span")) {
        colors.set(swatch.style.color, getComputedStyle(swatch).color);
      }
      draw(null);
    });
    return () => {
      drawRef.current = null;
    };
  }, [marks, zoom, drawRef, onUnavailable, resolved]);
  return (
    <canvas ref={canvas} className="map-things" aria-hidden="true">
      {[...new Set(marks.map(({ kind }) => thingIcons[kind].color))].map(
        (color) => (
          <span key={color} style={{ color }} />
        ),
      )}
    </canvas>
  );
});
