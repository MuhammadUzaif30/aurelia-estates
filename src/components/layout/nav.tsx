import Link from "next/link";
import { cn } from "@/lib/utils";

// Shared by the (client) header and the (server) footer, so it must not be a client module.

export const NAV = [
  { href: "/properties", label: "Properties" },
  { href: "/agents", label: "Agents" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
] as const;

export function Logo({ className }: { className?: string }) {
  return (
    // The accessible name starts with the visible words (WCAG 2.5.3), so the space between
    // the two spans is real text, not just the gap
    <Link href="/" className={cn("group flex items-baseline gap-2", className)} aria-label="Aurelia Estates, home">
      <span className="font-display text-2xl">Aurelia</span>{" "}
      <span className="eyebrow text-[0.6rem]! transition-colors group-hover:text-brand">Estates</span>
    </Link>
  );
}
