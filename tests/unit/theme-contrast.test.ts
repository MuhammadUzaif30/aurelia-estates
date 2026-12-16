import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../support/contrast";

// The role tokens as written in globals.css, so a later tweak that drops below WCAG fails here.
const css = readFileSync(path.join(__dirname, "../../src/app/globals.css"), "utf8");

function theme(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} block`).toBeGreaterThan(-1);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const themes = { noir: theme('[data-theme="noir"],\n.on-dark'), limestone: theme('[data-theme="limestone"]') };

describe.each(Object.entries(themes))("%s", (_, t) => {
  it("input and secondary-button borders reach 3:1 against canvas and surface (WCAG 1.4.11)", () => {
    expect(contrastRatio(t.field, t.canvas)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(t.field, t.surface)).toBeGreaterThanOrEqual(3);
  });

  it("subtle text (hints and placeholders) reaches 4.5:1 on canvas", () => {
    expect(contrastRatio(t.subtle, t.canvas)).toBeGreaterThanOrEqual(4.5);
  });
});
