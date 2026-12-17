#!/usr/bin/env node
// The decisions behind deploy-staging.sh, kept apart from it so they can be tested.
//
//   aws ecs describe-service-deployments … | deploy-lib.mjs step
//   aws ecs describe-task-definition …     | deploy-lib.mjs revision <image tag>
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * Where a service deployment stands:
 *   wait            nothing to do yet
 *   test <hook>     paused with the new version on the test listener only
 *   bake            visitors are on the new version; the old one is still there
 *   finished        the new version is live and the old one is gone
 *   failed          it ended any other way
 */
export function nextStep(deployment) {
  const { status, lifecycleStage, lifecycleHookDetails = [] } = deployment ?? {};
  if (status === "SUCCESSFUL") return "finished";
  if (status === "PENDING") return "wait";
  // Stopped, stopping, rolling back or rolled back: the new version isn't going live
  if (status !== "IN_PROGRESS") return "failed";
  const paused = lifecycleHookDetails.find((h) => h.targetType === "PAUSE" && h.status === "AWAITING_ACTION");
  if (paused) return `test ${paused.hookId}`;
  return lifecycleStage === "BAKE_TIME" ? "bake" : "wait";
}

const READ_ONLY = [
  "taskDefinitionArn", "revision", "status", "requiresAttributes", "compatibilities",
  "registeredAt", "registeredBy", "deregisteredAt", "deleteRequestedAt",
];

/**
 * The same task definition with another image tag, ready for register-task-definition.
 * @param {{ taskDefinition: Record<string, any>, tags?: { key: string, value: string }[] }} described
 * @param {string} imageTag
 * @returns {Record<string, any>}
 */
export function newRevision({ taskDefinition, tags = [] }, imageTag) {
  if (!/^[0-9a-f]{40}$/.test(imageTag)) throw new Error("The image tag must be a full commit SHA");
  const input = Object.fromEntries(Object.entries(taskDefinition).filter(([key]) => !READ_ONLY.includes(key)));
  input.containerDefinitions = input.containerDefinitions.map((c) => ({ ...c, image: c.image.replace(/:[^:/]+$/, `:${imageTag}`) }));
  const own = tags.filter((t) => !t.key.startsWith("aws:"));
  return own.length ? { ...input, tags: own } : input;
}

function main([command, tag]) {
  const input = JSON.parse(readFileSync(0, "utf8"));
  if (command === "step") return console.log(nextStep(input.serviceDeployments?.[0]));
  if (command === "revision") return console.log(JSON.stringify(newRevision(input, tag)));
  throw new Error(`Unknown command: ${command}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
