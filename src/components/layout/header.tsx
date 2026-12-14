import { getSettings } from "@/lib/queries";
import { SiteHeader } from "./site-header";

/** Server wrapper: hands the (cached) contact details to the client header's mobile menu. */
export async function Header() {
  const s = await getSettings();
  return <SiteHeader phone={s.phone} email={s.email} />;
}
