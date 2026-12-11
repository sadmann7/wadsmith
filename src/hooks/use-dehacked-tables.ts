import * as React from "react";

import type { DehackedTables } from "@/lib/map/dehacked-tables";

import { loadDehackedTables, loadedDehackedTables } from "@/lib/engine/iwad";

const retryMs = 5000;

// The engine's DeHackEd tables, or null until they've loaded. They're only
// fetched once something needs them, and fetched again after a failure.
export function useDehackedTables(isNeeded: boolean) {
  const [tables, setTables] = React.useState<DehackedTables | null>(
    loadedDehackedTables,
  );
  React.useEffect(() => {
    if (!isNeeded || tables) return;
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      loadDehackedTables().then(
        (next) => {
          if (active) setTables(next);
        },
        () => {
          if (active) retry = setTimeout(load, retryMs);
        },
      );
    };
    load();
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [isNeeded, tables]);
  return tables;
}
