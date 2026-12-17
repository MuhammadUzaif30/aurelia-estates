#!/usr/bin/env node
// Decides whether staging has to come down. The facts come from staging-guard.sh, as
// environment variables; the answer goes to stdout and, in CI, to $GITHUB_OUTPUT.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const HOUR = 3600_000;
const MAX_EXTENSION_HOURS = 24;

/**
 * @param {{ resources: number, startedAt: string, now: Date, maxHours: number,
 *   keepUntil?: string, spend: number, spendLimit: number }} facts
 * @returns {{ teardown: boolean, reason: string }}
 */
export function decide({ resources, startedAt, now, maxHours, keepUntil, spend, spendLimit }) {
  if (resources === 0) return { teardown: false, reason: "Staging is down." };

  const started = Date.parse(startedAt);
  if (Number.isNaN(started)) throw new Error("Staging is up, but its start time is unknown.");
  if (!Number.isFinite(spend)) throw new Error("This month's spending is unknown.");

  const hours = (now.getTime() - started) / HOUR;
  const up = `up for ${hours.toFixed(1)} hours`;
  if (spend >= spendLimit) {
    return { teardown: true, reason: `This month's usage is $${spend.toFixed(2)}, over the $${spendLimit} limit (${up}).` };
  }

  // Ignored if it's unreadable, past, or too far ahead: the mistake then ends in a
  // snapshot and a teardown, not a bill
  const keep = keepUntil ? Date.parse(keepUntil) : NaN;
  const extended = keep > now.getTime() && keep - now.getTime() <= MAX_EXTENSION_HOURS * HOUR;
  if (hours < maxHours) return { teardown: false, reason: `Fine: ${up}, of ${maxHours}.` };
  if (extended) return { teardown: false, reason: `Extended until ${new Date(keep).toISOString()} (${up}).` };
  return { teardown: true, reason: `Past the ${maxHours}-hour limit: ${up}.` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const e = process.env;
  const { teardown, reason } = decide({
    resources: Number(e.RESOURCES),
    startedAt: e.STARTED_AT ?? "",
    now: new Date(),
    maxHours: Number(e.MAX_HOURS),
    keepUntil: e.KEEP_UNTIL,
    spend: Number.parseFloat(e.SPEND ?? ""),
    spendLimit: Number(e.SPEND_LIMIT_USD),
  });
  console.log(`${teardown ? "TEAR DOWN" : "OK"}: ${reason}`);
  if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, `up=${Number(e.RESOURCES) > 0}\nteardown=${teardown}\nreason=${reason}\n`);
  if (e.GITHUB_STEP_SUMMARY) appendFileSync(e.GITHUB_STEP_SUMMARY, `**${teardown ? "Tearing down" : "Nothing to do"}:** ${reason}\n`);
}
