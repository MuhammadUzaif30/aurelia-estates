locals {
  state_bucket = "aurelia-tfstate-${var.account_id}-${var.region}"
}

data "aws_partition" "current" {}

# Encrypts Terraform state, which will hold database credentials from phase 8.
resource "aws_kms_key" "state" {
  description             = "Aurelia Terraform state"
  enable_key_rotation     = true
  rotation_period_in_days = 365
  deletion_window_in_days = 30
  policy                  = data.aws_iam_policy_document.state_key.json
}

resource "aws_kms_alias" "state" {
  name          = "alias/aurelia-tfstate"
  target_key_id = aws_kms_key.state.key_id
}

# Standard key policy: the account administers the key through IAM, so access is granted
# by the roles' own policies (and capped by their permissions boundary).
data "aws_iam_policy_document" "state_key" {
  # In a key policy, Resource "*" means this key only, and the account-root statement is
  # AWS's default key policy: IAM policies (bounded) decide who may use the key.
  #checkov:skip=CKV_AWS_111:Key policy; "*" is this key, and access is granted through IAM
  #checkov:skip=CKV_AWS_356:Key policy; "*" is this key, and access is granted through IAM
  #checkov:skip=CKV_AWS_109:Key policy; "*" is this key, and access is granted through IAM
  statement {
    sid       = "AccountAdministersKeyThroughIam"
    actions   = ["kms:*"]
    resources = ["*"]
    principals {
      type        = "AWS"
      identifiers = ["arn:${data.aws_partition.current.partition}:iam::${var.account_id}:root"]
    }
  }
}

resource "aws_s3_bucket" "state" {
  #checkov:skip=CKV_AWS_144:The organization's policy denies S3 in every other region; versioning covers recovery
  #checkov:skip=CKV2_AWS_62:No consumer for bucket events; changes are visible through versioning (and CloudTrail from phase 8)
  #checkov:skip=CKV_AWS_18:A log bucket only for state access isn't worth it; versioning keeps every write, CloudTrail arrives in phase 8
  bucket = local.state_bucket

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.state.arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    id     = "expire-old-state-versions"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration {
      noncurrent_days = 90
    }
    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  depends_on = [aws_s3_bucket_versioning.state]
}

data "aws_iam_policy_document" "state_bucket" {
  statement {
    sid     = "DenyInsecureTransport"
    effect  = "Deny"
    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.state.arn,
      "${aws_s3_bucket.state.arn}/*",
    ]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "state" {
  bucket = aws_s3_bucket.state.id
  policy = data.aws_iam_policy_document.state_bucket.json

  depends_on = [aws_s3_bucket_public_access_block.state]
}
