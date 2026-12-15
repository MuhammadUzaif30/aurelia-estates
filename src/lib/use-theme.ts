"use client";

import { useSyncExternalStore } from "react";
import { isTheme, THEME, THEME_COLOR, THEME_STORAGE_KEY, type Theme } from "./theme";

// The source of truth is <html data-theme>, set before first paint by the boot
// script in app/layout.tsx (from localStorage) and changed here afterwards.

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function read(): Theme {
  const value = document.documentElement.dataset.theme;
  return isTheme(value) ? value : THEME;
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => THEME);
}

export function syncThemeColor(theme: Theme = read()) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
}

// Work to finish before a theme switch is shown (e.g. decoding the hero's
// images for the new theme), so the cross-fade never lands on a blank frame.
type ThemePrepare = (theme: Theme) => Promise<unknown>;
const preparers = new Set<ThemePrepare>();

/** Registers work to await before a theme switch is painted. Returns an unregister function. */
export function onThemePrepare(fn: ThemePrepare) {
  preparers.add(fn);
  return () => {
    preparers.delete(fn);
  };
}

/** Longest a theme switch waits on preparers before it is shown anyway. */
const PREPARE_TIMEOUT = 400;

export function setTheme(next: Theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // private mode: the choice just won't persist
  }
  const apply = () => {
    document.documentElement.dataset.theme = next;
    syncThemeColor(next);
    listeners.forEach((l) => l());
  };
  // Cross-fade the whole page between palettes where supported
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const prepare = () =>
    Promise.race([
      Promise.all([...preparers].map((fn) => fn(next).catch(() => undefined))),
      new Promise((resolve) => setTimeout(resolve, PREPARE_TIMEOUT)),
    ]);
  if (!calm && document.startViewTransition) {
    document.startViewTransition(async () => {
      apply();
      await prepare();
    });
  } else apply();
}
