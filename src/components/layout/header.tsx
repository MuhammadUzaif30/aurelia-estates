import { connection } from "next/server";
import { Suspense } from "react";
import { getSettings } from "@/lib/queries";
import { LiveSiteHeader, SiteHeader } from "./site-header";

/**
 * Server wrapper: hands the contact details to the client header. Settings come from the
 * database, which the build never reads, so they load at request time (from the tagged
 * cache after the first request). The fallback is the same header without the menu's
 * contact lines, so nothing on the bar shifts.
 *
 * The header also reads the URL (active link, menu state), which must sit inside
 * Suspense, or pages regenerated on demand fail to render.
 */
export function Header() {
  return (
    <Suspense fallback={<SiteHeader pathname="" />}>
      <HeaderWithSettings />
    </Suspense>
  );
}

async function HeaderWithSettings() {
  await connection();
  const s = await getSettings();
  return (
    <Suspense fallback={<SiteHeader phone={s.phone} email={s.email} pathname="" />}>
      <LiveSiteHeader phone={s.phone} email={s.email} />
    </Suspense>
  );
}
