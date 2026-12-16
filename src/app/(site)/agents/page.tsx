import type { Metadata } from "next";
import { AgentPortrait } from "@/components/agent/agent-portrait";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAgents } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Our advisors",
  description: "Meet the Aurelia Estates team.",
};

export default function AgentsPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-6 pt-36 md:px-10">
      <p className="eyebrow">The people</p>
      <h1 className="mt-4 max-w-4xl text-display-lg leading-none">
        Advisors who know every <em className="text-brand">street</em>.
      </h1>

      <Suspense fallback={<AgentsSkeleton />}>
        <AgentList />
      </Suspense>
    </main>
  );
}

// Advisors come from the database, which the build never reads: the list streams in at
// request time (from the tagged cache after the first request).
async function AgentList() {
  await connection();
  const agents = await getAgents();
  return (
    <ul className="mt-20 grid gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
      {agents.map((a, i) => (
        <li key={a.id}>
          <Link href={`/agents/${a.slug}`} className="group block">
            <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-muted">
              <AgentPortrait
                name={a.name}
                photoUrl={a.photoUrl}
                priority={i < 3}
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                className="grayscale transition-all duration-[1.2s] ease-out-expo group-hover:scale-105 group-hover:grayscale-0"
                monogramClassName="text-7xl"
              />
            </div>
            <div className="mt-5 flex items-baseline justify-between">
              <h2 className="text-3xl">{a.name}</h2>
              <span className="tabular-nums text-xs text-subtle">
                {a._count.properties} {a._count.properties === 1 ? "listing" : "listings"}
              </span>
            </div>
            <p className="mt-1 text-sm text-brand">{a.title}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function AgentsSkeleton() {
  return (
    <ul aria-hidden className="mt-20 grid gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 3 }, (_, i) => (
        <li key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-muted" />
      ))}
    </ul>
  );
}
