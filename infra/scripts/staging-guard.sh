#!/usr/bin/env bash
# Gathers the facts for staging-guard.mjs: is the ephemeral stack up, since when, and what
# the month has cost. Read-only.
#
#   STATE_BUCKET=… MAX_HOURS=4 SPEND_LIMIT_USD=15 [KEEP_UNTIL=…] infra/scripts/staging-guard.sh
set -euo pipefail

: "${STATE_BUCKET:?}" "${MAX_HOURS:?}" "${SPEND_LIMIT_USD:?}"
export AWS_REGION="${AWS_REGION:-ap-southeast-2}" AWS_PAGER=""
key=staging/ephemeral/terraform.tfstate

# Only a count leaves the pipe: the state holds private values
RESOURCES=$(aws s3 cp "s3://$STATE_BUCKET/$key" - --only-show-errors \
  | node -e 'const s = JSON.parse(require("fs").readFileSync(0, "utf8")); console.log(s.resources.filter((r) => r.mode === "managed").length)')

# The NAT gateway is made early and lasts the whole session
nat=$(aws ec2 describe-nat-gateways --filter Name=tag:Project,Values=aurelia Name=state,Values=pending,available \
  --query 'sort_by(NatGateways, &CreateTime)[0].CreateTime' --output text)
if [[ "$RESOURCES" == 0 && "$nat" != None ]]; then
  echo "::error::Terraform's state is empty, but a project NAT gateway is running. See docs/RUNBOOK.md."
  exit 1
fi
STARTED_AT=$nat
# A half-finished apply or destroy: count from the last change to the state
if [[ "$nat" == None ]]; then
  STARTED_AT=$(aws s3api head-object --bucket "$STATE_BUCKET" --key "$key" --query LastModified --output text)
fi

account=$(aws sts get-caller-identity --query Account --output text)
SPEND=$(aws budgets describe-budget --region us-east-1 --account-id "$account" --budget-name aurelia-monthly \
  --query 'Budget.CalculatedSpend.ActualSpend.Amount' --output text)

export RESOURCES STARTED_AT SPEND
node "$(dirname "$0")/staging-guard.mjs"
