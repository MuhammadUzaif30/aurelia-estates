# The backup for the teardown guard (.github/workflows/staging-guard.yml). If that never
# runs, two one-time schedules inside AWS cut the cost of a forgotten session: the app goes
# to zero tasks and the database stops. Nothing is ever deleted, so the network (with the
# NAT gateway) keeps costing until a normal teardown. AWS also starts a stopped database
# again after 7 days. This buys time; it isn't a teardown.

data "aws_caller_identity" "current" {}

locals {
  account = data.aws_caller_identity.current.account_id
  # Set once, when the session starts; later applies don't move it
  at = "at(${formatdate("YYYY-MM-DD'T'hh:mm:ss", timeadd(plantimestamp(), "${var.hours}h"))})"

  actions = {
    app-to-zero = {
      description = "Backup: no app tasks"
      target      = "arn:aws:scheduler:::aws-sdk:ecs:updateService"
      input       = { Cluster = var.cluster_name, Service = var.service_name, DesiredCount = 0 }
    }
    stop-database = {
      description = "Backup: stop the database"
      target      = "arn:aws:scheduler:::aws-sdk:rds:stopDBInstance"
      input       = { DbInstanceIdentifier = var.db_instance_identifier }
    }
  }
}

data "aws_iam_policy_document" "trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account]
    }
  }
}

resource "aws_iam_role" "this" {
  name                 = "${var.name}-backup-timer"
  description          = "EventBridge Scheduler: scale the app to zero and stop the database, nothing else"
  assume_role_policy   = data.aws_iam_policy_document.trust.json
  permissions_boundary = var.permissions_boundary_arn
}

data "aws_iam_policy_document" "this" {
  statement {
    sid       = "AppToZero"
    actions   = ["ecs:UpdateService"]
    resources = ["arn:aws:ecs:${var.region}:${local.account}:service/${var.cluster_name}/${var.service_name}"]
  }
  statement {
    sid       = "StopTheDatabase"
    actions   = ["rds:StopDBInstance"]
    resources = ["arn:aws:rds:${var.region}:${local.account}:db:${var.db_instance_identifier}"]
  }
}

resource "aws_iam_role_policy" "this" {
  name   = "scale-down-only"
  role   = aws_iam_role.this.id
  policy = data.aws_iam_policy_document.this.json
}

resource "aws_scheduler_schedule" "this" {
  #checkov:skip=CKV_AWS_297:The schedule holds two resource names, nothing secret; AWS's own key is enough
  for_each            = local.actions
  name                = "${var.name}-${each.key}"
  description         = each.value.description
  schedule_expression = local.at

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = each.value.target
    role_arn = aws_iam_role.this.arn
    input    = jsonencode(each.value.input)

    retry_policy {
      maximum_event_age_in_seconds = 3600
      maximum_retry_attempts       = 10
    }
  }

  lifecycle {
    ignore_changes = [schedule_expression]
  }

  depends_on = [aws_iam_role_policy.this]
}
