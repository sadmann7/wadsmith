import type { GameMap } from "@/lib/map/types";

import { loopsPath, sectorPolygon, wallOwners } from "@/lib/map/geometry";

const handle = 9;

interface EditorPlanProps {
  map: GameMap;
}

export function EditorPlan({ map }: EditorPlanProps) {
  const walls = [...wallOwners(map)].map(([key, owners]) => {
    const [from, to] = key.split("|").map((id) => map.vertices[id]);
    return {
      d: `M${from.x} ${from.y}L${to.x} ${to.y}`,
      open: owners.length > 1,
    };
  });
  const pathOf = (open: boolean) =>
    walls
      .filter((wall) => wall.open === open)
      .map((wall) => wall.d)
      .join("");
  return (
    <>
      <path
        d={map.sectors
          .map((sector) => loopsPath([sectorPolygon(map, sector)]))
          .join("")}
        fill="var(--color-map-sector)"
      />
      <path
        d={pathOf(true)}
        stroke="var(--color-map-portal)"
        strokeWidth={2.4}
        strokeDasharray="7 7"
      />
      <path d={pathOf(false)} stroke="var(--color-map-wall)" strokeWidth={4} />
      <path
        d={Object.values(map.vertices)
          .map(
            ({ x, y }) =>
              `M${x - handle} ${y - handle}h${handle * 2}v${handle * 2}h${-handle * 2}z`,
          )
          .join("")}
        fill="var(--color-map-bg)"
        stroke="var(--color-map-wall)"
        strokeWidth={3.4}
      />
    </>
  );
}

export function planBox(map: GameMap, pad: number) {
  const points = Object.values(map.vertices);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [left, top] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
  const [right, bottom] = [Math.max(...xs) + pad, Math.max(...ys) + pad];
  return [left, top, right - left, bottom - top].join(" ");
}
