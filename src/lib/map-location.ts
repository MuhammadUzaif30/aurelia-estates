// Reads a map position from what an admin is likely to paste: plain coordinates or a
// Google Maps link. Pure (no browser APIs), so it is unit-tested directly.

export type MapPoint = { latitude: number; longitude: number };
export type ParsedLocation = { ok: true; point: MapPoint; warning?: string } | { ok: false; error: string };

const NUM = String.raw`(-?\d{1,3}(?:\.\d+)?)`;

/** Rough box around Pakistan: outside it is allowed, but worth a second look. */
function inPakistan({ latitude, longitude }: MapPoint) {
  return latitude >= 23 && latitude <= 37.5 && longitude >= 60 && longitude <= 78;
}

function check(latitude: number, longitude: number): ParsedLocation {
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    // Pakistan's longitude (60-78) is larger than its latitude (23-37): pasted the other way round
    if (Math.abs(longitude) <= 90 && Math.abs(latitude) <= 180) {
      return { ok: false, error: "These look swapped: latitude (about 33 for Islamabad) comes first." };
    }
    return { ok: false, error: "Not a map position: latitude is -90 to 90, longitude -180 to 180." };
  }
  if (latitude === 0 && longitude === 0) return { ok: false, error: "0, 0 isn't a real location." };
  const point = { latitude, longitude };
  if (inPakistan(point)) return { ok: true, point };
  if (inPakistan({ latitude: longitude, longitude: latitude })) {
    return { ok: false, error: "These look swapped: latitude (about 33 for Islamabad) comes first." };
  }
  return { ok: true, point, warning: "This is outside Pakistan. Check it's the right place." };
}

export function parseMapLocation(input: string): ParsedLocation {
  const text = input.trim();
  if (!text) return { ok: false, error: "Paste coordinates or a Google Maps link." };

  if (/^https?:\/\//i.test(text)) {
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return { ok: false, error: "That link couldn't be read." };
    }
    const host = url.hostname.replace(/^www\./, "");
    if (host === "maps.app.goo.gl" || host === "goo.gl") {
      return { ok: false, error: "Short links can't be read. Open it, then copy the full link from the address bar." };
    }
    const href = decodeURIComponent(url.href);
    // The place's own pin (!3d lat !4d lng) is more exact than the map's centre (@lat,lng)
    const pin = new RegExp(String.raw`!3d${NUM}!4d${NUM}`).exec(href);
    if (pin) return check(Number(pin[1]), Number(pin[2]));
    const at = new RegExp(String.raw`@${NUM},${NUM}`).exec(href);
    if (at) return check(Number(at[1]), Number(at[2]));
    for (const key of ["q", "query", "ll", "destination"]) {
      const v = url.searchParams.get(key);
      const m = v && new RegExp(String.raw`^\s*${NUM}\s*,\s*${NUM}\s*$`).exec(v);
      if (m) return check(Number(m[1]), Number(m[2]));
    }
    return { ok: false, error: "No coordinates in that link. In Google Maps, right-click the place and copy the numbers instead." };
  }

  const m = new RegExp(String.raw`^${NUM}\s*[,\s]\s*${NUM}$`).exec(text.replace(/[°]/g, ""));
  if (!m) return { ok: false, error: "Use two numbers, like 33.7215, 73.0433, or a Google Maps link." };
  return check(Number(m[1]), Number(m[2]));
}

/** "33.72150, 73.04330": 5 decimals is about a metre. */
export function formatPoint({ latitude, longitude }: MapPoint): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}
