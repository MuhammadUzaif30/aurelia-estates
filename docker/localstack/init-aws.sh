#!/bin/bash
# LocalStack "ready" hook: local stand-ins for the AWS resources Terraform creates in phase 8.
# LOCAL ONLY: the public-read bucket policy below is a development shortcut. On AWS the
# media bucket stays private (block public access) and is served through CloudFront
# with Origin Access Control; S3_PUBLIC_URL is the CloudFront URL there.
set -euo pipefail

BUCKET="${S3_BUCKET:-aurelia-media}"
REGION="${AWS_DEFAULT_REGION:-ap-southeast-2}"
SENDER="${SES_SENDER:-no-reply@aurelia.local}"
NOTIFY="${SES_NOTIFY:-hello@aurelia.example}"

if ! awslocal s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  awslocal s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
    --create-bucket-configuration "LocationConstraint=$REGION"
fi

# Browser uploads (presigned POST) and the 360° viewer's texture fetch come from the app origin.
# :3100 is the Playwright server.
awslocal s3api put-bucket-cors --bucket "$BUCKET" --cors-configuration '{
  "CORSRules": [{
    "AllowedOrigins": ["http://localhost:3000", "http://localhost:3100"],
    "AllowedMethods": ["GET", "HEAD", "POST"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }]
}'

# LOCAL ONLY: anonymous reads of finished media so <img> and next/image can load it.
awslocal s3api put-bucket-policy --bucket "$BUCKET" --policy "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [{
    \"Sid\": \"LocalPublicReadMedia\",
    \"Effect\": \"Allow\",
    \"Principal\": \"*\",
    \"Action\": \"s3:GetObject\",
    \"Resource\": [\"arn:aws:s3:::$BUCKET/listings/*\", \"arn:aws:s3:::$BUCKET/tours/*\", \"arn:aws:s3:::$BUCKET/agents/*\"]
  }]
}"

# Uploads that were never finalized keep the upload=pending tag; expire them after a day.
# (LocalStack stores the rule but doesn't run expiry; npm run media:reconcile covers local cleanup.)
awslocal s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration '{
  "Rules": [{
    "ID": "expire-unfinished-uploads",
    "Status": "Enabled",
    "Filter": { "Tag": { "Key": "upload", "Value": "pending" } },
    "Expiration": { "Days": 1 }
  }]
}'

# SES only sends from verified identities, locally as on AWS.
awslocal ses verify-email-identity --email-address "$SENDER"
awslocal ses verify-email-identity --email-address "$NOTIFY"

echo "init-aws: bucket $BUCKET ready in $REGION; SES identities $SENDER, $NOTIFY verified"
