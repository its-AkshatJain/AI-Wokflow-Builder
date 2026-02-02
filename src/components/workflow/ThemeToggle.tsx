"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { toggleTheme, type Theme } from "@src/components/providers/ThemeProvider";

/**
 * Subscribe to theme changes on the document element.
 */
function subscribeToTheme(onStoreChange: () => void) {
  const observer = new MutationObserver(() => onStoreChange());
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

/**
 * Get current theme from document element.
 */
function getThemeSnapshot(): Theme {
  return (document.documentElement.dataset.theme as Theme) ?? "dark";
}

/**
 * Server snapshot (default to dark).
 */
function getServerSnapshot(): Theme {
  return "dark";
}

/**
 * Theme toggle button component.
 * Displays current theme icon and toggles on click.
 */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeToTheme, getThemeSnapshot, getServerSnapshot);

  return (
    <button
      type="button"
      onClick={() => toggleTheme()}
      className="inline-flex items-center gap-2 rounded-2xl border border-border bg-bg-secondary px-3 py-2 text-xs font-medium text-text-primary hover:bg-bg-tertiary"
      title="Toggle theme"
    >
      {theme === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      <span className="hidden sm:inline">{theme === "dark" ? "Dark" : "Light"}</span>
    </button>
  );
}
