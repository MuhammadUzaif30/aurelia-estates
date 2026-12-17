import { describe, expect, it } from "vitest";
import { newRevision, nextStep } from "../../infra/scripts/deploy-lib.mjs";

const TAG = "0123456789abcdef0123456789abcdef01234567";

describe("where a deployment stands", () => {
  const hook = (status: string) => [{ hookId: "h-1", targetType: "PAUSE", status }];

  it.each([
    [{ status: "PENDING" }, "wait"],
    [{ status: "IN_PROGRESS", lifecycleStage: "SCALE_UP" }, "wait"],
    [{ status: "IN_PROGRESS", lifecycleStage: "POST_TEST_TRAFFIC_SHIFT", lifecycleHookDetails: hook("AWAITING_ACTION") }, "test h-1"],
    [{ status: "IN_PROGRESS", lifecycleStage: "PRODUCTION_TRAFFIC_SHIFT", lifecycleHookDetails: hook("SUCCEEDED") }, "wait"],
    [{ status: "IN_PROGRESS", lifecycleStage: "BAKE_TIME", lifecycleHookDetails: hook("SUCCEEDED") }, "bake"],
    [{ status: "SUCCESSFUL", lifecycleStage: "CLEAN_UP" }, "finished"],
  ])("%j -> %s", (deployment, step) => {
    expect(nextStep(deployment)).toBe(step);
  });

  it.each(["STOPPED", "STOP_REQUESTED", "ROLLBACK_REQUESTED", "ROLLBACK_IN_PROGRESS", "ROLLBACK_SUCCESSFUL", "ROLLBACK_FAILED", "SOMETHING_NEW"])(
    "treats %s as failed, even at a pause",
    (status) => {
      expect(nextStep({ status, lifecycleStage: "BAKE_TIME", lifecycleHookDetails: hook("AWAITING_ACTION") })).toBe("failed");
    },
  );
  it("treats a missing deployment as failed", () => {
    expect(nextStep(undefined)).toBe("failed");
  });
});

describe("new task definition revision", () => {
  const described = {
    taskDefinition: {
      taskDefinitionArn: "arn:x:7", revision: 7, status: "ACTIVE", requiresAttributes: [], compatibilities: ["EC2"], registeredAt: "t", registeredBy: "me",
      family: "aurelia-staging-app", cpu: "512",
      containerDefinitions: [{ name: "app", image: "1.dkr.ecr.r.amazonaws.com/aurelia-app:old", secrets: [{ name: "S", valueFrom: "arn:s" }] }],
    },
    tags: [{ key: "Project", value: "aurelia" }, { key: "aws:ecs:x", value: "y" }],
  };

  it("changes only the image's tag and drops what ECS won't accept back", () => {
    expect(newRevision(described, TAG)).toEqual({
      family: "aurelia-staging-app", cpu: "512",
      containerDefinitions: [{ name: "app", image: `1.dkr.ecr.r.amazonaws.com/aurelia-app:${TAG}`, secrets: [{ name: "S", valueFrom: "arn:s" }] }],
      tags: [{ key: "Project", value: "aurelia" }],
    });
  });
  it("accepts only a full commit SHA", () => {
    expect(() => newRevision(described, "latest")).toThrow(/SHA/);
  });
});
