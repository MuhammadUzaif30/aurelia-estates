import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AgentForm } from "@/components/admin/agent-form";
import { AgentPhoto } from "@/components/admin/agent-photo";
import { DeleteAgentButton } from "@/components/admin/delete-agent-button";
import { Badge } from "@/components/admin/fields";
import { PageHeader } from "@/components/admin/page-header";
import { getAgentForEdit } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "Edit agent" };

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function EditAgentPage(props: PageProps<"/admin/agents/[id]">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <EditAgentPageContent {...props} />
    </Suspense>
  );
}

async function EditAgentPageContent({ params, searchParams }: PageProps<"/admin/agents/[id]">) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const a = await getAgentForEdit(id);
  if (!a) notFound();

  return (
    <>
      <PageHeader
        title={a.name}
        intro={a.title}
        actions={
          <Link href={`/agents/${a.slug}`} className="text-sm text-subtle hover:text-contrast">
            View on site
          </Link>
        }
      />
      {sp.created && (
        <p role="status" className="mb-6 border-l-2 border-brand bg-surface px-4 py-3 text-sm">
          Agent created. Add a photo below.
        </p>
      )}

      <section aria-labelledby="photo-heading" className="mb-10">
        <h2 id="photo-heading" className="mb-4 font-display text-2xl">
          Photo
        </h2>
        <AgentPhoto agentId={a.id} name={a.name} photoUrl={a.photoUrl} />
      </section>

      <section aria-labelledby="details-heading" className="mb-10 border-t border-contrast/10 pt-6">
        <h2 id="details-heading" className="mb-5 font-display text-2xl">
          Details
        </h2>
        <AgentForm
          values={{
            id: a.id,
            name: a.name,
            slug: a.slug,
            title: a.title,
            bio: a.bio,
            email: a.email,
            phone: a.phone,
            position: String(a.position),
          }}
        />
      </section>

      <section aria-labelledby="listings-heading" className="mb-10 border-t border-contrast/10 pt-6">
        <h2 id="listings-heading" className="mb-4 font-display text-2xl">
          Listings
        </h2>
        {a.properties.length === 0 ? (
          <p className="text-sm text-subtle">None assigned. Assign agents from a listing&apos;s edit page.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {a.properties.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <Link href={`/admin/listings/${p.id}`} className="hover:text-brand">
                  {p.title}
                </Link>
                {!p.published && <Badge tone="muted">Draft</Badge>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="danger-heading" className="border-t border-contrast/10 pt-6">
        <h2 id="danger-heading" className="sr-only">
          Delete
        </h2>
        <DeleteAgentButton id={a.id} name={a.name} listings={a.properties.length} />
      </section>
    </>
  );
}
