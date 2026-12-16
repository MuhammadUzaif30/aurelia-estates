import sharp from "sharp";

/** Small generated test images (nothing binary is committed). */
export function makeImage(width: number, height: number, format: "jpeg" | "png" | "webp" = "jpeg"): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 120, g: 110, b: 95 } } })
    [format]()
    .toBuffer();
}

/**
 * A camera-style JPEG: red left half and blue right half (to see which way it was
 * turned), the given EXIF orientation, a camera make and a GPS position.
 */
export async function cameraJpeg(width: number, height: number, orientation = 1): Promise<Buffer> {
  const left = await sharp({ create: { width: Math.round(width / 2), height, channels: 3, background: "#d00000" } }).png().toBuffer();
  return sharp({ create: { width, height, channels: 3, background: "#0000d0" } })
    .composite([{ input: left, left: 0, top: 0 }])
    .jpeg()
    .withExif({ IFD0: { Make: "PhoneCo" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "33/1 43/1 0/1" } })
    .withMetadata({ orientation })
    .toBuffer();
}

/** Whether EXIF data holds a GPS block (the GPS IFD pointer tag 0x8825, either byte order). */
export function hasGps(exif: Buffer | undefined): boolean {
  if (!exif) return false;
  return exif.includes(Buffer.from([0x88, 0x25])) || exif.includes(Buffer.from([0x25, 0x88]));
}
