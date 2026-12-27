export const databaseName = "wadsmith";

export interface SavedMap {
  episodeId: string;
  slot: string;
  name: string;
  map: unknown;
}

export interface SavedMapRecord {
  projectId: string;
  slot: string;
  editedAt: number;
  mapRevision: number;
  edited?: boolean;
  cloud?: unknown;
  map: { name?: string };
}

// Reads what the editor saved without opening its store, which would create
// the first episode's database and ask the browser to keep it.
export async function readSavedMap() {
  const database = await openExisting();
  if (!database) return null;
  try {
    return latestEdited(await readMaps(database));
  } finally {
    database.close();
  }
}

// Maps saved before edits were marked have only their revision to go by, and
// a shared map's also counts edits other people made.
export function latestEdited(records: SavedMapRecord[]): SavedMap | null {
  const latest = records
    .filter(
      (record) => record.edited || (record.mapRevision > 0 && !record.cloud),
    )
    .toSorted((a, b) => b.editedAt - a.editedAt)
    .at(0);
  return latest
    ? {
        episodeId: latest.projectId,
        slot: latest.slot,
        name: latest.map.name ?? "Untitled map",
        map: latest.map,
      }
    : null;
}

function openExisting() {
  return new Promise<IDBDatabase | null>((resolve) => {
    const request = indexedDB.open(databaseName);
    // Only a database that doesn't exist yet needs an upgrade here.
    request.addEventListener("upgradeneeded", () =>
      request.transaction?.abort(),
    );
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => resolve(null));
  });
}

function readMaps(database: IDBDatabase) {
  return new Promise<SavedMapRecord[]>((resolve, reject) => {
    const request = database.transaction("maps").objectStore("maps").getAll();
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}
