import * as MenuPrimitive from "@ui-sdk/react/menu";
import { useShortcutHint } from "@ui-sdk/react/shortcuts";
import * as React from "react";

import { cn } from "@/lib/cn";

import { KbdShortcut } from "./kbd";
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

function MenuSubContent({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuSubContent>) {
  return (
    <MenuPrimitive.MenuSubContent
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
  return (
    <MenuPrimitive.MenuShortcut
      render={<KbdShortcut keys={keys} />}
      className={cn("pl-4", className)}
    />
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
        variant === "destructive" &&
          "text-destructive data-[highlighted]:bg-destructive/10",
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
      className={cn(itemClass, className)}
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
      className={cn(itemClass, className)}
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
      className={className}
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
  MenuSubContent,
};

export {
  createMenuController,
  Menu,
  MenuContextTrigger,
  MenuGroup,
  MenuGroupLabel,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuSub,
  MenuSubTrigger,
  MenuTrigger,
} from "@ui-sdk/react/menu";
