import { SiteFooter } from "@/components/layout/site-footer";
import { Header } from "@/components/layout/header";
import { SmoothScroll } from "@/components/motion/smooth-scroll";

/** Skip link, header, content and footer inside smooth scrolling. Shared by the site layout and the root 404. */
export function SiteChrome({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only z-[100] rounded-full bg-brand px-4 py-2 text-canvas focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
      >
        Skip to content
      </a>
      <SmoothScroll>
        <Header />
        <div id="main" className="flex-1">
          {children}
        </div>
        <SiteFooter />
      </SmoothScroll>
    </>
  );
}
