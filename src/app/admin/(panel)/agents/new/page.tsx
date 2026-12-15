import type { Metadata } from "next";
import { AgentForm } from "@/components/admin/agent-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "New agent" };

export default async function NewAgentPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="New agent" intro="Add their photo on the next page, once the agent is saved." />
      <AgentForm />
    </>
  );
}
