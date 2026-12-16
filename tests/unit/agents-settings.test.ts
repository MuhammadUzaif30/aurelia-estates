import { describe, expect, it } from "vitest";
import { agentSchema, uniqueSlug } from "@/lib/agent-schema";
import { formatPkPhone, parsePkPhone } from "@/lib/phone";
import { settingsSchema, siteEmailError } from "@/lib/settings-schema";
import { parseObjectKey, UPLOAD_RULES, verifyImage } from "@/lib/upload-policy";

describe("parsePkPhone", () => {
  it("accepts mobiles and landlines in the usual written forms", () => {
    for (const v of ["+92 300 1234567", "0300-1234567", "0092 300 1234567", "+923001234567"]) {
      expect(parsePkPhone(v)?.e164, v).toBe("+923001234567");
    }
    expect(parsePkPhone("051 1234567")?.e164).toBe("+92511234567");
    expect(parsePkPhone("(021) 3456 7890")?.e164).toBe("+922134567890");
    expect(parsePkPhone("+92 51 111 222 333")?.e164).toBe("+9251111222333"); // UAN
  });

  it("rejects other countries, short or malformed numbers", () => {
    for (const v of ["+44 7700 900123", "300 1234567", "0300 12345", "0300 123456789", "+92 0300 1234567", "call me", "+92 300 1234567 ext 2"]) {
      expect(parsePkPhone(v), v).toBeNull();
    }
  });

  it("formats for display", () => {
    expect(formatPkPhone(parsePkPhone("03001234567")!)).toBe("+92 300 1234567");
    expect(formatPkPhone(parsePkPhone("0511234567")!)).toBe("+92 51 1234567");
    expect(formatPkPhone(parsePkPhone("0992 123456")!)).toBe("+92 992 123456");
  });
});

describe("settingsSchema", () => {
  const valid = { phone: "051 2345678", whatsapp: "0300-1234567", email: " Hello@Aurelia.Example ", officeAddress: "Level 9, Jinnah Avenue, Islamabad" };

  it("normalises valid settings", () => {
    expect(settingsSchema.parse(valid)).toEqual({
      phone: "+92 51 2345678",
      whatsapp: "+92 300 1234567",
      email: "hello@aurelia.example",
      officeAddress: "Level 9, Jinnah Avenue, Islamabad",
    });
  });

  it("reports each invalid field", () => {
    const r = settingsSchema.safeParse({ phone: "12345", whatsapp: "+1 555 0100", email: "nope", officeAddress: "x" });
    expect(r.success).toBe(false);
    const fields = new Set(r.error!.issues.map((i) => i.path[0]));
    expect(fields).toEqual(new Set(["phone", "whatsapp", "email", "officeAddress"]));
  });
});

describe("agentSchema", () => {
  const valid = { name: "Sara Khan", slug: "", title: "Senior Advisor", bio: "Fifteen years selling homes in F-6 and F-7.", email: "sara@aurelia.example", phone: "0300 7654321", position: "2" };

  it("accepts a valid agent and normalises the phone", () => {
    const a = agentSchema.parse(valid);
    expect(a.phone).toBe("+92 300 7654321");
    expect(a.position).toBe(2);
    expect(a.slug).toBe("");
  });

  it("rejects bad slugs, emails, phones and short bios", () => {
    for (const [field, value] of [["slug", "Sara Khan"], ["slug", "sara--khan"], ["email", "sara@"], ["phone", "12345"], ["bio", "Too short"], ["position", "-1"]] as const) {
      const r = agentSchema.safeParse({ ...valid, [field]: value });
      expect(r.success, `${field}=${value}`).toBe(false);
      expect(r.error!.issues[0].path[0]).toBe(field);
    }
  });
});

describe("uniqueSlug", () => {
  it("uses the name's slug when it is free", () => {
    expect(uniqueSlug("Sara Khan", [])).toBe("sara-khan");
    expect(uniqueSlug("Zoë Ahmed", ["sara-khan"])).toBe("zoe-ahmed");
  });

  it("adds the first free number when taken", () => {
    expect(uniqueSlug("Sara Khan", ["sara-khan"])).toBe("sara-khan-2");
    expect(uniqueSlug("Sara Khan", ["sara-khan", "sara-khan-2", "sara-khan-3"])).toBe("sara-khan-4");
  });

  it("keeps long slugs within 80 characters and never returns an empty slug", () => {
    const long = "a".repeat(80);
    const s = uniqueSlug(long, [long]);
    expect(s.length).toBeLessThanOrEqual(80);
    expect(s.endsWith("-2")).toBe(true);
    expect(uniqueSlug("!!!", [])).toBe("agent");
  });
});

describe("agent photo uploads", () => {
  it("parse to the agent kind and go through the same verifier", () => {
    const id = "cmagent0000000000000001";
    const file = "0123456789abcdef01234567";
    expect(parseObjectKey(`agents/${id}/${file}.webp`)).toEqual({ kind: "agent", ownerId: id, fileId: file, type: "webp" });
    expect(UPLOAD_RULES.agent.maxBytes).toBe(5 * 1024 * 1024);
    // A PNG header claiming to be a JPEG is refused, as for listing photos
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(verifyImage("agent", "jpeg", 100, png)).toMatchObject({ ok: false });
    expect(verifyImage("agent", "jpeg", UPLOAD_RULES.agent.maxBytes + 1, png)).toMatchObject({ ok: false, error: expect.stringContaining("5 MB") });
  });
});

describe("site email deliverability", () => {
  it("refuses a placeholder address only on a real deployment", () => {
    expect(siteEmailError("hello@aurelia.example", true)).toMatch(/can't receive mail/);
    expect(siteEmailError("hello@aurelia.example", false)).toBeUndefined();
    expect(siteEmailError("team@aurelia-estates.pk", true)).toBeUndefined();
  });
});
