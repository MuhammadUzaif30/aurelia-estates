import type { Metadata } from "next";
import { AccountForm } from "@/components/admin/account-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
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
