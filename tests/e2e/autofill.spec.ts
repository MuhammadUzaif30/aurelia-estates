import { expect, test } from "@playwright/test";
import { THEMES, THEME_STORAGE_KEY } from "@/lib/theme";

// Browser autofill must not paint its pale blue fill over our fields. Real autofill
// needs full Chromium (the headless shell has no Autofill domain), so this file opts in.
test.use({ channel: "chromium" });

for (const theme of THEMES) {
  test(`autofilled fields keep the ${theme} colours`, async ({ page, context }) => {
    await context.addInitScript(([key, t]) => localStorage.setItem(key, t), [THEME_STORAGE_KEY, theme] as const);
    await page.goto("/contact");
    const name = page.locator("main form input[name=name]");
    await expect(name).toBeVisible();

    const cdp = await context.newCDPSession(page);
    const { root } = await cdp.send("DOM.getDocument", { depth: -1 });
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "main form input[name=name]" });
    const { node } = await cdp.send("DOM.describeNode", { nodeId });
    await cdp.send("Autofill.trigger", {
      fieldId: node.backendNodeId,
      address: { fields: [{ name: "NAME_FULL", value: "Nadia Khan" }, { name: "EMAIL_ADDRESS", value: "nadia@example.com" }] },
    });

    await expect(name).toHaveValue("Nadia Khan");
    expect(await name.evaluate((el) => el.matches(":autofill"))).toBe(true);
    const style = await name.evaluate((el) => {
      const s = getComputedStyle(el);
      const probe = document.createElement("span");
      probe.style.color = "var(--contrast)";
      el.parentElement!.appendChild(probe);
      const contrast = getComputedStyle(probe).color;
      probe.remove();
      return { bg: s.backgroundColor, fill: s.webkitTextFillColor, contrast };
    });
    // The field keeps its own (transparent) background and the theme's text colour
    expect(style.bg).toBe("rgba(0, 0, 0, 0)");
    expect(style.fill).toBe(style.contrast);
  });
}
