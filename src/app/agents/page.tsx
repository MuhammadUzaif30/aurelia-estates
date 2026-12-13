import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getAgents } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Our advisors",
  description: "Meet the Aurelia Estates team.",
};

export default async function AgentsPage() {
  const agents = await getAgents();

  return (
    <main className="mx-auto w-full max-w-7xl px-6 pt-36 md:px-10">
      <p className="eyebrow">— The people</p>
      <h1 className="mt-4 max-w-4xl text-display-lg leading-none">
        Advisors who know every <em className="text-gold">street</em>.
      </h1>

      <ul className="mt-20 grid gap-x-8 gap-y-16 sm:grid-cols-2 lg:grid-cols-3">
        {agents.map((a, i) => (
          <li key={a.id}>
            <Link href={`/agents/${a.slug}`} className="group block" data-cursor="Meet">
              <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-muted">
                <Image
                  src={a.photoUrl}
                  alt={a.name}
                  fill
                  priority={i < 3}
                  sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                  className="object-cover grayscale transition-all duration-[1.2s] ease-out-expo group-hover:scale-105 group-hover:grayscale-0"
                />
              </div>
              <div className="mt-5 flex items-baseline justify-between">
                <h2 className="text-3xl">{a.name}</h2>
                <span className="font-mono text-xs text-stone">
                  {a._count.properties} {a._count.properties === 1 ? "listing" : "listings"}
                </span>
              </div>
              <p className="mt-1 text-sm text-gold">{a.title}</p>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
