import Image from "next/image";
import { getFeaturedProperties } from "@/lib/queries";
import { formatArea, formatPrice, propertyTypeLabel } from "@/lib/format";

// Phase 1 preview: proves the design system and the DB → UI path.
// The real animated home page (3D hero, scroll scenes) replaces this in phases 3–4.

export default async function Home() {
  const featured = await getFeaturedProperties();

  return (
    <main className="mx-auto w-full max-w-7xl px-6 py-24 md:px-10">
      <p className="eyebrow">— Aurelia Estates</p>
      <h1 className="mt-6 text-display-xl leading-[0.9]">
        Extraordinary <em className="text-gold">homes</em>,
        <br /> quietly found.
      </h1>
      <p className="mt-8 max-w-xl text-lg text-stone">
        Villas, penthouses and residences across the coast, curated for people who know exactly what they want.
      </p>

      <section className="mt-28">
        <div className="flex items-end justify-between border-b border-border pb-6">
          <h2 className="text-display-md">Featured</h2>
          <span className="eyebrow">{String(featured.length).padStart(2, "0")} homes</span>
        </div>

        <ul className="mt-10 grid gap-x-8 gap-y-16 md:grid-cols-2">
          {featured.map((p, i) => (
            <li key={p.id} className="group">
              <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-muted">
                {p.images[0] && (
                  <Image
                    src={p.images[0].url}
                    alt={p.images[0].alt}
                    fill
                    sizes="(min-width: 768px) 50vw, 100vw"
                    className="object-cover transition-transform duration-1000 ease-out-expo group-hover:scale-105"
                    priority={i < 2}
                  />
                )}
                <span className="absolute top-4 left-4 rounded-full bg-ink/70 px-3 py-1 font-mono text-[0.7rem] tracking-widest uppercase backdrop-blur">
                  {p.purpose === "RENT" ? "For rent" : "For sale"}
                </span>
              </div>
              <div className="mt-5 flex items-baseline justify-between gap-4">
                <h3 className="text-3xl">{p.title}</h3>
                <span className="font-mono text-gold">{formatPrice(p.priceCents, p.currency, p.purpose)}</span>
              </div>
              <p className="mt-2 text-sm text-stone">
                {propertyTypeLabel[p.type]} · {p.area}, {p.city} · {p.bedrooms} bd · {formatArea(p.areaSqft)}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
