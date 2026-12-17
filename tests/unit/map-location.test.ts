import { describe, expect, it } from "vitest";
import { formatPoint, parseMapLocation } from "@/lib/map-location";

const point = (latitude: number, longitude: number) => ({ ok: true, point: { latitude, longitude } });

describe("parseMapLocation", () => {
  it.each([
    ["33.7215, 73.0433", 33.7215, 73.0433],
    ["33.7215,73.0433", 33.7215, 73.0433],
    ["33.7215 73.0433", 33.7215, 73.0433],
    ["  33.7215° , 73.0433°  ", 33.7215, 73.0433],
  ])("plain coordinates: %s", (input, lat, lng) => {
    expect(parseMapLocation(input)).toEqual(point(lat, lng));
  });

  it("a Google Maps place link: the pin (!3d/!4d) wins over the map centre (@)", () => {
    const link =
      "https://www.google.com/maps/place/Faisal+Mosque/@33.7294,73.0360,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d33.729944!4d73.038688!16s";
    expect(parseMapLocation(link)).toEqual(point(33.729944, 73.038688));
  });

  it("links with only @lat,lng or ?q= / ?ll=", () => {
    expect(parseMapLocation("https://www.google.com/maps/@33.6844,73.0479,15z")).toEqual(point(33.6844, 73.0479));
    expect(parseMapLocation("https://maps.google.com/?q=33.6844,73.0479")).toEqual(point(33.6844, 73.0479));
    expect(parseMapLocation("https://www.google.com/maps/search/?api=1&query=33.6844%2C73.0479")).toEqual(point(33.6844, 73.0479));
  });

  it("explains what it can't read", () => {
    expect(parseMapLocation("https://maps.app.goo.gl/abc123")).toMatchObject({ ok: false, error: expect.stringMatching(/Short links/) });
    expect(parseMapLocation("https://www.google.com/maps/place/Faisal+Mosque")).toMatchObject({ ok: false, error: expect.stringMatching(/No coordinates/) });
    expect(parseMapLocation("F-6 Islamabad")).toMatchObject({ ok: false, error: expect.stringMatching(/two numbers/) });
    expect(parseMapLocation("")).toMatchObject({ ok: false });
    expect(parseMapLocation("0, 0")).toMatchObject({ ok: false, error: expect.stringMatching(/0, 0/) });
  });

  it("catches coordinates pasted the wrong way round", () => {
    expect(parseMapLocation("73.0433, 33.7215")).toMatchObject({ ok: false, error: expect.stringMatching(/swapped/) });
  });

  it("allows a place outside Pakistan, with a warning", () => {
    expect(parseMapLocation("51.5072, -0.1276")).toMatchObject({ ok: true, warning: expect.stringMatching(/outside Pakistan/) });
  });

  it("formats to 5 decimals", () => {
    expect(formatPoint({ latitude: 33.7, longitude: 73.04331234 })).toBe("33.70000, 73.04331");
  });
});
