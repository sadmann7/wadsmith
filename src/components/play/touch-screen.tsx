import { Menu, Play, RotateCw } from "lucide-react";
import * as React from "react";

import type { Point } from "@/lib/map/types";

import { Button } from "@/components/ui/button";
import { doomKeys } from "@/lib/engine/runtime";
import {
  clampStick,
  keysForStick,
  stickKeys,
  stickRadius,
} from "@/lib/engine/touch-stick";

// A 200 px swipe turns the player about a quarter of the way around.
const turnPerPixel = 3.5;
// The engine reads keys 35 times a second, so a quicker tap would be missed.
const minPressMs = 60;

export function isTouchSource(source: string) {
  return source.startsWith("touch-");
}

const actionKeys = { fire: doomKeys.fire, use: doomKeys.use };

type Touch =
  | { kind: "move"; from: Point }
  | { kind: "turn"; x: number; source: string | null };

interface Stick {
  from: Point;
  knob: Point;
}

interface TouchScreenProps extends React.ComponentProps<"div"> {
  // Whether the controls show at all, and whether they drive the game.
  shown: boolean;
  playing: boolean;
  menu: "open" | "closed" | null;
  onMenuToggle: () => void;
  onPress: (source: string, key: number) => void;
  onRelease: (source: string) => void;
  onTurn: (amount: number) => void;
  // Browsers allow sound and fullscreen only once a touch has ended.
  onTouchEnd: () => void;
}

export function TouchScreen({
  shown,
  playing,
  menu,
  onMenuToggle,
  onPress,
  onRelease,
  onTurn,
  onTouchEnd,
  onPointerDown,
  children,
  ...props
}: TouchScreenProps) {
  const touches = React.useRef(new Map<number, Touch>());
  const [stick, setStick] = React.useState<Stick | null>(null);
  const active = shown && playing;

  const holdStick = (drag: Point) => {
    const held = keysForStick(drag);
    for (const key of stickKeys) {
      if (held.includes(key)) onPress(`touch-stick-${key}`, key);
      else onRelease(`touch-stick-${key}`);
    }
  };

  const endTouch = (id: number) => {
    const touch = touches.current.get(id);
    if (!touch) return;
    touches.current.delete(id);
    if (touch.kind === "move") {
      holdStick({ x: 0, y: 0 });
      setStick(null);
    } else if (touch.source) {
      setTimeout(onRelease, minPressMs, touch.source);
    }
  };

  const endAll = React.useEffectEvent(() => {
    for (const id of touches.current.keys()) endTouch(id);
  });

  React.useEffect(() => {
    if (!active) return;
    return () => endAll();
  }, [active]);

  const startTouch = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    const action = target.closest<HTMLElement>("[data-touch-action]")?.dataset
      .touchAction as keyof typeof actionKeys | undefined;
    if (!action && target.closest("button, form, [data-game-control]")) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const at = {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    };
    const id = event.pointerId;
    if (action || at.x >= bounds.width / 2) {
      const source = action ? `touch-${action}-${id}` : null;
      touches.current.set(id, { kind: "turn", x: at.x, source });
      if (action && source) onPress(source, actionKeys[action]);
      return;
    }
    const isMoving = [...touches.current.values()].some(
      (touch) => touch.kind === "move",
    );
    if (isMoving) return;
    touches.current.set(id, { kind: "move", from: at });
    setStick({ from: at, knob: { x: 0, y: 0 } });
  };

  const moveTouch = (event: React.PointerEvent<HTMLDivElement>) => {
    const touch = touches.current.get(event.pointerId);
    if (!touch) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    if (touch.kind === "turn") {
      onTurn((x - touch.x) * turnPerPixel);
      touch.x = x;
      return;
    }
    const drag = {
      x: x - touch.from.x,
      y: event.clientY - bounds.top - touch.from.y,
    };
    holdStick(drag);
    setStick({ from: touch.from, knob: clampStick(drag) });
  };

  return (
    <div
      {...props}
      data-touch={shown ? "" : undefined}
      data-menu={menu ?? undefined}
      onPointerDown={(event) => {
        if (event.pointerType !== "touch") onPointerDown?.(event);
        else if (active) startTouch(event);
      }}
      onPointerMove={moveTouch}
      onPointerUp={(event) => {
        endTouch(event.pointerId);
        if (event.pointerType === "touch") onTouchEnd();
      }}
      onPointerCancel={(event) => endTouch(event.pointerId)}
      onContextMenu={(event) => {
        if (shown) event.preventDefault();
      }}
    >
      {children}
      {menu ? (
        <Button
          className={`absolute left-2 z-30 min-h-[44px] px-4 ${menu === "open" ? "top-[104px]" : "top-2"}`}
          aria-expanded={menu === "open"}
          onClick={onMenuToggle}
        >
          {menu === "open" ? (
            <Play size={16} aria-hidden="true" />
          ) : (
            <Menu size={16} aria-hidden="true" />
          )}
          {menu === "open" ? "Resume" : "Menu"}
        </Button>
      ) : null}
      {active ? (
        <div className="pointer-events-none absolute inset-0 z-20 select-none">
          {stick ? (
            <span
              aria-hidden="true"
              data-touch-stick=""
              className="absolute -translate-1/2 rounded-full border-2 border-line-strong bg-void/30"
              style={{
                left: stick.from.x,
                top: stick.from.y,
                width: stickRadius * 2,
                height: stickRadius * 2,
              }}
            >
              <span
                className="absolute top-1/2 left-1/2 size-12 -translate-1/2 rounded-full bg-foreground/50"
                style={{
                  marginLeft: stick.knob.x,
                  marginTop: stick.knob.y,
                }}
              />
            </span>
          ) : null}
          <div className="absolute right-4 bottom-4 flex items-end gap-4">
            <TouchButton action="use" className="size-16">
              Use
            </TouchButton>
            <TouchButton action="fire" className="mb-8 size-20">
              Fire
            </TouchButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface TurnPhoneProps {
  onFullscreen: (() => void) | null;
  onPlayUpright: () => void;
}

export function TurnPhone({ onFullscreen, onPlayUpright }: TurnPhoneProps) {
  return (
    <section
      aria-label="Turn your phone"
      className="absolute inset-0 z-30 grid place-content-center justify-items-center gap-4 bg-void/90 p-6 text-center text-foreground"
    >
      <RotateCw
        size={32}
        aria-hidden="true"
        className="text-muted-foreground"
      />
      <div className="grid gap-1">
        <h2 className="m-0 text-xl font-semibold">Turn your phone sideways</h2>
        <p role="status" className="m-0 text-muted-foreground">
          The game fills the screen that way.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {onFullscreen ? (
          <Button
            variant="primary"
            className="min-h-[44px] px-4"
            onClick={onFullscreen}
          >
            Go full screen
          </Button>
        ) : null}
        <Button className="min-h-[44px] px-4" onClick={onPlayUpright}>
          Play upright
        </Button>
      </div>
    </section>
  );
}

interface TouchButtonProps {
  action: keyof typeof actionKeys;
  className: string;
  children: React.ReactNode;
}

function TouchButton({ action, className, children }: TouchButtonProps) {
  return (
    <button
      type="button"
      data-touch-action={action}
      className={`pointer-events-auto grid touch-none place-items-center rounded-full border-2 border-line-strong bg-void/50 p-0 text-base font-semibold text-foreground active:bg-foreground/30 ${className}`}
    >
      {children}
    </button>
  );
}
