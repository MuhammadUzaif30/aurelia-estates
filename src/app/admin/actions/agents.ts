"use server";

import { randomBytes } from "node:crypto";
import { clearSlugPresence } from "@/lib/slug-presence";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { agentSchema, uniqueSlug, type AgentField } from "@/lib/agent-schema";
import { requireAdmin } from "@/lib/auth";
import { log } from "@/lib/logger";
import { deleteMedia } from "@/lib/media";
import { safeDelete, verifyAndNormalize } from "@/lib/media-verify";
import { prisma } from "@/lib/prisma";
import { markUploadKept, mediaConfigured, presignUpload, publicUrl } from "@/lib/s3";
import { allowedMime, objectKey, parseObjectKey, UPLOAD_RULES } from "@/lib/upload-policy";

export type AgentFormState = { message?: string; error?: string; fieldErrors?: Partial<Record<AgentField, string>> };
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Agent pages, and listing pages and cards (which show the agent), are cached under these. */
function refreshPublic() {
  clearSlugPresence();
  updateTag("agents");
  updateTag("properties");
}

export async function saveAgent(_prev: AgentFormState, formData: FormData): Promise<AgentFormState> {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "") || undefined;

  const parsed = agentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please check the highlighted fields.", fieldErrors };
  }

  const existing = id ? await prisma.agent.findUnique({ where: { id }, select: { slug: true } }) : null;
  if (id && !existing) return { error: "This agent no longer exists." };

  const { slug: typedSlug, ...fields } = parsed.data;
  let slug = typedSlug || existing?.slug;
  if (!slug) {
    // Generated from the name: take the first free "name", "name-2"...
    const root = uniqueSlug(fields.name, []);
    const taken = await prisma.agent.findMany({ where: { slug: { startsWith: root } }, select: { slug: true } });
    slug = uniqueSlug(fields.name, taken.map((t) => t.slug));
  }

  let saved: { id: string };
  try {
    saved = existing
      ? await prisma.agent.update({ where: { id }, data: { ...fields, slug }, select: { id: true } })
      : await prisma.agent.create({ data: { ...fields, slug }, select: { id: true } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { error: "Please check the highlighted fields.", fieldErrors: { slug: "Another agent already uses this URL" } };
    }
    throw e;
  }

  log.info("agent.saved", { adminId: admin.id, agentId: saved.id, created: !existing });
  refreshPublic();
  if (!existing) redirect(`/admin/agents/${saved.id}?created=1`);
  return { message: "Changes saved." };
}

/** Deletes the agent; their listings stay, unassigned (Property.agentId is SET NULL). */
export async function deleteAgent(formData: FormData) {
  const admin = await requireAdmin();
  const id = z.cuid().safeParse(formData.get("id"));
  if (!id.success) redirect("/admin/agents");

  const agent = await prisma.agent.findUnique({
    where: { id: id.data },
    select: { photoUrl: true, _count: { select: { properties: true } } },
  });
  if (!agent) redirect("/admin/agents");

  await prisma.agent.delete({ where: { id: id.data } });
  log.info("agent.deleted", { adminId: admin.id, agentId: id.data, unassignedListings: agent._count.properties });
  // After the row: a failed S3 delete leaves an orphan for media:reconcile, never a broken page
  await deleteMedia([agent.photoUrl]);
  refreshPublic();
  redirect(`/admin/agents?deleted=${agent._count.properties}`);
}

const createSchema = z.object({ agentId: z.cuid(), contentType: z.string().max(100), size: z.number().int().positive() });

export async function createAgentPhotoUpload(input: {
  agentId: string;
  contentType: string;
  size: number;
}): Promise<Result<{ url: string; fields: Record<string, string>; key: string }>> {
  await requireAdmin();
  if (!mediaConfigured()) return { ok: false, error: "Uploads aren't configured (S3_PUBLIC_URL is not set)." };
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload request." };
  const { agentId, contentType, size } = parsed.data;

  if (!allowedMime("agent", contentType)) return { ok: false, error: "Photos must be JPEG, PNG or WebP." };
  if (size > UPLOAD_RULES.agent.maxBytes) return { ok: false, error: `Photos must be ${UPLOAD_RULES.agent.maxBytes / 1024 / 1024} MB or smaller.` };
  if (!(await prisma.agent.count({ where: { id: agentId } }))) return { ok: false, error: "Agent not found." };

  const key = objectKey("agent", agentId, randomBytes(12).toString("hex"), contentType);
  const { url, fields } = await presignUpload(key, contentType, UPLOAD_RULES.agent.maxBytes);
  return { ok: true, url, fields, key };
}

const finalizeSchema = z.object({ agentId: z.cuid(), key: z.string().max(200) });

export async function finalizeAgentPhoto(input: { agentId: string; key: string }): Promise<Result> {
  const admin = await requireAdmin();
  const parsed = finalizeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload." };
  const { agentId, key } = parsed.data;

  // Only keys we issued for this agent
  const info = parseObjectKey(key);
  if (!info || info.kind !== "agent" || info.ownerId !== agentId) return { ok: false, error: "Invalid upload." };

  const agent = await prisma.agent.findUnique({ where: { id: agentId }, select: { photoUrl: true } });
  const url = publicUrl(key);
  if (!agent) {
    await safeDelete(key);
    return { ok: false, error: "Agent not found." };
  }
  if (agent.photoUrl === url) return { ok: true }; // already finalized

  // The same checks as listing photos: real size, type and dimensions of the stored object
  const verified = await verifyAndNormalize(key, "agent", info.type);
  if (!verified.ok) {
    if (verified.deleted) log.warn("media.rejected", { adminId: admin.id, agentId, kind: "agent", reason: verified.error });
    return { ok: false, error: verified.error };
  }

  await markUploadKept(key);
  await prisma.agent.update({ where: { id: agentId }, data: { photoUrl: url } });
  await deleteMedia([agent.photoUrl]); // the photo it replaced, if we hosted it
  log.info("media.uploaded", { adminId: admin.id, agentId, kind: "agent", bytes: verified.bytes, width: verified.width, height: verified.height });
  refreshPublic();
  return { ok: true };
}

export async function removeAgentPhoto(agentId: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!z.cuid().safeParse(agentId).success) return { ok: false, error: "Invalid agent." };
  const agent = await prisma.agent.findUnique({ where: { id: agentId }, select: { photoUrl: true } });
  if (!agent) return { ok: false, error: "Agent not found." };
  if (!agent.photoUrl) return { ok: true };

  await prisma.agent.update({ where: { id: agentId }, data: { photoUrl: null } });
  await deleteMedia([agent.photoUrl]);
  log.info("agent.photo_removed", { adminId: admin.id, agentId });
  refreshPublic();
  return { ok: true };
}
