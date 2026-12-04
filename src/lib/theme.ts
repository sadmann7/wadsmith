import { createColorScheme, createLocalStorage } from "@ui-sdk/core";

import { holdControlTransitions } from "@/lib/control-transitions";

export const themeStorageKey = "wadsmith:theme";

export const themes = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

export type Theme = (typeof themes)[number]["value"];

export function isTheme(value: string): value is Theme {
  return themes.some((theme) => theme.value === value);
}

export const colorScheme = createColorScheme({
  global: true,
  storage: createLocalStorage(themeStorageKey),
  onValueChange: holdControlTransitions,
  onSystemValueChange: holdControlTransitions,
});
