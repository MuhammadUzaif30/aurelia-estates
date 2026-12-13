"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { PropertyCardView } from "@/lib/view-models";

// Free vector tiles, no API key. Phase 4 adds 3D extruded buildings + fly-to.
const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";

type Pin = Pick<PropertyCardView, "slug" | "title" | "price" | "latitude" | "longitude">;

export function PropertyMap({ properties, className }: { properties: Pin[]; className?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!container.current) return;
    let map: MapLibreMap | undefined;
    const markers: Marker[] = [];
    let cancelled = false;

    // Load maplibre only when a map is actually shown (~200 KB)
    import("maplibre-gl").then(({ Map, Marker, LngLatBounds, NavigationControl }) => {
      if (cancelled || !container.current) return;
      map = new Map({
        container: container.current,
        style: STYLE_URL,
        center: [55.2, 25.13],
        zoom: 10,
        attributionControl: { compact: true },
      });
      map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
      map.scrollZoom.disable(); // don't hijack page scroll; ctrl/cmd + wheel still zooms
      map.on("wheel", (e) => {
        if (e.originalEvent.ctrlKey || e.originalEvent.metaKey) map?.scrollZoom.enable();
      });

      const bounds = new LngLatBounds();
      for (const p of properties) {
        const el = document.createElement("button");
        el.type = "button";
        el.className =
          "rounded-full bg-bone px-3 py-1 font-mono text-xs text-ink shadow-lg transition-transform hover:scale-110 hover:bg-gold";
        el.textContent = p.price;
        el.title = p.title;
        el.setAttribute("aria-label", `${p.title}, ${p.price}`);
        el.addEventListener("click", () => router.push(`/properties/${p.slug}`));
        markers.push(new Marker({ element: el }).setLngLat([p.longitude, p.latitude]).addTo(map));
        bounds.extend([p.longitude, p.latitude]);
      }
      if (properties.length > 1) map.fitBounds(bounds, { padding: 80, maxZoom: 14, duration: 0 });
      else if (properties.length === 1) map.jumpTo({ center: [properties[0].longitude, properties[0].latitude], zoom: 14 });
    });

    return () => {
      cancelled = true;
      markers.forEach((m) => m.remove());
      map?.remove();
    };
  }, [properties, router]);

  return <div ref={container} className={className} role="region" aria-label="Map of properties" />;
}
