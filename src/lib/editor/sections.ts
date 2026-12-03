import { createLocalStorage } from "@ui-sdk/core";

export type SectionStates = Readonly<Record<string, boolean>>;

const savedSections = createLocalStorage("wadsmith:sections");
// Where Advanced was kept before every section remembered its state.
const savedAdvanced = createLocalStorage("wadsmith:advanced");
const listeners = new Set<() => void>();
const noSections: SectionStates = {};
let cached: { text: string | null; states: SectionStates } = {
  text: null,
  states: noSections,
};

export function parseSections(
  text: string | null,
  advanced: string | null = null,
): SectionStates {
  let saved: unknown = null;
  try {
    saved = JSON.parse(text ?? "null");
  } catch {
    saved = null;
  }
  const states: Record<string, boolean> =
    typeof saved === "object" && saved !== null && !Array.isArray(saved)
      ? Object.fromEntries(
          Object.entries(saved).filter(
            (entry): entry is [string, boolean] =>
              typeof entry[1] === "boolean",
          ),
        )
      : {};
  if (!("advanced" in states) && advanced !== null) {
    states.advanced = advanced === "open";
  }
  return states;
}

export function getSections() {
  const text = savedSections.get();
  if (text !== cached.text || cached.states === noSections) {
    cached = { text, states: parseSections(text, savedAdvanced.get()) };
  }
  return cached.states;
}

export function getIsSectionOpen(
  states: SectionStates,
  id: string,
  defaultOpen: boolean,
) {
  return states[id] ?? defaultOpen;
}

export function setSectionOpen(id: string, open: boolean) {
  const states = { ...getSections(), [id]: open };
  const text = JSON.stringify(states);
  savedSections.set(text);
  cached = { text: savedSections.get(), states };
  for (const listener of listeners) listener();
}

export function subscribeSections(listener: () => void) {
  listeners.add(listener);
  const stop = savedSections.subscribe(listener);
  return () => {
    listeners.delete(listener);
    stop();
  };
}

export function getServerSections() {
  return noSections;
}
