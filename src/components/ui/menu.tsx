import * as MenuPrimitive from "@ui-sdk/react/menu";
import { useShortcutHint } from "@ui-sdk/react/shortcuts";
import * as React from "react";

import { cn } from "@/lib/cn";

import { Kbd } from "./kbd";
import { itemClass, popupClass } from "./select";

function MenuContent({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuContent>) {
  return (
    <MenuPrimitive.MenuContent
      className={cn(popupClass, className)}
      {...props}
    />
  );
}

interface MenuShortcutProps {
  keys: string;
  className?: string;
}

function MenuShortcut({ keys, className }: MenuShortcutProps) {
  const hint = useShortcutHint(keys);
  return (
    <MenuPrimitive.MenuShortcut
      render={<Kbd />}
      className={cn("ml-auto", className)}
    >
      {hint.text}
    </MenuPrimitive.MenuShortcut>
  );
}

interface MenuItemProps extends React.ComponentProps<
  typeof MenuPrimitive.MenuItem
> {
  variant?: "default" | "destructive";
}

function MenuItem({
  variant = "default",
  shortcut,
  className,
  children,
  ...props
}: MenuItemProps) {
  const ariaKeyshortcuts = useShortcutLabel(shortcut);
  return (
    <MenuPrimitive.MenuItem
      aria-keyshortcuts={ariaKeyshortcuts}
      className={cn(
        itemClass,
        variant === "destructive"
          ? "text-destructive data-[highlighted]:bg-destructive/15"
          : "data-[highlighted]:bg-accent",
        className,
      )}
      {...props}
    >
      {(state) => (
        <>
          {typeof children === "function" ? children(state) : children}
          {shortcut ? <MenuShortcut keys={shortcut} /> : null}
        </>
      )}
    </MenuPrimitive.MenuItem>
  );
}

function MenuRadioItem({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuRadioItem>) {
  return (
    <MenuPrimitive.MenuRadioItem
      className={cn(itemClass, "data-[highlighted]:bg-accent", className)}
      {...props}
    />
  );
}

interface MenuCheckboxItemProps extends React.ComponentProps<
  typeof MenuPrimitive.MenuCheckboxItem
> {
  shortcut?: string;
}

function MenuCheckboxItem({
  shortcut,
  className,
  children,
  ...props
}: MenuCheckboxItemProps) {
  const ariaKeyshortcuts = useShortcutLabel(shortcut);
  return (
    <MenuPrimitive.MenuCheckboxItem
      aria-keyshortcuts={ariaKeyshortcuts}
      className={cn(
        itemClass,
        "data-[highlighted]:bg-accent",
        shortcut &&
          "[&>[data-slot=menu-item-indicator]]:order-last [&>[data-slot=menu-item-indicator]]:ml-2",
        className,
      )}
      {...props}
    >
      {(state) => (
        <>
          {typeof children === "function" ? children(state) : children}
          {shortcut ? <MenuShortcut keys={shortcut} /> : null}
        </>
      )}
    </MenuPrimitive.MenuCheckboxItem>
  );
}

function MenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuSeparator>) {
  return (
    <MenuPrimitive.MenuSeparator
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

function useShortcutLabel(keys: string | undefined) {
  const hint = useShortcutHint(keys ?? "");
  return keys ? hint.ariaKeyshortcuts : undefined;
}

export {
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
};

export {
  createMenuController,
  Menu,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuTrigger,
} from "@ui-sdk/react/menu";
