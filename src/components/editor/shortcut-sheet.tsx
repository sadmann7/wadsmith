import { ariaKeyshortcuts, formatShortcut } from "@ui-sdk/core";
import { ChevronDown, Search } from "lucide-react";
import * as React from "react";

import {
  Dialog,
  DialogBackdrop,
  DialogCloseButton,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Kbd, KbdShortcut } from "@/components/ui/kbd";
import {
  Select,
  SelectCheck,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Toggle, ToggleGroup } from "@/components/ui/toggle";
import { useEditorKeys } from "@/hooks/use-editor-keys";
import {
  bindingProblem,
  bindKeys,
  getSavedKeys,
  type Keymap,
  type KeyPreset,
  keyPresets,
  keysFromEvent,
  saveKeys,
} from "@/lib/editor/keymap";
import { type EditorShortcut, editorShortcuts } from "@/lib/editor/shortcuts";

interface Key {
  shortcut?: string;
  text?: string;
  spoken?: string;
  action?: string;
}
interface Shortcut {
  keys: Key[];
  does: string;
  name?: EditorShortcut;
}
interface Group {
  id: string;
  label: string;
  title: string;
  items: Shortcut[];
}

type TableEntry = (typeof editorShortcuts)[EditorShortcut];

const presetItems = (Object.keys(keyPresets) as KeyPreset[]).map((value) => ({
  value,
  label: keyPresets[value].label,
}));

const allGroups = "all";

interface ShortcutSheetProps {
  onClose: () => void;
}

export function ShortcutSheet({ onClose }: ShortcutSheetProps) {
  const keymap = useEditorKeys();
  const [preset, setPreset] = React.useState(() => getSavedKeys().preset);
  const [binding, setBinding] = React.useState<EditorShortcut | null>(null);
  const [status, setStatus] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [shownGroup, setShownGroup] = React.useState(allGroups);
  const search = React.useRef<HTMLInputElement>(null);

  const groups = shortcutGroups(keymap);
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = groups
    .filter((group) => shownGroup === allGroups || group.id === shownGroup)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        words.every((word) => searchText(group, item).includes(word)),
      ),
    }))
    .filter((group) => group.items.length > 0);
  const count = shown.reduce((sum, group) => sum + group.items.length, 0);

  const choosePreset = (next: KeyPreset) => {
    setPreset(next);
    saveKeys({ preset: next, keys: {} });
    setStatus(`Using the ${keyPresets[next].label} keys.`);
  };

  const capture = (event: React.KeyboardEvent, name: EditorShortcut) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      setBinding(null);
      setStatus("");
      return;
    }
    const pressed = keysFromEvent(
      event.nativeEvent,
      ariaKeyshortcuts("mod") === "Meta",
    );
    if (!pressed) return;
    if ("problem" in pressed) {
      setStatus(pressed.problem);
      return;
    }
    const problem = bindingProblem(name, pressed.keys);
    if (problem) {
      setStatus(problem);
      return;
    }
    const { saved, taken } = bindKeys(getSavedKeys(), name, pressed.keys);
    saveKeys(saved);
    setBinding(null);
    const what = editorShortcuts[name].description;
    setStatus(
      taken.length > 0
        ? `${what}: ${formatShortcut(pressed.keys)}, taken from ${taken
            .map((other) => editorShortcuts[other].description)
            .join(" and ")}.`
        : `${what}: ${formatShortcut(pressed.keys)}.`,
    );
  };

  const unbind = (name: EditorShortcut) => {
    saveKeys(bindKeys(getSavedKeys(), name, "").saved);
    setBinding(null);
    setStatus(`${editorShortcuts[name].description}: no key.`);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop />
      <DialogContent
        initialFocus={() => search.current}
        className="h-[640px] w-[640px]"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 py-3 pr-4 pl-5">
          <DialogTitle className="text-lg font-semibold">
            Keyboard shortcuts
          </DialogTitle>
          <div className="flex items-center gap-1">
            <Select
              value={preset}
              items={presetItems}
              onValueChange={(next) => {
                if (next) choosePreset(next);
              }}
            >
              <div className="flex items-center gap-1.5">
                <SelectLabel>Keys</SelectLabel>
                <SelectTrigger className="min-h-7 border-transparent bg-transparent px-1.5 shadow-none hover:not-disabled:bg-accent">
                  <SelectValue />
                  <ChevronDown
                    size={12}
                    aria-hidden="true"
                    className="text-muted-foreground"
                  />
                </SelectTrigger>
              </div>
              <SelectContent>
                {presetItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                    <SelectCheck />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DialogCloseButton />
          </div>
        </header>
        <div className="grid shrink-0 gap-3 border-b border-border px-5 pb-3">
          <InputGroup className="h-9">
            <InputGroupAddon>
              <Search size={15} aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              className="[&::-webkit-search-cancel-button]:appearance-none"
              aria-label="Search shortcuts"
              placeholder="Search shortcuts"
              ref={search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText>
                {count === total
                  ? `${total} shortcuts`
                  : `${count} of ${total}`}
              </InputGroupText>
            </InputGroupAddon>
          </InputGroup>
          <ToggleGroup
            aria-label="Show"
            deselectable={false}
            className="flex flex-wrap gap-1"
            value={[shownGroup]}
            onValueChange={(next) => {
              if (next[0]) setShownGroup(next[0]);
            }}
          >
            {[{ id: allGroups, label: "All" }, ...groups].map((group) => (
              <Toggle
                key={group.id}
                value={group.id}
                className="min-h-6 rounded-full px-2.5 text-sm hover:text-foreground aria-pressed:bg-primary/15 aria-pressed:font-medium aria-pressed:text-primary"
              >
                {group.label}
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {shown.length === 0 ? (
            <p className="m-0 px-2 py-10 text-center text-sm text-muted-foreground">
              No shortcuts match “{query.trim()}”.
            </p>
          ) : null}
          {shown.map((group) => (
            <section key={group.id} aria-labelledby={`shortcuts-${group.id}`}>
              <h3
                id={`shortcuts-${group.id}`}
                className="sticky top-0 z-1 m-0 bg-card px-2 pt-4 pb-1.5 text-xs font-medium text-muted-foreground"
              >
                {group.title}
              </h3>
              <dl className="m-0">
                {group.items.map((item) => (
                  <div
                    key={item.does}
                    data-binding={
                      item.name && binding === item.name ? "" : undefined
                    }
                    className="group flex min-h-8 items-center justify-between gap-4 rounded-sm px-2 py-1 hover:bg-accent/60 data-[binding]:ring-1 data-[binding]:ring-primary data-[binding]:ring-inset"
                  >
                    <dt className="text-sm text-foreground">{item.does}</dt>
                    <dd className="m-0 flex shrink-0 items-center gap-2">
                      {item.name ? (
                        <KeyButton
                          name={item.name}
                          keys={item.keys}
                          binding={binding === item.name}
                          onStart={() => {
                            setBinding(item.name ?? null);
                            setStatus(
                              "Press the new keys, Esc to keep the old ones, or Delete for none.",
                            );
                          }}
                          onCapture={capture}
                          onUnbind={unbind}
                          onCancel={() => setBinding(null)}
                        />
                      ) : (
                        <Keys keys={item.keys} />
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-2.5 text-xs text-muted-foreground">
          <p role="status" className="m-0 min-w-0">
            {status ||
              "Click a shortcut's keys to change them. Walking goes by key position."}
          </p>
          <button
            type="button"
            className="shrink-0 rounded-xs px-1 py-0.5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            onClick={() => choosePreset(preset)}
          >
            Reset all keys
          </button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function searchText(group: Group, item: Shortcut) {
  return [
    group.title,
    item.does,
    ...item.keys.flatMap((entry) => [
      entry.text,
      entry.spoken,
      entry.action,
      entry.shortcut && ariaKeyshortcuts(entry.shortcut).replaceAll("+", " "),
      entry.shortcut && formatShortcut(entry.shortcut),
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

interface KeyButtonProps {
  name: EditorShortcut;
  keys: Key[];
  binding: boolean;
  onStart: () => void;
  onCapture: (event: React.KeyboardEvent, name: EditorShortcut) => void;
  onUnbind: (name: EditorShortcut) => void;
  onCancel: () => void;
}

function KeyButton({
  name,
  keys,
  binding,
  onStart,
  onCapture,
  onUnbind,
  onCancel,
}: KeyButtonProps) {
  const label = keys
    .map((entry) =>
      entry.shortcut
        ? ariaKeyshortcuts(entry.shortcut).replaceAll("+", " ")
        : (entry.spoken ?? entry.text),
    )
    .join(" ");
  return (
    <>
      {binding ? null : (
        <span
          aria-hidden="true"
          className="text-xs text-muted-foreground opacity-0 group-hover:opacity-100"
        >
          Change
        </span>
      )}
      <button
        type="button"
        aria-label={
          binding
            ? `Press new keys for ${editorShortcuts[name].description}`
            : `${label || "No key"}, change the keys for ${editorShortcuts[name].description}`
        }
        className="-m-0.5 rounded-[4px] p-0.5 focus-visible:outline-2 focus-visible:outline-ring"
        onClick={() => {
          if (!binding) onStart();
        }}
        onBlur={() => {
          if (binding) onCancel();
        }}
        onKeyDown={(event) => {
          if (!binding) return;
          if (event.key === "Tab") {
            onCancel();
            return;
          }
          if (
            (event.key === "Delete" || event.key === "Backspace") &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey
          ) {
            event.preventDefault();
            event.stopPropagation();
            onUnbind(name);
            return;
          }
          onCapture(event, name);
        }}
      >
        {binding ? (
          <span className="block py-0.5 text-xs text-primary">
            Press the new keys · Esc to cancel
          </span>
        ) : keys[0] ? (
          <KeyCap entry={keys[0]} />
        ) : (
          <Kbd>None</Kbd>
        )}
      </button>
    </>
  );
}

interface KeysProps {
  keys: Key[];
}

function Keys({ keys }: KeysProps) {
  return keys.map((entry, index) => (
    <span key={keyId(entry)} className="flex items-center gap-1.5">
      {index > 0 ? (
        <span className="text-xs text-muted-foreground/70">or</span>
      ) : null}
      <KeyCap entry={entry} />
    </span>
  ));
}

interface KeyCapProps {
  entry: Key;
}

function KeyCap({ entry }: KeyCapProps) {
  const caps = entry.shortcut ? (
    <KbdShortcut keys={entry.shortcut} />
  ) : entry.text ? (
    <Kbd>
      <span aria-hidden="true">{entry.text}</span>
      {entry.spoken ? <span className="sr-only">{entry.spoken}</span> : null}
    </Kbd>
  ) : null;
  if (!entry.action) return caps;
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground">
      {caps}
      {entry.action}
    </span>
  );
}

function keyId(entry: Key) {
  return [entry.shortcut, entry.text, entry.action].join("|");
}

function chord(shortcut: string): Key {
  return { shortcut };
}

const backspace = chord("backspace");

function shortcutGroups(keymap: Keymap): Group[] {
  return [
    {
      id: "editor",
      label: "Editor",
      title: "Editor",
      items: tableRows(keymap, (item) => !("area" in item)),
    },
    {
      id: "map",
      label: "Map",
      title: "Map",
      items: [
        ...tableRows(keymap, (item) => "area" in item && item.area === "map"),
        {
          keys: [key("Arrows")],
          does: "Nudge the selection, with Shift for 8 steps",
        },
        {
          keys: [gesture("alt", "arrows")],
          does: "Pick the nearest of what the mode works on in that direction: a corner, a room or door, a wall, or a thing or switch",
        },
        {
          keys: [gesture("shift", "click")],
          does: "Add a corner, a wall, a thing or a room to the selection",
        },
        {
          keys: [mouse("drag")],
          does: "Move what's under the pointer: a thing, a corner, a wall, or a room with what stands in it. A room snaps to a wall it comes near and joins the room there, and can't land over another. Esc puts it back",
        },
        {
          keys: [gesture("alt", "drag")],
          does: "Copy a room with what stands in it",
        },
        {
          keys: [mouse("drag"), gesture("shift", "drag")],
          does: "From empty space, or anywhere with Shift, select what a box holds, with Shift to add and Ctrl or ⌘ to take away",
        },
        {
          keys: [gesture("space", "drag"), mouse("middle-drag")],
          does: "Pan the map, as a trackpad's two-finger scroll does too",
        },
        {
          keys: [mouse("wheel")],
          does: "Zoom at the pointer, as a trackpad pinch does too",
        },
        {
          keys: [key("Page Up"), key("Page Down")],
          does: "Raise or lower the floor of the selected rooms, or the room under the pointer, with Shift for 3 steps",
        },
        {
          keys: [key("Home"), key("End")],
          does: "Raise or lower their ceiling",
        },
        {
          keys: [gesture("alt", "Page Up"), gesture("alt", "Page Down")],
          does: "Brighten or darken them",
        },
        { keys: [chord("mod+c")], does: "Copy the selected rooms and things" },
        { keys: [chord("mod+x")], does: "Cut them" },
        { keys: [chord("mod+v")], does: "Paste at the pointer" },
        {
          keys: [backspace],
          does: "Delete the selection, or take out the selected corners",
        },
        {
          keys: [key("Insert"), mouse("double-click")],
          does: "Add a corner on the wall under the pointer",
        },
        {
          keys: [key("Insert")],
          does: "Place the chosen thing at the pointer, in thing mode",
        },
        {
          keys: [key("1–9", "1 to 9")],
          does: "Select a saved group, with Shift to add it to the selection",
        },
        { keys: [chord("alt+1")], does: "Save the selection as group 1" },
        { keys: [key("0")], does: "Reset the zoom" },
        { keys: [key("C")], does: "Wire the focused switch to a door" },
        { keys: [chord("shift+f10")], does: "Open the menu for the selection" },
      ],
    },
    {
      id: "drawing",
      label: "Drawing",
      title: "Drawing a room or line",
      items: [
        { keys: [key("Enter")], does: "Close the room or finish the line" },
        { keys: [backspace], does: "Remove the last corner" },
        { keys: [key("Esc")], does: "Throw away the corners so far" },
      ],
    },
    {
      id: "scene",
      label: "3D view",
      title: "3D view",
      items: [
        ...tableRows(keymap, (item) => "area" in item && item.area === "scene"),
        { keys: [key("W"), key("S")], does: "Walk forward or back" },
        { keys: [key("A"), key("D")], does: "Step sideways" },
        {
          keys: [key("←", "left"), key("→", "right")],
          does: "Turn, or move the selected walls' texture when a wall is selected",
        },
        {
          keys: [key("↑", "up"), key("↓", "down")],
          does: "Walk, or move the selected walls' texture, by 1, 8 with Shift or the grid with Ctrl or ⌘",
        },
        { keys: [key("Space"), key("C")], does: "Fly up or down" },
        {
          keys: [mouse("right-drag")],
          does: "Look around, while a right-click still opens the menu",
        },
        {
          keys: [key("Page Up"), key("Page Down")],
          does: "Raise or lower the selected surfaces by the grid, with Shift to the next height beside them and Alt for light",
        },
        {
          keys: [chord("mod+c"), chord("mod+v")],
          does: "Copy a surface's look, and paste it on another",
        },
        {
          keys: [gesture("alt", "click"), mouse("middle-click")],
          does: "Paint the copied look on, or on every picked surface when one of them is clicked",
        },
        {
          keys: [gesture("shift", "middle-click")],
          does: "Flood the copied texture along joined walls from the one clicked",
        },
        {
          keys: [chord("shift")],
          does: "While dragging a wall's texture, align the walls beside it",
        },
        {
          keys: [gesture("shift", "click")],
          does: "Pick several surfaces, which the keys and the wheel then change together",
        },
        {
          keys: [mouse("wheel")],
          does: "Raise or lower a floor or ceiling by the grid, by 1 with Shift, or change its light with Alt",
        },
        {
          keys: [key(","), key(".")],
          does: "Turn the selected thing left or right",
        },
        { keys: [gesture("alt", "arrows")], does: "Nudge the selected thing" },
        { keys: [backspace], does: "Delete the selected thing" },
        {
          keys: [key("Enter")],
          does: "Place the chosen thing in front of you",
        },
        { keys: [key("Esc")], does: "Clear the selection" },
      ],
    },
    {
      id: "playing",
      label: "Playing",
      title: "Playing",
      items: [
        { keys: [key("W"), key("A"), key("S"), key("D")], does: "Move" },
        { keys: [key("←", "left"), key("→", "right")], does: "Turn" },
        {
          keys: [key("F"), key("Ctrl")],
          does: "Fire, or click once the mouse is captured",
        },
        {
          keys: [key("Space"), key("E")],
          does: "Use doors and switches",
        },
        { keys: [key("⇧", "Shift")], does: "Run" },
        { keys: [key("Tab")], does: "Automap, or scores in a co-op game" },
        { keys: [key("N")], does: "Leave a note at this spot" },
        { keys: [key("F2")], does: "Edit this spot in the editor" },
        {
          keys: [key("Esc")],
          does: "Release the mouse, then press again to exit",
        },
      ],
    },
  ];
}

function key(text: string, spoken?: string): Key {
  return { text, spoken };
}

function gesture(shortcut: string, action: string): Key {
  return { shortcut, action };
}

function mouse(action: string): Key {
  return { action };
}

function tableRows(
  keymap: Keymap,
  include: (item: TableEntry) => boolean,
): Shortcut[] {
  return (Object.keys(editorShortcuts) as EditorShortcut[])
    .filter((name) => include(editorShortcuts[name]))
    .map((name) => ({
      name,
      keys: keymap[name] ? [chord(keymap[name])] : [],
      does: editorShortcuts[name].description,
    }));
}
