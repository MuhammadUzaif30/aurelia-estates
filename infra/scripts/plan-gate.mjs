#!/usr/bin/env node
// Decides whether a staging plan may be applied without a person reading it. Reads
// `terraform show -json <plan>` on stdin and allows only the shapes below; anything else
// exits 1 and nothing is applied.
//
//   plan-gate.mjs up --snapshot NAME|none     from nothing: creates only, that snapshot
//   plan-gate.mjs up-again                    already up: the WAF's address list only
//   plan-gate.mjs name-snapshot               the database's final snapshot name only
//   plan-gate.mjs down --state-list FILE      destroys only, exactly what the state holds
//
// It prints resource addresses, actions and attribute names, never values: the plan holds
// private ones in plain text, and CI logs are public.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const DATABASE = "module.postgres.aws_db_instance.this";
export const ALLOWLIST = "module.site_cdn.aws_wafv2_ip_set.allowed";

/** Types that only ever belong to the always-on stacks. */
const NEVER = [
  /^aws_s3_bucket$/,
  /^aws_s3_object/,
  /^aws_ecr_/,
  /^aws_secretsmanager_/,
  /^aws_ses/,
  /^aws_sns_topic/,
  /^aws_cloudtrail/,
  /^aws_kms_/,
  /^aws_budgets_/,
  /^aws_iam_openid_connect_provider$/,
];

function changedKeys({ before, after, after_unknown: unknown }) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {}), ...Object.keys(unknown ?? {})]);
  return [...keys]
    .filter((k) => unknown?.[k] === true || JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after?.[k] ?? null))
    .sort();
}

/** Returns the problems found; an empty list means the plan may be applied. */
export function checkPlan(mode, plan, { snapshot, stateList } = {}) {
  if (!Array.isArray(plan?.resource_changes)) return ["This isn't a Terraform plan in JSON."];
  if (plan.errored) return ["The plan ended with an error."];

  const changes = plan.resource_changes.filter(
    (r) => r.mode === "managed" && r.change.actions.some((a) => a !== "no-op" && a !== "read"),
  );
  const problems = [];
  const describe = (r) => `${r.address}: ${r.change.actions.join("+")}`;
  const only = (action) => {
    for (const r of changes) if (r.change.actions.join() !== action) problems.push(`Expected only ${action}. ${describe(r)}`);
  };
  for (const r of changes) if (NEVER.some((re) => re.test(r.type))) problems.push(`Belongs to an always-on stack. ${describe(r)}`);

  const onlyKey = (address, key) => {
    for (const r of changes) {
      const keys = changedKeys(r.change);
      if (r.address !== address || r.change.actions.join() !== "update") problems.push(`Not expected. ${describe(r)}`);
      else if (keys.join() !== key) problems.push(`Only ${key} may change on ${address}; also: ${keys.filter((k) => k !== key).join(", ")}`);
    }
  };

  switch (mode) {
    case "up": {
      if (!snapshot) return ["Say which snapshot: --snapshot NAME, or none for an empty database."];
      only("create");
      const db = changes.find((r) => r.address === DATABASE);
      if (!db) problems.push("The plan doesn't create the database.");
      else if ((db.change.after?.snapshot_identifier ?? "none") !== snapshot) problems.push("The database isn't restored from the chosen snapshot.");
      break;
    }
    case "up-again":
      onlyKey(ALLOWLIST, "addresses");
      break;
    case "name-snapshot":
      onlyKey(DATABASE, "final_snapshot_identifier");
      break;
    case "down": {
      if (!stateList) return ["Give the state's resources: --state-list FILE."];
      only("delete");
      const inState = new Set(stateList.filter((a) => a && !/(^|\.)data\./.test(a)));
      const inPlan = new Set(changes.map((r) => r.address));
      for (const a of inPlan) if (!inState.has(a)) problems.push(`Not in the state: ${a}`);
      for (const a of inState) if (!inPlan.has(a)) problems.push(`Would be left behind: ${a}`);
      break;
    }
    default:
      return [`Unknown mode: ${mode}`];
  }
  return problems;
}

/** "86 to add, 0 to change, 0 to destroy" */
export function summarize(plan) {
  const n = { create: 0, update: 0, delete: 0 };
  for (const r of plan.resource_changes ?? []) if (r.mode === "managed") for (const a of r.change.actions) if (a in n) n[a]++;
  return `${n.create} to add, ${n.update} to change, ${n.delete} to destroy`;
}

function main([mode, ...rest]) {
  const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
  const file = option("--state-list");
  const plan = JSON.parse(readFileSync(0, "utf8"));
  const problems = checkPlan(mode, plan, {
    snapshot: option("--snapshot"),
    stateList: file ? readFileSync(file, "utf8").split("\n") : undefined,
  });
  console.log(`Plan: ${summarize(plan)}`);
  if (problems.length === 0) return console.log(`Plan check (${mode}): passed`);
  console.error(`Plan check (${mode}): STOPPED, nothing was applied`);
  for (const p of problems.slice(0, 30)) console.error(`  ${p}`);
  if (problems.length > 30) console.error(`  … and ${problems.length - 30} more`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
