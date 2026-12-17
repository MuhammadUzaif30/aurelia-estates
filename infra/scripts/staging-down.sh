#!/usr/bin/env bash
# Destroys the staging ephemeral stack and keeps a final database snapshot named by the
# time of this destroy: aurelia-staging-final-YYYYMMDD-hhmmss (UTC). Every destroy gets its
# own name, so a repeated or retried destroy never collides with an earlier snapshot.
#
#   TF_VAR_allowed_ingress_cidr=… TF_VAR_image_tag=… TF_VAR_ses_from=… \
#     TF_VAR_enquiry_notify_email=… infra/scripts/staging-down.sh
#
# Two steps, each planned, shown and applied only after you type "yes":
#   1. record the snapshot name on the database (state only: no change in AWS)
#   2. destroy the stack
# Uses your AWS session (aws login). Terraform needs every variable even to destroy, so set
# the TF_VARs as you did for the apply (any allowed address works here).
set -euo pipefail

STACK="$(cd "$(dirname "$0")/../envs/staging/ephemeral" && pwd)"
PLANS="$(mktemp -d)"
trap 'rm -rf "$PLANS"' EXIT
suffix=$(date -u +%Y%m%d-%H%M%S)
snapshot="aurelia-staging-final-$suffix"

: "${TF_VAR_allowed_ingress_cidr:?set TF_VAR_allowed_ingress_cidr (see infra/README.md)}"
: "${TF_VAR_image_tag:?set TF_VAR_image_tag (see infra/README.md)}"
: "${TF_VAR_ses_from:?set TF_VAR_ses_from (see infra/README.md)}"
: "${TF_VAR_enquiry_notify_email:?set TF_VAR_enquiry_notify_email (see infra/README.md)}"

tf() { terraform -chdir="$STACK" "$@"; }
confirm() {
  read -r -p "$1 Type yes to go ahead: " answer
  [[ "$answer" == yes ]] || { echo "Stopped; nothing more was changed."; exit 1; }
}

echo "== 1/2 Name the final snapshot: $snapshot"
tf plan -input=false -lock-timeout=120s -target=module.postgres.aws_db_instance.this \
  -var "final_snapshot_suffix=$suffix" -out="$PLANS/name.tfplan" >/dev/null
# Only final_snapshot_identifier may change, on the database instance alone
tf show -json "$PLANS/name.tfplan" | python3 -c '
import json, sys
changes = [r for r in json.load(sys.stdin)["resource_changes"] if r["change"]["actions"] != ["no-op"]]
if not changes:
    sys.exit("The database isn'"'"'t in the stack (already destroyed?); nothing to name.")
bad = []
for r in changes:
    before, after = r["change"]["before"] or {}, r["change"]["after"] or {}
    keys = sorted(k for k in set(before) | set(after) if before.get(k) != after.get(k))
    if r["change"]["actions"] != ["update"] or keys != ["final_snapshot_identifier"]:
        bad.append(r["address"] + ": " + str(r["change"]["actions"]) + " " + str(keys))
if bad:
    sys.exit("Unexpected changes; stopping:\n  " + "\n  ".join(bad))
print("Plan: only final_snapshot_identifier changes, on " + changes[0]["address"])
'
confirm "Record the snapshot name?"
tf apply -input=false -lock-timeout=120s "$PLANS/name.tfplan" >/dev/null
echo "Recorded."

echo "== 2/2 Destroy the ephemeral stack"
tf plan -destroy -input=false -lock-timeout=120s -var "final_snapshot_suffix=$suffix" -out="$PLANS/down.tfplan" >/dev/null
tf show -no-color "$PLANS/down.tfplan" | grep -E '^  # |^Plan:'
confirm "Destroy everything listed above (the database leaves the snapshot $snapshot)?"
tf apply -input=false -lock-timeout=120s "$PLANS/down.tfplan"

echo "Done. To bring this data back next session:"
echo "  export TF_VAR_restore_db_from_snapshot=$snapshot"
