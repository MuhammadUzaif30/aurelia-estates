import Form from "next/form";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Quote, Search } from "lucide-react";
import { Hero3D } from "@/components/hero/hero-3d";
import { HorizontalScroll } from "@/components/motion/horizontal-scroll";
import { Counter, Reveal, Scramble, SplitReveal } from "@/components/motion/reveal";
import { PropertyCard } from "@/components/property/property-card";
import { formatPrice } from "@/lib/format";
import { getFeaturedProperties, getStats, getTestimonials } from "@/lib/queries";
import { toCardView } from "@/lib/view-models";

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
      {/* ── Hero: pinned 3D villa story (static image fallback) ─────── */}
      <Hero3D fallbackImage={HERO_IMAGE}>
        <div className="mx-auto w-full max-w-7xl px-6 pb-16 md:px-10 md:pb-24">
          <p className="eyebrow text-bone/80!">
            <Scramble text="— Aurelia Estates · Dubai" delay={0.2} />
          </p>
          <SplitReveal as="h1" immediate by="chars" className="mt-6 text-display-xl leading-[0.88]">
            Extraordinary
            <br />
            <em className="text-gold">homes</em>, quietly found.
          </SplitReveal>

          <Reveal delay={0.6}>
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
              <button
                type="submit"
                data-magnetic="0.25"
                className="group flex h-12 items-center justify-center gap-2 rounded-full bg-gold px-7 text-ink transition-colors hover:bg-bone"
              >
                Search <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </button>
            </Form>
          </Reveal>
        </div>
      </Hero3D>

      {/* ── Intro ─────────────────────────────────────────────────── */}
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <section className="grid gap-10 py-40 md:grid-cols-[1fr_2fr]">
          <p className="eyebrow">
            <Scramble text="— 01 / Who we are" />
          </p>
          <SplitReveal as="p" by="words" className="font-display text-4xl leading-tight md:text-6xl">
            We represent a small number of exceptional homes — and we know every one of them{" "}
            <em className="text-gold">by heart</em>.
          </SplitReveal>
        </section>
      </div>

      {/* ── Featured: pinned horizontal scroll ────────────────────── */}
      <HorizontalScroll
        header={
          <div className="flex items-end justify-between border-b border-border pb-6">
            <div>
              <p className="eyebrow">
                <Scramble text="— 02 / Featured" />
              </p>
              <SplitReveal as="h2" by="words" className="mt-3 text-display-md leading-none">
                Homes of the moment
              </SplitReveal>
            </div>
            <Link
              href="/properties"
              data-magnetic
              className="group hidden items-center gap-2 text-sm text-stone transition-colors hover:text-gold sm:flex"
            >
              View all <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        }
      >
        {cards.map((p, i) => (
          <div key={p.slug} data-hs-item className="shrink-0">
            <span className="mb-4 block font-mono text-xs text-stone">{String(i + 1).padStart(2, "0")}</span>
            <PropertyCard property={p} />
          </div>
        ))}
        <Link
          href="/properties"
          data-cursor="Explore"
          className="group flex aspect-[4/5] shrink-0 flex-col justify-end rounded-xl border border-border p-10 transition-colors hover:border-gold/50"
        >
          <span className="eyebrow">The full collection</span>
          <span className="mt-4 font-display text-6xl leading-none transition-colors group-hover:text-gold">
            See every home <ArrowRight className="inline size-10" />
          </span>
        </Link>
      </HorizontalScroll>

      <div className="mx-auto max-w-7xl px-6 md:px-10">
        {/* ── Stats ───────────────────────────────────────────────── */}
        <section className="mt-40">
          <p className="eyebrow">
            <Scramble text="— 03 / In numbers" />
          </p>
          <Reveal as="dl" stagger={0.12} className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-3">
            {[
              ["Homes on the market", String(stats.listings).padStart(2, "0")],
              ["Value under representation", formatPrice(stats.portfolioValue)],
              ["Neighbourhoods covered", String(stats.neighbourhoods).padStart(2, "0")],
            ].map(([label, value]) => (
              <div key={label} className="bg-background p-10">
                <dd className="font-display text-display-lg leading-none text-gold">
                  <Counter value={value} />
                </dd>
                <dt className="mt-4 text-sm text-stone">{label}</dt>
              </div>
            ))}
          </Reveal>
        </section>

        {/* ── Testimonials ────────────────────────────────────────── */}
        {testimonials.length > 0 && (
          <section className="mt-40">
            <p className="eyebrow">
              <Scramble text="— 04 / Kind words" />
            </p>
            <Reveal as="ul" stagger={0.15} className="mt-10 grid gap-8 md:grid-cols-3">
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
            </Reveal>
          </section>
        )}
      </div>
    </main>
  );
}
