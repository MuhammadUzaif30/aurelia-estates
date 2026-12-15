import { describe, expect, it } from "vitest";
import { changePasswordSchema, passwordProblems } from "@/lib/password-policy";

describe("passwordProblems", () => {
  it("accepts mixed passwords of 12+ characters and long passphrases", () => {
    expect(passwordProblems("Tr4m-Mango-Pine")).toEqual([]);
    expect(passwordProblems("river lantern copper meadow")).toEqual([]); // 20+ chars, lowercase only
  });

  it("rejects short, single-class, repeated and common passwords", () => {
    expect(passwordProblems("Sh0rt!pw")).toContainEqual(expect.stringContaining("at least 12"));
    expect(passwordProblems("alllowercaseletters")).toContainEqual(expect.stringContaining("three of"));
    expect(passwordProblems("zzzzzzzzzzzzzzzzzzzzzz")).toContainEqual(expect.stringContaining("single character"));
    expect(passwordProblems("change-me-locally")).toContainEqual(expect.stringContaining("too common"));
    expect(passwordProblems("x".repeat(129))).toContainEqual(expect.stringContaining("at most 128"));
  });

  it("rejects passwords containing the email name", () => {
    expect(passwordProblems("Admin-Strong-99", "admin@aurelia.local")).toContainEqual(expect.stringContaining("email name"));
    expect(passwordProblems("Tr4m-Mango-Pine", "admin@aurelia.local")).toEqual([]);
  });
});

describe("changePasswordSchema", () => {
  const schema = changePasswordSchema("owner@aurelia.example");
  const fieldsOf = (input: Record<string, string>) => {
    const r = schema.safeParse(input);
    return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]));
  };

  it("accepts a strong new password that differs and is confirmed", () => {
    expect(schema.safeParse({ currentPassword: "change-me-locally", newPassword: "Tr4m-Mango-Pine", confirmPassword: "Tr4m-Mango-Pine" }).success).toBe(true);
  });

  it("requires the current password", () => {
    expect(fieldsOf({ currentPassword: "", newPassword: "Tr4m-Mango-Pine", confirmPassword: "Tr4m-Mango-Pine" })).toHaveProperty("currentPassword");
  });

  it("reports a weak new password on its field", () => {
    expect(fieldsOf({ currentPassword: "x", newPassword: "weak", confirmPassword: "weak" }).newPassword).toMatch(/at least 12/);
  });

  it("requires the new password to differ from the current one", () => {
    const same = "Tr4m-Mango-Pine";
    expect(fieldsOf({ currentPassword: same, newPassword: same, confirmPassword: same }).newPassword).toMatch(/different/);
  });

  it("requires the confirmation to match", () => {
    expect(fieldsOf({ currentPassword: "x", newPassword: "Tr4m-Mango-Pine", confirmPassword: "Tr4m-Mango-Pin" })).toEqual({
      confirmPassword: "The passwords don't match.",
    });
  });
});
