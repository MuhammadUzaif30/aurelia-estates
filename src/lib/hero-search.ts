"use client";

import { useSyncExternalStore } from "react";

// Tiny shared flag: true while the homepage hero's own search bar is out of
// view, so the site header can offer search in its place. Pages without that
// hero never set it, so the header search stays hidden there.

let hidden = false;
const listeners = new Set<() => void>();

export function setHeroSearchHidden(next: boolean) {
  if (next === hidden) return;
  hidden = next;
  listeners.forEach((l) => l());
}

export function useHeroSearchHidden() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => hidden,
    () => false,
  );
}
