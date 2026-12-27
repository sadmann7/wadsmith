"use client";

import Link from "next/link";
import * as React from "react";

import { pathOf } from "@/lib/episodes/routes";
import { readSavedMap, type SavedMap } from "@/lib/episodes/saved-map";

import type { SavedMapPlan } from "./saved-map-plan";

import { landingButton } from "./landing-button";
import { PlayIcon } from "./landing-icons";
import { usePlayer } from "./map-player";

export function HeroActions() {
  const { title, play } = usePlayer();
  const [saved, setSaved] = React.useState<SavedMap | null>();
  const [Plan, setPlan] = React.useState<typeof SavedMapPlan | null>(null);

  React.useLayoutEffect(() => {
    const root = document.documentElement;
    if (root.dataset.savedMap !== "none") root.dataset.savedMap = "checking";
    let isLive = true;
    readSavedMap()
      .catch(() => null)
      .then(async (found) => {
        if (!isLive) return;
        setSaved(found);
        if (!found) return;
        const part = await import("./saved-map-plan");
        if (isLive) setPlan(() => part.SavedMapPlan);
      })
      .catch((error: unknown) => console.error(error));
    return () => {
      isLive = false;
      delete root.dataset.savedMap;
    };
  }, []);

  React.useLayoutEffect(() => {
    if (saved !== undefined) document.documentElement.dataset.savedMap = "none";
  }, [saved]);

  return (
    <>
      <div className="hero-actions min-h-[196px] md:min-h-[176px]">
        {saved ? (
          <>
            <div className="mb-4 grid max-w-[440px] grid-cols-[96px_minmax(0,1fr)] items-center gap-5 md:mb-5 md:grid-cols-[132px_minmax(0,1fr)]">
              <div className="h-16 bg-map-bg p-2 md:h-[104px] md:p-3">
                {Plan ? <Plan map={saved.map} /> : null}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[21px] font-semibold">
                  {saved.name}
                </p>
                <p className="text-muted-foreground">Saved in this browser</p>
              </div>
            </div>
            <div className="flex gap-3 max-md:flex-col">
              <Link
                prefetch={false}
                href={pathOf({
                  kind: "map",
                  id: saved.episodeId,
                  slot: saved.slot,
                })}
                className={landingButton()}
              >
                Continue your map
              </Link>
              <button
                type="button"
                className={landingButton({ variant: "outlined" })}
                onClick={play}
              >
                <PlayIcon />
                Play {title}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex gap-3 max-md:flex-col">
              <button
                type="button"
                className={landingButton({ className: "md:hidden" })}
                onClick={play}
              >
                <PlayIcon />
                Play this map
              </button>
              <Link
                prefetch={false}
                href="/editor"
                className={landingButton({ variant: "filledOnDesktop" })}
              >
                Open the editor
              </Link>
              <button
                type="button"
                className={landingButton({
                  variant: "outlined",
                  className: "max-md:hidden",
                })}
                onClick={play}
              >
                <PlayIcon />
                Play this map
              </button>
            </div>
            <p className="mt-5 text-muted-foreground">
              Free. No account needed.
            </p>
          </>
        )}
      </div>
    </>
  );
}
