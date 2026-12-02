"use client";

import type * as React from "react";

import { Preferences } from "@ui-sdk/react/preferences";

import { colorScheme } from "@/lib/theme";

const preferences = [colorScheme];

interface AppPreferencesProps {
  children: React.ReactNode;
}

export function AppPreferences({ children }: AppPreferencesProps) {
  return <Preferences preferences={preferences}>{children}</Preferences>;
}
