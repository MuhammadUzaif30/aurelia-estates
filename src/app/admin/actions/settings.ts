"use server";

import { updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { log } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { SETTING_KEYS, settingsSchema, siteEmailError, type SettingKey } from "@/lib/settings-schema";

export type SettingsFormState = { message?: string; error?: string; fieldErrors?: Partial<Record<SettingKey, string>> };

export async function saveSettings(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const admin = await requireAdmin();
  const parsed = settingsSchema.safeParse(Object.fromEntries(SETTING_KEYS.map((k) => [k, formData.get(k) ?? ""])));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Please check the highlighted fields.", fieldErrors };
  }
  const emailError = siteEmailError(parsed.data.email, env.STRICT_DELIVERY);
  if (emailError) return { error: "Please check the highlighted fields.", fieldErrors: { email: emailError } };

  await prisma.$transaction(
    SETTING_KEYS.map((key) =>
      prisma.setting.upsert({ where: { key }, create: { key, value: parsed.data[key] }, update: { value: parsed.data[key] } }),
    ),
  );
  log.info("settings.saved", { adminId: admin.id, keys: SETTING_KEYS });
  // Header, footer and the contact page read settings under this tag
  updateTag("settings");
  return { message: "Saved. The site shows the new details now." };
}
