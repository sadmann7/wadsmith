"use client";

import * as React from "react";

import { pathOf } from "@/lib/episodes/routes";
import { readSavedMap, type SavedMap } from "@/lib/episodes/saved-map";

import type { SavedMapPlan } from "./saved-map-plan";

import { EditorLink } from "./editor-link";
import { landingButton, textLink } from "./landing-button";

export function HeroActions() {
  const [saved, setSaved] = React.useState<SavedMap | null>();
  const [Plan, setPlan] = React.useState<typeof SavedMapPlan | null>(null);

  React.useLayoutEffect(() => {
    const root = document.documentElement;
    if (root.dataset.savedMap !== "none") root.dataset.savedMap = "checking";
    let isLive = true;
    const check = () =>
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
    // Back can bring the page as it was before the editor saved.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void check();
    };
    void check();
    window.addEventListener("pageshow", onPageShow);
    return () => {
      isLive = false;
      window.removeEventListener("pageshow", onPageShow);
      delete root.dataset.savedMap;
    };
  }, []);

  React.useLayoutEffect(() => {
    if (saved === undefined) return;
    document.documentElement.dataset.savedMap = saved ? "found" : "none";
  }, [saved]);

  return (
    <div className="hero-actions">
      {saved ? (
        <>
          <div className="my-6 grid grid-cols-[128px_minmax(0,1fr)] items-center gap-4 md:my-8">
            <div className="h-20">{Plan ? <Plan map={saved.map} /> : null}</div>
            <div>
              <p className="truncate text-[21px] font-semibold">{saved.name}</p>
              <p className="text-muted-foreground">Saved in this browser</p>
            </div>
          </div>
          <div className="flex gap-2 max-md:flex-col">
            <EditorLink
              href={pathOf({
                kind: "map",
                id: saved.episodeId,
                slot: saved.slot,
              })}
              className={landingButton()}
            >
              Continue your map
            </EditorLink>
            <EditorLink
              href="/editor?new"
              className={landingButton({ variant: "outlined" })}
            >
              Start a new map
            </EditorLink>
          </div>
        </>
      ) : (
        <>
          <EditorLink
            href="/editor"
            className={landingButton({ className: "mt-8 max-md:hidden" })}
          >
            Open the editor
          </EditorLink>
          <EditorLink
            href="/editor"
            className={`${textLink} mt-2 inline-block md:hidden`}
          >
            Open the editor
          </EditorLink>
          <p className="mt-4 text-muted-foreground max-md:hidden">
            Free. No account needed.
          </p>
        </>
      )}
    </div>
  );
}
