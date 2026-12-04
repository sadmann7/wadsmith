import { createColorScheme, createLocalStorage } from "@ui-sdk/core";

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

function holdControlTransitions() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.themeChanging = "";
  requestAnimationFrame(() =>
    requestAnimationFrame(() => delete root.dataset.themeChanging),
  );
}
