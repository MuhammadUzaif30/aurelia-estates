"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { controlClass, NeedNote } from "@/components/admin/fields";
import { formatPoint, parseMapLocation, type MapPoint } from "@/lib/map-location";
import { useTheme } from "@/lib/use-theme";
import { cn } from "@/lib/utils";

// The same free OpenFreeMap tiles as the public map: no API key
const styleUrl = (theme: string) => `https://tiles.openfreemap.org/styles/${theme === "noir" ? "dark" : "positron"}`;
const ISLAMABAD: [number, number] = [73.0479, 33.6844];

/**
 * One "Map location" field: paste coordinates or a Google Maps link, or place and drag the
 * pin on the map. Submits the same hidden latitude/longitude fields the server always read.
 * Text that can't be read keeps the last good position (never silently cleared); an empty
 * field clears it, which drafts allow.
 */
export function LocationPicker({
  defaultLatitude,
  defaultLongitude,
  error,
  onChange,
}: {
  defaultLatitude: string;
  defaultLongitude: string;
  error?: string;
  onChange?: (point: MapPoint | null) => void;
}) {
  const initial = defaultLatitude && defaultLongitude ? { latitude: Number(defaultLatitude), longitude: Number(defaultLongitude) } : null;
  const [point, setPoint] = useState<MapPoint | null>(initial);
  const [text, setText] = useState(initial ? formatPoint(initial) : "");
  const [message, setMessage] = useState<{ tone: "error" | "warn"; text: string } | null>(null);

  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const pointRef = useRef(point);
  const theme = useTheme();

  function choose(next: MapPoint | null, fromMap = false) {
    setPoint(next);
    pointRef.current = next;
    onChange?.(next);
    if (fromMap && next) {
      setText(formatPoint(next));
      setMessage(null);
    }
  }

  // The map: created once per theme; the pin follows `point`
  useEffect(() => {
    let map: MapLibreMap | undefined;
    let cancelled = false;
    import("maplibre-gl").then(({ Map, Marker, NavigationControl, setWorkerUrl, getVersion }) => {
      if (cancelled || !container.current) return;
      setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${getVersion()}`);
      const p = pointRef.current;
      map = new Map({
        container: container.current,
        style: styleUrl(theme),
        center: p ? [p.longitude, p.latitude] : ISLAMABAD,
        zoom: p ? 15 : 11,
        attributionControl: { compact: true },
      });
      map.addControl(new NavigationControl({ showCompass: false }), "top-right");
      // The pin takes the theme's brand role colour
      const brand = getComputedStyle(container.current).getPropertyValue("--brand").trim();
      const marker = new Marker({ draggable: true, color: brand || undefined });
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLngLat();
        choose({ latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) }, true);
      });
      if (p) marker.setLngLat([p.longitude, p.latitude]).addTo(map);
      // Clicking the map places (or moves) the pin
      map.on("click", (e) => {
        marker.setLngLat(e.lngLat).addTo(map!);
        choose({ latitude: Number(e.lngLat.lat.toFixed(6)), longitude: Number(e.lngLat.lng.toFixed(6)) }, true);
      });
      mapRef.current = map;
      markerRef.current = marker;
    });
    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt only when the theme changes
  }, [theme]);

  function onText(value: string) {
    setText(value);
    if (!value.trim()) {
      setMessage(null);
      markerRef.current?.remove();
      choose(null);
      return;
    }
    const parsed = parseMapLocation(value);
    if (!parsed.ok) {
      setMessage({ tone: "error", text: parsed.error });
      return;
    }
    setMessage(parsed.warning ? { tone: "warn", text: parsed.warning } : null);
    choose(parsed.point);
    const map = mapRef.current;
    if (map && markerRef.current) {
      markerRef.current.setLngLat([parsed.point.longitude, parsed.point.latitude]).addTo(map);
      map.jumpTo({ center: [parsed.point.longitude, parsed.point.latitude], zoom: Math.max(map.getZoom(), 15) });
    }
  }

  const shownError = message?.tone === "error" ? message.text : error;
  return (
    <div className="space-y-1.5 sm:col-span-2">
      <label htmlFor="mapLocation" className="field-label">
        Map location
        <NeedNote need="publish" />
      </label>
      <input
        id="mapLocation"
        className={controlClass}
        value={text}
        onChange={(e) => onText(e.target.value)}
        placeholder="33.7215, 73.0433"
        spellCheck={false}
        autoComplete="off"
        aria-invalid={shownError ? true : undefined}
        aria-describedby="mapLocation-help"
      />
      <input type="hidden" name="latitude" value={point ? String(point.latitude) : ""} />
      <input type="hidden" name="longitude" value={point ? String(point.longitude) : ""} />
      <p id="mapLocation-help" className={cn("text-sm", shownError ? "text-destructive" : "text-subtle")} aria-live="polite">
        {shownError ??
          message?.text ??
          (point
            ? `Pinned at ${formatPoint(point)}. Drag the pin to adjust.`
            : "Paste coordinates or a Google Maps link, or click the map to place the pin.")}
      </p>
      <div
        ref={container}
        className="h-64 overflow-hidden border border-input"
        role="region"
        aria-label="Map preview. Drag the pin or click to move it; the field above takes exact coordinates."
      />
    </div>
  );
}
