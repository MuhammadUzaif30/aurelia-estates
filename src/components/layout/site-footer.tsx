import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getSettings } from "@/lib/queries";
import { Logo, NAV } from "./nav";

// The office and contact columns come from settings in the database, which the build
// never reads; they stream in at request time (cached after the first request) while the
// rest of the footer is part of the static shell.
export function SiteFooter() {
  return (
    <footer className="on-dark mt-24 bg-canvas md:mt-32">
      <div className="mx-auto max-w-7xl px-6 py-20 md:px-10">
        <p className="eyebrow">Begin the conversation</p>
        <Link
          href="/contact"
          className="mt-6 block font-display text-display-lg leading-none transition-colors hover:text-brand"
        >
          Let&apos;s find <em>your</em> place.
        </Link>

        <div className="mt-20 grid gap-12 text-sm md:grid-cols-4">
          <div className="space-y-4">
            <Logo />
            <p className="max-w-xs text-subtle">Extraordinary homes, quietly found.</p>
          </div>
          <div>
            <p className="eyebrow mb-4">Explore</p>
            <ul className="space-y-2">
              {NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href} className="text-subtle transition-colors hover:text-foreground">
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <Suspense fallback={<ContactColumns />}>
            <LiveContactColumns />
          </Suspense>
        </div>

        <div className="mt-20 flex flex-col justify-between gap-4 border-t border-border pt-8 text-xs text-subtle md:flex-row">
          <p>© Aurelia Estates. A portfolio project.</p>
          <p className="tabular-nums tracking-widest uppercase">Photography via Unsplash</p>
        </div>
      </div>
    </footer>
  );
}

async function LiveContactColumns() {
  await connection();
  return <ContactColumns s={await getSettings()} />;
}

/** Without settings (the fallback) the columns keep their headings and height. */
function ContactColumns({ s }: { s?: Awaited<ReturnType<typeof getSettings>> }) {
  if (!s) {
    return (
      <>
        <div className="min-h-24">
          <p className="eyebrow mb-4">Office</p>
        </div>
        <div className="min-h-24">
          <p className="eyebrow mb-4">Contact</p>
        </div>
      </>
    );
  }
  return (
    <>
      <div>
        <p className="eyebrow mb-4">Office</p>
        <p className="text-subtle">{s.officeAddress}</p>
      </div>
      <div>
        <p className="eyebrow mb-4">Contact</p>
        <ul className="space-y-2 text-subtle">
          <li>
            <a href={`tel:${s.phone?.replace(/\s/g, "")}`} className="hover:text-foreground">
              {s.phone}
            </a>
          </li>
          <li>
            <a href={`mailto:${s.email}`} className="hover:text-foreground">
              {s.email}
            </a>
          </li>
          {s.whatsapp && (
            <li>
              <a
                href={`https://wa.me/${s.whatsapp.replace(/\D/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground"
              >
                WhatsApp
              </a>
            </li>
          )}
        </ul>
      </div>
    </>
  );
}
