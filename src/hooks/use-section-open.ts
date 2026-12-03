import * as React from "react";

import {
  getIsSectionOpen,
  getSections,
  getServerSections,
  setSectionOpen,
  subscribeSections,
} from "@/lib/editor/sections";

export function useSectionOpen(id: string, defaultOpen = true) {
  const states = React.useSyncExternalStore(
    subscribeSections,
    getSections,
    getServerSections,
  );
  const isOpen = getIsSectionOpen(states, id, defaultOpen);
  const setIsOpen = (open: boolean) => setSectionOpen(id, open);
  return [isOpen, setIsOpen] as const;
}
