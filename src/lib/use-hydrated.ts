"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** False during SSR and hydration, true once React has attached event handlers. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
