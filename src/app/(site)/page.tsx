import Form from "next/form";
import { MediaImage } from "@/components/media-image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowRight, Quote, Search } from "lucide-react";
import { PhotoHero } from "@/components/hero/photo-hero";
import { VillaHero } from "@/components/hero/villa-hero";
import { FeaturedIndex } from "@/components/home/featured-index";
import { Counter, Reveal, Scramble, SplitReveal } from "@/components/motion/reveal";
import { pkrParts } from "@/lib/format";
import { getFeaturedProperties, getStats, getTestimonials } from "@/lib/queries";
import { toCardView } from "@/lib/view-models";

// Listings, stats and testimonials come from the database, which the build never reads:
// they stream in at request time (from the tagged cache after the first request) while
// the hero and intro stay in the static shell.
export default function Home() {
  const heroHeading = (
    <>
      <p className="eyebrow text-contrast/85!">
        <Scramble text="Aurelia Estates · Islamabad" delay={0.2} />
      </p>
      <SplitReveal as="h1" immediate by="words" className="villa-title mt-3 leading-[1.05] text-contrast">
        Extraordinary{" "}
        {/* nowrap: SplitText makes the comma its own word, which could otherwise wrap alone */}
        <span className="whitespace-nowrap">
          <em className="text-brand">homes</em>,
        </span>{" "}
        quietly found.
      </SplitReveal>
    </>
  );

  const heroSearch = (
    <Form
      action="/properties"
      className="flex w-full items-center gap-1 rounded-full border border-contrast/15 bg-canvas/60 p-1.5 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.6)] backdrop-blur-xl"
    >
      <select
        name="purpose"
        aria-label="Buy or rent"
        defaultValue="SALE"
        className="h-10 shrink-0 cursor-pointer rounded-full bg-transparent pr-1 pl-3 text-sm outline-none sm:h-11 sm:px-4 [&>option]:bg-canvas"
      >
        <option value="SALE">Buy</option>
        <option value="RENT">Rent</option>
      </select>
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
        <input
          name="q"
          placeholder="E-7, F-6, villa…"
          aria-label="Search"
          className="h-10 w-full rounded-full bg-transparent pr-3 pl-9 text-sm outline-none placeholder:text-subtle/80 sm:h-11"
        />
      </div>
      <button
        type="submit"
        data-magnetic="0.25"
        aria-label="Search"
        className="group flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-4 text-sm text-canvas transition-colors hover:bg-contrast sm:h-11 sm:px-6"
      >
        <span className="hidden sm:inline">Search</span>
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </button>
    </Form>
  );

  return (
    <main>
      {/* ── Hero: the villa lift on wide screens, a photograph on phones ── */}
      <VillaHero heading={heroHeading} search={heroSearch} />
      <PhotoHero heading={heroHeading} search={heroSearch} />

      {/* ── Intro ─────────────────────────────────────────────────── */}
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <section className="grid gap-10 py-24 md:grid-cols-[1fr_2fr] md:py-40">
          <p className="eyebrow">
            <Scramble text="Who we are" />
          </p>
          <SplitReveal as="p" by="words" className="font-display text-4xl leading-tight md:text-5xl xl:text-6xl">
            We represent a small number of exceptional homes, and we know every one of them{" "}
            <span className="whitespace-nowrap">
              <em className="text-brand">by heart</em>.
            </span>
          </SplitReveal>
        </section>
      </div>

      {/* ── Featured: editorial index with a live photo preview ───── */}
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <section aria-labelledby="featured-title">
          <div className="mb-12 flex items-end justify-between gap-6">
            <div>
              <p className="eyebrow">
                <Scramble text="Featured" />
              </p>
              <SplitReveal as="h2" by="words" className="mt-3 text-display-md leading-none">
                <span id="featured-title">Homes of the moment</span>
              </SplitReveal>
            </div>
            <Link
              href="/properties"
              data-magnetic
              className="group flex shrink-0 items-center gap-2 text-sm text-subtle transition-colors hover:text-brand"
            >
              View all <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
          <Suspense fallback={<div aria-hidden className="min-h-[32rem] animate-pulse rounded-xl bg-muted" />}>
            <LiveFeatured />
          </Suspense>
        </section>
      </div>

      <div className="mx-auto max-w-7xl px-6 md:px-10">
        {/* ── Stats ───────────────────────────────────────────────── */}
        <section className="mt-24 md:mt-40">
          <p className="eyebrow">
            <Scramble text="In numbers" />
          </p>
          <Suspense fallback={<div aria-hidden className="mt-10 h-[22rem] animate-pulse rounded-xl bg-muted md:h-[11rem]" />}>
            <LiveStats />
          </Suspense>
        </section>

        {/* ── Testimonials ────────────────────────────────────────── */}
        <Suspense>
          <LiveTestimonials />
        </Suspense>
      </div>
    </main>
  );
}

async function LiveFeatured() {
  await connection();
  const cards = (await getFeaturedProperties()).map(toCardView);
  return (
    <Reveal>
      <FeaturedIndex homes={cards} />
    </Reveal>
  );
}

async function LiveStats() {
  await connection();
  const stats = await getStats();
  const portfolio = pkrParts(stats.portfolioValue);
  return (
    <Reveal as="dl" stagger={0.12} className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-3">
      {(
        [
          ["Homes on the market", String(stats.listings).padStart(2, "0"), ""],
          ["Value under representation", portfolio.value, `PKR ${portfolio.unit}`],
          ["Neighbourhoods covered", String(stats.neighbourhoods).padStart(2, "0"), ""],
        ] as const
      ).map(([label, value, unit]) => (
        <div key={label} className="bg-background p-10">
          <dd className="font-display text-display-lg leading-none whitespace-nowrap text-brand">
            <Counter value={value} />
            {unit && <span className="ml-3 align-baseline font-sans text-base tracking-wide text-subtle">{unit}</span>}
          </dd>
          <dt className="mt-4 text-sm text-subtle">{label}</dt>
        </div>
      ))}
    </Reveal>
  );
}

async function LiveTestimonials() {
  await connection();
  const testimonials = await getTestimonials();
  if (testimonials.length === 0) return null;
  return (
    <section className="mt-24 md:mt-40">
      <p className="eyebrow">
        <Scramble text="Kind words" />
      </p>
      <Reveal as="ul" stagger={0.15} className="mt-10 grid gap-4 md:gap-6 lg:grid-cols-3">
        {testimonials.map((t) => (
          <li key={t.id} className="flex flex-col rounded-2xl border border-border bg-surface p-6 md:p-8">
            <Quote className="size-6 text-brand" />
            <blockquote className="mt-6 flex-1 font-display text-xl leading-snug text-pretty md:text-2xl lg:text-xl xl:text-2xl">{t.quote}</blockquote>
            <div className="mt-8 flex items-center gap-3">
              {t.photoUrl ? (
                <div className="relative size-10 overflow-hidden rounded-full">
                  <MediaImage src={t.photoUrl} alt="" fill sizes="40px" className="object-cover" />
                </div>
              ) : (
                <div className="grid size-10 place-items-center rounded-full bg-muted font-display text-lg">
                  {t.author[0]}
                </div>
              )}
              <div>
                <p className="text-sm font-medium">{t.author}</p>
                <p className="text-xs text-subtle">{t.role}</p>
              </div>
            </div>
          </li>
        ))}
      </Reveal>
    </section>
  );
}
