# One execution role per task family. ECS uses it to pull the image, write the logs and
# fetch the task's secrets, and each role can read only the secrets its own task gets:
# the RDS master password, for example, only ever reaches db-setup.

data "aws_iam_policy_document" "ecs_tasks_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = ["arn:aws:ecs:${var.region}:${data.aws_caller_identity.current.account_id}:*"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

data "aws_caller_identity" "current" {}

resource "aws_iam_role" "execution" {
  for_each             = local.families
  name                 = "${var.name}-${each.key}-exec"
  description          = "ECS execution role for ${each.key}: its image, its logs, its secrets"
  assume_role_policy   = data.aws_iam_policy_document.ecs_tasks_trust.json
  permissions_boundary = var.permissions_boundary_arn
}

data "aws_iam_policy_document" "execution" {
  for_each = local.families

  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"] # this action has no resource-level permissions
  }

  statement {
    sid       = "PullItsImage"
    actions   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"]
    resources = [var.ecr_repository_arns[each.value.image]]
  }

  statement {
    sid       = "WriteItsLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.this.arn}:log-stream:${each.key}/*"]
  }

  # Not for smoke, which has none (a statement without resources isn't valid)
  dynamic "statement" {
    for_each = length(each.value.secrets) > 0 ? [1] : []
    content {
      sid       = "ReadItsSecrets"
      actions   = ["secretsmanager:GetSecretValue"]
      resources = distinct([for s in values(each.value.secrets) : s.arn if startswith(s.arn, "arn:aws:secretsmanager:")])
    }
  }

  # SecureString parameters, encrypted with the account's default aws/ssm key
  dynamic "statement" {
    for_each = length([for s in values(each.value.secrets) : s if startswith(s.arn, "arn:aws:ssm:")]) > 0 ? [1] : []
    content {
      sid       = "ReadItsParameters"
      actions   = ["ssm:GetParameters"]
      resources = distinct([for s in values(each.value.secrets) : s.arn if startswith(s.arn, "arn:aws:ssm:")])
    }
  }
}

resource "aws_iam_role_policy" "execution" {
  for_each = local.families
  name     = "image-logs-secrets"
  role     = aws_iam_role.execution[each.key].id
  policy   = data.aws_iam_policy_document.execution[each.key].json
}

# ── The app's own permissions (task role): media uploads and their checks ──────────────
resource "aws_iam_role" "app_task" {
  name                 = "${var.name}-app-task"
  description          = "The app's AWS permissions: objects in the media bucket, and email"
  assume_role_policy   = data.aws_iam_policy_document.ecs_tasks_trust.json
  permissions_boundary = var.permissions_boundary_arn
}

data "aws_iam_policy_document" "app_task" {
  # Presigned uploads (tagged pending), the upload check (HeadObject, a ranged GetObject),
  # clearing the pending tag, and deleting a listing's photos. No listing, no bucket rights.
  statement {
    sid = "MediaObjects"
    actions = [
      "s3:PutObject", "s3:PutObjectTagging", "s3:GetObject",
      "s3:DeleteObject", "s3:DeleteObjectTagging",
    ]
    resources = ["${var.media_bucket.arn}/*"]
  }
}

resource "aws_iam_role_policy" "app_task" {
  name   = "media"
  role   = aws_iam_role.app_task.id
  policy = data.aws_iam_policy_document.app_task.json
}

# Enquiry emails, only from the site's own sender address. SES ignores resource tags when
# sending (ses:SendEmail has no aws:ResourceTag condition key), so a tag condition here
# denies every send. The resource stays identity/* because in the SES sandbox the
# recipient's identity is checked too. SES also checks the sender's default configuration
# set (the one that reports bounces). Written with jsonencode, not a policy document data
# source: the data source's json output isn't marked sensitive, so a plan would print the
# address.
resource "aws_iam_role_policy" "app_email" {
  name = "email"
  role = aws_iam_role.app_task.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid    = "SendEmail"
      Effect = "Allow"
      Action = "ses:SendEmail"
      Resource = [
        "arn:aws:ses:${var.region}:${data.aws_caller_identity.current.account_id}:identity/*",
        var.email.configuration_set_arn,
      ]
      Condition = { StringEquals = { "ses:FromAddress" = var.email.from_address } }
    }]
  })
}

# ── ECS itself, to move traffic between the two target groups ─────────────────────────
data "aws_iam_policy_document" "ecs_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "load_balancer" {
  name                 = "${var.name}-ecs-load-balancer"
  description          = "ECS blue/green deploys: switch the listener rules, register tasks"
  assume_role_policy   = data.aws_iam_policy_document.ecs_trust.json
  permissions_boundary = var.permissions_boundary_arn
}

resource "aws_iam_role_policy_attachment" "load_balancer" {
  role       = aws_iam_role.load_balancer.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonECSInfrastructureRolePolicyForLoadBalancers"
}
