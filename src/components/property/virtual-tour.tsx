"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Move3d, X } from "lucide-react";
import { useLenis } from "@/components/motion/smooth-scroll";
import { isSampleTour } from "@/lib/tours";

const TourScene = dynamic(() => import("./tour-scene"), { ssr: false });

export function VirtualTour({ url, title }: { url: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const lenis = useLenis();
  const onReady = useCallback(() => setLoaded(true), []);
  // The bundled CC0 panoramas aren't of the listed home, so they say so; uploaded tours don't
  const sample = isSampleTour(url);

  useEffect(() => {
    if (!open) return;
    lenis?.stop();
    document.documentElement.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      lenis?.start();
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, lenis]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group relative flex w-full items-center gap-6 overflow-hidden rounded-xl border border-border p-6 text-left transition-colors hover:border-brand/50"
      >
        {/* Slowly panning preview strip of the panorama */}
        <span
          aria-hidden
          className="absolute inset-0 opacity-30 transition-opacity duration-700 group-hover:opacity-60"
          style={{
            backgroundImage: `url(${url})`,
            backgroundSize: "auto 100%",
            animation: "tour-pan 60s linear infinite",
          }}
        />
        <span className="absolute inset-0 bg-gradient-to-r from-canvas via-canvas/80 to-transparent" aria-hidden />
        <span className="relative grid size-14 shrink-0 place-items-center rounded-full bg-brand text-canvas">
          <Move3d className="size-6" />
        </span>
        <span className="relative">
          <span className="block font-display text-3xl">Step inside in 360°</span>
          <span className="mt-1 block text-sm text-subtle">
            Drag to look around · scroll to zoom{sample && " · sample tour"}
          </span>
        </span>
      </button>

      {/* Portal: a transformed ancestor (scroll reveals) would otherwise trap position:fixed */}
      {open &&
        createPortal(
        <div className="on-dark fixed inset-0 z-[70] bg-canvas animate-in fade-in duration-500" role="dialog" aria-modal="true" aria-label={`360° tour of ${title}`}>
          <TourScene url={url} onReady={onReady} />
          {!loaded && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <Loader2 className="size-8 animate-spin text-brand" />
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-canvas/80 to-transparent px-6 py-5">
            <div>
              <p className="eyebrow">{sample ? "360° tour · sample interior" : "360° tour"}</p>
              <p className="font-display text-2xl">{title}</p>
            </div>
            <button
              type="button"
              autoFocus
              onClick={() => setOpen(false)}
              className="pointer-events-auto grid size-11 place-items-center rounded-full bg-canvas/60 backdrop-blur hover:bg-brand hover:text-canvas"
              aria-label="Close tour"
            >
              <X className="size-5" />
            </button>
          </div>
          <p className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 text-xs text-subtle">
            Panorama: Poly Haven (CC0)
          </p>
        </div>,
          document.body,
        )}
    </>
  );
}
