"use client";

import { useEffect } from "react";

const THEME_STORAGE_KEY = "theme";

export type Theme = "dark" | "light";

/**
 * Apply theme to document root.
 */
function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export type ThemeProviderProps = {
  /** Default theme if none stored */
  defaultTheme?: Theme;
};

/**
 * Initializes theme from localStorage or system preference.
 * Syncs with system preference changes when no manual selection.
 */
export function ThemeProvider({ defaultTheme = "dark" }: ThemeProviderProps) {
  useEffect(() => {
    // Check for stored preference
    const stored = localStorage.getItem(THEME_STORAGE_KEY) as Theme | null;
    if (stored) {
      applyTheme(stored);
      return;
    }

    // Use system preference
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const systemTheme: Theme = mq?.matches ? "dark" : "light";
    applyTheme(systemTheme ?? defaultTheme);

    // Listen for system preference changes (only if user hasn't manually selected)
    const onChange = () => {
      const stillUnset = !localStorage.getItem(THEME_STORAGE_KEY);
      if (!stillUnset) return;
      applyTheme(mq.matches ? "dark" : "light");
    };

    mq?.addEventListener?.("change", onChange);
    return () => mq?.removeEventListener?.("change", onChange);
  }, [defaultTheme]);

  return null;
}

/**
 * Get the current theme.
 */
export function getTheme(): Theme {
  return (document.documentElement.dataset.theme as Theme) ?? "dark";
}

/**
 * Set the theme and persist to localStorage.
 */
export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}

/**
 * Toggle between dark and light themes.
 */
export function toggleTheme(): Theme {
  const current = getTheme();
  const next: Theme = current === "dark" ? "light" : "dark";
  setTheme(next);
  return next;
}
