import * as React from "react";

import type { ThingTab } from "@/components/editor/thing-library";

interface UseThingPanelOptions {
  isPlacing: boolean;
  getDefaultTab: () => ThingTab;
  onPlace: () => void;
  onClose: () => void;
}

export function useThingPanel({
  isPlacing,
  getDefaultTab,
  onPlace,
  onClose,
}: UseThingPanelOptions) {
  const [isOpen, setIsOpen] = React.useState(true);
  const [wasPlacing, setWasPlacing] = React.useState(isPlacing);
  const [query, setQuery] = React.useState("");
  const [tab, setTab] = React.useState<ThingTab | null>(() =>
    isPlacing ? getDefaultTab() : null,
  );
  const searchRef = React.useRef<HTMLInputElement>(null);
  if (isPlacing !== wasPlacing) {
    setWasPlacing(isPlacing);
    if (isPlacing) {
      setIsOpen(true);
      if (tab === null) setTab(getDefaultTab());
    }
  }
  const isShown = isPlacing && isOpen;

  const close = () => {
    setIsOpen(false);
    onClose();
  };

  const toggle = () => {
    if (isShown) {
      close();
      return;
    }
    if (!isPlacing) onPlace();
    setIsOpen(true);
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  return {
    isShown,
    query,
    tab: tab ?? getDefaultTab(),
    searchRef,
    setQuery,
    setTab,
    close,
    toggle,
  };
}
