import * as React from "react";

import type { TextureNames } from "@/lib/map/textures";

import {
  getIsBundledGame,
  type Iwad,
  loadIwad,
  onIwadChange,
} from "@/lib/engine/iwad";

// The IWAD in use, or null until it has loaded. Changing it reloads here.
export function useIwad() {
  const [iwad, setIwad] = React.useState<Iwad | null>(null);
  React.useEffect(() => {
    let active = true;
    // A slow load that finishes after a change must not undo the change.
    let run = 0;
    const load = () => {
      const current = ++run;
      loadIwad()
        .then((next) => {
          if (active && current === run) setIwad(next);
        })
        .catch(() => {});
    };
    load();
    const stop = onIwadChange(load);
    return () => {
      active = false;
      stop();
    };
  }, []);
  return iwad;
}

export interface GameFiles {
  iwad: Iwad | null;
  bundledNames: TextureNames | null;
}

// The bundled Freedoom with nothing added is known without its file, so it
// isn't downloaded here; any other game is loaded as useIwad loads it.
export function useGameFiles(): GameFiles {
  const [files, setFiles] = React.useState<GameFiles>({
    iwad: null,
    bundledNames: null,
  });
  React.useEffect(() => {
    let active = true;
    let run = 0;
    const load = async () => {
      const current = ++run;
      const isBundled = await getIsBundledGame().catch(() => false);
      if (!active || current !== run) return;
      if (isBundled) {
        const names = await import("@/lib/map/freedoom-names").catch(
          () => null,
        );
        if (!active || current !== run) return;
        if (names) {
          setFiles({ iwad: null, bundledNames: names.bundledNames });
          return;
        }
      }
      const iwad = await loadIwad().catch(() => null);
      if (active && current === run && iwad) {
        setFiles({ iwad, bundledNames: null });
      }
    };
    void load();
    const stop = onIwadChange(() => void load());
    return () => {
      active = false;
      stop();
    };
  }, []);
  return files;
}
