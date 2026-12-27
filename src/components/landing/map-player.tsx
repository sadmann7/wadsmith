"use client";

import Image from "next/image";
import * as React from "react";

import type { GameView } from "@/components/play/play-panel";
import type { FeaturedMap } from "@/lib/map/featured";

import { useTouchInput } from "@/hooks/use-touch-input";

import { landingButton } from "./landing-button";
import { PlayIcon, StopIcon } from "./landing-icons";

type Status = "idle" | "loading" | "playing" | "stopped" | "failed";

interface Game {
  View: typeof GameView;
  featured: FeaturedMap;
}

interface Player {
  title: string;
  status: Status;
  problem: string | null;
  game: Game | null;
  frameRef: React.RefObject<HTMLDivElement | null>;
  play: () => void;
  stop: () => void;
  onStart: () => void;
  onFail: (problem: string) => void;
}

const PlayerContext = React.createContext<Player | null>(null);

interface MapPlayerProviderProps {
  id: string;
  title: string;
  children: React.ReactNode;
}

export function MapPlayerProvider({
  id,
  title,
  children,
}: MapPlayerProviderProps) {
  const [status, setStatus] = React.useState<Status>("idle");
  const [problem, setProblem] = React.useState<string | null>(null);
  const [game, setGame] = React.useState<Game | null>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const run = React.useRef(0);

  const onFail = (next: string) => {
    setGame(null);
    setProblem(next);
    setStatus("failed");
  };

  const play = () => {
    const frame = frameRef.current;
    frame?.scrollIntoView();
    if (game) {
      frame?.querySelector("canvas")?.focus({ preventScroll: true });
      return;
    }
    frame?.focus({ preventScroll: true });
    if (status === "loading") return;
    setStatus("loading");
    run.current += 1;
    const current = run.current;
    loadGame(id).then(
      (loaded) => {
        if (current === run.current) setGame(loaded);
      },
      (error: unknown) => {
        console.error(error);
        if (current !== run.current) return;
        onFail("The game couldn't load. Check your connection and try again.");
      },
    );
  };

  const stop = () => {
    run.current += 1;
    setGame(null);
    setStatus("stopped");
  };

  return (
    <PlayerContext
      value={{
        title,
        status,
        problem,
        game,
        frameRef,
        play,
        stop,
        onStart: () => setStatus("playing"),
        onFail,
      }}
    >
      {children}
    </PlayerContext>
  );
}

export function usePlayer() {
  const player = React.useContext(PlayerContext);
  if (!player) throw new Error("The player needs a MapPlayerProvider.");
  return player;
}

export function PlayerHeading() {
  const { title, status } = usePlayer();
  return status === "playing" ? `Playing ${title}` : "Play the map above";
}

export function MapPlayer() {
  const {
    title,
    status,
    problem,
    game,
    frameRef,
    play,
    stop,
    onStart,
    onFail,
  } = usePlayer();
  const playRef = React.useRef<HTMLButtonElement>(null);
  const isActive = status === "loading" || status === "playing";

  // The game or the button that had the focus is gone.
  React.useEffect(() => {
    if (status !== "stopped" && status !== "failed") return;
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused === frameRef.current)
      playRef.current?.focus({ preventScroll: true });
  }, [status, frameRef]);

  // A turned phone lays the page out again and leaves the game elsewhere.
  React.useEffect(() => {
    if (!isActive) return;
    const onTurn = () =>
      requestAnimationFrame(() => frameRef.current?.scrollIntoView());
    screen.orientation.addEventListener("change", onTurn);
    return () => screen.orientation.removeEventListener("change", onTurn);
  }, [isActive, frameRef]);

  // The mouse wheel would scroll the page under a game that has the mouse.
  React.useEffect(() => {
    if (status !== "playing") return;
    const onWheel = (event: WheelEvent) => {
      if (document.pointerLockElement) event.preventDefault();
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, [status]);

  return (
    // Shift+Tab out of the game goes to its buttons, so they come first.
    <div className="flex flex-col-reverse">
      <div className="flex min-h-16 flex-wrap items-center gap-x-5 gap-y-1 pt-3 md:py-3">
        <p className="font-semibold">{title}</p>
        {isActive ? (
          <PlayingControls />
        ) : (
          <p className="text-muted-foreground max-md:w-full">
            The game loads when you press Play. Works with keyboard and mouse.
          </p>
        )}
      </div>
      <div
        ref={frameRef}
        tabIndex={-1}
        role="group"
        aria-label={title}
        className={`relative max-h-[max(220px,100svh-148px)] scroll-mt-4 overflow-hidden bg-void outline-none max-md:-mx-4 md:aspect-video md:h-auto md:max-h-[max(220px,100svh-84px)] ${isActive ? "h-[508px]" : "h-[300px]"}`}
      >
        {game ? (
          <game.View
            map={game.featured.map}
            title={game.featured.title}
            slot={game.featured.slot}
            par={game.featured.par}
            sky={game.featured.sky}
            exit="page"
            onExit={stop}
            onStart={onStart}
            onFail={onFail}
          />
        ) : null}
        {status === "playing" ? null : (
          <div className="picture @container-size absolute inset-0 z-10 bg-void">
            <Image
              unoptimized
              loading="eager"
              src="/landing/start.webp"
              width={852}
              height={400}
              alt={`The start of ${title}, looking out over the lava to the shrine`}
              className="absolute top-1/2 left-1/2 block aspect-video h-auto w-[max(100cqw,177.78cqh)] max-w-none -translate-1/2 [image-rendering:pixelated]"
            />
            <div
              className={`absolute inset-x-4 grid -translate-y-1/2 justify-items-center gap-3 ${status === "failed" ? "top-1/2" : "top-[27%]"}`}
            >
              {status === "loading" ? (
                <p className="grid h-16 place-items-center rounded-[4px] bg-page px-8 text-[21px] font-semibold">
                  Loading the game…
                </p>
              ) : (
                <button
                  ref={playRef}
                  type="button"
                  className={landingButton({
                    className:
                      "h-16 px-8 text-[21px] hover:bg-foreground hover:brightness-90",
                  })}
                  onClick={play}
                >
                  <PlayIcon />
                  {playLabels[status]}
                </button>
              )}
              {status === "failed" ? (
                <p
                  role="alert"
                  className="max-w-[520px] rounded-[4px] bg-page px-4 py-3 text-center"
                >
                  {problem}
                </p>
              ) : null}
            </div>
          </div>
        )}
      </div>
      <p role="status" className="sr-only">
        {announcements[status]}
      </p>
    </div>
  );
}

const playLabels = {
  idle: "Play this map",
  stopped: "Play again",
  failed: "Try again",
  playing: null,
};

const announcements: Record<Status, string | null> = {
  idle: null,
  loading: "Loading the game",
  playing: "The game is running",
  stopped: "The game stopped",
  failed: null,
};

function PlayingControls() {
  const { frameRef, stop } = usePlayer();
  const isTouch = useTouchInput();
  const fillScreen = async () => {
    const stage = frameRef.current?.querySelector(".game-stage");
    await stage?.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    stage?.querySelector("canvas")?.focus();
  };
  return (
    <>
      <p className="text-muted-foreground max-md:w-full">
        {isTouch
          ? "Drag on the left to move, on the right to turn."
          : "WASD to move. Click to fire. Esc to stop."}
      </p>
      <div className="flex gap-2 max-md:mt-2.5 max-md:w-full md:ml-auto">
        <button
          type="button"
          className={landingButton({
            variant: "outlined",
            size: "small",
            className: "max-md:flex-1",
          })}
          onClick={stop}
        >
          <StopIcon />
          Stop
        </button>
        {document.fullscreenEnabled ? (
          <button
            type="button"
            className={landingButton({
              variant: "outlined",
              size: "small",
              className: "max-md:flex-1",
            })}
            onClick={() => void fillScreen()}
          >
            <FullScreenIcon />
            Full screen
          </button>
        ) : null}
      </div>
    </>
  );
}

function FullScreenIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
    >
      <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
    </svg>
  );
}

async function loadGame(id: string): Promise<Game> {
  const [{ GameView: View }, { featuredMaps }] = await Promise.all([
    import("@/components/play/play-panel"),
    import("@/lib/map/featured"),
  ]);
  const featured = featuredMaps.find((entry) => entry.id === id);
  if (!featured) throw new Error(`No featured map is named ${id}.`);
  return { View, featured };
}
