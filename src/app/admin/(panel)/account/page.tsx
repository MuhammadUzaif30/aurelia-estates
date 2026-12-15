import type { Metadata } from "next";
import { AccountForm } from "@/components/admin/account-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/auth";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "Account" };

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function AccountPage() {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <AccountPageContent />
    </Suspense>
  );
}

async function AccountPageContent() {
  const admin = await requireAdmin();
  return (
    <>
      <PageHeader title="Account" intro={`Signed in as ${admin.email}.`} />
      <section aria-labelledby="password-heading">
        <h2 id="password-heading" className="mb-2 font-display text-2xl">
          Change password
        </h2>
        <p className="mb-6 max-w-md text-sm text-subtle">
          Changing it signs you out everywhere else. This browser stays signed in.
        </p>
        <AccountForm email={admin.email} />
      </section>
    </>
  );
}
