import { imageSize } from "image-size";

// Upload rules shared by the presign step, the server-side verifier and the client
// pre-checks. Pure: no AWS or Next imports, so it is unit-tested directly.

export type UploadKind = "photo" | "tour" | "agent";

export const UPLOAD_RULES = {
  photo: {
    mimes: ["image/jpeg", "image/png", "image/webp"],
    maxBytes: 15 * 1024 * 1024,
    minWidth: 800,
    prefix: "listings",
  },
  tour: {
    mimes: ["image/jpeg"],
    maxBytes: 25 * 1024 * 1024,
    minWidth: 0,
    prefix: "tours",
  },
  // Portraits are shown at most ~22rem wide (3:4), so 400 px is plenty; 5 MB keeps them light
  agent: {
    mimes: ["image/jpeg", "image/png", "image/webp"],
    maxBytes: 5 * 1024 * 1024,
    minWidth: 400,
    prefix: "agents",
  },
} as const satisfies Record<UploadKind, { mimes: readonly string[]; maxBytes: number; minWidth: number; prefix: string }>;

/** Equirectangular panoramas are 2:1; allow 1% for odd stitcher output. Capped at 8K × 4K. */
export const TOUR_RATIO_TOLERANCE = 0.01;
export const TOUR_MAX = { width: 8192, height: 4096 };

/** What is stored after processing (image-normalize.ts): photos and portraits at most this on the long edge. */
export const PHOTO_MAX_EDGE = 2400;
/** 360° photos are stored at most this size: the samples' size, and the largest texture every phone shows. */
export const TOUR_STORED_MAX = { width: 4096, height: 2048 };

export type ImageType = "jpeg" | "png" | "webp";
const MIME_TO_TYPE: Record<string, ImageType> = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };
const TYPE_TO_EXT: Record<ImageType, string> = { jpeg: "jpg", png: "png", webp: "webp" };

/** Kinds uploaded from a listing's edit page (agent photos have their own actions). */
export function isListingUploadKind(v: unknown): v is "photo" | "tour" {
  return v === "photo" || v === "tour";
}

export function allowedMime(kind: UploadKind, mime: string): mime is (typeof UPLOAD_RULES)[UploadKind]["mimes"][number] {
  return (UPLOAD_RULES[kind].mimes as readonly string[]).includes(mime);
}

const CUID = /^[a-z0-9]{20,32}$/;

/** listings/{propertyId}/{fileId}.{ext}, tours/{propertyId}/{fileId}.jpg or agents/{agentId}/{fileId}.{ext} */
export function objectKey(kind: UploadKind, ownerId: string, fileId: string, mime: string): string {
  if (!CUID.test(ownerId) || !CUID.test(fileId)) throw new Error("Invalid id for object key");
  if (!allowedMime(kind, mime)) throw new Error(`${mime} is not allowed for ${kind}`);
  return `${UPLOAD_RULES[kind].prefix}/${ownerId}/${fileId}.${TYPE_TO_EXT[MIME_TO_TYPE[mime]]}`;
}

const KEY_RE = /^(listings|tours|agents)\/([a-z0-9]{20,32})\/([a-z0-9]{20,32})\.(jpg|png|webp)$/;
const PREFIX_TO_KIND: Record<string, UploadKind> = { listings: "photo", tours: "tour", agents: "agent" };

/** Parses a key we generated; anything else (traversal, other prefixes, other owners) yields null. */
export function parseObjectKey(key: string): { kind: UploadKind; ownerId: string; fileId: string; type: ImageType } | null {
  const m = KEY_RE.exec(key);
  if (!m) return null;
  const kind = PREFIX_TO_KIND[m[1]];
  const type: ImageType = m[4] === "jpg" ? "jpeg" : (m[4] as ImageType);
  if (kind === "tour" && type !== "jpeg") return null;
  return { kind, ownerId: m[2], fileId: m[3], type };
}

/** Image type from magic bytes, ignoring the file name and declared Content-Type. */
export function sniffImageType(buf: Uint8Array): ImageType | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  )
    return "png";
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && // RIFF
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50 // WEBP
  )
    return "webp";
  return null;
}

export function isTourRatio(width: number, height: number): boolean {
  return height > 0 && Math.abs(width / height - 2) <= 2 * TOUR_RATIO_TOLERANCE;
}

export type Verified = { ok: true; type: ImageType; width: number; height: number } | { ok: false; error: string; retryWithMoreBytes?: boolean };

/**
 * Checks the real object: `head` is the first bytes of the stored file (a ranged GET),
 * `size` its stored length (HeadObject). The type expected from the key must match the
 * magic bytes; dimensions come from the image header, never from the client.
 */
export function verifyImage(kind: UploadKind, expected: ImageType, size: number, head: Uint8Array): Verified {
  const rules = UPLOAD_RULES[kind];
  if (size <= 0) return { ok: false, error: "The file is empty." };
  if (size > rules.maxBytes) return { ok: false, error: `The file is larger than ${rules.maxBytes / 1024 / 1024} MB.` };

  const type = sniffImageType(head);
  if (!type) return { ok: false, error: "That file isn't a JPEG, PNG or WebP image." };
  if (type !== expected) return { ok: false, error: `The file is a ${type.toUpperCase()}, not the declared type.` };

  let dims: { width?: number; height?: number };
  try {
    dims = imageSize(head);
  } catch {
    // The header may sit beyond the bytes we fetched (large EXIF/ICC blocks)
    return { ok: false, error: "Couldn't read the image dimensions.", retryWithMoreBytes: head.length < size };
  }
  const { width, height } = dims;
  if (!width || !height) return { ok: false, error: "Couldn't read the image dimensions.", retryWithMoreBytes: head.length < size };

  if (width < rules.minWidth) {
    return { ok: false, error: `Photos must be at least ${rules.minWidth} px wide (this one is ${width} px).` };
  }
  if (kind === "tour") {
    if (!isTourRatio(width, height)) {
      return { ok: false, error: `A 360° photo must be 2:1 (equirectangular); this one is ${width} × ${height}.` };
    }
    if (width > TOUR_MAX.width || height > TOUR_MAX.height) {
      return { ok: false, error: `A 360° photo can be at most ${TOUR_MAX.width} × ${TOUR_MAX.height}; this one is ${width} × ${height}.` };
    }
  }
  return { ok: true, type, width, height };
}
