#!/usr/bin/env bash
# Brings staging up without anyone watching, for .github/workflows/staging-up.yml. The plan
# check (plan-gate.mjs) decides whether the apply may run. By hand, follow
# docs/RUNBOOK.md instead.
#
#   DATA=latest|fresh [IMAGE_TAG=<commit>] TF_VAR_allowed_ingress_cidr=… TF_VAR_ses_from=… \
#     TF_VAR_enquiry_notify_email=… infra/scripts/staging-up.sh
#
# From nothing: restores the newest final snapshot (or an empty database with DATA=fresh),
# then runs the one-off tasks. Already up: only refreshes the allowed address. Either way
# it ends with the smoke test. CI logs are public, so Terraform's output stays in a file
# and everything shown goes through redact.mjs.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
STACK="$(cd "$HERE/../envs/staging/ephemeral" && pwd)"
export AWS_REGION="${AWS_REGION:-ap-southeast-2}" AWS_PAGER=""
: "${DATA:?latest or fresh}" "${TF_VAR_allowed_ingress_cidr:?}" "${TF_VAR_ses_from:?}" "${TF_VAR_enquiry_notify_email:?}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

tf() { terraform -chdir="$STACK" "$@"; }
say() { node "$HERE/redact.mjs"; }
quiet() {
  tf "$@" -no-color >"$WORK/log" 2>&1 && return
  grep -A12 -E 'Error|error' "$WORK/log" | say >&2 || true
  echo "terraform $1 failed" >&2
  return 1
}
task() { "$HERE/ecs-run.sh" "$@" 2>&1 | say; }
note() { if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then echo "$1" >>"$GITHUB_STEP_SUMMARY"; fi; }

tf state list >"$WORK/state"
if grep -qv -E '(^|\.)data\.' "$WORK/state"; then mode=up-again; else mode=up; fi

if [[ $mode == up-again ]]; then
  echo "Staging is already up (or half up): refreshing the allowed address only"
  TF_VAR_image_tag=$(tf output -raw image_tag) || { echo "Staging is only half up. Run \"Staging down\", then start again." >&2; exit 1; }
  check=(up-again)
else
  TF_VAR_image_tag="${IMAGE_TAG:-}"
  if [[ -z "$TF_VAR_image_tag" ]]; then
    TF_VAR_image_tag=$(aws ecr describe-images --repository-name aurelia-app --no-paginate \
      --query 'sort_by(imageDetails, &imagePushedAt)[-1].imageTags[0]' --output text)
  fi
  [[ "$TF_VAR_image_tag" =~ ^[0-9a-f]{40}$ ]] || { echo "The image tag must be a full commit SHA" >&2; exit 2; }
  for repo in aurelia-app aurelia-tools; do
    aws ecr describe-images --repository-name "$repo" --image-ids imageTag="$TF_VAR_image_tag" >/dev/null \
      || { echo "$repo has no image for $TF_VAR_image_tag" >&2; exit 1; }
  done

  snapshot=none
  case "$DATA" in
    fresh) ;;
    latest)
      snapshot=$(aws rds describe-db-snapshots --snapshot-type manual --output text \
        --query "sort_by(DBSnapshots[?starts_with(DBSnapshotIdentifier,'aurelia-staging-final-') && Status=='available'],&SnapshotCreateTime)[-1].DBSnapshotIdentifier")
      # Never an empty database by accident
      [[ "$snapshot" == aurelia-staging-final-* ]] || { echo "No final snapshot to restore. Choose \"fresh\" for an empty database." >&2; exit 1; }
      export TF_VAR_restore_db_from_snapshot="$snapshot"
      ;;
    *) echo "DATA must be latest or fresh" >&2; exit 2 ;;
  esac
  check=(up --snapshot "$snapshot")
  echo "Images: $TF_VAR_image_tag"
  echo "Database: $snapshot"
fi
export TF_VAR_image_tag

echo "== Plan"
quiet plan -input=false -lock-timeout=300s -out="$WORK/up.tfplan"
tf show -json "$WORK/up.tfplan" | node "$HERE/plan-gate.mjs" "${check[@]}"

echo "== Apply"
quiet apply -input=false -lock-timeout=300s "$WORK/up.tfplan"
grep '^Apply complete' "$WORK/log"

if [[ $mode == up ]]; then
  echo "== One-off tasks"
  # The passwords in a restored database are those of its snapshot; db-setup sets today's.
  # Migrate does nothing when the snapshot is already up to date. The snapshot it came from
  # is still there if a migration goes wrong.
  task db-setup
  task migrate
  if [[ "$DATA" == fresh ]]; then task admin-bootstrap; fi
fi

echo "== Smoke test"
task smoke
url=$(tf output -raw site_url)
# This machine isn't on the allowlist, so the firewall has to turn it away
if [[ -n "${CI:-}" ]]; then
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$url/")
  [[ "$code" == 403 ]] || { echo "An address that isn't allowed got $code instead of 403" >&2; exit 1; }
  echo "ok    the firewall turns away an address that isn't allowed"
fi

note "### Staging is up"
note "- **Site:** $url (allowed address only)"
note "- **Dashboard:** $(tf output -raw dashboard_url)"
if [[ $mode == up ]]; then note "- **Database:** \`$snapshot\`"; note "- **Images:** \`$TF_VAR_image_tag\`"; fi
note "- About \$0.17 an hour. The guard takes it down after 4 hours."
echo "Staging is up: $url"
