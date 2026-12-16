import { describe, expect, it } from "vitest";
import { addressOf, isPlaceholderEmail, isPlaceholderHost } from "@/lib/deliverability";

describe("placeholder addresses", () => {
  it("flags reserved and local domains", () => {
    for (const a of ["hello@aurelia.example", "no-reply@aurelia.local", "a@x.test", "a@x.invalid", "a@localhost", "a@example.com", "a@mail.example.org", "a@intranet"]) {
      expect(isPlaceholderEmail(a), a).toBe(true);
    }
  });

  it("accepts real domains, including display-name form", () => {
    expect(isPlaceholderEmail("team@aurelia-estates.pk")).toBe(false);
    expect(isPlaceholderEmail("Aurelia Estates <no-reply@aurelia-estates.pk>")).toBe(false);
    expect(addressOf("Aurelia <No-Reply@Aurelia.PK>")).toBe("no-reply@aurelia.pk");
  });

  it("flags malformed addresses as undeliverable", () => {
    expect(isPlaceholderEmail("not-an-address")).toBe(true);
    expect(isPlaceholderEmail("@aurelia.pk")).toBe(true);
  });

  it("flags local hosts for the site URL", () => {
    for (const h of ["localhost", "127.0.0.1", "localhost.localstack.cloud.local", "aurelia.local", "::1"]) expect(isPlaceholderHost(h), h).toBe(true);
    expect(isPlaceholderHost("aurelia-estates.pk")).toBe(false);
    expect(isPlaceholderHost("d111111abcdef8.cloudfront.net")).toBe(false);
  });
});
