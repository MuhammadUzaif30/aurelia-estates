import { z } from "zod";
import { slugify } from "@/lib/listing-schema";
import { pkPhoneField } from "@/lib/settings-schema";

// Agent create/edit form. Pure, so it is unit-tested directly.

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const agentSchema = z.object({
  name: z.string().trim().min(2, "Add the agent's name").max(80),
  slug: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
    z.union([z.literal(""), z.string().max(80).regex(SLUG_RE, "Lowercase letters, numbers and single hyphens only")]),
  ),
  title: z.string().trim().min(2, "Add a job title").max(80),
  bio: z.string().trim().min(20, "Write at least a sentence or two").max(2000),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address").max(120)),
  phone: pkPhoneField("phone number"),
  position: z.coerce.number<string>().int("Whole numbers only").min(0).max(999).default(0),
});

export type AgentInput = z.infer<typeof agentSchema>;
export type AgentField = keyof AgentInput;

/**
 * The first free slug for `base`: "sara-khan", then "sara-khan-2", "sara-khan-3"...
 * `taken` holds slugs already used by other agents.
 */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const root = slugify(base) || "agent";
  if (!used.has(root)) return root;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const candidate = `${root.slice(0, 80 - suffix.length).replace(/-+$/, "")}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
}
