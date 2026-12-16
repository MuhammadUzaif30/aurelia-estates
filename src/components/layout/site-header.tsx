"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Heart, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFavorites } from "@/lib/favorites";
import { useLenis } from "@/components/motion/smooth-scroll";
import { useHydrated } from "@/lib/use-hydrated";
import { HeaderSearch } from "./header-search";
import { Logo, NAV } from "./nav";
import { ThemeSwitch, ThemeToggle } from "./theme-toggle";

const MENU = [{ href: "/", label: "Home" }, ...NAV, { href: "/favorites", label: "Saved homes" }];

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

type HeaderProps = { phone?: string; email?: string };

/** The header for the current URL. Render inside Suspense (see Header). */
export function LiveSiteHeader(props: HeaderProps) {
  return <SiteHeader {...props} pathname={usePathname()} />;
}

/**
 * `pathname` is "" in the Suspense fallback, where routes with dynamic params can't
 * know the URL while prerendering: no link is marked active until the live header streams in.
 */
export function SiteHeader({ phone, email, pathname }: HeaderProps & { pathname: string }) {
  const favorites = useFavorites();
  const lenis = useLenis();
  const [scrolled, setScrolled] = useState(false);
  // Menu is "open for a given path": navigating anywhere closes it without an effect
  const [openOn, setOpenOn] = useState<string | null>(null);
  const hydrated = useHydrated();
  const open = openOn !== null && openOn === pathname;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // While the menu is open: lock page scroll (native and Lenis), close on Escape
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.style.overflow = "hidden";
    lenis?.stop();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenOn(null);
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = "";
      lenis?.start();
      window.removeEventListener("keydown", onKey);
    };
  }, [open, lenis]);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-[background-color,backdrop-filter,border-color] duration-500",
        // Transparent over the homepage hero's dark photo: keep light text there
        pathname === "/" && !scrolled && !open && "on-dark",
        open
          ? "border-b border-border bg-canvas"
          : scrolled
            ? "border-b border-border bg-canvas/75 backdrop-blur-xl"
            : "border-b border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-6 md:px-10">
        <Logo />

        <nav className="hidden items-center gap-8 md:flex lg:gap-10" aria-label="Main">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative text-sm transition-colors hover:text-foreground",
                  active ? "text-foreground" : "text-subtle",
                )}
              >
                {item.label}
                <span
                  className={cn(
                    "absolute -bottom-1.5 left-0 h-px bg-brand transition-all duration-500 ease-out-expo",
                    active ? "w-full" : "w-0",
                  )}
                />
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1 md:gap-2">
          {!open && <HeaderSearch />}
          <ThemeToggle className="hidden md:grid" />
          <Link
            href="/favorites"
            className="relative grid size-10 place-items-center rounded-full text-subtle transition-colors hover:text-foreground"
            aria-label={`Saved homes (${favorites.length})`}
          >
            <Heart className="size-[18px]" />
            {favorites.length > 0 && (
              <span className="absolute top-1 right-1 grid size-4 place-items-center rounded-full bg-brand tabular-nums text-[0.6rem] text-canvas">
                {favorites.length}
              </span>
            )}
          </Link>
          <Link
            href="/contact"
            className="ml-1 hidden rounded-full border border-brand/40 px-5 py-2 text-sm text-brand transition-colors hover:bg-brand hover:text-canvas lg:inline-block"
          >
            Book a viewing
          </Link>
          <button
            type="button"
            className="-mr-2 grid size-10 place-items-center rounded-full md:hidden"
            onClick={() => setOpenOn(open ? null : pathname)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            data-hydrated={hydrated || undefined} // lets tests wait until a tap is handled
          >
            <span className="relative block size-5">
              <Menu className={cn("absolute inset-0 size-5 transition-[opacity,rotate] duration-300", open ? "rotate-90 opacity-0" : "opacity-100")} />
              <X className={cn("absolute inset-0 size-5 transition-[opacity,rotate] duration-300", open ? "opacity-100" : "-rotate-90 opacity-0")} />
            </span>
          </button>
        </div>
      </div>

      {open && (
        <nav
          id="mobile-menu"
          aria-label="Mobile"
          data-lenis-prevent
          className="fixed inset-x-0 top-18 bottom-0 flex flex-col overflow-y-auto overscroll-contain bg-canvas px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] animate-in fade-in duration-300 md:hidden"
        >
          <ul>
            {MENU.map((item, i) => {
              const active = isActive(pathname, item.href);
              const count = item.href === "/favorites" ? favorites.length : 0;
              return (
                <li
                  key={item.href}
                  className="border-b border-border animate-in fade-in slide-in-from-bottom-3 fill-mode-both duration-500 ease-out-expo"
                  style={{ animationDelay: `${60 + i * 45}ms` }}
                >
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className="group flex items-center justify-between gap-4 py-4"
                  >
                    <span className={cn("font-display text-[1.9rem] leading-none", active ? "text-brand italic" : "text-contrast")}>
                      {item.label}
                      {count > 0 && <span className="ml-2 align-top font-sans text-xs tabular-nums not-italic text-subtle">{count}</span>}
                    </span>
                    <ArrowUpRight
                      className={cn(
                        "size-5 shrink-0 transition-[color,translate] duration-300 group-active:translate-x-0.5 group-active:-translate-y-0.5",
                        active ? "text-brand" : "text-subtle",
                      )}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>

          <div
            className="mt-auto space-y-6 pt-10 animate-in fade-in slide-in-from-bottom-3 fill-mode-both duration-500 ease-out-expo"
            style={{ animationDelay: `${60 + MENU.length * 45}ms` }}
          >
            <Link
              href="/contact"
              className="flex h-13 items-center justify-between rounded-full bg-brand px-6 text-canvas transition-colors active:bg-contrast"
            >
              Book a viewing
              <ArrowRight className="size-4" />
            </Link>

            <div className="flex items-center justify-between gap-4">
              <span className="meta-label">Theme</span>
              <ThemeSwitch className="w-44" />
            </div>

            {(phone || email) && (
              <div className="flex flex-wrap justify-between gap-x-6 gap-y-2 border-t border-border pt-5 text-sm">
                {phone && (
                  <a href={`tel:${phone.replace(/\s/g, "")}`} className="tabular-nums text-subtle transition-colors hover:text-contrast">
                    {phone}
                  </a>
                )}
                {email && (
                  <a href={`mailto:${email}`} className="text-subtle transition-colors hover:text-contrast">
                    {email}
                  </a>
                )}
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
