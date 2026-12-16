import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { FilterBar } from "@/components/properties/filter-bar";
import { PropertyMap } from "@/components/properties/property-map";
import { PropertyGrid } from "@/components/property/property-grid";
import { SplitReveal } from "@/components/motion/reveal";
import { parseFilters, queryFilters } from "@/lib/filters";
import { getFilterOptions, searchProperties } from "@/lib/queries";
import { toCardView } from "@/lib/view-models";

export const metadata: Metadata = {
  title: "Properties",
  description: "Villas, penthouses, apartments and homes for sale and rent.",
};

export default function PropertiesPage(props: PageProps<"/properties">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-6 pt-36 md:px-10">
      <p className="eyebrow">The collection</p>
      <SplitReveal as="h1" immediate by="words" className="mt-4 text-display-lg leading-none">
        Properties
      </SplitReveal>

      <div className="mt-12">
        <Suspense fallback={<div className="h-32" />}>
          <Filters />
        </Suspense>
      </div>

      <Suspense fallback={<ResultsSkeleton />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

// Filter options come from the database, which the build never reads.
async function Filters() {
  await connection();
  const { areas } = await getFilterOptions();
  return <FilterBar areas={areas} />;
}

async function Results({ searchParams }: Pick<PageProps<"/properties">, "searchParams">) {
  const filters = parseFilters(await searchParams);
  const properties = (await searchProperties(queryFilters(filters))).map(toCardView);

  return (
    <section className="mt-12" aria-live="polite">
      <p className="meta-label border-b border-border pb-4">
        {properties.length} {properties.length === 1 ? "home" : "homes"} found
      </p>

      {properties.length === 0 ? (
        <div className="py-32 text-center">
          <p className="font-display text-4xl">Nothing matches yet.</p>
          <p className="mt-3 text-subtle">Try widening your filters, or ask us about off-market homes.</p>
        </div>
      ) : filters.view === "map" ? (
        <PropertyMap properties={properties} className="mt-8 h-[70vh] overflow-hidden rounded-xl border border-border" />
      ) : (
        <PropertyGrid properties={properties} className="mt-10" />
      )}
    </section>
  );
}

function ResultsSkeleton() {
  return (
    <div className="mt-12">
      <div className="h-8 border-b border-border" />
      <ul className="mt-10 grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="aspect-[4/5] animate-pulse rounded-xl bg-muted" />
        ))}
      </ul>
    </div>
  );
}
