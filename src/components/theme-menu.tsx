"use client";

import { usePreference } from "@ui-sdk/react/preferences";

import {
  MenuRadioGroup,
  MenuRadioItem,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "@/components/ui/menu";
import { colorScheme, isTheme, themes } from "@/lib/theme";

export function ThemeSubmenu() {
  const { value } = usePreference(colorScheme);
  return (
    <MenuSub>
      <MenuSubTrigger>Theme</MenuSubTrigger>
      <MenuSubContent>
        <MenuRadioGroup
          value={value}
          onValueChange={(next) => {
            if (isTheme(next)) colorScheme.set(next, { reason: "press" });
          }}
        >
          {themes.map((theme) => (
            <MenuRadioItem key={theme.value} value={theme.value} closeOnSelect>
              {theme.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuSubContent>
    </MenuSub>
  );
}
