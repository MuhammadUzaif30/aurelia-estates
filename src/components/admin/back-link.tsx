import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** A quiet link back to a list page, above the page title. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="mb-4 inline-flex items-center gap-1.5 text-sm text-subtle transition-colors hover:text-contrast">
      <ArrowLeft className="size-3.5" aria-hidden />
      {children}
    </Link>
  );
}
