# aurelia-gha-staging: brings staging's ephemeral stack up and down, and deploys to it.
# Only jobs in the "staging" GitHub environment can use it, and that environment accepts
# only main. The other stacks stay out of reach: the owner applies those.
#
# The actions come from what Terraform called on 2026-12-17 (CloudTrail), plus the ones
# the pipeline adds. Reading is AWS's ReadOnlyAccess, as for the plan role; it can't read
# secret values.

data "aws_vpc" "default" {
  default = true # where the account's other project runs
}

locals {
  arn       = "arn:${data.aws_partition.current.partition}"
  sydney    = "${var.region}:${var.account_id}"
  stg       = "aurelia-staging"
  stg_roles = "${local.iam_prefix}:role/${local.stg}-*"
}

data "aws_iam_policy_document" "trust_staging" {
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
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["${local.repo_subject}:environment:staging"]
    }
  }
}

resource "aws_iam_role" "staging" {
  name                 = "aurelia-gha-staging"
  description          = "GitHub Actions, staging environment: the ephemeral stack and deploys to it"
  assume_role_policy   = data.aws_iam_policy_document.trust_staging.json
  permissions_boundary = aws_iam_policy.boundary.arn
  max_session_duration = 7200 # bringing staging up takes up to about 40 minutes
}

resource "aws_iam_role_policy_attachment" "staging_read_only" {
  role       = aws_iam_role.staging.name
  policy_arn = "${local.arn}:iam::aws:policy/ReadOnlyAccess"
}

# ── State: this stack's only ─────────────────────────────────────────────────────────
data "aws_iam_policy_document" "staging_state" {
  statement {
    sid       = "EphemeralState"
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${aws_s3_bucket.state.arn}/staging/ephemeral/*"]
  }
  statement {
    sid       = "Unlock"
    actions   = ["s3:DeleteObject"]
    resources = ["${aws_s3_bucket.state.arn}/staging/ephemeral/*.tflock"]
  }
  statement {
    sid       = "StateKey"
    actions   = ["kms:Decrypt", "kms:Encrypt", "kms:GenerateDataKey"]
    resources = [aws_kms_key.state.arn]
  }
  # ReadOnlyAccess would otherwise read every stack's state
  statement {
    sid     = "NoOtherState"
    effect  = "Deny"
    actions = ["s3:GetObject", "s3:GetObjectVersion", "s3:PutObject", "s3:DeleteObject"]
    resources = [
      "${aws_s3_bucket.state.arn}/bootstrap/*",
      "${aws_s3_bucket.state.arn}/shared/*",
      "${aws_s3_bucket.state.arn}/staging/persistent/*",
      "${aws_s3_bucket.state.arn}/prod/*",
    ]
  }
}

# ── Network ──────────────────────────────────────────────────────────────────────────
data "aws_iam_policy_document" "staging_network" {
  statement {
    sid = "Create"
    actions = [
      "ec2:AllocateAddress", "ec2:CreateFlowLogs", "ec2:CreateInternetGateway", "ec2:CreateNatGateway",
      "ec2:CreateRouteTable", "ec2:CreateSecurityGroup", "ec2:CreateSubnet", "ec2:CreateVpc", "ec2:CreateVpcEndpoint",
      # These also touch things AWS makes without our tags: a new VPC's default security
      # group, and the NAT gateway's network interface
      "ec2:AuthorizeSecurityGroupEgress", "ec2:AuthorizeSecurityGroupIngress",
      "ec2:RevokeSecurityGroupEgress", "ec2:RevokeSecurityGroupIngress", "ec2:ModifySecurityGroupRules",
    ]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "aws:RequestedRegion"
      values   = [var.region]
    }
  }
  statement {
    sid     = "Tag"
    actions = ["ec2:CreateTags", "ec2:DeleteTags"]
    resources = [for t in [
      "elastic-ip", "internet-gateway", "natgateway", "route-table", "security-group", "security-group-rule",
      "subnet", "vpc", "vpc-endpoint", "vpc-flow-log",
    ] : "${local.arn}:ec2:${local.sydney}:${t}/*"]
  }
  statement {
    sid = "ChangeOnlyTheProjects"
    actions = [
      "ec2:AssociateRouteTable", "ec2:AttachInternetGateway", "ec2:CreateRoute", "ec2:DeleteFlowLogs",
      "ec2:DeleteInternetGateway", "ec2:DeleteNatGateway", "ec2:DeleteRoute", "ec2:DeleteRouteTable",
      "ec2:DeleteSecurityGroup", "ec2:DeleteSubnet", "ec2:DeleteVpc", "ec2:DeleteVpcEndpoints",
      "ec2:DetachInternetGateway", "ec2:DisassociateAddress", "ec2:DisassociateRouteTable",
      "ec2:ModifySubnetAttribute", "ec2:ModifyVpcAttribute", "ec2:ModifyVpcEndpoint", "ec2:ReleaseAddress",
      "ec2:ReplaceRoute",
    ]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/Project"
      values   = ["aurelia"]
    }
  }
  statement {
    sid       = "ReleaseNatInterface"
    actions   = ["ec2:DisassociateAddress"]
    resources = ["${local.arn}:ec2:${local.sydney}:network-interface/*"]
  }
  # Deleting the NAT gateway can release its address just before Terraform does. AWS then
  # checks the call against "*/*", with no resource and no tag to match, and refuses it.
  statement {
    sid       = "AddressAlreadyReleased"
    actions   = ["ec2:DisassociateAddress"]
    resources = ["${local.arn}:ec2:${local.sydney}:*/*"]
  }
  statement {
    sid       = "NeverAnotherProjectsAddress"
    effect    = "Deny"
    actions   = ["ec2:DisassociateAddress", "ec2:ReleaseAddress"]
    resources = ["${local.arn}:ec2:${local.sydney}:elastic-ip/*"]
    condition {
      test     = "StringNotEquals" # also true when there's no tag
      variable = "aws:ResourceTag/Project"
      values   = ["aurelia"]
    }
  }
  statement {
    sid       = "NeverTheDefaultVpc"
    effect    = "Deny"
    actions   = ["ec2:Create*", "ec2:Delete*", "ec2:Modify*", "ec2:Authorize*", "ec2:Revoke*", "ec2:Disassociate*"]
    resources = ["*"]
    condition {
      test     = "ArnEquals"
      variable = "ec2:Vpc"
      values   = [data.aws_vpc.default.arn]
    }
  }
}

# ── App: load balancer, ECS, logs, alarms ────────────────────────────────────────────
data "aws_iam_policy_document" "staging_app" {
  statement {
    sid = "LoadBalancer"
    actions = [
      "elasticloadbalancing:AddTags", "elasticloadbalancing:Create*", "elasticloadbalancing:Delete*",
      "elasticloadbalancing:Modify*", "elasticloadbalancing:RemoveTags", "elasticloadbalancing:SetSecurityGroups",
    ]
    resources = [for r in ["loadbalancer/app", "targetgroup", "listener/app", "listener-rule/app"] :
    "${local.arn}:elasticloadbalancing:${local.sydney}:${r}/${local.stg}*"]
  }
  statement {
    sid = "Ecs"
    actions = [
      "ecs:ContinueServiceDeployment", "ecs:CreateCluster", "ecs:CreateService", "ecs:DeleteCluster",
      "ecs:DeleteService", "ecs:RegisterTaskDefinition", "ecs:RunTask", "ecs:StopServiceDeployment",
      "ecs:StopTask", "ecs:TagResource", "ecs:UntagResource", "ecs:UpdateCluster", "ecs:UpdateService",
    ]
    resources = concat(
      ["${local.arn}:ecs:${local.sydney}:cluster/${local.stg}"],
      [for r in ["service", "task", "service-deployment", "service-revision"] : "${local.arn}:ecs:${local.sydney}:${r}/${local.stg}/*"],
      ["${local.arn}:ecs:${local.sydney}:task-definition/${local.stg}-*"],
    )
  }
  statement {
    sid       = "DeregisterHasNoResource"
    actions   = ["ecs:DeregisterTaskDefinition"]
    resources = ["*"]
  }
  statement {
    sid = "Logs"
    actions = [
      "logs:CreateLogGroup", "logs:DeleteLogGroup", "logs:DeleteMetricFilter", "logs:PutMetricFilter",
      "logs:PutRetentionPolicy", "logs:TagResource", "logs:UntagResource",
    ]
    resources = [for g in ["/ecs/${local.stg}", "/aurelia/${local.stg}/", "/aws/rds/instance/${local.stg}/"] :
    "${local.arn}:logs:${local.sydney}:log-group:${g}*"]
  }
  statement {
    sid = "Alarms"
    actions = [
      "cloudwatch:DeleteAlarms", "cloudwatch:PutMetricAlarm", "cloudwatch:TagResource", "cloudwatch:UntagResource",
      "cloudwatch:DeleteDashboards", "cloudwatch:PutDashboard",
    ]
    resources = [
      "${local.arn}:cloudwatch:${local.sydney}:alarm:${local.stg}-*",
      "${local.arn}:cloudwatch::${var.account_id}:dashboard/${local.stg}*",
    ]
  }
  statement {
    sid       = "BackupTimer"
    actions   = ["scheduler:CreateSchedule", "scheduler:DeleteSchedule", "scheduler:UpdateSchedule"]
    resources = ["${local.arn}:scheduler:${local.sydney}:schedule/default/${local.stg}-*"]
  }
  statement {
    sid       = "ReportTrouble"
    actions   = ["sns:Publish"]
    resources = ["${local.arn}:sns:${local.sydney}:${local.stg}-alerts"]
  }
}

# ── Data and the front door ──────────────────────────────────────────────────────────
data "aws_iam_policy_document" "staging_data" {
  # No DeleteDBSnapshot (the boundary denies it too)
  statement {
    sid = "Database"
    actions = [
      "rds:AddTagsToResource", "rds:CreateDBInstance", "rds:CreateDBParameterGroup", "rds:CreateDBSnapshot",
      "rds:CreateDBSubnetGroup", "rds:DeleteDBInstance", "rds:DeleteDBParameterGroup", "rds:DeleteDBSubnetGroup",
      "rds:ModifyDBInstance", "rds:ModifyDBParameterGroup", "rds:ModifyDBSubnetGroup", "rds:RemoveTagsFromResource",
      "rds:ResetDBParameterGroup", "rds:RestoreDBInstanceFromDBSnapshot", "rds:StartDBInstance", "rds:StopDBInstance",
    ]
    resources = concat(
      [for r in ["db", "subgrp", "pg", "snapshot"] : "${local.arn}:rds:${local.sydney}:${r}:${local.stg}*"],
      ["${local.arn}:rds:${local.sydney}:og:default*"],
    )
  }
  # RDS makes and stores the master password; this role can't read it
  statement {
    sid       = "RdsMasterSecret"
    actions   = ["secretsmanager:CreateSecret", "secretsmanager:TagResource"]
    resources = ["${local.arn}:secretsmanager:${local.sydney}:secret:rds!db-*"]
  }
  statement {
    sid       = "RdsStorageKey"
    actions   = ["kms:CreateGrant"]
    resources = ["${local.arn}:kms:${local.sydney}:key/*"]
    condition {
      test     = "Bool"
      variable = "kms:GrantIsForAWSResource"
      values   = ["true"]
    }
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["rds.${var.region}.amazonaws.com"]
    }
  }
  statement {
    sid       = "MediaCorsRule"
    actions   = ["s3:PutBucketCORS"]
    resources = ["${local.arn}:s3:::aurelia-media-staging-${var.account_id}-${var.region}"]
  }
  statement {
    sid     = "EmailParameters"
    actions = ["ssm:AddTagsToResource", "ssm:DeleteParameter", "ssm:PutParameter", "ssm:RemoveTagsFromResource"]
    resources = [for p in ["ses-from", "enquiry-notify-email"] :
    "${local.arn}:ssm:${local.sydney}:parameter/aurelia/staging/${p}"]
  }
  # A distribution's ARN is a random ID, so this can't go by name; the deny below keeps
  # the media distribution safe
  statement {
    sid = "SiteDistribution"
    actions = [
      "cloudfront:CreateDistribution", "cloudfront:CreateVpcOrigin", "cloudfront:DeleteDistribution",
      "cloudfront:DeleteVpcOrigin", "cloudfront:GetVpcOrigin", "cloudfront:TagResource", "cloudfront:UntagResource",
      "cloudfront:UpdateDistribution", "cloudfront:UpdateVpcOrigin",
    ]
    resources = ["${local.arn}:cloudfront::${var.account_id}:*"]
  }
  statement {
    sid       = "NotThePersistentStack"
    effect    = "Deny"
    actions   = ["cloudfront:DeleteDistribution", "cloudfront:TagResource", "cloudfront:UntagResource", "cloudfront:UpdateDistribution"]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/Stack"
      values   = ["staging-persistent"]
    }
  }
  statement {
    sid = "Waf"
    actions = [
      "wafv2:CreateIPSet", "wafv2:CreateWebACL", "wafv2:DeleteIPSet", "wafv2:DeleteWebACL", "wafv2:TagResource",
      "wafv2:UntagResource", "wafv2:UpdateIPSet", "wafv2:UpdateWebACL",
    ]
    resources = [
      "${local.arn}:wafv2:us-east-1:${var.account_id}:global/webacl/${local.stg}-*",
      "${local.arn}:wafv2:us-east-1:${var.account_id}:global/ipset/${local.stg}-*",
      "${local.arn}:wafv2:us-east-1:${var.account_id}:global/managedruleset/*",
    ]
  }
}

# ── Roles for the tasks ──────────────────────────────────────────────────────────────
data "aws_iam_policy_document" "staging_iam" {
  statement {
    sid       = "CreateRolesWithTheBoundary"
    actions   = ["iam:CreateRole"]
    resources = [local.stg_roles]
    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [local.boundary_arn]
    }
  }
  statement {
    sid = "ManageThoseRoles"
    actions = [
      "iam:DeleteRole", "iam:DeleteRolePolicy", "iam:PutRolePolicy", "iam:TagRole", "iam:UntagRole",
      "iam:UpdateAssumeRolePolicy", "iam:UpdateRole",
    ]
    resources = [local.stg_roles]
  }
  statement {
    sid       = "AttachOnlyTheEcsPolicy"
    actions   = ["iam:AttachRolePolicy", "iam:DetachRolePolicy"]
    resources = [local.stg_roles]
    condition {
      test     = "ArnEquals"
      variable = "iam:PolicyARN"
      values   = ["${local.arn}:iam::aws:policy/AmazonECSInfrastructureRolePolicyForLoadBalancers"]
    }
  }
  statement {
    sid       = "PassToTheseServices"
    actions   = ["iam:PassRole"]
    resources = [local.stg_roles]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs.amazonaws.com", "ecs-tasks.amazonaws.com", "scheduler.amazonaws.com", "vpc-flow-logs.amazonaws.com"]
    }
  }
}

# Managed policies: together they're over the size limit for inline ones
resource "aws_iam_policy" "staging" {
  #checkov:skip=CKV_AWS_290:Creating network pieces and distributions can't be limited by name; region, tag and default-VPC conditions, the boundary and the environment-only trust limit it
  #checkov:skip=CKV_AWS_355:See CKV_AWS_290
  #checkov:skip=CKV_AWS_289:Role management is limited to aurelia-staging-* roles that carry the boundary
  for_each = {
    state   = data.aws_iam_policy_document.staging_state.json
    network = data.aws_iam_policy_document.staging_network.json
    app     = data.aws_iam_policy_document.staging_app.json
    data    = data.aws_iam_policy_document.staging_data.json
    iam     = data.aws_iam_policy_document.staging_iam.json
  }
  name        = "aurelia-gha-staging-${each.key}"
  description = "What GitHub Actions may do to staging: ${each.key}"
  policy      = each.value
}

resource "aws_iam_role_policy_attachment" "staging" {
  for_each   = aws_iam_policy.staging
  role       = aws_iam_role.staging.name
  policy_arn = each.value.arn
}
