import { Suspense } from "react";
import { getSettings } from "@/lib/queries";
import { LiveSiteHeader, SiteHeader } from "./site-header";

/**
 * Server wrapper: hands the (cached) contact details to the client header. The header
 * reads the URL (active link, menu state), which must sit inside Suspense: otherwise
 * pages regenerated on demand (e.g. a listing edited after the build) fail to render.
 * Static routes still prerender the live header; the fallback is the same header with
 * no active link.
 */
export async function Header() {
  const s = await getSettings();
  return (
    <Suspense fallback={<SiteHeader phone={s.phone} email={s.email} pathname="" />}>
      <LiveSiteHeader phone={s.phone} email={s.email} />
    </Suspense>
  );
}
