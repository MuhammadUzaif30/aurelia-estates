import type { Metadata } from "next";
import { AgentPortrait } from "@/components/agent/agent-portrait";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Mail, Phone } from "lucide-react";
import { PropertyGrid } from "@/components/property/property-grid";
import { getAgentBySlug, getAgents } from "@/lib/queries";
import { toCardView } from "@/lib/view-models";

export async function generateStaticParams() {
  const agents = await getAgents();
  return agents.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata(props: PageProps<"/agents/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const a = await getAgentBySlug(slug);
  return a ? { title: a.name, description: a.bio } : { title: "Advisor not found" };
}

export default function AgentPage(props: PageProps<"/agents/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-6 pt-28 md:px-10">
      <Link href="/agents" className="inline-flex items-center gap-2 text-sm text-subtle transition-colors hover:text-brand">
        <ArrowLeft className="size-4" /> All advisors
      </Link>
      <Suspense fallback={<div className="mt-10 h-[28rem] animate-pulse rounded-xl bg-muted" />}>
        <AgentDetail params={props.params} />
      </Suspense>
    </main>
  );
}

async function AgentDetail({ params }: Pick<PageProps<"/agents/[slug]">, "params">) {
  const { slug } = await params;
  const a = await getAgentBySlug(slug);
  if (!a) notFound();

  return (
    <>
      <section className="mt-10 grid gap-12 md:grid-cols-[22rem_1fr] md:items-end">
        <div className="relative aspect-[3/4] overflow-hidden rounded-xl">
          <AgentPortrait name={a.name} photoUrl={a.photoUrl} priority sizes="(min-width: 768px) 22rem, 100vw" monogramClassName="text-8xl" />
        </div>
        <div>
          <p className="eyebrow">{a.title}</p>
          <h1 className="mt-4 text-display-lg leading-none">{a.name}</h1>
          <p className="mt-8 max-w-xl text-xl text-contrast/90">{a.bio}</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <a href={`tel:${a.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-canvas transition-colors hover:bg-contrast">
              <Phone className="size-4" /> {a.phone}
            </a>
            <a href={`mailto:${a.email}`} className="inline-flex items-center gap-2 rounded-full border border-border px-6 py-3 transition-colors hover:border-brand hover:text-brand">
              <Mail className="size-4" /> Email {a.name.split(" ")[0]}
            </a>
          </div>
        </div>
      </section>

      {a.properties.length > 0 && (
        <section className="mt-24 md:mt-32">
          <div className="flex items-end justify-between border-b border-border pb-6">
            <h2 className="text-display-md">Listings by {a.name.split(" ")[0]}</h2>
            <span className="meta-label">
              {a.properties.length} {a.properties.length === 1 ? "home" : "homes"}
            </span>
          </div>
          <PropertyGrid properties={a.properties.map(toCardView)} className="mt-10" />
        </section>
      )}
    </>
  );
}
