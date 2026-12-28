import type { GameMap, Point } from "@/lib/map/types";

import { loopsPath, sectorPolygon, wallOwners } from "@/lib/map/geometry";

const sketchSeam = -430;
const finishedSeam = 210;
const far = 5000;

interface HeroMapProps {
  map: GameMap;
  className?: string;
}

export function HeroMap({ map: wholeMap, className }: HeroMapProps) {
  const map = roomOutlines(wholeMap);
  return (
    <svg
      role="img"
      aria-label={`The map ${map.name}: a pencil sketch on the left, the editor in the middle, the finished floors on the right`}
      className={className}
      viewBox={planBox(map, 36)}
      fill="none"
    >
      <defs>
        <clipPath id="hero-sketch">
          <path className="hero-editor-seam" d={sideOf(sketchSeam, -far)} />
        </clipPath>
        <clipPath id="hero-editor-from">
          <path className="hero-editor-seam" d={sideOf(sketchSeam, far)} />
        </clipPath>
        <clipPath id="hero-editor-to">
          <path className="hero-floor-seam" d={sideOf(finishedSeam, -far)} />
        </clipPath>
        <clipPath id="hero-finished">
          <path className="hero-floor-seam" d={sideOf(finishedSeam, far)} />
        </clipPath>
        <filter id="hero-grain" x="0" y="0" width="1" height="1">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves="2"
          />
          <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.6 2.05" />
          <feComposite in="SourceGraphic" operator="in" />
        </filter>
      </defs>
      <g clipPath="url(#hero-sketch)">
        <Sketch map={map} />
      </g>
      <g clipPath="url(#hero-editor-from)">
        <g clipPath="url(#hero-editor-to)">
          <EditorPlan map={map} />
        </g>
      </g>
      <g clipPath="url(#hero-finished)">
        <Finished map={map} />
      </g>
    </svg>
  );
}

const logoLean = 367;
const reach = 1300;

function sideOf(seam: number, end: number) {
  return `M${end} ${-reach}H${seam + logoLean}L${seam - logoLean} ${reach}H${end}z`;
}

const hatchStrokes = [
  { opacity: 0.27, width: 3.3 },
  { opacity: 0.37, width: 4 },
  { opacity: 0.47, width: 4.7 },
];
const wallStrokes = [
  { opacity: 0.66, width: 4.8 },
  { opacity: 0.77, width: 5.8 },
  { opacity: 0.88, width: 6.8 },
];

interface PlanProps {
  map: GameMap;
}

function Sketch({ map }: PlanProps) {
  const random = seeded(7);
  const jitter = (size: number) => (random() - 0.5) * size;
  const at = (point: Point, size: number) =>
    `${Math.round(point.x + jitter(size))} ${Math.round(point.y + jitter(size))}`;
  const stroke = (from: Point, to: Point, overshoot: number) => {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const x = ((to.x - from.x) / length) * overshoot;
    const y = ((to.y - from.y) / length) * overshoot;
    const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    return `M${at({ x: from.x - x, y: from.y - y }, 6)}Q${at(middle, 9)} ${at({ x: to.x + x, y: to.y + y }, 6)}`;
  };
  const walls = [...wallOwners(map)].map(([key, owners]) => {
    const [from, to] = key.split("|").map((id) => map.vertices[id]);
    return { from, to, open: owners.length > 1 };
  });
  const hatch = Array.from({ length: 185 }, (_, index) => {
    const x = index * 26 - 2400;
    return `M${Math.round(x + random() * 9)} 700L${Math.round(x + 1400 + random() * 9)} -700`;
  });
  return (
    <g
      stroke="var(--color-pencil)"
      strokeLinecap="round"
      filter="url(#hero-grain)"
    >
      <clipPath id="hero-hatch">
        <path
          d={map.sectors
            .filter((sector) => sector.effect?.startsWith("damage"))
            .map((sector) => loopsPath([sectorPolygon(map, sector)]))
            .join("")}
        />
      </clipPath>
      <g clipPath="url(#hero-hatch)">
        {hatchStrokes.map(({ opacity, width }, group) => (
          <path
            key={width}
            d={hatch
              .filter((_, index) => index % hatchStrokes.length === group)
              .join("")}
            opacity={opacity}
            strokeWidth={width}
          />
        ))}
      </g>
      <path
        d={walls
          .filter((wall) => wall.open)
          .map((wall) => stroke(wall.from, wall.to, -4))
          .join("")}
        opacity={0.42}
        strokeWidth={3}
      />
      {wallStrokes.map(({ opacity, width }) => (
        <path
          key={width}
          d={walls
            .filter((wall) => !wall.open)
            .map((wall) => stroke(wall.from, wall.to, 8 + random() * 16))
            .join("")}
          opacity={opacity}
          strokeWidth={width}
        />
      ))}
    </g>
  );
}

const handle = 9;

function EditorPlan({ map }: PlanProps) {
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

function Finished({ map }: PlanProps) {
  const flats = [...new Set(map.sectors.map((sector) => sector.floorTexture))];
  const walls = [...wallOwners(map)].map(([key, owners]) => {
    const [from, to] = key.split("|").map((id) => map.vertices[id]);
    return { d: `M${from.x} ${from.y}L${to.x} ${to.y}`, owners };
  });
  return (
    <>
      <defs>
        {flats.map((flat) => (
          <pattern
            key={flat}
            id={`hero-${flat}`}
            width={128}
            height={128}
            patternUnits="userSpaceOnUse"
          >
            <image
              href={`/landing/${flat}.png`}
              width={128}
              height={128}
              className="[image-rendering:pixelated]"
            />
          </pattern>
        ))}
      </defs>
      {map.sectors.map((sector) => {
        const d = loopsPath([sectorPolygon(map, sector)]);
        const shade = Math.max(0, (200 - sector.light) / 190).toFixed(2);
        return (
          <g key={sector.id}>
            <path d={d} fill={`url(#hero-${sector.floorTexture})`} />
            <path d={d} fill="var(--color-void)" opacity={shade} />
          </g>
        );
      })}
      <path
        d={walls
          .filter(
            ({ owners: [first, second] }) =>
              second && first.floor !== second.floor,
          )
          .map((wall) => wall.d)
          .join("")}
        stroke="var(--color-void)"
        strokeWidth={7}
        opacity={0.55}
      />
      <path
        d={walls
          .filter(({ owners }) => owners.length === 1)
          .map((wall) => wall.d)
          .join("")}
        stroke="var(--color-void)"
        strokeWidth={16}
        strokeLinecap="square"
      />
    </>
  );
}

function roomOutlines(map: GameMap): GameMap {
  const corners = new Set(map.sectors.flatMap((sector) => sector.vertices));
  return {
    ...map,
    sectors: map.sectors.map((sector) => ({ ...sector, details: undefined })),
    vertices: Object.fromEntries(
      Object.entries(map.vertices).filter(([id]) => corners.has(id)),
    ),
  };
}

function planBox(map: GameMap, pad: number) {
  const points = Object.values(map.vertices);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [left, top] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
  const [right, bottom] = [Math.max(...xs) + pad, Math.max(...ys) + pad];
  return [left, top, right - left, bottom - top].join(" ");
}

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}
