"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { PropertyCardView } from "@/lib/view-models";

// Free vector tiles from OpenFreeMap, no API key.
const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";

type Pin = Pick<PropertyCardView, "slug" | "title" | "price" | "latitude" | "longitude"> &
  Partial<Pick<PropertyCardView, "image" | "location">>;

/** Real 3D buildings extruded from OpenMapTiles height data, lit in brand colours. */
function addBuildings(map: MapLibreMap) {
  if (map.getLayer("buildings-3d")) return;
  map.addLayer({
    id: "buildings-3d",
    type: "fill-extrusion",
    source: "openmaptiles",
    "source-layer": "building",
    minzoom: 13,
    paint: {
      "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 0], 0, "#1d1c1a", 120, "#3a352d", 300, "#5a4f3d"],
      "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 13, 0, 14.5, ["coalesce", ["get", "render_height"], 0]],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": 0.9,
    },
  });
}

function pinElement(label: string, highlight: boolean) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = highlight
    ? "map-pin map-pin--hero"
    : "rounded-full bg-bone px-3 py-1 font-mono text-xs text-ink shadow-lg transition-transform hover:scale-110 hover:bg-gold";
  if (highlight) {
    el.innerHTML = `<span class="map-pin__pulse"></span><span class="map-pin__dot"></span>`;
  } else {
    el.textContent = label;
  }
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
  const router = useRouter();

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
        style: STYLE_URL,
        center: variant === "detail" && first ? [first.longitude, first.latitude] : [55.2, 25.13],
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
      map.on("load", () => map && addBuildings(map));

      if (variant === "detail" && first) {
        markers.push(new Marker({ element: pinElement(first.price, true) }).setLngLat([first.longitude, first.latitude]).addTo(map));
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
        const pin = pinElement(p.price, false);
        pin.setAttribute("aria-label", `${p.title}, ${p.price}`);
        pin.addEventListener("click", (e) => {
          e.stopPropagation();
          if (!map) return;
          map.flyTo({ center: [p.longitude, p.latitude], zoom: 15.5, pitch: 58, bearing: -20, duration: reduced ? 0 : 2400, essential: true });
          const card = document.createElement("a");
          card.href = `/properties/${p.slug}`;
          card.className = "block";
          card.innerHTML = `${p.image ? `<img src="${p.image.url.replace(/w=\d+/, "w=520")}" alt="" class="h-32 w-full rounded-lg object-cover" />` : ""}
            <span class="mt-3 block font-display text-xl leading-tight text-bone"></span>
            <span class="mt-1 block font-mono text-xs text-gold"></span>`;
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
    };
  }, [properties, router, variant]);

  return <div ref={container} className={className} role="region" aria-label="Map of properties" data-lenis-prevent />;
}
