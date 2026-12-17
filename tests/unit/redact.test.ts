import { describe, expect, it } from "vitest";
import { redact } from "../../infra/scripts/redact.mjs";

describe("redact", () => {
  it("removes email addresses wherever they sit", () => {
    expect(redact("identity/first.last+tag@mail.example.co.uk failed")).toBe("identity/<email> failed");
    expect(redact('id = "Aurelia <a@example.com>"')).toBe('id = "Aurelia <<email>>"');
    expect(redact("?to=a%40example.com&x=1")).toBe("?to=<email>&x=1");
  });
  it("removes public addresses, with or without a range", () => {
    expect(redact("from 203.0.113.9 and 198.51.100.4/32.")).toBe("from <ip> and <ip>.");
    expect(redact('addresses = ["203.0.113.9/32"]')).toBe('addresses = ["<ip>"]');
  });
  it("keeps what helps debugging", () => {
    const line = "Apply complete! 10.20.0.0/16 127.0.0.1:3000 terraform 1.17.3 arn:aws:ecs:ap-southeast-2:525954222038:cluster/aurelia-staging";
    expect(redact(line)).toBe(line);
  });
});
