import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { SettingsForm } from "@/components/admin/settings-form";
import { requireAdmin } from "@/lib/auth";
import { isPlaceholderEmail } from "@/lib/deliverability";
import { env } from "@/lib/env";
import { resolveNotifyAddress } from "@/lib/mail-templates";
import { prisma } from "@/lib/prisma";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/panel-skeleton";

export const metadata: Metadata = { title: "Settings" };

/**
 * The data sits in Suspense inside the page so client navigations within the admin
 * (filters, opening a row, the side nav) show a skeleton at once instead of blocking.
 */
export default function SettingsPage() {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <SettingsPageContent />
    </Suspense>
  );
}

async function SettingsPageContent() {
  await requireAdmin();
  // Read directly (not the cached public query) so the form always shows what's stored
  const rows = await prisma.setting.findMany();
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, string | undefined>;

  const notifyOverride = resolveNotifyAddress(env.ENQUIRY_NOTIFY_EMAIL, null);
  const placeholder = s.email && isPlaceholderEmail(s.email) ? "This address can't receive mail (a placeholder domain). " : "";
  const emailHint = placeholder + (notifyOverride
    ? `Shown on the site. Enquiry alerts go to ${notifyOverride} (set by ENQUIRY_NOTIFY_EMAIL); this address is only their fallback.`
    : "Shown on the site, and where enquiry alerts are emailed: it's the fallback when ENQUIRY_NOTIFY_EMAIL isn't set, as now.");

  return (
    <>
      <PageHeader title="Settings" intro="Contact details shown across the public site." />
      <SettingsForm
        emailHint={emailHint}
        values={{ phone: s.phone ?? "", whatsapp: s.whatsapp ?? "", email: s.email ?? "", officeAddress: s.officeAddress ?? "" }}
      />
    </>
  );
}
