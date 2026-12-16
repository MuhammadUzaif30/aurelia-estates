"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { PropertyCardView } from "@/lib/view-models";
import type { Theme } from "@/lib/theme";
import { useTheme } from "@/lib/use-theme";

// Free vector tiles from OpenFreeMap, no API key.
// Basemap follows the site theme: light "positron" for Limestone, dark for Noir
const styleUrl = (theme: Theme) => `https://tiles.openfreemap.org/styles/${theme === "noir" ? "dark" : "positron"}`;
const BUILDING_COLORS: Record<Theme, [string, string, string]> = {
  noir: ["#1d1c1a", "#3a352d", "#5a4f3d"],
  limestone: ["#ebe6dc", "#d9cfbf", "#c2b296"],
};

type Pin = Pick<PropertyCardView, "slug" | "title" | "price" | "latitude" | "longitude"> &
  Partial<Pick<PropertyCardView, "image" | "location" | "shortPrice">>;

/** Real 3D buildings extruded from OpenMapTiles height data, lit in brand colours. */
function addBuildings(map: MapLibreMap, theme: Theme) {
  const [low, mid, high] = BUILDING_COLORS[theme];
  if (map.getLayer("buildings-3d")) return;
  map.addLayer({
    id: "buildings-3d",
    type: "fill-extrusion",
    source: "openmaptiles",
    "source-layer": "building",
    minzoom: 13,
    paint: {
      "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 0], 0, low, 120, mid, 300, high],
      "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 13, 0, 14.5, ["coalesce", ["get", "render_height"], 0]],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": 0.9,
    },
  });
}

/** The detail page's single marker: decorative motion, not a control, so an image with a name. */
function heroPinElement(title: string) {
  const el = document.createElement("div");
  el.className = "map-pin map-pin--hero";
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", `Location of ${title}`);
  el.innerHTML = `<span class="map-pin__pulse"></span><span class="map-pin__dot"></span>`;
  return el;
}

/** A price pin on the list map. Its name starts with the visible price (WCAG 2.5.3). */
function pricePinElement(price: string, title: string) {
  const el = document.createElement("button");
  el.type = "button";
  el.className =
    "rounded-full bg-contrast px-3 py-1 tabular-nums text-xs text-canvas shadow-lg transition-transform hover:scale-110 hover:bg-brand";
  el.textContent = price;
  el.setAttribute("aria-label", `${price}, ${title}`);
  return el;
}

/**
 * variant "list": price pins; clicking a pin flies the camera in (tilted, 3D
 *   buildings) and shows a mini card, a second click on the card opens the home.
 * variant "detail": single glowing pin; when scrolled into view the camera
 *   swoops from the city down to the street at a 60° pitch, then slowly orbits.
 */
export function PropertyMap({
  properties,
  className,
  variant = "list",
}: {
  properties: Pin[];
  className?: string;
  variant?: "list" | "detail";
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const router = useRouter();
  const theme = useTheme();
  const themeRef = useRef(theme);

  // Theme switched while the map is open: swap the basemap in place (markers are DOM, so they stay)
  useEffect(() => {
    if (themeRef.current === theme) return;
    themeRef.current = theme;
    mapRef.current?.setStyle(styleUrl(theme));
  }, [theme]);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let map: MapLibreMap | undefined;
    let io: IntersectionObserver | undefined;
    let orbit = 0;
    const markers: Marker[] = [];
    let cancelled = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    import("maplibre-gl").then(({ Map, Marker, Popup, LngLatBounds, NavigationControl, setWorkerUrl, getVersion }) => {
      if (cancelled) return;
      // Static worker (see scripts/copy-maplibre-worker.mjs); version param busts caches on upgrade
      setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${getVersion()}`);
      const first = properties[0];
      map = new Map({
        container: el,
        style: styleUrl(themeRef.current),
        center: variant === "detail" && first ? [first.longitude, first.latitude] : [73.09, 33.65],
        zoom: variant === "detail" ? 10.5 : 10,
        pitch: 0,
        attributionControl: { compact: true },
        canvasContextAttributes: { antialias: true },
      });
      map.addControl(new NavigationControl({ visualizePitch: true }), "bottom-right");
      map.scrollZoom.disable(); // don't hijack page scroll
      el.addEventListener("wheel", (e) => {
        if (e.ctrlKey || e.metaKey) map?.scrollZoom.enable();
        else map?.scrollZoom.disable();
      });
      mapRef.current = map;
      // style.load fires for the first style and again after every theme swap
      map.on("style.load", () => map && addBuildings(map, themeRef.current));

      if (variant === "detail" && first) {
        markers.push(new Marker({ element: heroPinElement(first.title) }).setLngLat([first.longitude, first.latitude]).addTo(map));
        // Swoop in once the map is actually visible
        io = new IntersectionObserver(
          ([entry]) => {
            if (!entry.isIntersecting || !map) return;
            io?.disconnect();
            const target = { center: [first.longitude, first.latitude] as [number, number], zoom: 16.2, pitch: 62, bearing: -25 };
            if (reduced) return map.jumpTo(target);
            map.flyTo({ ...target, duration: 4200, curve: 1.6, essential: true });
            map.once("moveend", () => {
              // Slow cinematic orbit until the user interacts
              const spin = () => {
                if (!map) return;
                map.setBearing(map.getBearing() + 0.04);
                orbit = requestAnimationFrame(spin);
              };
              orbit = requestAnimationFrame(spin);
              const stop = () => cancelAnimationFrame(orbit);
              map?.once("mousedown", stop);
              map?.once("touchstart", stop);
              map?.once("wheel", stop);
            });
          },
          { threshold: 0.4 },
        );
        io.observe(el);
        return;
      }

      const bounds = new LngLatBounds();
      const popup = new Popup({ closeButton: false, offset: 18, className: "map-card", maxWidth: "260px" });
      for (const p of properties) {
        const pin = pricePinElement(p.shortPrice ?? p.price, p.title);
        pin.addEventListener("click", (e) => {
          e.stopPropagation();
          if (!map) return;
          map.flyTo({ center: [p.longitude, p.latitude], zoom: 15.5, pitch: 58, bearing: -20, duration: reduced ? 0 : 2400, essential: true });
          const card = document.createElement("a");
          card.href = `/properties/${p.slug}`;
          card.className = "block";
          card.innerHTML = `${p.image ? `<img src="${p.image.url.replace(/w=\d+/, "w=520")}" alt="" class="h-32 w-full rounded-lg object-cover" />` : ""}
            <span class="mt-3 block font-display text-xl leading-tight text-contrast"></span>
            <span class="mt-1 block tabular-nums text-xs text-brand"></span>`;
          // Text via textContent (never innerHTML) to avoid injecting listing data as markup
          const spans = card.querySelectorAll("span");
          spans[0].textContent = p.title;
          spans[1].textContent = `${p.price}${p.location ? ` · ${p.location}` : ""}`;
          card.addEventListener("click", (ev) => {
            ev.preventDefault();
            router.push(`/properties/${p.slug}`);
          });
          popup.setLngLat([p.longitude, p.latitude]).setDOMContent(card).addTo(map);
        });
        markers.push(new Marker({ element: pin }).setLngLat([p.longitude, p.latitude]).addTo(map));
        bounds.extend([p.longitude, p.latitude]);
      }
      if (properties.length > 1) map.fitBounds(bounds, { padding: 80, maxZoom: 14, duration: 0 });
      else if (first) map.jumpTo({ center: [first.longitude, first.latitude], zoom: 14 });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(orbit);
      io?.disconnect();
      markers.forEach((m) => m.remove());
      map?.remove();
      mapRef.current = null;
    };
  }, [properties, router, variant]);

  return <div ref={container} className={className} role="region" aria-label="Map of properties" data-lenis-prevent />;
}
