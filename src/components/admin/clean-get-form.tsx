"use client";

import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { useHydrated } from "@/lib/use-hydrated";

/**
 * A GET form whose URL leaves out empty fields ("?q=dha", not "?q=dha&status=&type=").
 * Without JavaScript it is a plain GET form, so it still works.
 */
export function CleanGetForm({ action, ...props }: Omit<ComponentProps<"form">, "action" | "method" | "onSubmit"> & { action: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  return (
    <form
      {...props}
      action={action}
      method="get"
      data-hydrated={hydrated || undefined} // lets tests wait until submits are handled here
      onSubmit={(e) => {
        e.preventDefault();
        const params = new URLSearchParams();
        for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string" && v.trim()) params.set(k, v.trim());
        const qs = params.toString();
        router.push(qs ? `${action}?${qs}` : action);
      }}
    />
  );
}
