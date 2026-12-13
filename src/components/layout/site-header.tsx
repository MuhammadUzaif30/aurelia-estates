"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Heart, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFavorites } from "@/lib/favorites";
import { Logo, NAV } from "./nav";

export function SiteHeader() {
  const pathname = usePathname();
  const favorites = useFavorites();
  const [scrolled, setScrolled] = useState(false);
  // Menu is "open for a given path": navigating anywhere closes it without an effect
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Lock page scroll while the menu is open
  useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
  }, [open]);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-[background-color,backdrop-filter,border-color] duration-500",
        scrolled || open
          ? "border-b border-border bg-ink/70 backdrop-blur-xl"
          : "border-b border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-6 md:px-10">
        <Logo />

        <nav className="hidden items-center gap-10 md:flex" aria-label="Main">
          {NAV.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative text-sm transition-colors hover:text-foreground",
                  active ? "text-foreground" : "text-stone",
                )}
              >
                {item.label}
                <span
                  className={cn(
                    "absolute -bottom-1.5 left-0 h-px bg-gold transition-all duration-500 ease-out-expo",
                    active ? "w-full" : "w-0",
                  )}
                />
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/favorites"
            className="relative grid size-10 place-items-center rounded-full text-stone transition-colors hover:text-foreground"
            aria-label={`Saved homes (${favorites.length})`}
          >
            <Heart className="size-[18px]" />
            {favorites.length > 0 && (
              <span className="absolute top-1 right-1 grid size-4 place-items-center rounded-full bg-gold font-mono text-[0.6rem] text-ink">
                {favorites.length}
              </span>
            )}
          </Link>
          <Link
            href="/contact"
            className="hidden rounded-full border border-gold/40 px-5 py-2 text-sm text-gold transition-colors hover:bg-gold hover:text-ink md:inline-block"
          >
            Book a viewing
          </Link>
          <button
            type="button"
            className="grid size-10 place-items-center rounded-full md:hidden"
            onClick={() => setOpenOn(open ? null : pathname)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {open && (
        <nav
          id="mobile-menu"
          className="h-[calc(100dvh-4.5rem)] border-t border-border bg-ink px-6 py-10 md:hidden"
          aria-label="Mobile"
        >
          <ul className="space-y-6">
            {[{ href: "/", label: "Home" }, ...NAV, { href: "/favorites", label: "Saved homes" }].map((item, i) => (
              <li key={item.href} className="animate-in fade-in slide-in-from-bottom-4 fill-mode-both" style={{ animationDelay: `${i * 60}ms` }}>
                <Link href={item.href} className="font-display text-5xl">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
