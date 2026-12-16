import { describe, expect, it } from "vitest";
import {
  alertProblem,
  canRetryAlert,
  emailStatusAfter,
  escapeHtml,
  greetingName,
  headerSafe,
  renderAdminAlert,
  renderAutoReply,
  resolveNotifyAddress,
} from "@/lib/mail-templates";
import { mailtoHref, telHref, whatsappHref } from "@/lib/contact-links";

const XSS = `<script>alert("x")</script><img src=x onerror='alert(1)'>`;

describe("escapeHtml", () => {
  it("escapes the five HTML-significant characters", () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe("&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
  });
});

describe("headerSafe", () => {
  it("removes line breaks so nothing can be injected into headers", () => {
    expect(headerSafe("Hi\r\nBcc: victim@example.com")).toBe("Hi Bcc: victim@example.com");
    expect(headerSafe("a\u0000b\tc")).toBe("a b c");
    expect(headerSafe("x".repeat(300), 50)).toHaveLength(50);
  });
});

describe("renderAdminAlert", () => {
  const alert = renderAdminAlert({
    enquiry: { name: `Eve ${XSS}`, email: "eve@example.com", phone: "+92 300 1234567", message: `Hello\n${XSS}`, createdAt: new Date("2026-12-15T10:00:00Z") },
    property: { title: "Casa <Lumen>", url: "https://aurelia.example/properties/casa-lumen" },
    inboxUrl: "https://aurelia.example/admin/enquiries?id=abc",
  });

  it("escapes every buyer-supplied value in the HTML part", () => {
    expect(alert.html).not.toContain("<script>");
    expect(alert.html).not.toContain("<img src=x");
    expect(alert.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(alert.html).toContain("Casa &lt;Lumen&gt;");
  });

  it("keeps the plain-text part readable and the subject single-line", () => {
    expect(alert.text).toContain("Phone:   +92 300 1234567");
    expect(alert.text).toContain(XSS); // plain text is never rendered as HTML
    expect(alert.subject).not.toMatch(/[\r\n]/);
    expect(alert.subject).toContain("Casa <Lumen>");
  });
});

describe("renderAutoReply", () => {
  it("greets by a plausible first name and repeats nothing else the buyer typed", () => {
    const r = renderAutoReply({ name: "Ayesha Khan", propertyTitle: "Casa Lumen", companyName: "Aurelia Estates", phone: "+92 51 0000 000" });
    expect(r.text).toContain("Dear Ayesha,");
    expect(r.html).toContain("Casa Lumen");
  });

  it("falls back to a neutral greeting for names that aren't names", () => {
    for (const name of [XSS, "WIN-A-PRIZE-AT-evil.example", "http://spam.example", "12345"]) {
      const r = renderAutoReply({ name, propertyTitle: null, companyName: "Aurelia Estates", phone: null });
      expect(r.text).toContain("Dear there,");
      expect(r.html).not.toContain("<script>");
      expect(r.html).not.toContain("evil.example");
    }
  });

  it("accepts names in other scripts", () => {
    expect(greetingName("عائشہ خان")).toBe("عائشہ");
    expect(greetingName("O'Brien")).toBe("O'Brien");
    expect(greetingName("Jean-Luc Picard")).toBe("Jean-Luc");
  });
});

describe("resolveNotifyAddress", () => {
  it("prefers ENQUIRY_NOTIFY_EMAIL, then the email setting", () => {
    expect(resolveNotifyAddress("leads@aurelia.example", "hello@aurelia.example")).toBe("leads@aurelia.example");
    expect(resolveNotifyAddress(undefined, "hello@aurelia.example")).toBe("hello@aurelia.example");
    expect(resolveNotifyAddress("  ", " hello@aurelia.example ")).toBe("hello@aurelia.example");
  });

  it("skips invalid values and returns null when nothing is usable", () => {
    expect(resolveNotifyAddress("not-an-email", "hello@aurelia.example")).toBe("hello@aurelia.example");
    expect(resolveNotifyAddress("a@b.c\r\nBcc: x@y.z", null)).toBeNull();
    expect(resolveNotifyAddress(null, undefined)).toBeNull();
  });
});

describe("email status transitions", () => {
  it("moves pending to sent or failed", () => {
    expect(emailStatusAfter("PENDING", "sent")).toBe("SENT");
    expect(emailStatusAfter("PENDING", "failed")).toBe("FAILED");
  });

  it("lets a failed alert be retried, and never downgrades a sent one", () => {
    expect(emailStatusAfter("FAILED", "sent")).toBe("SENT");
    expect(emailStatusAfter("FAILED", "failed")).toBe("FAILED");
    expect(emailStatusAfter("SENT", "failed")).toBe("SENT");
    const now = new Date("2026-12-17T10:00:00Z");
    const justNow = new Date("2026-12-17T09:59:00Z");
    expect(canRetryAlert("FAILED", justNow, { now })).toBe(true);
    expect(canRetryAlert("SENT", justNow, { now })).toBe(false);
    expect(canRetryAlert("PENDING", justNow, { now })).toBe(false);
  });

  it("treats an alert PENDING for 10 minutes as stuck, retried only after confirming", () => {
    const now = new Date("2026-12-17T10:00:00Z");
    const fresh = new Date("2026-12-17T09:51:00Z");
    const stale = new Date("2026-12-17T09:50:00Z");
    expect(alertProblem("PENDING", fresh, now)).toBeNull();
    expect(alertProblem("PENDING", stale, now)).toBe("stuck");
    expect(alertProblem("FAILED", fresh, now)).toBe("failed");
    expect(alertProblem("SENT", stale, now)).toBeNull();
    // A stuck alert may already have gone out, so it needs the admin's confirmation
    expect(canRetryAlert("PENDING", stale, { now })).toBe(false);
    expect(canRetryAlert("PENDING", stale, { now, confirmedStuck: true })).toBe(true);
    // Confirming never makes a sent or in-flight alert retryable
    expect(canRetryAlert("SENT", stale, { now, confirmedStuck: true })).toBe(false);
    expect(canRetryAlert("PENDING", fresh, { now, confirmedStuck: true })).toBe(false);
  });
});

describe("contact links", () => {
  it("builds tel and mailto links", () => {
    expect(telHref("+92 (300) 123-4567")).toBe("tel:+923001234567");
    expect(mailtoHref("eve@example.com", "Re: Casa Lumen")).toBe("mailto:eve@example.com?subject=Re%3A%20Casa%20Lumen");
  });

  it("formats WhatsApp numbers internationally", () => {
    expect(whatsappHref("0300 1234567")).toBe("https://wa.me/923001234567");
    expect(whatsappHref("+92 300 1234567")).toBe("https://wa.me/923001234567");
    expect(whatsappHref("0092 300 1234567")).toBe("https://wa.me/923001234567");
    expect(whatsappHref("+44 7700 900123")).toBe("https://wa.me/447700900123");
    expect(whatsappHref("12345")).toBeNull();
  });
});
