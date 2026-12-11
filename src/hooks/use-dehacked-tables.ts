import * as React from "react";

import type { DehackedTables } from "@/lib/map/dehacked-tables";

import { loadDehackedTables, loadedDehackedTables } from "@/lib/engine/iwad";

// The engine's DeHackEd tables, or null until they've loaded. They're only
// fetched once something needs them.
export function useDehackedTables(isNeeded: boolean) {
  const [tables, setTables] = React.useState<DehackedTables | null>(
    loadedDehackedTables,
  );
  React.useEffect(() => {
    if (!isNeeded || tables) return;
    let active = true;
    loadDehackedTables()
      .then((next) => {
        if (active) setTables(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isNeeded, tables]);
  return tables;
}
