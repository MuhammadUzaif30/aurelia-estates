import { Suspense } from "react";
import Link from "next/link";
import { logout } from "@/app/admin/actions/auth";
import { AdminNav, AdminNavLinks } from "@/components/admin/admin-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { getAdmin } from "@/lib/auth";

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="border-b border-contrast/10 bg-surface md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:flex-col md:border-r md:border-b-0">
        <div className="flex items-center justify-between px-5 pt-5 pb-3 md:pb-8">
          <Link href="/admin" className="font-display text-xl">
            Aurelia <span className="text-subtle">admin</span>
          </Link>
          <ThemeToggle className="md:hidden" />
        </div>
        <div className="px-3 pb-3 md:flex-1">
          <Suspense fallback={<AdminNavLinks />}>
            <AdminNav />
          </Suspense>
        </div>
        <div className="hidden space-y-3 border-t border-contrast/10 p-5 md:block">
          <Suspense fallback={<p className="h-5" />}>
            <SignedInAs />
          </Suspense>
          <div className="flex items-center justify-between">
            <Link href="/" className="text-sm text-subtle hover:text-contrast">
              View site
            </Link>
            <ThemeToggle />
          </div>
          <form action={logout}>
            <button type="submit" className="text-sm text-subtle hover:text-contrast">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <main id="main" className="mx-auto w-full max-w-6xl px-5 py-8 md:px-10 md:py-12">
          {children}
        </main>
        <form action={logout} className="border-t border-contrast/10 px-5 py-5 md:hidden">
          <button type="submit" className="text-sm text-subtle hover:text-contrast">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

async function SignedInAs() {
  const admin = await getAdmin();
  return <p className="truncate text-sm text-subtle">{admin ? admin.email : ""}</p>;
}
