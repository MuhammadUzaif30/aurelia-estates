import { describe, expect, it } from "vitest";
import { buildCsp, uploadOrigin } from "@/lib/csp";

const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

describe("buildCsp", () => {
  it("allows the LocalStack media and upload origin locally", () => {
    const csp = buildCsp({
      dev: true,
      mediaUrl: "http://localhost.localstack.cloud:4566/aurelia-media",
      endpointUrl: "http://localhost.localstack.cloud:4566",
      bucket: "aurelia-media",
      region: "ap-southeast-2",
    });
    expect(directive(csp, "img-src")).toContain("http://localhost.localstack.cloud:4566");
    // Same origin for media and uploads: listed once
    expect(directive(csp, "connect-src").match(/localstack/g)).toHaveLength(1);
    expect(directive(csp, "script-src")).toContain("'unsafe-eval'");
    expect(directive(csp, "connect-src")).toContain("ws:");
  });

  it("allows CloudFront media and the regional bucket for uploads on AWS", () => {
    const csp = buildCsp({ dev: false, mediaUrl: "https://d111.cloudfront.net", bucket: "aurelia-media", region: "ap-southeast-2" });
    expect(directive(csp, "img-src")).toContain("https://d111.cloudfront.net");
    expect(directive(csp, "connect-src")).toContain("https://aurelia-media.s3.ap-southeast-2.amazonaws.com");
    expect(directive(csp, "script-src")).not.toContain("unsafe-eval");
    expect(directive(csp, "connect-src")).not.toContain("ws:");
  });

  it("adds no media origins when media isn't configured", () => {
    const csp = buildCsp({ dev: false, bucket: "b", region: "r" });
    expect(directive(csp, "img-src")).toBe("img-src 'self' data: blob: https://images.unsplash.com");
    expect(directive(csp, "connect-src")).toBe("connect-src 'self' https://tiles.openfreemap.org");
  });

  it("ignores an invalid media URL", () => {
    expect(buildCsp({ dev: false, mediaUrl: "not a url", bucket: "b", region: "r" })).not.toContain("not a url");
  });

  it("always forbids framing, plugins and foreign form targets", () => {
    const csp = buildCsp({ dev: false, bucket: "b", region: "r" });
    for (const d of ["frame-ancestors 'none'", "object-src 'none'", "form-action 'self'", "base-uri 'self'"]) expect(csp).toContain(d);
  });
});

describe("uploadOrigin", () => {
  it("prefers the configured endpoint", () => {
    expect(uploadOrigin({ endpointUrl: "http://localstack:4566/x", bucket: "b", region: "r" })).toBe("http://localstack:4566");
  });
});
