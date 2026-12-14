// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { NetworkState } from "@/lib/engine/doom-worker";
import type { GameStatus } from "@/lib/engine/runtime";

import { defined } from "@/lib/defined";
import { defaultGame, type GameInfo, games } from "@/lib/engine/game";
import { startGameClient } from "@/lib/engine/game-client";
import { doomKeys } from "@/lib/engine/runtime";
import { testMap } from "@/lib/map/test-map";
import { readLumps } from "@/lib/wad/inspect";

import { type CoopSession, GameView } from "./play-panel";

let mockGame: GameInfo = defaultGame;

vi.mock("@/lib/engine/game-client", () => ({
  startGameClient: vi.fn(),
  engineLoadMessage: (message: string) => message,
}));
vi.mock("@/lib/engine/iwad", () => ({
  loadIwad: () =>
    Promise.resolve({
      game: mockGame,
      data: new Uint8Array(),
      own: false,
      resources: [],
    }),
  texturesOf: () => undefined,
}));
vi.mock("@/lib/wad/inspect", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/wad/inspect")>()),
  inspectWads: () => ({ complevel: "vanilla" }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type ClientOptions = Parameters<typeof startGameClient>[0];

let root: Root | null = null;
let options: ClientOptions | null = null;
let setCheatsSpy = vi.fn();
let keySpy = vi.fn();
let turnSpy = vi.fn();
let now = 0;

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  setCheatsSpy = vi.fn();
  keySpy = vi.fn();
  turnSpy = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as CanvasRenderingContext2D,
  );
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.mocked(startGameClient).mockImplementation((next) => {
    options = next;
    return {
      setHeld: () => {},
      setCheats: setCheatsSpy,
      setSound: () => {},
      key: keySpy,
      turn: turnSpy,
      resumeAudio: () => {},
      receive: () => {},
      launch: () => {},
      stop: () => {},
    } as unknown as ReturnType<typeof startGameClient>;
  });
});

afterEach(() => {
  vi.useRealTimers();
  React.act(() => root?.unmount());
  root = null;
  options = null;
  mockGame = defaultGame;
  now = 0;
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const status: GameStatus = {
  inLevel: true,
  inFinale: false,
  episode: 1,
  map: 1,
  health: 100,
  kills: 0,
  frags: 0,
  totalKills: 4,
  x: 0,
  y: 0,
  angle: 0,
  armor: 0,
  ammo: 50,
  ammoType: 1,
  keys: 0,
  items: 0,
  totalItems: 0,
  secrets: 0,
  totalSecrets: 0,
  tics: 350,
  automap: false,
  monsters: [],
};

const guestSlot = 1;

it.each(["host", "guest"] as const)(
  "keeps the %s's tally and ending text clear of the waiting message",
  async (role) => {
    const client = await renderCoop(role);
    report(client, { ...status, inLevel: false }, network(0));
    expect(waitingText()).toHaveLength(1);

    report(client, status, network(10));
    expect(waitingText()).toEqual([]);

    report(client, { ...status, inLevel: false }, network(20));
    expect(waitingText()).toEqual([]);

    report(client, { ...status, inLevel: false, inFinale: true }, network(30));
    expect(waitingText()).toEqual([]);
  },
);

it("moves, turns and fires by touch, and shows no controls to a mouse", async () => {
  const client = await renderSolo();
  React.act(() => client.onStatus(status));
  expect(touchButton("fire")).toBeNull();

  const screen = defined(document.querySelector(".game-screen"));
  vi.spyOn(screen, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 800, 400),
  );
  touch(screen, "pointerdown", 100, 200);
  touch(screen, "pointerup", 100, 200);
  const fire = defined(touchButton("fire"));

  touch(screen, "pointerdown", 100, 200);
  touch(screen, "pointermove", 100, 170);
  expect(keySpy.mock.calls).toEqual([[true, doomKeys.up]]);

  touch(fire, "pointerdown", 700, 300, 2);
  expect(keySpy).toHaveBeenLastCalledWith(true, doomKeys.fire);
  touch(fire, "pointermove", 720, 300, 2);
  expect(turnSpy.mock.lastCall?.[0]).toBeGreaterThan(0);
  touch(fire, "pointerup", 720, 300, 2);
  await vi.waitFor(() =>
    expect(keySpy).toHaveBeenLastCalledWith(false, doomKeys.fire),
  );

  const canvas = defined(document.querySelector("canvas"));
  React.act(() => canvas.blur());
  expect(keySpy).not.toHaveBeenCalledWith(false, doomKeys.up);
  touch(screen, "pointerup", 100, 170);
  expect(keySpy).toHaveBeenLastCalledWith(false, doomKeys.up);

  React.act(() => {
    screen.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }),
    );
  });
  expect(touchButton("fire")).toBeNull();
});

it("asks a phone held upright to turn, but never over the end of a level", async () => {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      Object.assign(new EventTarget(), {
        matches: query.includes("coarse") || query.includes("portrait"),
      }) as MediaQueryList,
  );
  const client = await renderSolo();
  const prompt = () => document.querySelector('[aria-label="Turn your phone"]');
  React.act(() => client.onStatus(status));
  expect(prompt()).not.toBeNull();

  React.act(() => client.onStatus({ ...status, inLevel: false }));
  expect(
    document.querySelector('[aria-label="Level complete"]'),
  ).not.toBeNull();
  expect(prompt()).toBeNull();
});

it("names a guest the host waits on while a level is played", async () => {
  const client = await renderCoop("host");
  report(client, status, network(10));
  now = 1500;
  report(client, status, network(10, 1 << guestSlot));
  expect(waitingText()).toEqual([
    "Waiting for GuestEveryone waits so the game stays in step.0 s",
  ]);
});

it("names a guest the host waits on at the tally", async () => {
  const client = await renderCoop("host");
  report(client, status, network(10));
  const tally = { ...status, inLevel: false };
  now = 500;
  report(client, tally, network(20, 1 << guestSlot));
  expect(waitingText()).toEqual([]);
  now = 1600;
  report(client, tally, network(20, 1 << guestSlot));
  expect(waitingText()).toEqual([
    "Waiting for GuestEveryone waits so the game stays in step.0 s",
  ]);
});

it("asks a guest before Esc leaves a running game", async () => {
  const onExit = vi.fn();
  const client = await renderCoop("guest", onExit);
  report(client, status, network(10));

  pressEscape();
  expect(onExit).not.toHaveBeenCalled();
  expect(exitConfirm()?.textContent).toContain("Leave the game?");

  pressEscape();
  expect(exitConfirm()).toBeNull();
  expect(onExit).not.toHaveBeenCalled();

  pressEscape();
  React.act(() => button("Leave game").click());
  expect(onExit).toHaveBeenCalledOnce();
});

it("asks the host before Esc ends the game for a guest", async () => {
  const onExit = vi.fn();
  const client = await renderCoop("host", onExit);
  report(client, status, network(10));

  pressEscape();
  expect(exitConfirm()?.textContent).toContain(
    "End the game for everyone?Guest is still playing",
  );
  React.act(() => button("Keep playing").click());
  expect(exitConfirm()).toBeNull();
  expect(onExit).not.toHaveBeenCalled();
});

it.each([
  ["guest", "asks before leaving the game"],
  ["host", "asks before ending the game for everyone"],
] as const)("tells the %s that a second Esc %s", async (role, action) => {
  const client = await renderCoop(role);
  report(client, status, network(10));
  expect(gameCanvas().getAttribute("aria-label")).toMatch(
    new RegExp(
      `F or Ctrl fires, Space or E uses.*pressing it again ${action}\\.$`,
    ),
  );
});

it("tells a co-op player that Tab shows the scores and Shift+Tab reaches the buttons", async () => {
  const client = await renderCoop("guest");
  report(client, status, network(10));
  expect(gameCanvas().getAttribute("aria-label")).toContain(
    "Tab shows the scores, and Shift+Tab moves to the game's buttons.",
  );
});

it("tells a guest that Esc leaves a finished game", async () => {
  const client = await renderCoop("guest");
  report(client, status, network(10));
  report(client, { ...status, map: 2 }, network(20));
  expect(gameCanvas().getAttribute("aria-label")).toMatch(
    /pressing it again leaves the game\.$/,
  );
});

it("keeps god mode and no clipping across solo runs and toggles them without restarting", async () => {
  const startCalls = vi.mocked(startGameClient);
  startCalls.mockClear();
  await renderSolo();
  expect(startCalls).toHaveBeenCalledTimes(1);

  const god = defined(
    document.querySelector<HTMLButtonElement>('button[aria-label="God mode"]'),
  );
  const noclip = defined(
    document.querySelector<HTMLButtonElement>(
      'button[aria-label="No clipping"]',
    ),
  );
  React.act(() => god.click());
  React.act(() => noclip.click());

  expect(startCalls).toHaveBeenCalledTimes(1);
  expect(setCheatsSpy).toHaveBeenLastCalledWith({ god: true, noclip: true });

  React.act(() => root?.unmount());
  options = null;
  setCheatsSpy.mockClear();

  await renderSolo();
  expect(startCalls).toHaveBeenCalledTimes(2);
  expect(setCheatsSpy).toHaveBeenCalledWith({ god: true, noclip: true });
  expect(
    document
      .querySelector('button[aria-label="God mode"]')
      ?.getAttribute("aria-pressed"),
  ).toBe("true");
  expect(
    document
      .querySelector('button[aria-label="No clipping"]')
      ?.getAttribute("aria-pressed"),
  ).toBe("true");
});

it("tells the host by name when a co-op guest leaves", async () => {
  let roster = [
    { peer: 1, name: "Host", ready: true, progress: 1, ping: null },
    { peer: 2, name: "Guest", ready: true, progress: 1, ping: 20 },
  ];
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  React.act(() =>
    root?.render(
      <GameView
        map={testMap}
        title="Test"
        slot="MAP01"
        par={null}
        coop={{ ...coopSession("host"), roster: () => roster }}
        onExit={() => {}}
      />,
    ),
  );
  await React.act(async () => {
    await vi.waitFor(() => expect(options).not.toBeNull());
  });
  vi.useFakeTimers();
  const client = defined(options);
  report(client, status, network(10));
  // The room drops the guest from the roster before the engine reports it.
  roster = [{ peer: 1, name: "Host", ready: true, progress: 1, ping: null }];
  const afterLeave: NetworkState = {
    ...network(20),
    playersInGame: 1,
    scores: [network(20).scores[0]],
  };
  report(client, status, afterLeave);
  expect(
    [...document.querySelectorAll('[role="status"]')].map(
      (element) => element.textContent,
    ),
  ).toContain("Guest left the game.");
  React.act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(
    [...document.querySelectorAll('[role="status"]')].map(
      (element) => element.textContent,
    ),
  ).not.toContain("Guest left the game.");
});

it("compiles a solo playtest in the map's own slot and warps to it", async () => {
  const client = await renderSolo("MAP12", "Blue Lift");
  expect(client.files.warp).toBe(12);
  const lumps = readLumps({ name: "map.wad", data: client.files.wads[0] });
  expect(lumps[0]?.name).toBe("MAP12");
  const umapinfo = new TextDecoder("latin1").decode(
    defined(lumps.find((lump) => lump.name === "UMAPINFO")).data,
  );
  expect(umapinfo).toContain("MAP MAP12");
  expect(umapinfo).toContain('levelname = "Blue Lift"');

  React.act(() => client.onStatus({ ...status, map: 12 }));
  expect(document.body.textContent).not.toContain("Level complete");

  React.act(() => client.onStatus({ ...status, inLevel: false, map: 12 }));
  expect(document.body.textContent).toContain("Level complete");
});

it("finishes a secret-slot playtest with intertext when the engine moves to an earlier map", async () => {
  const client = await renderSolo("MAP31", "Secret", "Next up.");
  expect(client.files.warp).toBe(31);
  React.act(() => client.onStatus({ ...status, map: 31 }));
  React.act(() => client.onStatus({ ...status, inLevel: false, map: 31 }));
  expect(document.body.textContent).not.toContain("Level complete");
  React.act(() => client.onStatus({ ...status, inLevel: true, map: 16 }));
  expect(document.body.textContent).toContain("Level complete");
});

it("compiles a Doom 1 playtest in the episode slot and warps to it", async () => {
  mockGame = games.doom;
  const client = await renderSolo("MAP10", "Deimos");
  expect(client.files.warp).toBe(10);
  const lumps = readLumps({ name: "map.wad", data: client.files.wads[0] });
  expect(lumps[0]?.name).toBe("E2M1");
});

it("starts a published map on the picked difficulty and remembers it", async () => {
  expect((await renderPublished()).skill).toBe("medium");
  await pickSkill("Nightmare!");
  expect(exitConfirm()).toBeNull();
  expect(options?.skill).toBe("nightmare");

  React.act(() => root?.unmount());
  options = null;
  expect((await renderPublished()).skill).toBe("nightmare");
});

it("asks before a new difficulty ends a run", async () => {
  await renderPublished();
  React.act(() => {
    gameCanvas().dispatchEvent(
      new KeyboardEvent("keydown", { code: "KeyW", bubbles: true }),
    );
  });
  await pickSkill("Ultra-Violence");
  expect(options?.skill).toBe("medium");
  expect(exitConfirm()?.textContent).toContain(
    'The game starts over on "Ultra-Violence"',
  );
  React.act(() => button("Keep playing").click());
  expect(exitConfirm()).toBeNull();

  await pickSkill("Ultra-Violence");
  React.act(() => button("Start over").click());
  await vi.waitFor(() => expect(options?.skill).toBe("hard"));
  expect(exitConfirm()).toBeNull();
});

it("shows the difficulty without a picker in co-op and the editor's playtest", async () => {
  window.localStorage.setItem("wadsmith:skill", "nightmare");
  expect((await renderSolo()).skill).toBe("medium");
  expect(skillPicker()).toBeNull();
  React.act(() => root?.unmount());
  options = null;
  expect((await renderCoop("host")).skill).toBe("medium");
  expect(skillPicker()).toBeNull();
});

it("shows the current level's name beside the episode's title", async () => {
  const client = await renderPublished();
  const header = () => document.querySelector("header")?.textContent;
  React.act(() => {
    client.onStatus(status);
  });
  expect(header()).toContain("MAP01Toxic OutpostStarter map");
  React.act(() => {
    client.onStatus({ ...status, map: 2 });
  });
  expect(header()).not.toContain("Starter map");
});

function gameCanvas() {
  return defined(document.querySelector("canvas"));
}

function pressEscape() {
  React.act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape" }));
  });
}

function exitConfirm() {
  return document.querySelector('[role="alertdialog"]');
}

function button(name: string) {
  return defined(
    [...document.querySelectorAll("button")].find(
      (element) => element.textContent === name,
    ),
  );
}

function coopSession(role: CoopSession["role"]): CoopSession {
  return {
    role,
    peer: role === "host" ? 1 : 2,
    mode: "coop",
    skill: "medium",
    wad: new Uint8Array(),
    send: () => {},
    listen: () => {},
    players: () => 2,
    roster: () => [
      { peer: 1, name: "Host", ready: true, progress: 1, ping: null },
      { peer: 2, name: "Guest", ready: true, progress: 1, ping: 20 },
    ],
    announceStall: () => {},
    listenStall: () => {},
    onServerReady: () => {},
  };
}

function network(gameTic: number, lagging = 0): NetworkState {
  return {
    connected: true,
    waitingPlayers: 2,
    playersInGame: 2,
    gameTic,
    consolePlayer: 0,
    scores: [1, 2].map((peer, slot) => ({
      slot,
      peer,
      frags: 0,
      deaths: 0,
      kills: 0,
      items: 0,
      secrets: 0,
      x: 0,
      y: 0,
    })),
    lagging,
  };
}

async function renderCoop(
  role: CoopSession["role"],
  onExit: () => void = () => {},
) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  React.act(() =>
    root?.render(
      <GameView
        map={testMap}
        title="Test"
        slot="MAP01"
        par={null}
        intertext="The end."
        coop={coopSession(role)}
        onExit={onExit}
      />,
    ),
  );
  await React.act(async () => {
    await vi.waitFor(() => expect(options).not.toBeNull());
  });
  return defined(options);
}

function touch(target: Element, type: string, x: number, y: number, id = 1) {
  React.act(() => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: id,
        pointerType: "touch",
        clientX: x,
        clientY: y,
      }),
    );
  });
}

function touchButton(action: string) {
  return document.querySelector(`[data-touch-action=${action}]`);
}

function report(client: ClientOptions, next: GameStatus, state: NetworkState) {
  React.act(() => {
    client.network?.onState(state);
    client.onStatus(next);
  });
}

function waitingText() {
  return [...document.querySelectorAll("[role=status]")]
    .map((element) => element.textContent)
    .filter((text) => text?.startsWith("Waiting for"));
}

async function renderSolo(slot = "MAP01", name = "Test", intertext?: string) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  React.act(() =>
    root?.render(
      <GameView
        map={{ ...testMap, name }}
        title={name}
        slot={slot}
        par={null}
        intertext={intertext}
        onExit={() => {}}
        onAddNote={() => {}}
        onEditSpot={() => {}}
      />,
    ),
  );
  await React.act(async () => {
    await vi.waitFor(() => expect(options).not.toBeNull());
  });
  return defined(options);
}

function skillPicker() {
  return document.querySelector<HTMLButtonElement>('[aria-label="Difficulty"]');
}

async function pickSkill(name: string) {
  React.act(() => defined(skillPicker()).click());
  const option = defined(
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (element) => element.textContent?.startsWith(name),
    ),
  );
  await React.act(async () => option.click());
}

const publishedFiles = {
  wads: [new Uint8Array()],
  dehacked: [],
  complevel: "vanilla" as const,
  warp: 1,
};

async function renderPublished() {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  React.act(() =>
    root?.render(
      <GameView
        map={null}
        files={publishedFiles}
        title="Toxic Outpost"
        slot="MAP01"
        par={null}
        mapNames={{ MAP01: "Starter map" }}
        lastLevel={2}
        onExit={() => {}}
      />,
    ),
  );
  await React.act(async () => {
    await vi.waitFor(() => expect(options).not.toBeNull());
  });
  return defined(options);
}
