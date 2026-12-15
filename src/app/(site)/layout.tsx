import { SiteChrome } from "@/components/layout/site-chrome";
import { Cursor } from "@/components/motion/cursor";
import { Preloader } from "@/components/motion/preloader";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Preloader />
      <Cursor />
      <SiteChrome>{children}</SiteChrome>
    </>
  );
}
