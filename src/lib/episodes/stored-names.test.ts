import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { starterMap } from "@/lib/map/starter-map";

import {
  createEpisode,
  createMapEntry,
  lastEpisodeKey,
  parseEpisodeBackup,
  serializeEpisode,
} from "./episode-data";

const why =
  "Browsers and backups already hold this name, so renaming it loses people's episodes.";

describe("names saved in browsers and backups", () => {
  it("keeps the backup format readable both ways", () => {
    const episode = createEpisode("Ashfall");
    const file = JSON.parse(
      serializeEpisode(episode, [
        createMapEntry(episode.id, "MAP01", starterMap),
      ]),
    );
    expect(file.format, why).toBe("wadsmith-project");
    expect(file.project, why).toEqual({ name: "Ashfall" });

    const old = JSON.stringify({ ...file, project: { name: "Old backup" } });
    expect(parseEpisodeBackup(old).episode.name).toBe("Old backup");
  });

  it("keeps the IndexedDB stores, index and storage keys", () => {
    const store = readFileSync(
      resolve(import.meta.dirname, "episode-store.ts"),
      "utf8",
    );
    expect(store, why).toContain('createObjectStore("projects"');
    expect(store, why).toContain('createIndex("projectId", "projectId")');
    expect(lastEpisodeKey, why).toBe("lastProject");
  });
});
