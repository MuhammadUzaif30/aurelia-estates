import type { Metadata } from "next";
import Link from "next/link";
import { primaryButton } from "@/components/admin/fields";
import { PageHeader } from "@/components/admin/page-header";
import { AgentPortrait } from "@/components/agent/agent-portrait";
import { getAdminAgents } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "Agents" };

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function AgentsPage(props: PageProps<"/admin/agents">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <AgentsPageContent {...props} />
    </Suspense>
  );
}

async function AgentsPageContent({ searchParams }: PageProps<"/admin/agents">) {
  await requireAdmin();
  const [agents, sp] = await Promise.all([getAdminAgents(), searchParams]);
  const unassigned = Number(sp.deleted);

  return (
    <>
      <PageHeader
        title="Agents"
        intro="Shown on the agents page in this order, and on the listings they handle."
        actions={
          <Link href="/admin/agents/new" className={primaryButton}>
            New agent
          </Link>
        }
      />
      {sp.deleted !== undefined && (
        <p role="status" className="mb-6 border-l-2 border-brand bg-surface px-4 py-3 text-sm">
          Agent deleted.
          {unassigned > 0 && ` ${unassigned} ${unassigned === 1 ? "listing is" : "listings are"} now unassigned; assign them from Listings.`}
        </p>
      )}
      {agents.length === 0 ? (
        <p className="border border-contrast/10 px-4 py-10 text-center text-subtle">No agents yet.</p>
      ) : (
        <ul className="divide-y divide-contrast/10 border-y border-contrast/10">
          {agents.map((a) => (
            <li key={a.id}>
              <Link href={`/admin/agents/${a.id}`} className="flex items-center gap-4 px-3 py-3 transition-colors hover:bg-surface">
                <span className="on-dark relative size-12 shrink-0 overflow-hidden rounded-full bg-surface">
                  <AgentPortrait name={a.name} photoUrl={a.photoUrl} sizes="48px" monogramClassName="text-lg" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{a.name}</span>
                  <span className="block truncate text-sm text-subtle">{a.title}</span>
                </span>
                <span className="shrink-0 text-right text-sm text-subtle tabular-nums">
                  {a._count.properties} {a._count.properties === 1 ? "listing" : "listings"}
                  <span className="block text-xs">Order {a.position}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
