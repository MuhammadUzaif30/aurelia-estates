"use server";

import { updateTag } from "next/cache";
import { clearSlugPresence } from "@/lib/slug-presence";
import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/auth";
import { listingSchema, liveSaveProblems, PROBLEM_FIELD, publishProblems, type ListingField } from "@/lib/listing-schema";
import { log } from "@/lib/logger";
import { deleteMedia } from "@/lib/media";
import { prisma } from "@/lib/prisma";

export type ListingFormState = {
  message?: string;
  error?: string;
  fieldErrors?: Partial<Record<ListingField, string>>;
  /** Why publishing was refused (the changes themselves were saved). */
  problems?: string[];
};

type Intent = "save" | "publish" | "unpublish";

/** Public pages that show listings are cached under these tags. */
function refreshPublic(...slugs: (string | undefined)[]) {
  clearSlugPresence();
  updateTag("properties");
  updateTag("agents");
  for (const s of new Set(slugs)) if (s) updateTag(`property:${s}`);
}

export async function saveListing(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const admin = await requireAdmin();

  const id = String(formData.get("id") ?? "") || undefined;
  const rawIntent = String(formData.get("intent") ?? "save");
  const intent: Intent = rawIntent === "publish" || rawIntent === "unpublish" ? rawIntent : "save";

  const parsed = listingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please check the highlighted fields.", fieldErrors };
  }
  const { latitude, longitude, agentId, ...data } = parsed.data;
  const fields = {
    ...data,
    tagline: data.tagline || null,
    yearBuilt: data.yearBuilt ?? null,
    videoUrl: data.videoUrl ?? null,
    // Drafts may not have a map location yet; 0,0 is treated as "unset" by publishProblems
    latitude: latitude ?? 0,
    longitude: longitude ?? 0,
    agentId: agentId ?? null,
  };

  const existing = id
    ? await prisma.property.findUnique({ where: { id }, select: { slug: true, published: true, publishedAt: true } })
    : null;
  if (id && !existing) return { error: "This listing no longer exists." };

  // A live listing must keep everything publishing needs; refuse before writing anything
  if (existing?.published) {
    const imageCount = await prisma.propertyImage.count({ where: { propertyId: id } });
    const problems = liveSaveProblems({ ...fields, imageCount, published: true, intent });
    if (problems.length) {
      const fieldErrors: Partial<Record<ListingField, string>> = {};
      for (const p of problems) {
        const field = PROBLEM_FIELD[p];
        if (field) fieldErrors[field] = "Needed while the listing is live";
      }
      return { message: "Not saved. This listing is live, so it still needs:", problems, fieldErrors };
    }
  }

  let saved: { id: string; slug: string };
  try {
    saved = await prisma.$transaction(async (tx) => {
      const row = existing
        ? await tx.property.update({ where: { id }, data: fields, select: { id: true, slug: true } })
        : await tx.property.create({ data: { ...fields, published: false }, select: { id: true, slug: true } });
      // A slug in use is never also a redirect: the listing using it wins (renaming back included)
      await tx.slugRedirect.deleteMany({ where: { fromSlug: row.slug } });
      // A live listing's old address keeps working. The redirect names the listing, not its
      // new slug, so later renames never build chains: it always leads to the current address
      if (existing?.published && existing.slug !== row.slug) {
        await tx.slugRedirect.upsert({
          where: { fromSlug: existing.slug },
          create: { fromSlug: existing.slug, propertyId: row.id },
          update: { propertyId: row.id, createdAt: new Date() },
        });
      }
      return row;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { error: "Please check the highlighted fields.", fieldErrors: { slug: "Another listing already uses this URL" } };
    }
    throw e;
  }

  let result: ListingFormState = { message: "Changes saved." };

  if (intent === "publish") {
    const imageCount = await prisma.propertyImage.count({ where: { propertyId: saved.id } });
    const problems = publishProblems({ ...fields, imageCount });
    if (problems.length) {
      result = { message: "Changes saved, but the listing can't go live yet.", problems };
    } else {
      await prisma.property.update({
        where: { id: saved.id },
        data: { published: true, publishedAt: existing?.publishedAt ?? new Date() },
      });
      result = { message: "Published. The listing is now live." };
    }
  } else if (intent === "unpublish") {
    // publishedAt is kept as a record of when it first went live
    await prisma.property.update({ where: { id: saved.id }, data: { published: false } });
    result = { message: "Unpublished. The listing is now a draft." };
  }

  log.info("listing.saved", { adminId: admin.id, propertyId: saved.id, intent, created: !existing });
  refreshPublic(existing?.slug, saved.slug);

  // Straight to the photos, the next step for a new draft
  if (!existing) redirect(`/admin/listings/${saved.id}?created=1#photos`);
  return result;
}

export async function deleteListing(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const property = await prisma.property.findUnique({
    where: { id },
    select: { slug: true, tourUrl: true, images: { select: { url: true } } },
  });
  if (!property) redirect("/admin/listings");

  await prisma.property.delete({ where: { id } });
  log.info("listing.deleted", { adminId: admin.id, propertyId: id });
  // Objects go after the row: a failed S3 delete leaves an orphan, never a broken listing
  await deleteMedia([...property.images.map((i) => i.url), property.tourUrl]);
  refreshPublic(property.slug);
  redirect("/admin/listings?deleted=1");
}
