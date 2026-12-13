import Form from "next/form";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Quote, Search } from "lucide-react";
import { PropertyCard } from "@/components/property/property-card";
import { formatPrice } from "@/lib/format";
import { getFeaturedProperties, getStats, getTestimonials } from "@/lib/queries";
import { toCardView } from "@/lib/view-models";

// Phase 3: full page structure with real data.
// Phase 4 replaces the static hero image with the 3D villa scene and layers
// in the scroll choreography (kinetic type, pinned horizontal scroll, counters).

const HERO_IMAGE =
  "https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&w=2400&q=80";

export default async function Home() {
  const [featured, stats, testimonials] = await Promise.all([
    getFeaturedProperties(),
    getStats(),
    getTestimonials(),
  ]);
  const cards = featured.map(toCardView);

  return (
    <main>
      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative flex min-h-[100svh] flex-col justify-end overflow-hidden">
        <Image src={HERO_IMAGE} alt="" aria-hidden fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/50 via-ink/20 to-ink" />

        <div className="relative mx-auto w-full max-w-7xl px-6 pb-16 md:px-10 md:pb-24">
          <p className="eyebrow text-bone/80!">— Aurelia Estates · Dubai</p>
          <h1 className="mt-6 text-display-xl leading-[0.88]">
            Extraordinary
            <br />
            <em className="text-gold">homes</em>, quietly found.
          </h1>

          <Form
            action="/properties"
            className="mt-12 flex w-full max-w-2xl flex-col gap-2 rounded-2xl border border-bone/15 bg-ink/50 p-2 backdrop-blur-xl sm:flex-row sm:rounded-full"
          >
            <select
              name="purpose"
              aria-label="Buy or rent"
              defaultValue="SALE"
              className="h-12 cursor-pointer rounded-full bg-transparent px-5 text-sm outline-none [&>option]:bg-ink"
            >
              <option value="SALE">Buy</option>
              <option value="RENT">Rent</option>
            </select>
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-stone" />
              <input
                name="q"
                placeholder="Palm Jumeirah, penthouse, villa…"
                aria-label="Search"
                className="h-12 w-full rounded-full bg-transparent pr-4 pl-11 outline-none placeholder:text-stone/80"
              />
            </div>
            <button type="submit" className="group flex h-12 items-center justify-center gap-2 rounded-full bg-gold px-7 text-ink transition-colors hover:bg-bone">
              Search <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </Form>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-6 md:px-10">
        {/* ── Intro ──────────────────────────────────────────── */}
        <section className="grid gap-10 py-32 md:grid-cols-[1fr_2fr]">
          <p className="eyebrow">— 01 / Who we are</p>
          <p className="font-display text-4xl leading-tight md:text-5xl">
            We represent a small number of exceptional homes — and we know every one of them{" "}
            <em className="text-gold">by heart</em>.
          </p>
        </section>

        {/* ── Featured ───────────────────────────────────────── */}
        <section>
          <div className="flex items-end justify-between border-b border-border pb-6">
            <div>
              <p className="eyebrow">— 02 / Featured</p>
              <h2 className="mt-3 text-display-md leading-none">Homes of the moment</h2>
            </div>
            <Link href="/properties" className="group hidden items-center gap-2 text-sm text-stone transition-colors hover:text-gold sm:flex">
              View all <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
          <ul className="mt-12 grid gap-x-8 gap-y-16 md:grid-cols-2">
            {cards.map((p, i) => (
              <li key={p.slug} className={i % 2 === 1 ? "md:mt-32" : undefined}>
                <PropertyCard property={p} />
              </li>
            ))}
          </ul>
        </section>

        {/* ── Stats ──────────────────────────────────────────── */}
        <section className="mt-40">
          <p className="eyebrow">— 03 / In numbers</p>
          <dl className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-3">
            {[
              ["Homes on the market", String(stats.listings).padStart(2, "0")],
              ["Value under representation", formatPrice(stats.portfolioValue)],
              ["Neighbourhoods covered", String(stats.neighbourhoods).padStart(2, "0")],
            ].map(([label, value]) => (
              <div key={label} className="bg-background p-10">
                <dd className="font-display text-display-lg leading-none text-gold">{value}</dd>
                <dt className="mt-4 text-sm text-stone">{label}</dt>
              </div>
            ))}
          </dl>
        </section>

        {/* ── Testimonials ───────────────────────────────────── */}
        {testimonials.length > 0 && (
          <section className="mt-40">
            <p className="eyebrow">— 04 / Kind words</p>
            <ul className="mt-10 grid gap-8 md:grid-cols-3">
              {testimonials.map((t) => (
                <li key={t.id} className="flex flex-col rounded-2xl border border-border bg-ink-soft p-8">
                  <Quote className="size-6 text-gold" />
                  <blockquote className="mt-6 flex-1 font-display text-2xl leading-snug">{t.quote}</blockquote>
                  <div className="mt-8 flex items-center gap-3">
                    {t.photoUrl ? (
                      <div className="relative size-10 overflow-hidden rounded-full">
                        <Image src={t.photoUrl} alt="" fill sizes="40px" className="object-cover" />
                      </div>
                    ) : (
                      <div className="grid size-10 place-items-center rounded-full bg-muted font-display text-lg">
                        {t.author[0]}
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-medium">{t.author}</p>
                      <p className="text-xs text-stone">{t.role}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
