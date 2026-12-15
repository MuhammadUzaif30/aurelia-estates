"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/listings", label: "Listings" },
  { href: "/admin/enquiries", label: "Enquiries" },
  { href: "/admin/agents", label: "Agents" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/account", label: "Account" },
];

/** Highlights the current section. Reads the URL, so it renders inside Suspense with AdminNavLinks as fallback. */
export function AdminNav() {
  return <AdminNavLinks pathname={usePathname()} />;
}

export function AdminNavLinks({ pathname }: { pathname?: string }) {
  return (
    <nav aria-label="Admin" className="flex gap-1 overflow-x-auto md:flex-col">
      {LINKS.map((l) => {
        const active = pathname != null && (l.href === "/admin" ? pathname === "/admin" : pathname.startsWith(l.href));
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            // On phones the row scrolls sideways: bring the current section into view
            ref={active ? (el) => el?.scrollIntoView({ block: "nearest", inline: "nearest" }) : undefined}
            className={cn(
              "px-3 py-2 text-sm whitespace-nowrap transition-colors",
              active ? "bg-contrast/8 text-contrast" : "text-subtle hover:text-contrast",
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
