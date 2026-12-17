#!/usr/bin/env bash
# shellcheck disable=SC2016 # the backticks are JMESPath literals, not shell
# CI plans only. Sets TF_VAR_ses_from and TF_VAR_enquiry_notify_email (in $GITHUB_ENV) from
# the SES identities Terraform created, found by their Project and Role tags, and
# TF_VAR_alert_email from the alert topic's subscription, so a plan
# compares against what is deployed instead of showing a replacement. Each address is
# masked in the log before anything else touches it. Before the first apply there are none,
# and documentation placeholders (RFC 2606) stand in. Nothing here is ever printed.
set -euo pipefail

from="" notify=""
ids=$(aws sesv2 list-email-identities --no-paginate \
  --query 'EmailIdentities[?IdentityType==`EMAIL_ADDRESS`].IdentityName' --output text)
for id in $ids; do
  echo "::add-mask::$id"
  tags=$(aws sesv2 get-email-identity --email-identity "$id" \
    --query 'Tags[?Key==`Project` || Key==`Role`].[Key,Value]' --output text)
  grep -qx $'Project\taurelia' <<<"$tags" || continue
  case "$tags" in
    *$'Role\tsender'*) from=$id ;;
    *$'Role\tenquiry-notify'*) notify=$id ;;
  esac
done

topic=$(aws sns list-topics --no-paginate \
  --query 'Topics[?ends_with(TopicArn, `:aurelia-staging-alerts`)].TopicArn | [0]' --output text)
alert=""
if [[ "$topic" != None ]]; then
  alert=$(aws sns list-subscriptions-by-topic --topic-arn "$topic" --no-paginate \
    --query 'Subscriptions[?Protocol==`email`].Endpoint | [0]' --output text)
  [[ "$alert" != None ]] || alert=""
  [[ -z "$alert" ]] || echo "::add-mask::$alert"
fi
alert=${alert:-staging-alerts@example.com}

from=${from:-staging-sender@example.com}
# One identity when both are the same address
notify=${notify:-$from}
{
  echo "TF_VAR_ses_from=$from"
  echo "TF_VAR_enquiry_notify_email=$notify"
  echo "TF_VAR_alert_email=$alert"
} >>"$GITHUB_ENV"
echo "Email addresses set for the plan (masked)"
