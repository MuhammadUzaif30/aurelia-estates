import { z } from "zod";
import { isPlaceholderEmail } from "@/lib/deliverability";
import { formatPkPhone, parsePkPhone } from "@/lib/phone";

// Site settings edited at /admin/settings. Pure, so it is unit-tested directly.

export const SETTING_KEYS = ["phone", "whatsapp", "email", "officeAddress"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** A Pakistani number, normalised to "+92 300 1234567" style for display. */
export const pkPhoneField = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Add a ${label}`)
    .transform((v, ctx) => {
      const phone = parsePkPhone(v);
      if (!phone) {
        ctx.addIssue({ code: "custom", message: `Enter a Pakistani ${label}, like +92 300 1234567 or 051 1234567` });
        return z.NEVER;
      }
      return formatPkPhone(phone);
    });

export const settingsSchema = z.object({
  phone: pkPhoneField("phone number"),
  // wa.me links need a number WhatsApp can reach; Business accounts work on landlines too
  whatsapp: pkPhoneField("WhatsApp number"),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address").max(120)),
  officeAddress: z.string().trim().min(5, "Add the office address").max(200, "Keep the address under 200 characters"),
});

export type SettingsInput = z.infer<typeof settingsSchema>;

export const PLACEHOLDER_EMAIL_MESSAGE = "This address can't receive mail (a placeholder domain). Use the team's real inbox.";

/**
 * A placeholder site email (e.g. the seed's hello@aurelia.example) is refused on a real
 * deployment, where enquiry alerts fall back to it; locally it is only warned about.
 */
export function siteEmailError(email: string, strictDelivery: boolean): string | undefined {
  return strictDelivery && isPlaceholderEmail(email) ? PLACEHOLDER_EMAIL_MESSAGE : undefined;
}
