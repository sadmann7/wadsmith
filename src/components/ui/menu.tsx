import * as MenuPrimitive from "@ui-sdk/react/menu";
import { useShortcutHint } from "@ui-sdk/react/shortcuts";
import { Check, ChevronRight, Circle } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/cn";

import { KbdShortcut } from "./kbd";
import { itemClass, popupClass } from "./select";

const rowClass = cn(
  itemClass,
  "ps-[calc(var(--ui-spacing)*2+var(--menu-gutter,0px))] data-[highlighted]:bg-muted",
);

const checkRowClass = cn(
  itemClass,
  "relative ps-[calc(var(--ui-spacing)*4+1rem)] data-[highlighted]:bg-muted",
  "has-[>[data-slot=menu-item-icon]]:ps-[calc(var(--ui-spacing)*2)] has-[>[data-slot=menu-item-icon]]:pe-[calc(var(--ui-spacing)*4+1rem)] has-[>[data-slot=menu-item-icon]]:*:data-[slot=menu-item-indicator]:start-auto has-[>[data-slot=menu-item-icon]]:*:data-[slot=menu-item-indicator]:end-[calc(var(--ui-spacing)*2)]",
);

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
      className={cn("ms-auto ps-4", className)}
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
        rowClass,
        variant === "destructive" &&
          "text-destructive data-[highlighted]:bg-destructive/10",
        className,
      )}
      {...props}
    >
      {(state) => (
        <>
          {typeof children === "function" ? children(state) : children}
          {shortcut ? (
            <MenuShortcut
              keys={shortcut}
              className={
                variant === "destructive"
                  ? "[&>[data-slot=kbd]]:bg-destructive/10 [&>[data-slot=kbd]]:text-destructive"
                  : undefined
              }
            />
          ) : null}
        </>
      )}
    </MenuPrimitive.MenuItem>
  );
}

interface MenuCheckboxItemProps extends Omit<
  React.ComponentProps<typeof MenuPrimitive.MenuCheckboxItem>,
  "children"
> {
  shortcut?: string;
  children?: React.ReactNode;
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
      className={cn(checkRowClass, className)}
      {...props}
    >
      <MenuPrimitive.MenuItemIndicator className="w-4 justify-center">
        <Check size={14} aria-hidden="true" />
      </MenuPrimitive.MenuItemIndicator>
      {children}
      {shortcut ? <MenuShortcut keys={shortcut} /> : null}
    </MenuPrimitive.MenuCheckboxItem>
  );
}

interface MenuRadioItemProps extends Omit<
  React.ComponentProps<typeof MenuPrimitive.MenuRadioItem>,
  "children"
> {
  children?: React.ReactNode;
}

function MenuRadioItem({ className, children, ...props }: MenuRadioItemProps) {
  return (
    <MenuPrimitive.MenuRadioItem
      className={cn(checkRowClass, className)}
      {...props}
    >
      <MenuPrimitive.MenuItemIndicator className="w-4 justify-center">
        <Circle size={6} className="fill-current" aria-hidden="true" />
      </MenuPrimitive.MenuItemIndicator>
      {children}
    </MenuPrimitive.MenuRadioItem>
  );
}

interface MenuSubTriggerProps extends Omit<
  React.ComponentProps<typeof MenuPrimitive.MenuSubTrigger>,
  "children"
> {
  children?: React.ReactNode;
}

function MenuSubTrigger({
  className,
  children,
  ...props
}: MenuSubTriggerProps) {
  return (
    <MenuPrimitive.MenuSubTrigger
      className={cn(
        rowClass,
        "data-[open]:bg-muted data-[popup-open]:bg-muted",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronRight
        size={14}
        className="ms-auto text-muted-foreground"
        aria-hidden="true"
      />
    </MenuPrimitive.MenuSubTrigger>
  );
}

function MenuGroupLabel({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuGroupLabel>) {
  return (
    <MenuPrimitive.MenuGroupLabel
      className={cn(
        "ps-[calc(var(--ui-spacing)*2+var(--menu-gutter,0px))]",
        className,
      )}
      {...props}
    />
  );
}

function MenuItemIcon({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuItemIcon>) {
  return (
    <MenuPrimitive.MenuItemIcon
      className={cn(
        "flex w-3.5 shrink-0 justify-center text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

function MenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.MenuSeparator>) {
  return <MenuPrimitive.MenuSeparator className={className} {...props} />;
}

function useShortcutLabel(keys: string | undefined) {
  const hint = useShortcutHint(keys ?? "");
  return keys ? hint.ariaKeyshortcuts : undefined;
}

export {
  MenuCheckboxItem,
  MenuContent,
  MenuGroupLabel,
  MenuItem,
  MenuItemIcon,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSubContent,
  MenuSubTrigger,
};

export {
  createMenuController,
  Menu,
  MenuContextTrigger,
  MenuGroup,
  MenuRadioGroup,
  MenuSub,
  MenuTrigger,
  type MenuController,
  type MenuProps,
} from "@ui-sdk/react/menu";
