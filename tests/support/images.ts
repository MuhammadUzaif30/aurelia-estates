import sharp from "sharp";

/** Small generated test images (nothing binary is committed). */
export function makeImage(width: number, height: number, format: "jpeg" | "png" | "webp" = "jpeg"): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 120, g: 110, b: 95 } } })
    [format]()
    .toBuffer();
}
