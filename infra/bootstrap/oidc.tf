locals {
  iam_prefix    = "arn:${data.aws_partition.current.partition}:iam::${var.account_id}"
  repo_subject  = var.github_subject_prefix
  boundary_name = "aurelia-ci-boundary"
  boundary_arn  = "${local.iam_prefix}:policy/${local.boundary_name}"
  ci_role_names = ["aurelia-gha-plan", "aurelia-gha-apply", "aurelia-gha-staging"]

  # Services the project's stacks use (phase 8 modules); CI can never act outside them
  project_services = [
    "acm", "application-autoscaling", "cloudfront", "cloudtrail", "cloudwatch", "codedeploy",
    "ec2", "ecr", "ecs", "elasticloadbalancing", "events", "guardduty", "kms", "logs", "rds",
    "route53", "s3", "scheduler", "secretsmanager", "ses", "sns", "ssm", "wafv2", "xray",
  ]
}

# GitHub Actions signs a token per job; AWS checks it against GitHub's certificate, so no
# thumbprint is needed and no access keys exist anywhere.
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

# ── Permissions boundary: the most any CI role (or a role CI creates) can ever do ──────
data "aws_iam_policy_document" "boundary" {
  statement {
    sid       = "ProjectServices"
    actions   = [for s in local.project_services : "${s}:*"]
    resources = ["*"]
  }

  statement {
    sid       = "ReadAccountBasics"
    actions   = ["sts:GetCallerIdentity", "iam:Get*", "iam:List*", "budgets:View*", "ce:Get*", "ce:Describe*", "tag:Get*"]
    resources = ["*"]
  }

  # CI may manage the project's own roles and policies, but a role can only be created, or
  # have its boundary changed, with this same boundary attached
  statement {
    sid       = "CreateRolesOnlyWithThisBoundary"
    actions   = ["iam:CreateRole", "iam:PutRolePermissionsBoundary"]
    resources = ["${local.iam_prefix}:role/aurelia-*"]
    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [local.boundary_arn]
    }
  }

  statement {
    sid = "ManageProjectRolesAndPolicies"
    actions = [
      "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:PutRolePolicy", "iam:DeleteRolePolicy",
      "iam:DeleteRole", "iam:TagRole", "iam:UntagRole", "iam:UpdateRole", "iam:UpdateAssumeRolePolicy",
      "iam:PassRole", "iam:CreatePolicy", "iam:CreatePolicyVersion", "iam:DeletePolicy",
      "iam:DeletePolicyVersion", "iam:TagPolicy", "iam:UntagPolicy",
    ]
    resources = [
      "${local.iam_prefix}:role/aurelia-*",
      "${local.iam_prefix}:policy/aurelia-*",
    ]
  }

  statement {
    sid       = "ServiceLinkedRoles"
    actions   = ["iam:CreateServiceLinkedRole"]
    resources = ["${local.iam_prefix}:role/aws-service-role/*"]
  }

  # Guard rails, which no allow above can override
  statement {
    sid    = "NeverTouchTheBootstrap"
    effect = "Deny"
    actions = [
      "iam:CreatePolicyVersion", "iam:DeletePolicy", "iam:DeletePolicyVersion", "iam:SetDefaultPolicyVersion",
      "iam:DeleteRolePermissionsBoundary", "iam:PutRolePermissionsBoundary", "iam:UpdateAssumeRolePolicy",
      "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:PutRolePolicy", "iam:DeleteRolePolicy", "iam:DeleteRole",
      "iam:DeleteOpenIDConnectProvider", "iam:UpdateOpenIDConnectProviderThumbprint",
      "iam:AddClientIDToOpenIDConnectProvider", "iam:RemoveClientIDFromOpenIDConnectProvider",
    ]
    resources = concat(
      [local.boundary_arn, aws_iam_openid_connect_provider.github.arn, "${local.iam_prefix}:policy/aurelia-gha-*"],
      [for r in local.ci_role_names : "${local.iam_prefix}:role/${r}"],
    )
  }

  statement {
    sid    = "NeverDeleteOrLoosenTheState"
    effect = "Deny"
    actions = [
      "s3:DeleteBucket", "s3:PutBucketPolicy", "s3:DeleteBucketPolicy", "s3:PutBucketVersioning",
      "s3:PutEncryptionConfiguration", "s3:PutBucketPublicAccessBlock", "s3:PutLifecycleConfiguration",
    ]
    resources = [aws_s3_bucket.state.arn]
  }

  statement {
    sid       = "NeverDisableTheStateKey"
    effect    = "Deny"
    actions   = ["kms:ScheduleKeyDeletion", "kms:DisableKey", "kms:PutKeyPolicy", "kms:DisableKeyRotation"]
    resources = [aws_kms_key.state.arn]
  }

  # What no pipeline, and no role a pipeline creates, may ever remove: the database
  # snapshots, the audit trail, and the parts of staging that stay up
  statement {
    sid    = "NeverDestroyTheRecord"
    effect = "Deny"
    actions = [
      "rds:DeleteDBSnapshot", "cloudtrail:DeleteTrail", "cloudtrail:StopLogging", "cloudtrail:UpdateTrail",
      "cloudtrail:PutEventSelectors", "ecr:DeleteRepository", "ecr:BatchDeleteImage", "ses:DeleteEmailIdentity",
      "ses:DeleteConfigurationSet",
    ]
    resources = ["*"]
  }

  statement {
    sid    = "NeverDeletePersistentStores"
    effect = "Deny"
    actions = [
      "s3:DeleteBucket", "s3:DeleteBucketPolicy", "s3:PutBucketPolicy", "s3:PutBucketVersioning",
      "s3:PutLifecycleConfiguration", "secretsmanager:DeleteSecret", "secretsmanager:PutSecretValue",
      "secretsmanager:UpdateSecret",
    ]
    resources = [
      "arn:${data.aws_partition.current.partition}:s3:::aurelia-media-*",
      "arn:${data.aws_partition.current.partition}:s3:::aurelia-cloudtrail-*",
      "arn:${data.aws_partition.current.partition}:secretsmanager:*:${var.account_id}:secret:aurelia/*",
    ]
  }

  statement {
    sid       = "NeverDeleteAuditLogs"
    effect    = "Deny"
    actions   = ["s3:DeleteObject", "s3:DeleteObjectVersion", "s3:PutObject"]
    resources = ["arn:${data.aws_partition.current.partition}:s3:::aurelia-cloudtrail-*/*"]
  }

  # The account also runs instances that aren't this project's: leave anything not tagged
  # Project=aurelia alone (a missing tag counts as "not aurelia")
  statement {
    sid    = "LeaveOtherProjectsInstancesAlone"
    effect = "Deny"
    actions = [
      "ec2:TerminateInstances", "ec2:StopInstances", "ec2:StartInstances", "ec2:RebootInstances",
      "ec2:ModifyInstanceAttribute", "ec2:ModifyInstanceMetadataOptions", "ec2:CreateTags", "ec2:DeleteTags",
      "ec2:AssociateIamInstanceProfile", "ec2:ReplaceIamInstanceProfileAssociation",
    ]
    resources = ["arn:${data.aws_partition.current.partition}:ec2:*:${var.account_id}:instance/*"]
    condition {
      test     = "StringNotEqualsIfExists"
      variable = "aws:ResourceTag/Project"
      values   = ["aurelia"]
    }
  }

  # No long-lived credentials, no account-level changes
  statement {
    sid    = "NoKeysNoAccountChanges"
    effect = "Deny"
    actions = [
      "iam:CreateUser", "iam:CreateAccessKey", "iam:CreateLoginProfile", "iam:UpdateLoginProfile",
      "iam:CreateServiceSpecificCredential", "organizations:*", "account:*",
    ]
    resources = ["*"]
  }
}

resource "aws_iam_policy" "boundary" {
  name        = local.boundary_name
  description = "Permissions boundary for Aurelia's CI roles and every role they create"
  policy      = data.aws_iam_policy_document.boundary.json
}

# ── Trust: only this repository's workflows, through GitHub's OIDC tokens ─────────────
data "aws_iam_policy_document" "trust_plan" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # Pull requests (plans) and main (the whoami check)
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["${local.repo_subject}:pull_request", "${local.repo_subject}:ref:refs/heads/main"]
    }
  }
}

data "aws_iam_policy_document" "trust_apply" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # Never a pull request: only main and the protected deployment environments
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values = [
        "${local.repo_subject}:ref:refs/heads/main",
        "${local.repo_subject}:environment:staging",
        "${local.repo_subject}:environment:prod",
      ]
    }
  }
}

# ── State access shared by both roles ─────────────────────────────────────────────────
data "aws_iam_policy_document" "state_read_lock" {
  statement {
    sid       = "ListState"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.state.arn]
  }
  statement {
    sid       = "ReadState"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.state.arn}/*"]
  }
  # S3-native locking: plans only ever write and remove lock files
  statement {
    sid       = "LockFilesOnly"
    actions   = ["s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.state.arn}/*.tflock"]
  }
  statement {
    sid       = "UseStateKey"
    actions   = ["kms:Decrypt", "kms:Encrypt", "kms:GenerateDataKey"]
    resources = [aws_kms_key.state.arn]
  }
}

data "aws_iam_policy_document" "state_write" {
  source_policy_documents = [data.aws_iam_policy_document.state_read_lock.json]
  statement {
    sid       = "WriteState"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.state.arn}/*"]
  }
}

# ── Roles ─────────────────────────────────────────────────────────────────────────────
resource "aws_iam_role" "plan" {
  name                 = "aurelia-gha-plan"
  description          = "GitHub Actions: terraform plan on pull requests (read-only)"
  assume_role_policy   = data.aws_iam_policy_document.trust_plan.json
  permissions_boundary = aws_iam_policy.boundary.arn
  max_session_duration = 3600
}

resource "aws_iam_role_policy_attachment" "plan_read_only" {
  role       = aws_iam_role.plan.name
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/ReadOnlyAccess"
}

resource "aws_iam_role_policy" "plan_state" {
  name   = "terraform-state-read-and-lock"
  role   = aws_iam_role.plan.id
  policy = data.aws_iam_policy_document.state_read_lock.json
}

resource "aws_iam_role" "apply" {
  name                 = "aurelia-gha-apply"
  description          = "GitHub Actions: terraform apply from main and protected environments"
  assume_role_policy   = data.aws_iam_policy_document.trust_apply.json
  permissions_boundary = aws_iam_policy.boundary.arn
  max_session_duration = 3600
}

# Phase 7: state only. Phase 8 adds a policy per module, always inside the boundary.
resource "aws_iam_role_policy" "apply_state" {
  name   = "terraform-state-read-write"
  role   = aws_iam_role.apply.id
  policy = data.aws_iam_policy_document.state_write.json
}
