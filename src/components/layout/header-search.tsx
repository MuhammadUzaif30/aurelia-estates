"use client";

import Form from "next/form";
import { useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useHeroSearchHidden } from "@/lib/hero-search";

/** The search form, shared by the inline pill and the small-screen drop-down. */
function SearchForm({ autoFocus, onSubmit, className }: { autoFocus?: boolean; onSubmit?: () => void; className?: string }) {
  return (
    <Form
      action="/properties"
      onSubmit={onSubmit}
      className={cn("flex items-center gap-1 rounded-full border border-contrast/15 bg-surface/80 p-1", className)}
    >
      <select
        name="purpose"
        aria-label="Buy or rent"
        defaultValue="SALE"
        className="h-8 shrink-0 cursor-pointer rounded-full bg-transparent pr-0.5 pl-3 text-sm text-contrast outline-none [&>option]:bg-canvas"
      >
        <option value="SALE">Buy</option>
        <option value="RENT">Rent</option>
      </select>
      <span className="h-4 w-px shrink-0 bg-contrast/15" aria-hidden />
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle" />
        <input
          name="q"
          autoFocus={autoFocus}
          placeholder="Area, villa, penthouse…"
          aria-label="Search homes"
          className="h-8 w-full bg-transparent pr-2 pl-8 text-sm text-contrast outline-none placeholder:text-subtle/80"
        />
      </div>
      <button
        type="submit"
        aria-label="Search"
        className="group grid size-8 shrink-0 place-items-center rounded-full bg-brand text-canvas transition-colors hover:bg-contrast"
      >
        <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
      </button>
    </Form>
  );
}

/**
 * Header search that takes over once the homepage hero's search bar has faded.
 * xl+: a compact pill that grows in beside the actions. Smaller screens: a
 * search button that drops a full-width field below the bar.
 */
export function HeaderSearch() {
  const shown = useHeroSearchHidden();
  const [panelOpen, setPanelOpen] = useState(false);
  const open = shown && panelOpen; // the panel closes itself when search returns to the hero

  return (
    <>
      {/* Inline pill (xl+): width grows from 0 via a 0fr → 1fr grid column */}
      <div
        inert={!shown}
        className={cn(
          "hidden transition-[grid-template-columns,opacity,translate,filter] duration-[900ms] ease-out-expo xl:grid",
          shown ? "grid-cols-[1fr] opacity-100 blur-0" : "-translate-y-1.5 grid-cols-[0fr] opacity-0 blur-[3px]",
        )}
      >
        <div className="min-w-0 overflow-hidden">
          <SearchForm
            className={cn(
              "mr-2 w-[19rem] transition-[opacity,translate] delay-150 duration-700 ease-out-expo",
              shown ? "translate-x-0 opacity-100" : "translate-x-4 opacity-0",
            )}
          />
        </div>
      </div>

      {/* Search button (below xl) */}
      <button
        type="button"
        inert={!shown}
        onClick={() => setPanelOpen(!open)}
        aria-expanded={open}
        aria-controls="header-search-panel"
        aria-label={open ? "Close search" : "Search homes"}
        className={cn(
          "grid size-10 place-items-center rounded-full text-subtle transition-[opacity,scale,color] duration-500 ease-out-expo hover:text-foreground xl:hidden",
          shown ? "scale-100 opacity-100" : "pointer-events-none scale-50 opacity-0",
        )}
      >
        {open ? <X className="size-[18px]" /> : <Search className="size-[18px]" />}
      </button>

      {open && (
        <div
          id="header-search-panel"
          className="absolute inset-x-0 top-full animate-in border-b border-border bg-canvas/90 px-6 py-4 backdrop-blur-xl duration-500 fade-in slide-in-from-top-2 md:px-10 xl:hidden"
        >
          <SearchForm autoFocus onSubmit={() => setPanelOpen(false)} className="mx-auto max-w-2xl p-1.5 [&_button]:size-9 [&_input]:h-9 [&_select]:h-9" />
        </div>
      )}
    </>
  );
}
