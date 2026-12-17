# Listing, tour and agent media. Private: the public reads it only through the media
# CloudFront distribution (Origin Access Control); the app writes with presigned POSTs.
resource "aws_s3_bucket" "this" {
  #checkov:skip=CKV_AWS_144:The organization's policy denies S3 in every other region
  #checkov:skip=CKV_AWS_18:Request logs for public photos aren't worth a log bucket; CloudFront logs cover reads
  #checkov:skip=CKV2_AWS_62:No consumer for bucket events; finalize and reconcile handle uploads
  #checkov:skip=CKV_AWS_145:SSE-S3 on purpose: the photos are public through the CDN, and KMS would add per-request cost and key grants for the app and CloudFront
  bucket = var.bucket_name
}

resource "aws_s3_bucket_public_access_block" "this" {
  bucket                  = aws_s3_bucket.this.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "this" {
  bucket = aws_s3_bucket.this.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "this" {
  bucket = aws_s3_bucket.this.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Versioning: a mistaken delete or overwrite can be undone for noncurrent_days
resource "aws_s3_bucket_versioning" "this" {
  bucket = aws_s3_bucket.this.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "this" {
  bucket = aws_s3_bucket.this.id

  # Uploads the browser sent but the app never finalized (finalize removes the tag)
  rule {
    id     = "expire-unfinished-uploads"
    status = "Enabled"
    filter {
      tag {
        key   = "upload"
        value = "pending"
      }
    }
    expiration {
      days = var.pending_upload_days
    }
  }

  rule {
    id     = "tidy-old-versions"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration {
      noncurrent_days = var.noncurrent_days
    }
    expiration {
      expired_object_delete_marker = true
    }
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }

  depends_on = [aws_s3_bucket_versioning.this]
}

# CORS isn't set here: the site's origin changes with each staging session, so the
# ephemeral stack owns the bucket's CORS rule (GET, HEAD and POST for that session's site).

data "aws_iam_policy_document" "this" {
  statement {
    sid     = "DenyInsecureTransport"
    effect  = "Deny"
    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.this.arn,
      "${aws_s3_bucket.this.arn}/*",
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

  # The media distribution reads through Origin Access Control: that distribution only, and
  # only finalized objects. An upload the app hasn't verified yet still has the upload=pending
  # tag, so it can't be read publicly even by someone who knows its key.
  dynamic "statement" {
    for_each = length(var.cdn_distribution_arns) > 0 ? [1] : []
    content {
      sid       = "CloudFrontReadsFinalizedObjects"
      actions   = ["s3:GetObject"]
      resources = ["${aws_s3_bucket.this.arn}/*"]
      principals {
        type        = "Service"
        identifiers = ["cloudfront.amazonaws.com"]
      }
      condition {
        test     = "StringEquals"
        variable = "AWS:SourceArn"
        values   = var.cdn_distribution_arns
      }
      condition {
        test     = "StringNotEquals"
        variable = "s3:ExistingObjectTag/upload"
        values   = ["pending"]
      }
    }
  }
}

resource "aws_s3_bucket_policy" "this" {
  bucket = aws_s3_bucket.this.id
  policy = data.aws_iam_policy_document.this.json

  depends_on = [aws_s3_bucket_public_access_block.this]
}
