import { z } from "zod";

// Admin password rules, shared by /admin/account, the seed and admin:bootstrap.
// Pure, so it is unit-tested directly.

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
/** Long passphrases ("four random words like this") pass without mixed character types. */
export const PASSPHRASE_MIN = 20;

const COMMON = new Set([
  "change-me-locally",
  "password1234",
  "password12345",
  "password123456",
  "qwertyuiop12",
  "123456789012",
  "aurelia-admin",
  "aureliaestates",
  "admin1234567",
]);

export const PASSWORD_RULES = [
  `${PASSWORD_MIN} to ${PASSWORD_MAX} characters`,
  `at least three of: lowercase, uppercase, numbers, symbols (or ${PASSPHRASE_MIN}+ characters as a passphrase)`,
  "not a common or default password, and not containing your email name",
];

/** What's wrong with a password, as short sentences; empty when it is acceptable. */
export function passwordProblems(password: string, email?: string): string[] {
  const problems: string[] = [];
  if (password.length < PASSWORD_MIN) problems.push(`Use at least ${PASSWORD_MIN} characters.`);
  if (password.length > PASSWORD_MAX) problems.push(`Use at most ${PASSWORD_MAX} characters.`);

  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (password.length < PASSPHRASE_MIN && classes < 3) {
    problems.push(`Mix at least three of lowercase, uppercase, numbers and symbols, or use ${PASSPHRASE_MIN}+ characters.`);
  }
  if (/^(.)\1+$/.test(password)) problems.push("Don't repeat a single character.");

  const lower = password.toLowerCase();
  if (COMMON.has(lower) || COMMON.has(lower.replace(/[^a-z0-9-]/g, ""))) problems.push("That password is too common.");
  const name = email?.split("@")[0]?.toLowerCase();
  if (name && name.length >= 3 && lower.includes(name)) problems.push("Don't include your email name.");
  return problems;
}

/** /admin/account: current password, a strong new one that differs, typed twice. */
export function changePasswordSchema(email: string) {
  return z
    .object({
      currentPassword: z.string().min(1, "Enter your current password").max(200),
      newPassword: z.string().max(200),
      confirmPassword: z.string().max(200),
    })
    .superRefine((v, ctx) => {
      const problems = passwordProblems(v.newPassword, email);
      if (problems.length) ctx.addIssue({ code: "custom", path: ["newPassword"], message: problems.join(" ") });
      else if (v.newPassword === v.currentPassword) {
        ctx.addIssue({ code: "custom", path: ["newPassword"], message: "Choose a password different from your current one." });
      }
      if (v.confirmPassword !== v.newPassword) {
        ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "The passwords don't match." });
      }
    });
}

export type ChangePasswordField = "currentPassword" | "newPassword" | "confirmPassword";
