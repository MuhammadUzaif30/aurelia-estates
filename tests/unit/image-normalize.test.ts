import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { normalizeImage, PHOTO_MAX_EDGE, TOUR_STORED_MAX } from "@/lib/image-normalize";
import { cameraJpeg, hasGps } from "../support/images";

async function pixel(buf: Buffer, x: number, y: number) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return { r: data[i], b: data[i + 2] };
}

describe("normalizeImage", { timeout: 30_000 }, () => {
  it("the fixtures really carry GPS and orientation (so the checks below mean something)", async () => {
    const meta = await sharp(await cameraJpeg(1600, 1200, 6)).metadata();
    expect(meta.orientation).toBe(6);
    expect(hasGps(meta.exif)).toBe(true);
  });

  it("shrinks a large photo to 2400 px on the long edge and removes EXIF and GPS", async () => {
    const out = await normalizeImage(await cameraJpeg(6000, 4000), "photo", "jpeg");
    expect([out.width, out.height]).toEqual([PHOTO_MAX_EDGE, 1600]);
    const meta = await sharp(out.buffer).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([2400, 1600, "jpeg"]);
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it("turns a rotated phone photo upright before dropping its orientation", async () => {
    // Stored 1600 × 1200 landscape, red on the left; orientation 6 means "turn 90° clockwise"
    const out = await normalizeImage(await cameraJpeg(1600, 1200, 6), "photo", "jpeg");
    expect([out.width, out.height]).toEqual([1200, 1600]);
    const meta = await sharp(out.buffer).metadata();
    expect(meta.orientation).toBeUndefined();
    expect(hasGps(meta.exif)).toBe(false);
    // After the turn the red half is on top
    expect((await pixel(out.buffer, 600, 200)).r).toBeGreaterThan(150);
    expect((await pixel(out.buffer, 600, 1400)).b).toBeGreaterThan(150);
  });

  it("never enlarges a small photo", async () => {
    const out = await normalizeImage(await cameraJpeg(900, 600), "photo", "jpeg");
    expect([out.width, out.height]).toEqual([900, 600]);
    expect((await sharp(out.buffer).metadata()).exif).toBeUndefined();
  });

  it("keeps PNG and WebP in their format", async () => {
    const png = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: "#777" } }).png().toBuffer();
    const webp = await sharp({ create: { width: 1000, height: 3000, channels: 3, background: "#777" } }).webp().toBuffer();
    const p = await normalizeImage(png, "photo", "png");
    const w = await normalizeImage(webp, "agent", "webp");
    expect([(await sharp(p.buffer).metadata()).format, p.width, p.height]).toEqual(["png", 2400, 800]);
    expect([(await sharp(w.buffer).metadata()).format, w.width, w.height]).toEqual(["webp", 800, 2400]);
  });

  describe("360° panoramas", () => {
    it("are not held to 2400 px: an 8K panorama is stored at 4096 × 2048, still 2:1, without GPS", async () => {
      const out = await normalizeImage(await cameraJpeg(8192, 4096), "tour", "jpeg");
      expect([out.width, out.height]).toEqual([TOUR_STORED_MAX.width, TOUR_STORED_MAX.height]);
      const meta = await sharp(out.buffer).metadata();
      expect(meta.exif).toBeUndefined();
    });

    it("keep their size at 4096 × 2048 or below (never enlarged), and lose GPS", async () => {
      for (const [w, h] of [[4096, 2048], [6000, 3000], [2048, 1024]] as const) {
        const out = await normalizeImage(await cameraJpeg(w, h), "tour", "jpeg");
        expect(out.width / out.height).toBe(2);
        expect(out.width).toBe(Math.min(w, 4096));
        expect(hasGps((await sharp(out.buffer).metadata()).exif)).toBe(false);
      }
    });
  });
});
