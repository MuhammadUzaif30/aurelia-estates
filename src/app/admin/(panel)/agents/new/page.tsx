import type { Metadata } from "next";
import { AgentForm } from "@/components/admin/agent-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/auth";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "New agent" };

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function NewAgentPage() {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <NewAgentPageContent />
    </Suspense>
  );
}

async function NewAgentPageContent() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="New agent" intro="Add their photo on the next page, once the agent is saved." />
      <AgentForm />
    </>
  );
}
