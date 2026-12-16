import sharp from "sharp";
import { PHOTO_MAX_EDGE, TOUR_STORED_MAX, type ImageType, type UploadKind } from "@/lib/upload-policy";

// What we store for every upload, whatever the camera produced:
// - turned upright from the EXIF orientation, then all metadata dropped (EXIF, GPS, XMP)
// - photos and portraits at most 2400 px on the long edge, never enlarged
// - 360° panoramas at most 4096 × 2048: the size of the bundled samples, and the largest
//   texture every phone's WebGL can show (three.js would shrink anything bigger anyway)
// Next's image optimizer then works from a small source instead of a 12 MB original.

export { PHOTO_MAX_EDGE, TOUR_STORED_MAX };

export type Normalized = { buffer: Buffer; width: number; height: number };

export async function normalizeImage(input: Buffer, kind: UploadKind, type: ImageType): Promise<Normalized> {
  const box = kind === "tour" ? TOUR_STORED_MAX : { width: PHOTO_MAX_EDGE, height: PHOTO_MAX_EDGE };
  // rotate() with no angle applies the EXIF orientation; output carries no metadata
  // because withMetadata()/keepExif() are never called
  let pipeline = sharp(input, { failOn: "error" })
    .rotate()
    .resize({ ...box, fit: "inside", withoutEnlargement: true });
  pipeline =
    type === "png"
      ? pipeline.png({ compressionLevel: 9 })
      : type === "webp"
        ? pipeline.webp({ quality: 85 })
        : pipeline.jpeg({ quality: 85, mozjpeg: true, progressive: true });
  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  return { buffer: data, width: info.width, height: info.height };
}
