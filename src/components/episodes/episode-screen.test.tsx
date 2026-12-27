// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defined } from "@/lib/defined";
import {
  createMapEntry,
  lastMapKey,
  prepareEpisodes,
} from "@/lib/episodes/episode-data";
import {
  createMemoryStore,
  openEpisodeStore,
} from "@/lib/episodes/episode-store";
import { convertToGraph } from "@/lib/graph/model";
import { addNote, nextId } from "@/lib/map/edit";
import { storedMap } from "@/lib/map/storage";
import { testMap } from "@/lib/map/test-map";

vi.mock("@/lib/episodes/episode-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/episodes/episode-store")>()),
  openEpisodeStore: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const converted = convertToGraph(testMap);
if (!("map" in converted)) throw new Error(converted.problem);
const noted = addNote(converted.map, { x: 12, y: 12 }, "check light");

let root: Root | null = null;

// The editor keeps the first store it opens.
const store = createMemoryStore();
vi.mocked(openEpisodeStore).mockResolvedValue(store);

const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a map's edit link opened with graph sharing off", () => {
  it("brings back a deleted note on undo, and makes ids as an unshared map does", async () => {
    vi.stubEnv("NEXT_PUBLIC_ROOMS_URL", "wss://rooms.test");
    vi.stubEnv("NEXT_PUBLIC_GRAPH_SHARING", undefined);
    vi.stubGlobal("fetch", async (address: string) =>
      address.startsWith("https://rooms.test/maps/")
        ? Response.json({ revision: 1, map: storedMap(noted) })
        : new Response(null, { status: 404 }),
    );
    const id = "e".repeat(16);
    window.history.replaceState(null, "", `/shared/${id}#${"f".repeat(48)}`);
    await open(() => expect(button("Playtest actions")).toBeTruthy());
    const notes = async () => {
      const [episode] = await store.listEpisodes();
      const maps = await store.listMaps(episode.id);
      return defined(maps.find((entry) => entry.cloud?.id === id)).map.notes;
    };
    expect(await notes()).toEqual(noted.notes);
    expect.soft(nextId("v", [])).toBe("v1");

    await click(button("Playtest actions"));
    const items = document.querySelectorAll<HTMLElement>('[role="menuitem"]');
    await click(
      [...items].find((item) => item.textContent?.startsWith("Playtest notes")),
    );
    await click(button("Delete note: check light"));
    expect(await notes()).toBeUndefined();
    await click(
      document.querySelector<HTMLElement>(
        '[role="dialog"] button[aria-label="Close"]',
      ),
    );
    await click(button("Undo"));
    expect(await notes()).toEqual(noted.notes);
  }, 60_000);
});

describe("the editor opened from the landing page", () => {
  it("asks for a new map when no map was open last", async () => {
    await prepareEpisodes(store);
    await store.setSetting(lastMapKey, null);
    window.history.replaceState(null, "", "/editor?new");
    await open(() =>
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
        "New map",
      ),
    );
    expect(button("Playtest actions")).toBeNull();
  }, 60_000);

  it("holds Back to the landing page while the last edit isn't saved", async () => {
    const { episodeId } = await prepareEpisodes(store);
    const entry = createMapEntry(episodeId, "MAP09", structuredClone(noted));
    await store.putMap(entry);
    await store.setSetting(lastMapKey, entry.id);
    window.history.replaceState(null, "", "/editor");
    await open(() => expect(button("Playtest actions")).toBeTruthy());
    const path = location.pathname;
    const onNext = vi.fn();
    window.addEventListener("popstate", onNext);
    const back = () =>
      React.act(async () => {
        window.history.replaceState(null, "", "/");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });

    const saving = vi.spyOn(store, "updateMap");
    saving.mockRejectedValue(new Error("full"));
    await click(button("Playtest actions"));
    const items = document.querySelectorAll<HTMLElement>('[role="menuitem"]');
    await click(
      [...items].find((item) => item.textContent?.startsWith("Playtest notes")),
    );
    await click(button("Delete note: check light"));
    await back();
    expect(onNext).not.toHaveBeenCalled();
    expect(location.pathname).toBe(path);
    expect(document.body.textContent).toContain(
      "Your latest changes aren't saved",
    );

    await click(
      [...document.querySelectorAll("button")].find(
        (item) => item.textContent === "Leave without saving",
      ),
    );
    await back();
    expect(onNext).toHaveBeenCalled();
    window.removeEventListener("popstate", onNext);
    saving.mockRestore();
  }, 60_000);
});

async function open(check: () => void) {
  const { EpisodeScreen } = await import("./episode-screen");
  await import("@/components/editor/editor-screen");
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await React.act(async () => root?.render(<EpisodeScreen />));
  await vi.waitFor(
    async () => {
      await React.act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      check();
    },
    { timeout: 20_000 },
  );
}

async function click(element: HTMLElement | null | undefined) {
  await React.act(async () => defined(element).click());
}
