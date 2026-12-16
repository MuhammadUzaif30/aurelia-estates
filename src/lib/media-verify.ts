import "server-only";
import { log } from "@/lib/logger";
import { normalizeImage } from "@/lib/image-normalize";
import { deleteObjects, objectSize, readObject, readObjectHead, replaceObject } from "@/lib/s3";
import { verifyImage, type ImageType, type UploadKind } from "@/lib/upload-policy";

const HEAD_BYTES = 128 * 1024;
const HEAD_BYTES_RETRY = 1024 * 1024;

export type StoredImage = { ok: true; bytes: number; width: number; height: number } | { ok: false; error: string; deleted: boolean };

/**
 * Checks the object actually stored at `key`: its size from HeadObject, then its real
 * type (magic bytes) and dimensions from a ranged GET. Client-reported values are never
 * used. An invalid object is deleted before returning.
 */
export async function verifyStoredImage(key: string, kind: UploadKind, declared: ImageType): Promise<StoredImage> {
  const size = await objectSize(key);
  if (size === null) return { ok: false, error: "The upload didn't reach storage. Please try again.", deleted: false };

  let verified = verifyImage(kind, declared, size, await readObjectHead(key, HEAD_BYTES));
  if (!verified.ok && verified.retryWithMoreBytes) {
    verified = verifyImage(kind, declared, size, await readObjectHead(key, HEAD_BYTES_RETRY));
  }
  if (!verified.ok) {
    await safeDelete(key);
    return { ok: false, error: verified.error, deleted: true };
  }
  return { ok: true, bytes: size, width: verified.width, height: verified.height };
}

const CONTENT_TYPE: Record<ImageType, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/**
 * Verifies the stored upload, then replaces it with the normalized version (upright,
 * resized, no EXIF or GPS). Returns the stored size and dimensions after processing.
 * An object that can't be decoded is deleted like any other invalid upload.
 */
export async function verifyAndNormalize(key: string, kind: UploadKind, declared: ImageType): Promise<StoredImage> {
  const verified = await verifyStoredImage(key, kind, declared);
  if (!verified.ok) return verified;
  let out;
  try {
    out = await normalizeImage(await readObject(key), kind, declared);
  } catch (e) {
    log.warn("media.normalize_failed", { key, error: e });
    await safeDelete(key);
    return { ok: false, error: "That image couldn't be read. Try exporting it again as a JPEG.", deleted: true };
  }
  await replaceObject(key, out.buffer, CONTENT_TYPE[declared]);
  return { ok: true, bytes: out.buffer.length, width: out.width, height: out.height };
}

export async function safeDelete(key: string) {
  try {
    await deleteObjects([key]);
  } catch (e) {
    log.error("media.delete_failed", { keys: [key], error: e });
  }
}
