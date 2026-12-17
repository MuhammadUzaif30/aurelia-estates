#!/usr/bin/env bash
# Destroys the staging ephemeral stack and keeps a final database snapshot named by the
# time of this destroy: aurelia-staging-final-YYYYMMDD-hhmmss (UTC). Every destroy gets its
# own name, so a repeated or retried destroy never collides with an earlier snapshot.
#
#   TF_VAR_allowed_ingress_cidr=… TF_VAR_image_tag=… TF_VAR_ses_from=… \
#     TF_VAR_enquiry_notify_email=… infra/scripts/staging-down.sh [--auto]
#
# Two steps, each planned and checked by plan-gate.mjs, then applied:
#   1. record the snapshot name on the database (state only: no change in AWS)
#   2. destroy the stack
# By hand, each step also waits until you type "yes". With --auto (the workflows) the plan
# check alone decides, and Terraform's output stays in a file: CI logs are public.
# Uses your AWS session (aws login). Terraform needs every variable even to destroy, so set
# the TF_VARs as you did for the apply (any allowed address works here).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
STACK="$(cd "$HERE/../envs/staging/ephemeral" && pwd)"
export AWS_REGION="${AWS_REGION:-ap-southeast-2}" AWS_PAGER=""
auto=false
case "${1:-}" in
  "") ;;
  --auto) auto=true ;;
  *) echo "Unknown option: $1" >&2; exit 2 ;;
esac
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
suffix=$(date -u +%Y%m%d-%H%M%S)
snapshot="aurelia-staging-final-$suffix"
database=module.postgres.aws_db_instance.this

: "${TF_VAR_allowed_ingress_cidr:?set TF_VAR_allowed_ingress_cidr (see infra/README.md)}"
: "${TF_VAR_image_tag:?set TF_VAR_image_tag (see infra/README.md)}"
: "${TF_VAR_ses_from:?set TF_VAR_ses_from (see infra/README.md)}"
: "${TF_VAR_enquiry_notify_email:?set TF_VAR_enquiry_notify_email (see infra/README.md)}"

tf() { terraform -chdir="$STACK" "$@"; }
# Runs Terraform with its output in a file; on failure shows the error without addresses
quiet() {
  tf "$@" -no-color >"$WORK/log" 2>&1 && return
  grep -A12 -E 'Error|error' "$WORK/log" | node "$HERE/redact.mjs" >&2 || true
  echo "terraform $1 failed" >&2
  return 1
}
check() { tf show -json "$WORK/$1" | node "$HERE/plan-gate.mjs" "${@:2}"; }
confirm() {
  if $auto; then return; fi
  read -r -p "$1 Type yes to go ahead: " answer
  [[ "$answer" == yes ]] || { echo "Stopped; nothing more was changed."; exit 1; }
}
db_status() {
  aws rds describe-db-instances --query "DBInstances[?DBInstanceIdentifier=='aurelia-staging'].DBInstanceStatus | [0]" --output text
}

tf state list >"$WORK/state"
if ! grep -qv -E '(^|\.)data\.' "$WORK/state"; then echo "Staging is already down."; exit 0; fi

# The backup timer stops the database after a few hours; start it, so that its final
# snapshot is taken the usual way
status=$(db_status)
if [[ "$status" == stopping || "$status" == stopped ]]; then
  confirm "The database is $status and has to run for its final snapshot. Start it?"
  until [[ "$(db_status)" == stopped ]]; do sleep 20; done
  aws rds start-db-instance --db-instance-identifier aurelia-staging --query 'DBInstance.DBInstanceStatus' --output text
  aws rds wait db-instance-available --db-instance-identifier aurelia-staging
fi

if grep -qxF "$database" "$WORK/state"; then
  echo "== 1/2 Name the final snapshot: $snapshot"
  quiet plan -input=false -lock-timeout=300s -target="$database" -var "final_snapshot_suffix=$suffix" -out="$WORK/name.tfplan"
  check name.tfplan name-snapshot
  confirm "Record the snapshot name?"
  quiet apply -input=false -lock-timeout=300s "$WORK/name.tfplan"
  echo "Recorded."
else
  echo "== 1/2 No database in the stack (a half-finished apply?), so no snapshot"
  snapshot=""
fi

echo "== 2/2 Destroy the ephemeral stack"
quiet plan -destroy -input=false -lock-timeout=300s -var "final_snapshot_suffix=$suffix" -out="$WORK/down.tfplan"
tf show -no-color "$WORK/down.tfplan" | grep -E '^  # |^Plan:' | node "$HERE/redact.mjs"
check down.tfplan down --state-list "$WORK/state"
confirm "Destroy everything listed above${snapshot:+ (the database leaves the snapshot $snapshot)}?"
quiet apply -input=false -lock-timeout=300s "$WORK/down.tfplan"
grep '^Apply complete' "$WORK/log"

"$HERE/staging-verify-down.sh" "$snapshot"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then echo "snapshot=$snapshot" >>"$GITHUB_OUTPUT"; fi
if [[ -n "$snapshot" ]]; then echo "The next \"up\" restores $snapshot by default."; fi
