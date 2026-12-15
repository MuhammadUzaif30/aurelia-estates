import type { Metadata, Viewport } from "next";
import { Jost, Newsreader } from "next/font/google";
import { THEME, THEME_COLOR, THEME_STORAGE_KEY, THEMES } from "@/lib/theme";
import "./globals.css";

// Display: Newsreader (editorial serif; its optical-size axis draws finer
// detail at headline sizes). Text, labels and figures: Jost (geometric sans).
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
});
const jost = Jost({ variable: "--font-jost", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Aurelia Estates — Extraordinary homes", template: "%s · Aurelia Estates" },
  description: "Villas, penthouses and residences in Islamabad, curated by Aurelia Estates.",
};

export const viewport: Viewport = {
  themeColor: THEME_COLOR[THEME],
};

// Runs before first paint: marks JS as available (so reveal animations may hide
// text until they play), applies the visitor's saved theme (no flash of the
// default) and skips the intro on repeat visits in this session.
const BOOT_SCRIPT = `(function(){var d=document.documentElement;d.classList.add("js");try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(${JSON.stringify(THEMES)}.indexOf(t)>-1)d.dataset.theme=t}catch(e){}try{if(sessionStorage.getItem("aurelia:preloaded"))d.classList.add("no-preloader")}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme={THEME}
      className={`${newsreader.variable} ${jost.variable} h-full`}
      suppressHydrationWarning
    >
      <body className="grain flex min-h-full flex-col">
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
        {children}
      </body>
    </html>
  );
}
