"use client";

import { useEffect } from "react";

/** Moves focus (and so the scroll position and screen reader) to an element once, on mount. */
export function FocusOnMount({ id }: { id: string }) {
  useEffect(() => {
    document.getElementById(id)?.focus();
  }, [id]);
  return null;
}
