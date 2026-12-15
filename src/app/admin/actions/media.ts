"use server";

import { randomBytes } from "node:crypto";
import { updateTag } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { log } from "@/lib/logger";
import { deleteMedia } from "@/lib/media";
import { prisma } from "@/lib/prisma";
import { deleteObjects, markUploadKept, mediaConfigured, objectSize, presignUpload, publicUrl, readObjectHead } from "@/lib/s3";
import { allowedMime, isUploadKind, objectKey, parseObjectKey, UPLOAD_RULES, verifyImage } from "@/lib/upload-policy";

// Two-step upload: the browser posts straight to S3 under a short-lived, tightly
// conditioned policy, then finalizeUpload verifies the stored object before any row
// points at it. Every action authorizes itself first.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const HEAD_BYTES = 128 * 1024;
const HEAD_BYTES_RETRY = 1024 * 1024;

function refresh(slug: string) {
  updateTag("properties");
  updateTag(`property:${slug}`);
}

const createSchema = z.object({
  propertyId: z.cuid(),
  kind: z.string().refine(isUploadKind),
  contentType: z.string().max(100),
  size: z.number().int().positive(),
});

export async function createUpload(input: {
  propertyId: string;
  kind: "photo" | "tour";
  contentType: string;
  size: number;
}): Promise<Result<{ url: string; fields: Record<string, string>; key: string }>> {
  await requireAdmin();
  if (!mediaConfigured()) return { ok: false, error: "Uploads aren't configured (S3_PUBLIC_URL is not set)." };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload request." };
  const { propertyId, kind, contentType, size } = parsed.data as typeof input;

  if (!allowedMime(kind, contentType)) {
    return { ok: false, error: kind === "tour" ? "360° photos must be JPEG." : "Photos must be JPEG, PNG or WebP." };
  }
  // The policy enforces this too; checking here gives a friendly message
  if (size > UPLOAD_RULES[kind].maxBytes) {
    return { ok: false, error: `Files must be ${UPLOAD_RULES[kind].maxBytes / 1024 / 1024} MB or smaller.` };
  }
  if (!(await prisma.property.count({ where: { id: propertyId } }))) return { ok: false, error: "Listing not found." };

  const key = objectKey(kind, propertyId, randomBytes(12).toString("hex"), contentType);
  const { url, fields } = await presignUpload(key, contentType, UPLOAD_RULES[kind].maxBytes);
  return { ok: true, url, fields, key };
}

const finalizeSchema = z.object({ propertyId: z.cuid(), key: z.string().max(200), alt: z.string().trim().max(200).optional() });

export async function finalizeUpload(input: { propertyId: string; key: string; alt?: string }): Promise<Result> {
  const admin = await requireAdmin();
  const parsed = finalizeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload." };
  const { propertyId, key, alt } = parsed.data;

  // Only keys we issued for this listing; never act on arbitrary bucket paths
  const info = parseObjectKey(key);
  if (!info || info.propertyId !== propertyId) return { ok: false, error: "Invalid upload." };

  const property = await prisma.property.findUnique({
    where: { id: propertyId },
    select: { slug: true, title: true, tourUrl: true, _count: { select: { images: true } } },
  });
  const url = publicUrl(key);
  if (!property) {
    await safeDelete(key);
    return { ok: false, error: "Listing not found." };
  }
  if (await prisma.propertyImage.count({ where: { url } })) return { ok: true }; // already finalized

  const size = await objectSize(key);
  if (size === null) return { ok: false, error: "The upload didn't reach storage. Please try again." };

  let verified = verifyImage(info.kind, info.type, size, await readObjectHead(key, HEAD_BYTES));
  if (!verified.ok && verified.retryWithMoreBytes) {
    verified = verifyImage(info.kind, info.type, size, await readObjectHead(key, HEAD_BYTES_RETRY));
  }
  if (!verified.ok) {
    await safeDelete(key);
    log.warn("media.rejected", { adminId: admin.id, propertyId, kind: info.kind, reason: verified.error });
    return { ok: false, error: verified.error };
  }

  await markUploadKept(key);
  if (info.kind === "tour") {
    await prisma.property.update({ where: { id: propertyId }, data: { tourUrl: url } });
    await deleteMedia([property.tourUrl]); // the panorama it replaced, if we hosted it
  } else {
    const last = await prisma.propertyImage.findFirst({
      where: { propertyId },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    await prisma.propertyImage.create({
      data: {
        propertyId,
        url,
        alt: alt || `${property.title}, photo ${property._count.images + 1}`,
        width: verified.width,
        height: verified.height,
        position: (last?.position ?? -1) + 1,
      },
    });
  }

  log.info("media.uploaded", { adminId: admin.id, propertyId, kind: info.kind, bytes: size, width: verified.width, height: verified.height });
  refresh(property.slug);
  return { ok: true };
}

async function safeDelete(key: string) {
  try {
    await deleteObjects([key]);
  } catch (e) {
    log.error("media.delete_failed", { keys: [key], error: e });
  }
}

export async function reorderImages(propertyId: string, orderedIds: string[]): Promise<Result> {
  await requireAdmin();
  const ids = z.array(z.cuid()).max(200).safeParse(orderedIds);
  if (!ids.success) return { ok: false, error: "Invalid order." };

  const current = await prisma.propertyImage.findMany({ where: { propertyId }, select: { id: true } });
  const same = current.length === ids.data.length && current.every((c) => ids.data.includes(c.id));
  if (!same) return { ok: false, error: "The photos changed in the meantime. Reload and try again." };

  // One transaction: the order is never half-applied
  await prisma.$transaction(
    ids.data.map((id, position) => prisma.propertyImage.update({ where: { id, propertyId }, data: { position } })),
  );
  const property = await prisma.property.findUnique({ where: { id: propertyId }, select: { slug: true } });
  if (property) refresh(property.slug);
  return { ok: true };
}

export async function updateImageAlt(imageId: string, alt: string): Promise<Result> {
  await requireAdmin();
  const parsed = z.object({ imageId: z.cuid(), alt: z.string().trim().min(1, "Describe the photo").max(200) }).safeParse({ imageId, alt });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const image = await prisma.propertyImage.update({
    where: { id: parsed.data.imageId },
    data: { alt: parsed.data.alt },
    select: { property: { select: { slug: true } } },
  });
  refresh(image.property.slug);
  return { ok: true };
}

export async function deleteImage(imageId: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!z.cuid().safeParse(imageId).success) return { ok: false, error: "Invalid photo." };
  const image = await prisma.propertyImage.findUnique({
    where: { id: imageId },
    select: { url: true, propertyId: true, property: { select: { slug: true, published: true } } },
  });
  if (!image) return { ok: true };

  const remaining = await prisma.propertyImage.count({ where: { propertyId: image.propertyId } });
  if (image.property.published && remaining <= 1) {
    return { ok: false, error: "A live listing needs at least one photo. Unpublish it first." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.propertyImage.delete({ where: { id: imageId } });
    // Close the gap so positions stay 0..n-1
    const rest = await tx.propertyImage.findMany({ where: { propertyId: image.propertyId }, orderBy: { position: "asc" }, select: { id: true } });
    for (const [position, r] of rest.entries()) await tx.propertyImage.update({ where: { id: r.id }, data: { position } });
  });
  await deleteMedia([image.url]);
  log.info("media.image_deleted", { adminId: admin.id, propertyId: image.propertyId });
  refresh(image.property.slug);
  return { ok: true };
}

export async function removeTour(propertyId: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!z.cuid().safeParse(propertyId).success) return { ok: false, error: "Invalid listing." };
  const property = await prisma.property.findUnique({ where: { id: propertyId }, select: { slug: true, tourUrl: true } });
  if (!property?.tourUrl) return { ok: true };
  await prisma.property.update({ where: { id: propertyId }, data: { tourUrl: null } });
  await deleteMedia([property.tourUrl]);
  log.info("media.tour_removed", { adminId: admin.id, propertyId });
  refresh(property.slug);
  return { ok: true };
}
