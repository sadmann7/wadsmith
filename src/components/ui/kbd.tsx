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
  const hint = useShortcutHint(keys);
  const apple = useShortcutHint("mod").ariaKeyshortcuts === "Meta";
  const parts = hint.ariaKeyshortcuts ? hint.ariaKeyshortcuts.split("+") : [];
  return (
    <KbdGroup translate="no" {...props}>
      {parts.map((part) => (
        <Kbd key={part} aria-hidden="true">
          {formatShortcut(part, apple).replace(/[⁦⁩]/g, "")}
        </Kbd>
      ))}
      <span className="sr-only">
        {parts.map((part) => (apple && appleNames[part]) || part).join(" ")}
      </span>
    </KbdGroup>
  );
}

export { Kbd, KbdGroup, KbdShortcut };
