import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getStats } from "@/lib/queries";
import { formatPrice } from "@/lib/format";

export const metadata: Metadata = {
  title: "About",
  description: "A small, independent agency for extraordinary homes.",
};

const VALUES = [
  ["Discretion", "Many of our homes never reach a portal. We work quietly, for buyers and sellers who value privacy."],
  ["Honesty", "We'll tell you when a home isn't right — even if it costs us the sale. Long relationships beat quick deals."],
  ["Craft", "Every listing is photographed, written and presented with the care the home deserves."],
] as const;

export default async function AboutPage() {
  const stats = await getStats();

  return (
    <main className="mx-auto w-full max-w-7xl px-6 pt-36 md:px-10">
      <p className="eyebrow">— Our story</p>
      <h1 className="mt-4 max-w-5xl text-display-lg leading-[0.95]">
        A small agency with an <em className="text-gold">uncompromising</em> eye for homes.
      </h1>

      <div className="relative mt-20 aspect-[21/9] overflow-hidden rounded-xl">
        <Image
          src="https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=2400&q=80"
          alt="Living room with floor-to-ceiling windows"
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
      </div>

      <section className="mt-24 grid gap-12 md:grid-cols-2">
        <p className="text-2xl leading-relaxed text-bone/90">
          Aurelia began with a simple idea: the search for a home should feel as considered as the home itself. We
          represent a small number of exceptional properties, and we know each one intimately.
        </p>
        <p className="leading-relaxed text-stone">
          Our advisors live in the neighbourhoods they sell. They know which terraces catch the evening light, which
          streets are quiet at night and which developments are worth waiting for. When you enquire, you speak to a
          person — not a call centre — and you&apos;ll hear back within the hour.
        </p>
      </section>

      <dl className="mt-24 grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-3">
        {[
          ["Homes listed", String(stats.listings).padStart(2, "0")],
          ["Portfolio value", formatPrice(stats.portfolioValue)],
          ["Neighbourhoods", String(stats.neighbourhoods).padStart(2, "0")],
        ].map(([label, value]) => (
          <div key={label} className="bg-background p-10">
            <dt className="eyebrow">{label}</dt>
            <dd className="mt-4 font-display text-display-md leading-none">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-32">
        <p className="eyebrow">— What we believe</p>
        <ul className="mt-10">
          {VALUES.map(([title, body], i) => (
            <li key={title} className="grid gap-4 border-t border-border py-10 md:grid-cols-[6rem_1fr_2fr]">
              <span className="font-mono text-sm text-gold">0{i + 1}</span>
              <h2 className="text-4xl">{title}</h2>
              <p className="text-lg text-stone">{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-20 flex flex-wrap gap-4">
        <Link href="/agents" className="rounded-full bg-gold px-7 py-3.5 text-ink transition-colors hover:bg-bone">
          Meet the team
        </Link>
        <Link href="/properties" className="rounded-full border border-border px-7 py-3.5 transition-colors hover:border-gold hover:text-gold">
          Browse homes
        </Link>
      </div>
    </main>
  );
}
