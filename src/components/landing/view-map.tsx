import type { GameMap } from "@/lib/map/types";

import { thingCatalog } from "@/lib/map/catalog";
import { viewArea } from "@/lib/map/view-area";

import { EditorPlan, planBox } from "./editor-plan";

// Woof keeps Doom's 90 degrees at 4:3 and shows more to the sides at 16:9.
const wideFieldOfView = 106.26;

interface ViewMapProps {
  map: GameMap;
  className?: string;
}

export function ViewMap({ map, className }: ViewMapProps) {
  const start = map.things.find((thing) => thing.kind === "player");
  const enemies = map.things.filter(
    (thing) => thingCatalog[thing.kind].category === "enemy",
  );
  return (
    <svg
      role="img"
      aria-label={`Plan of ${map.name} with the player's start and what it looks out on`}
      className={className}
      viewBox={planBox(map, 40)}
      fill="none"
    >
      <EditorPlan map={map} />
      {start ? (
        <>
          <radialGradient
            id="view-fade"
            gradientUnits="userSpaceOnUse"
            cx={start.x}
            cy={start.y}
            r={1900}
          >
            <stop stopColor="var(--color-warning)" stopOpacity={0.55} />
            <stop
              offset={1}
              stopColor="var(--color-warning)"
              stopOpacity={0.1}
            />
          </radialGradient>
          <polygon
            points={viewArea(map, start, wideFieldOfView)
              .map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`)
              .join(" ")}
            fill="url(#view-fade)"
          />
        </>
      ) : null}
      {enemies.map(({ id, x, y }) => (
        <circle
          key={id}
          cx={x}
          cy={y}
          r={20}
          stroke="var(--color-destructive)"
          strokeWidth={6}
        />
      ))}
      {start ? (
        <circle cx={start.x} cy={start.y} r={26} fill="var(--color-warning)" />
      ) : null}
    </svg>
  );
}
