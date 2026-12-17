#!/usr/bin/env bash
# shellcheck disable=SC2016 # the backticks are JMESPath literals, not shell
# CI plans only. Sets TF_VAR_ses_from and TF_VAR_enquiry_notify_email (in $GITHUB_ENV) from
# the SES identities Terraform created, found by their Project and Role tags, so a plan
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

from=${from:-staging-sender@example.com}
# One identity when both are the same address
notify=${notify:-$from}
{
  echo "TF_VAR_ses_from=$from"
  echo "TF_VAR_enquiry_notify_email=$notify"
} >>"$GITHUB_ENV"
echo "SES addresses set for the plan (masked)"
