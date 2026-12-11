"use client";

import { Play, X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import * as React from "react";

import { EditorLoader } from "@/components/editor-loader";
import { getIsOffline } from "@/lib/offline";

interface HomeEntryProps {
  children: React.ReactNode;
}

export function HomeEntry({ children }: HomeEntryProps) {
  const params = useSearchParams();
  const pathname = usePathname();
  // The editor owns history after launch and drops the query when opening a map.
  const [isEditor] = React.useState(
    () => params.has("editor") || getIsOffline(),
  );

  React.useEffect(() => {
    if (isEditor && pathname === "/" && !params.has("editor")) {
      history.replaceState(null, "", "/?editor");
    }
  }, [isEditor, pathname, params]);

  return isEditor ? <EditorLoader /> : children;
}

interface HomeMoments {
  mountAll(root: HTMLElement): Promise<unknown>;
  unmountAll(root: HTMLElement): void;
}

interface MapSectionProps {
  children: React.ReactNode;
}

export function MapSection({ children }: MapSectionProps) {
  const section = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    const main = section.current?.parentElement;
    if (!main) return;
    const root = document.documentElement;
    const url = "/home/moments/moments.js";
    const moments: Promise<HomeMoments> = import(
      /* turbopackIgnore: true */ url
    );
    const mounted = moments
      .then(async (module) => {
        await module.mountAll(main);
        return module;
      })
      .catch(() => null);
    root.classList.add("m-enter");
    root.dataset.type = "software";
    return () => {
      void mounted.then((module) => {
        if (!main.isConnected) module?.unmountAll(main);
      });
      root.classList.remove("m-enter");
      delete root.dataset.type;
    };
  }, []);

  return (
    <section ref={section} className="inside" data-moment="giant-type-pass">
      {children}
    </section>
  );
}

export function Demo() {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const video = React.useRef<HTMLVideoElement>(null);

  function play() {
    dialog.current?.showModal();
    void video.current?.play().catch(() => {});
  }

  return (
    <>
      <button className="watch" type="button" onClick={play}>
        <span>
          <Play size={19} fill="currentColor" aria-hidden />
        </span>
        Watch demo <small>0:11</small>
      </button>
      <dialog
        ref={dialog}
        aria-label="Ember Keep demo"
        onClose={() => video.current?.pause()}
      >
        <button
          type="button"
          aria-label="Close demo"
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden />
        </button>
        <video
          ref={video}
          src="/home/ember-keep.mp4"
          controls
          playsInline
          muted
          preload="none"
          aria-label="Selecting an imp in the editor, switching to split view and playing Ember Keep"
        />
      </dialog>
    </>
  );
}
