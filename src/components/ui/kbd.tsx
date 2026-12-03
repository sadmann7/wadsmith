import { formatShortcut } from "@ui-sdk/core";
import { useShortcutHint } from "@ui-sdk/react/shortcuts";
import * as React from "react";

import { cn } from "@/lib/cn";

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-[3px] border-0 bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none [&_svg:not([class*='size-'])]:size-3",
        className,
      )}
      {...props}
    />
  );
}

function KbdGroup({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1 border-0 p-0", className)}
      {...props}
    />
  );
}

const appleNames: Record<string, string> = {
  Meta: "Command",
  Alt: "Option",
};

interface KbdShortcutProps extends Omit<
  React.ComponentProps<"kbd">,
  "children"
> {
  keys: string;
}

function KbdShortcut({ keys, ...props }: KbdShortcutProps) {
  const { apple, parts, caps } = useKeyCaps(keys);
  return (
    <KbdGroup translate="no" {...props}>
      {caps.map((cap, index) => (
        <Kbd key={parts[index]} aria-hidden="true">
          {cap}
        </Kbd>
      ))}
      <span className="sr-only">
        {parts.map((part) => (apple && appleNames[part]) || part).join(" ")}
      </span>
    </KbdGroup>
  );
}

interface KbdTextProps {
  keys: string;
}

function KbdText({ keys }: KbdTextProps) {
  const { apple, caps } = useKeyCaps(keys);
  return caps.join(apple ? "" : " ");
}

const glyphs: Record<string, string> = {
  Shift: "⇧",
  Enter: "↵",
  Backspace: "⌫",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

function useKeyCaps(keys: string) {
  const hint = useShortcutHint(keys);
  const apple = useShortcutHint("mod").ariaKeyshortcuts === "Meta";
  const parts = hint.ariaKeyshortcuts ? hint.ariaKeyshortcuts.split("+") : [];
  return {
    apple,
    parts,
    caps: parts.map((part) =>
      ((!apple && glyphs[part]) || formatShortcut(part, apple)).replace(
        /[\u2066\u2069]/g,
        "",
      ),
    ),
  };
}

export { Kbd, KbdGroup, KbdShortcut, KbdText };
