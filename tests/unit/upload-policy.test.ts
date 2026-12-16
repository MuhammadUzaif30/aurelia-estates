import { describe, expect, it } from "vitest";
import {
  allowedMime,
  isTourRatio,
  objectKey,
  parseObjectKey,
  sniffImageType,
  UPLOAD_RULES,
  verifyImage,
} from "@/lib/upload-policy";
import { makeImage } from "../support/images";

const PID = "cmabcdefghijklmnopqrstuvw";
const FID = "0123456789abcdef01234567";

describe("object keys", () => {
  it("builds listing and tour keys", () => {
    expect(objectKey("photo", PID, FID, "image/webp")).toBe(`listings/${PID}/${FID}.webp`);
    expect(objectKey("photo", PID, FID, "image/jpeg")).toBe(`listings/${PID}/${FID}.jpg`);
    expect(objectKey("tour", PID, FID, "image/jpeg")).toBe(`tours/${PID}/${FID}.jpg`);
  });

  it("refuses disallowed types and unsafe ids", () => {
    expect(() => objectKey("tour", PID, FID, "image/png")).toThrow();
    expect(() => objectKey("photo", PID, FID, "image/svg+xml")).toThrow();
    expect(() => objectKey("photo", "../etc", FID, "image/jpeg")).toThrow();
    expect(() => objectKey("photo", PID, "a/b", "image/jpeg")).toThrow();
  });

  it("parses only keys it could have generated", () => {
    expect(parseObjectKey(`listings/${PID}/${FID}.png`)).toEqual({ kind: "photo", ownerId: PID, fileId: FID, type: "png" });
    expect(parseObjectKey(`tours/${PID}/${FID}.jpg`)).toEqual({ kind: "tour", ownerId: PID, fileId: FID, type: "jpeg" });
    expect(parseObjectKey(`agents/${PID}/${FID}.jpg`)).toEqual({ kind: "agent", ownerId: PID, fileId: FID, type: "jpeg" });
    for (const bad of [
      `tours/${PID}/${FID}.png`,
      `listings/${PID}/../${FID}.jpg`,
      `testimonials/${PID}/${FID}.jpg`,
      `agents/${PID}/${FID}.gif`,
      `listings/${PID}/${FID}.jpg.exe`,
      `/listings/${PID}/${FID}.jpg`,
      "",
    ]) {
      expect(parseObjectKey(bad)).toBeNull();
    }
  });

  it("keeps the allow-lists tight", () => {
    expect(allowedMime("photo", "image/png")).toBe(true);
    expect(allowedMime("photo", "image/gif")).toBe(false);
    expect(allowedMime("tour", "image/webp")).toBe(false);
  });
});

describe("sniffImageType", () => {
  it("reads magic bytes, not names", async () => {
    expect(sniffImageType(await makeImage(10, 10, "jpeg"))).toBe("jpeg");
    expect(sniffImageType(await makeImage(10, 10, "png"))).toBe("png");
    expect(sniffImageType(await makeImage(10, 10, "webp"))).toBe("webp");
    expect(sniffImageType(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffImageType(Buffer.from("GIF89a"))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});

describe("isTourRatio", () => {
  it("accepts 2:1 within 1%", () => {
    expect(isTourRatio(4096, 2048)).toBe(true);
    expect(isTourRatio(4096, 2060)).toBe(true); // 1.988
    expect(isTourRatio(4000, 2100)).toBe(false); // 1.905
    expect(isTourRatio(1920, 1080)).toBe(false);
    expect(isTourRatio(100, 0)).toBe(false);
  });
});

describe("verifyImage", () => {
  it("accepts a real photo and reports its true dimensions", async () => {
    const img = await makeImage(1600, 900, "webp");
    expect(verifyImage("photo", "webp", img.length, img)).toEqual({ ok: true, type: "webp", width: 1600, height: 900 });
  });

  it("rejects a type that doesn't match the key", async () => {
    const png = await makeImage(1200, 800, "png");
    const r = verifyImage("photo", "jpeg", png.length, png);
    expect(r.ok).toBe(false);
  });

  it("rejects non-images, empty and oversized files", async () => {
    const text = Buffer.from("definitely not a jpeg ".repeat(50));
    expect(verifyImage("photo", "jpeg", text.length, text)).toMatchObject({ ok: false });
    expect(verifyImage("photo", "jpeg", 0, new Uint8Array())).toMatchObject({ ok: false });
    const img = await makeImage(1200, 800);
    expect(verifyImage("photo", "jpeg", UPLOAD_RULES.photo.maxBytes + 1, img)).toMatchObject({ ok: false });
  });

  it("rejects small photos", async () => {
    const img = await makeImage(640, 480);
    expect(verifyImage("photo", "jpeg", img.length, img)).toMatchObject({ ok: false, error: expect.stringContaining("800") });
  });

  it("enforces 2:1 and the 8K cap for tours", { timeout: 30_000 }, async () => {
    const good = await makeImage(2048, 1024);
    expect(verifyImage("tour", "jpeg", good.length, good)).toMatchObject({ ok: true, width: 2048, height: 1024 });

    const wide = await makeImage(1920, 1080);
    expect(verifyImage("tour", "jpeg", wide.length, wide)).toMatchObject({ ok: false, error: expect.stringContaining("2:1") });

    const huge = await makeImage(8400, 4200);
    expect(verifyImage("tour", "jpeg", huge.length, huge)).toMatchObject({ ok: false, error: expect.stringContaining("8192") });
  });

  it("asks for more bytes when the header is cut off", async () => {
    const img = await makeImage(1600, 900, "png");
    const r = verifyImage("photo", "png", img.length, img.subarray(0, 12));
    expect(r).toMatchObject({ ok: false, retryWithMoreBytes: true });
  });
});
