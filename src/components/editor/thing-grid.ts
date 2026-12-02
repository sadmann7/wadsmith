import {
  createRovingFocus,
  definePrimitive,
  selects,
  spatialMove,
} from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";

import { defined } from "@/lib/defined";

interface ThingGridOptions {
  value?: string | null;
  onPick?: (value: string) => void;
}

interface ThingGridState {
  value: string | null;
  focused: string | null;
}

const thingGrid = definePrimitive({
  name: "thing-grid",
  options: {
    value: "value",
    onPick: "callback",
  },
  controlled: ["value"],
  state: (options: ThingGridOptions): ThingGridState => ({
    value: options.value ?? null,
    focused: null,
  }),
  sync: (options) =>
    options.value === undefined ? {} : { value: options.value },
  api: (context) => {
    const roving = createRovingFocus<ThingGridState, { value: string }>(
      context,
      {
        slot: "item",
        key: "focused",
        move: spatialMove(),
        preferred: (item) => item.key === context.store.get().value,
        claims: (state, item) =>
          state.value === null || item.key === state.value,
      },
    );
    return {
      roving,
      pick(key: string) {
        context.options().onPick?.(key);
      },
    };
  },
  slots: (slot) => ({
    root: slot({ attrs: () => ({ role: "listbox" }) }),
    item: slot<{ value: string }>({
      props: { value: "string" },
      selects: selects({
        focused: ({ key }) => [key, null],
        value: ({ key }) => [key, null],
      }),
      attrs: (state, part) => ({
        type: "button",
        role: "option",
        "aria-selected": String(state.value === part.key),
        tabindex: part.api.roving.tabIndex(state, part),
      }),
      on: {
        keydown: (event, { api, el }) => {
          api.roving.keydown(event, defined(el));
        },
        click: (_event, { api, key }) => api.pick(key),
        focus: (_event, { el }) => el?.scrollIntoView({ block: "nearest" }),
      },
      bind: (el, part) => part.api.roving.bind(el, part),
    }),
  }),
});

const parts = createParts(thingGrid, { root: "div", item: "button" });
export const ThingGrid = parts.Root;
export const ThingTile = parts.Item;
