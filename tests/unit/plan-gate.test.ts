import { describe, expect, it } from "vitest";
import { ALLOWLIST, checkPlan, DATABASE, summarize } from "../../infra/scripts/plan-gate.mjs";

type Change = { actions: string[]; before?: object | null; after?: object | null; after_unknown?: object };
const typeOf = (address: string) => address.replace(/\[.*\]$/, "").split(".").at(-2)!;
const r = (address: string, change: Change, mode = "managed") => ({ address, mode, type: typeOf(address), change });
const plan = (...resource_changes: object[]) => ({ resource_changes });
const create = (address: string, after: object = {}) => r(address, { actions: ["create"], before: null, after });
const destroy = (address: string) => r(address, { actions: ["delete"], before: {}, after: null });
const VPC = "module.network.aws_vpc.this";

describe("plan check: up", () => {
  const db = create(DATABASE, { snapshot_identifier: "snap-1" });

  it("passes creates with the chosen snapshot, ignoring reads and unchanged resources", () => {
    const reads = r("module.app.data.aws_iam_policy_document.x", { actions: ["read"] }, "data");
    expect(checkPlan("up", plan(create(VPC), db, reads, r("aws_eip.x", { actions: ["no-op"] })), { snapshot: "snap-1" })).toEqual([]);
  });
  it("passes an empty database only when asked for", () => {
    const empty = create(DATABASE, { snapshot_identifier: null });
    expect(checkPlan("up", plan(empty), { snapshot: "none" })).toEqual([]);
    expect(checkPlan("up", plan(empty), { snapshot: "snap-1" })).toHaveLength(1);
    expect(checkPlan("up", plan(db), { snapshot: "none" })).toHaveLength(1);
    expect(checkPlan("up", plan(db))).toHaveLength(1);
  });
  it.each([[["update"]], [["delete"]], [["delete", "create"]], [["create", "delete"]]])("stops on %j", (actions) => {
    expect(checkPlan("up", plan(db, r(VPC, { actions, before: {}, after: {} })), { snapshot: "snap-1" })).not.toEqual([]);
  });
  it("stops if the database is missing", () => {
    expect(checkPlan("up", plan(create(VPC)), { snapshot: "snap-1" })).toHaveLength(1);
  });
});

describe("plan check: up again", () => {
  const allow = (after: object, extra: Partial<Change> = {}) =>
    r(ALLOWLIST, { actions: ["update"], before: { addresses: ["a"], name: "n" }, after, ...extra });

  it("passes no change, or only the address list", () => {
    expect(checkPlan("up-again", plan())).toEqual([]);
    expect(checkPlan("up-again", plan(allow({ addresses: ["b"], name: "n" })))).toEqual([]);
  });
  it("stops on any other attribute, a value not known yet, or any other resource", () => {
    expect(checkPlan("up-again", plan(allow({ addresses: ["b"], name: "m" })))).toHaveLength(1);
    expect(checkPlan("up-again", plan(allow({ addresses: ["b"], name: "n" }, { after_unknown: { arn: true } })))).toHaveLength(1);
    expect(checkPlan("up-again", plan(r("aws_lb.x", { actions: ["update"], before: {}, after: {} })))).toHaveLength(1);
    expect(checkPlan("up-again", plan(r(ALLOWLIST, { actions: ["delete", "create"], before: {}, after: {} })))).toHaveLength(1);
  });
  it("never repeats a value, since the log is public", () => {
    const out = checkPlan("up-again", plan(allow({ addresses: ["203.0.113.9/32"], name: "secret-name" }))).join();
    expect(out).not.toMatch(/203\.0|secret-name/);
  });
});

describe("plan check: down", () => {
  const stateList = ["data.aws_s3_bucket.media", "module.app.data.aws_caller_identity.current", VPC, DATABASE, ""];

  it("passes when it destroys exactly the state", () => {
    expect(checkPlan("down", plan(destroy(VPC), destroy(DATABASE)), { stateList })).toEqual([]);
  });
  it("stops if something would be left behind, isn't in the state, or isn't a destroy", () => {
    expect(checkPlan("down", plan(destroy(VPC)), { stateList })).toEqual([`Would be left behind: ${DATABASE}`]);
    expect(checkPlan("down", plan(destroy(VPC), destroy(DATABASE), destroy("aws_eip.x")), { stateList })).toHaveLength(1);
    expect(checkPlan("down", plan(create(VPC), destroy(DATABASE)), { stateList })).toHaveLength(1);
    expect(checkPlan("down", plan(destroy(VPC)))).toHaveLength(1);
  });
  it.each([
    "module.media.aws_s3_bucket.this",
    "module.secrets.aws_secretsmanager_secret.app",
    "aws_sesv2_email_identity.sender",
    "aws_ecr_repository.this",
    "aws_sns_topic.alerts",
    "module.audit_trail.aws_cloudtrail.this",
  ])("never destroys %s, even if the state had it", (address) => {
    expect(checkPlan("down", plan(destroy(address)), { stateList: [address] })).toHaveLength(1);
  });
  it("allows the media bucket's CORS rule, which belongs to the session", () => {
    const cors = "aws_s3_bucket_cors_configuration.media";
    expect(checkPlan("down", plan(destroy(cors)), { stateList: [cors] })).toEqual([]);
  });
});

describe("plan check: naming the snapshot", () => {
  const db = (after: object) => r(DATABASE, { actions: ["update"], before: { final_snapshot_identifier: null, port: 1 }, after });

  it("allows only the snapshot name", () => {
    expect(checkPlan("name-snapshot", plan(db({ final_snapshot_identifier: "x", port: 1 })))).toEqual([]);
    expect(checkPlan("name-snapshot", plan(db({ final_snapshot_identifier: "x", port: 2 })))).toHaveLength(1);
    expect(checkPlan("name-snapshot", plan(destroy(DATABASE)))).toHaveLength(1);
  });
});

describe("plan check: anything else", () => {
  it("stops on an unknown mode, a broken plan or something that isn't a plan", () => {
    expect(checkPlan("sideways", plan())).toHaveLength(1);
    expect(checkPlan("down", {})).toHaveLength(1);
    expect(checkPlan("up-again", { ...plan(), errored: true })).toHaveLength(1);
  });
  it("counts a replacement as an add and a destroy", () => {
    expect(summarize(plan(create(VPC), r("aws_eip.x", { actions: ["delete", "create"] })))).toBe("2 to add, 0 to change, 1 to destroy");
  });
});
