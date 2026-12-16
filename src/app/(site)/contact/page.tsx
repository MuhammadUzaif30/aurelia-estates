import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { EnquiryForm } from "@/components/property/enquiry-form";
import { getSettings } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Contact",
  description: "Book a viewing or ask us anything.",
};

export default function ContactPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-6 pt-36 md:px-10">
      <div className="grid gap-20 lg:grid-cols-2">
        <div>
          <p className="eyebrow">Contact</p>
          <h1 className="mt-4 text-display-lg leading-[0.95]">
            Tell us what you&apos;re <em className="text-brand">looking</em> for.
          </h1>
          <p className="mt-8 max-w-md text-lg text-subtle">
            Leave your details and an advisor will call you back — usually within the hour, always within a day.
          </p>

          <Suspense fallback={<div aria-hidden className="mt-16 h-[17rem] border-y border-border" />}>
            <Channels />
          </Suspense>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-8 md:p-12">
          <p className="font-display text-3xl">Send us a message</p>
          <EnquiryForm className="mt-8" />
        </div>
      </div>
    </main>
  );
}

// Contact details come from settings in the database, which the build never reads.
async function Channels() {
  await connection();
  const s = await getSettings();
  const channels = [
    { icon: Phone, label: "Call", value: s.phone, href: `tel:${s.phone?.replace(/\s/g, "")}` },
    { icon: MessageCircle, label: "WhatsApp", value: "Message us", href: `https://wa.me/${s.whatsapp?.replace(/\D/g, "")}`, external: true },
    { icon: Mail, label: "Email", value: s.email, href: `mailto:${s.email}` },
    { icon: MapPin, label: "Visit", value: s.officeAddress },
  ];
  return (
    <ul className="mt-16 divide-y divide-border border-y border-border">
      {channels.map(({ icon: Icon, label, value, href, external }) => {
        const content = (
          <>
            <Icon className="size-5 text-brand" />
            <span className="meta-label w-24">{label}</span>
            <span>{value}</span>
          </>
        );
        return (
          <li key={label}>
            {href ? (
              <a
                href={href}
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="flex items-center gap-5 py-5 transition-colors hover:text-brand"
              >
                {content}
              </a>
            ) : (
              <div className="flex items-center gap-5 py-5">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
