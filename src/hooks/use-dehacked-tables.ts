import * as React from "react";

import type { DehackedTables } from "@/lib/map/dehacked-tables";

import { loadDehackedTables, loadedDehackedTables } from "@/lib/engine/iwad";

const firstRetryMs = 5000;
const lastRetryMs = 5 * 60_000;

// The engine's DeHackEd tables, or null until they've loaded. They're only
// fetched once something needs them, and after a failure they're fetched
// again, less often each time.
export function useDehackedTables(isNeeded: boolean) {
  const [tables, setTables] = React.useState<DehackedTables | null>(
    loadedDehackedTables,
  );
  React.useEffect(() => {
    if (!isNeeded || tables) return;
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = firstRetryMs;
    const load = () => {
      loadDehackedTables().then(
        (next) => {
          if (active) setTables(next);
        },
        () => {
          if (!active) return;
          retry = setTimeout(load, delay);
          delay = Math.min(delay * 2, lastRetryMs);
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
