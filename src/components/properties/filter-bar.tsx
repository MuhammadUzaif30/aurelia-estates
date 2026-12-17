"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { LayoutGrid, Map as MapIcon, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { effectiveSort, parseFilters, priceSteps, sizeSorts } from "@/lib/filters";
import { typeFields } from "@/lib/listing-schema";

const TYPES = [
  ["HOUSE", "House"],
  ["VILLA", "Villa"],
  ["APARTMENT", "Apartment"],
  ["PENTHOUSE", "Penthouse"],
  ["PLOT", "Plot"],
  ["COMMERCIAL", "Commercial"],
] as const;


function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="field-label">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 cursor-pointer appearance-none rounded-lg border border-input bg-surface px-3 pr-8 text-sm outline-none transition-colors hover:border-subtle/50 focus-visible:border-brand"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' fill='none' stroke='%23a8a29a'><path d='M1 1l4 4 4-4'/></svg>\")",
          backgroundRepeat: "no-repeat",
          backgroundPosition: "right 0.75rem center",
        }}
      >
        {children}
      </select>
    </label>
  );
}

/** The steps, plus a value from the URL that isn't one of them, so the select still shows it. */
function withCurrent(steps: readonly (readonly [number, string])[], current: number | undefined) {
  if (!current || steps.some(([v]) => v === current)) return steps;
  return [...steps, [current, `PKR ${current.toLocaleString("en-PK")}`] as const].sort((a, b) => a[0] - b[0]);
}

export function FilterBar({ areas }: { areas: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const f = parseFilters(Object.fromEntries(params));

  function set(updates: Record<string, string | undefined>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  const sort = effectiveSort(f);
  // Monthly rents and sale prices need different steps
  const prices = priceSteps(f.purpose);

  const hasFilters = ["q", "purpose", "type", "area", "beds", "minPrice", "maxPrice"].some((k) => params.has(k));

  return (
    <div className={cn("transition-opacity", pending && "opacity-60")} aria-busy={pending}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Purpose tabs */}
        <div className="flex rounded-full border border-border p-1" role="tablist" aria-label="Purpose">
          {(
            [
              [undefined, "All"],
              ["SALE", "Buy"],
              ["RENT", "Rent"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={f.purpose === value}
              onClick={() => set({ purpose: value, minPrice: undefined, maxPrice: undefined })}
              className={cn(
                "rounded-full px-5 py-1.5 text-sm transition-colors",
                f.purpose === value ? "bg-contrast text-canvas" : "text-subtle hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <form
          className="relative min-w-60 flex-1 md:max-w-sm"
          onSubmit={(e) => {
            e.preventDefault();
            const q = new FormData(e.currentTarget).get("q")?.toString().trim();
            set({ q: q || undefined });
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
          <input
            key={f.q ?? ""}
            name="q"
            defaultValue={f.q}
            placeholder="Search by name or neighbourhood"
            aria-label="Search properties"
            className="h-10 w-full rounded-full border border-input bg-surface pr-4 pl-10 text-sm outline-none placeholder:text-subtle/70 focus-visible:border-brand"
          />
        </form>

        <div className="flex rounded-full border border-border p-1" aria-label="View">
          {(
            [
              ["grid", LayoutGrid, "Grid view"],
              ["map", MapIcon, "Map view"],
            ] as const
          ).map(([value, Icon, label]) => {
            const active = (f.view ?? "grid") === value;
            return (
              <button
                key={value}
                type="button"
                aria-label={label}
                aria-pressed={active}
                onClick={() => set({ view: value === "grid" ? undefined : value })}
                className={cn(
                  "grid size-8 place-items-center rounded-full transition-colors",
                  active ? "bg-contrast text-canvas" : "text-subtle hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-6">
        <Select
          label="Type"
          value={f.type ?? ""}
          // A bedroom filter left over from a home type would silently hide every plot
          onChange={(v) =>
            set({
              type: v,
              beds: v && !typeFields(v).bedrooms ? undefined : f.beds?.toString(),
              // A size sort that doesn't fit the new type falls back to newest
              sort: effectiveSort({ sort: f.sort, type: (v || undefined) as typeof f.type }) === "newest" ? undefined : f.sort,
            })
          }
        >
          <option value="">Any type</option>
          {TYPES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select label="Neighbourhood" value={f.area ?? ""} onChange={(v) => set({ area: v })}>
          <option value="">Anywhere</option>
          {areas.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </Select>
        {(!f.type || typeFields(f.type).bedrooms) && (
          <Select label="Bedrooms" value={f.beds?.toString() ?? ""} onChange={(v) => set({ beds: v })}>
            <option value="">Any</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}+
              </option>
            ))}
          </Select>
        )}
        <Select label="Min price" value={f.minPrice?.toString() ?? ""} onChange={(v) => set({ minPrice: v })}>
          <option value="">No min</option>
          {withCurrent(prices, f.minPrice).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select label="Max price" value={f.maxPrice?.toString() ?? ""} onChange={(v) => set({ maxPrice: v })}>
          <option value="">No max</option>
          {withCurrent(prices, f.maxPrice).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select label="Sort" value={sort === "newest" ? "" : sort} onChange={(v) => set({ sort: v })}>
          <option value="">Newest</option>
          <option value="price-desc">Price: high to low</option>
          <option value="price-asc">Price: low to high</option>
          {sizeSorts(f.type).includes("plot") && <option value="plot">Largest plot</option>}
          {sizeSorts(f.type).includes("covered") && <option value="covered">Largest covered area</option>}
        </Select>
      </div>

      {hasFilters && (
        <button
          type="button"
          onClick={() => startTransition(() => router.replace(f.view ? `${pathname}?view=${f.view}` : pathname, { scroll: false }))}
          className="mt-4 inline-flex items-center gap-1.5 text-sm text-subtle transition-colors hover:text-brand"
        >
          <X className="size-3.5" /> Clear filters
        </button>
      )}
    </div>
  );
}
