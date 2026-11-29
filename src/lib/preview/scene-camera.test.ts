import { afterEach, describe, expect, it, vi } from "vitest";

import type { GameMap, Thing } from "@/lib/map/types";

import { testMap } from "@/lib/map/test-map";

import { SceneCamera } from "./scene-camera";

const hall: GameMap = {
  ...testMap,
  vertices: {
    a: { x: 0, y: 0 },
    b: { x: 512, y: 0 },
    c: { x: 512, y: 512 },
    d: { x: 0, y: 512 },
    e: { x: 64, y: 64 },
    f: { x: 448, y: 64 },
    g: { x: 448, y: 448 },
    h: { x: 64, y: 448 },
  },
  sectors: [
    {
      ...testMap.sectors[0],
      vertices: ["a", "b", "c", "d"],
      holes: [["e", "f", "g", "h"]],
    },
  ],
  things: [],
  lines: {},
  switches: [],
};

describe("SceneCamera", () => {
  it("faces down the walkway when shown a room from its side", () => {
    const camera = new SceneCamera(hall);
    camera.lookAt(hall, { x: 32, y: 256 }, null);
    expect(camera.position).toMatchObject({ x: 32, y: 256, angle: 90 });
  });

  it("faces the target when there is one", () => {
    const camera = new SceneCamera(hall);
    camera.lookAt(hall, { x: 32, y: 256 }, { x: 32, y: 480 });
    expect(camera.position.angle).toBe(-90);
  });

  it("follows the player start when an edit here moves it", () => {
    const camera = new SceneCamera({ ...hall, things: [playerAt(128, 128)] });
    camera.sync({ ...hall, things: [playerAt(32, 256)] });
    expect(camera.position).toMatchObject({ x: 32, y: 256 });
  });

  it("stays put when someone else adds or moves the player start", () => {
    const camera = new SceneCamera(hall);
    const before = camera.position;
    const theirs = { ...hall, things: [playerAt(32, 256)] };
    camera.keep(theirs);
    camera.sync({ ...theirs, sectors: [...theirs.sectors] }, true);
    expect(camera.position).toEqual(before);
    camera.sync(theirs);
    camera.sync({ ...theirs, sectors: [...theirs.sectors] });
    expect(camera.position).toEqual(before);
  });

  it("leaves a room someone else removed for the player start", () => {
    const camera = new SceneCamera(hall);
    camera.moveTo(hall, { x: 32, y: 256 });
    const theirs = { ...hall, sectors: [], things: [playerAt(600, 600)] };
    camera.keep(theirs);
    camera.sync(theirs);
    expect(camera.position).toMatchObject({ x: 600, y: 600 });
  });
});

describe("gliding", () => {
  let frames: FrameRequestCallback[] = [];
  const runFrame = (at: number) => {
    const due = frames;
    frames = [];
    for (const frame of due) frame(at);
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    frames = [];
  });

  function stubFrames() {
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
      frames.push(frame);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {
      frames = [];
    });
    vi.spyOn(performance, "now").mockReturnValue(0);
  }

  it("goes there at once without time to glide", () => {
    const camera = new SceneCamera(hall);
    camera.glideTo({ x: 32, y: 256, angle: 90 }, 0);
    expect(camera.position).toMatchObject({ x: 32, y: 256, angle: 90 });
    expect(camera.isGliding).toBe(false);
  });

  it("passes partway along, then lands where it was sent", () => {
    stubFrames();
    const camera = new SceneCamera(hall);
    const { x, y } = camera.position;
    const seen: boolean[] = [];
    camera.subscribe(() => seen.push(camera.isGliding));
    camera.glideTo({ x: x + 100, y, angle: 0 }, 100);
    runFrame(50);
    expect(camera.position.x).toBeGreaterThan(x);
    expect(camera.position.x).toBeLessThan(x + 100);
    runFrame(100);
    expect(camera.position).toMatchObject({ x: x + 100, y });
    expect(seen).toEqual([true, true]);
    expect(camera.isGliding).toBe(false);
  });

  it("crosses the space between rooms without going back to the start", () => {
    stubFrames();
    const camera = new SceneCamera(hall);
    camera.glideTo({ x: 32, y: 256, angle: 0 }, 0);
    camera.glideTo({ x: 480, y: 256, angle: 0 }, 100);
    runFrame(50);
    camera.sync(hall);
    expect(camera.position.x).toBeGreaterThan(64);
    expect(camera.position.x).toBeLessThan(448);
    runFrame(100);
    expect(camera.position).toMatchObject({ x: 480, y: 256 });
  });

  it("gives up a glide whose room is gone", () => {
    stubFrames();
    const camera = new SceneCamera(hall);
    camera.glideTo({ x: 32, y: 256, angle: 0 }, 100);
    camera.sync({ ...hall, sectors: [] });
    expect(camera.isGliding).toBe(false);
  });

  it("stops when the camera is moved by hand", () => {
    stubFrames();
    const camera = new SceneCamera(hall);
    camera.glideTo({ ...camera.position, x: camera.position.x + 100 }, 100);
    runFrame(50);
    camera.moveTo(hall, { x: 32, y: 256 });
    runFrame(100);
    expect(camera.position).toMatchObject({ x: 32, y: 256 });
    expect(camera.isGliding).toBe(false);
  });
});

function playerAt(x: number, y: number): Thing {
  return { id: "start", kind: "player", x, y, angle: 0 };
}
