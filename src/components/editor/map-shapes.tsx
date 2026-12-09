import * as React from "react";
import { createPortal } from "react-dom";

import { MapShapes } from "./map-editor";

// A big map draws tens of thousands of rooms and walls, and every restyle tries
// each page rule against each element. In a shadow root they meet only these.
const shapesCss = `
.map-shapes {
  --canvas-zoom: initial;
  position: absolute;
  top: 0;
  left: 0;
  overflow: visible;
  pointer-events: none;
}

.map-sector {
  fill: var(--color-map-sector);
  fill-rule: evenodd;
}

.map-sector[data-hover],
:where(.map-shapes[data-tool="select"]) .map-sector[data-grab] {
  fill: color-mix(in oklab, var(--color-map-select) 8%, var(--color-map-sector));
}

.map-shapes[data-mode="lines"] .map-sector[data-hover] {
  fill: color-mix(in oklab, var(--color-map-portal) 22%, var(--color-map-sector));
}

.map-sector[data-selected] {
  fill: var(--color-map-select-fill);
}

.map-sector[data-active] {
  fill: color-mix(
    in oklab,
    var(--color-map-select) 6%,
    var(--color-map-select-fill)
  );
}

.map-sector[data-door] {
  fill: var(--color-map-sector-door);
}

.map-sector[data-sound="heard"] {
  fill: color-mix(in oklab, var(--color-primary) 34%, var(--color-map-sector));
}

.map-sector[data-sound="muffled"] {
  fill: color-mix(in oklab, var(--color-primary) 14%, var(--color-map-sector));
}

.map-sector[data-sound="silent"] {
  fill: color-mix(
    in oklab,
    var(--color-background) 55%,
    var(--color-map-sector)
  );
}

.map-wall {
  stroke: var(--color-map-wall);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
}

.map-wall[data-detail] {
  stroke-dasharray: 2 3;
}

.map-wall[data-portal] {
  stroke: var(--color-map-portal);
  stroke-dasharray: 5 4;
}

.map-wall[data-trigger] {
  stroke-width: 2.5;
}

.map-wall[data-trigger="walk"] {
  stroke: var(--color-map-walk);
  stroke-dasharray: 8 4;
}

.map-wall[data-trigger="switch"] {
  stroke: var(--color-map-switch);
}

.map-wall[data-trigger="shoot"] {
  stroke: var(--color-map-shoot);
  stroke-dasharray: 2 3;
}

.map-wall[data-hover] {
  stroke: color-mix(in oklab, var(--color-primary) 65%, var(--color-map-wall));
  stroke-width: 2.5;
}

.map-wall[data-selected] {
  stroke: var(--color-map-select);
  stroke-dasharray: none;
  stroke-width: 3;
}

.map-wall[data-snap] {
  stroke: var(--color-primary);
  stroke-width: 5;
  filter: drop-shadow(0 0 3px var(--color-primary));
}

.map-shapes[data-drop="blocked"] .map-wall[data-moving] {
  stroke: var(--color-destructive);
}

.map-shapes[data-drop="blocked"] .map-sector[data-moving] {
  fill: color-mix(in oklab, var(--color-destructive) 20%, transparent);
}
`;

interface MapShapeLayerProps {
  children: React.ReactNode;
}

export function MapShapeLayer({ children }: MapShapeLayerProps) {
  const [root, setRoot] = React.useState<ShadowRoot | null>(null);
  return (
    <div
      ref={(host) => {
        if (host)
          setRoot(host.shadowRoot ?? host.attachShadow({ mode: "open" }));
      }}
      className="contents"
    >
      {root
        ? createPortal(
            <>
              <style>{shapesCss}</style>
              <MapShapes
                className="map-shapes"
                width="1"
                height="1"
                aria-hidden="true"
              >
                {children}
              </MapShapes>
            </>,
            root,
          )
        : null}
    </div>
  );
}
