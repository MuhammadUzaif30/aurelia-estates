# Alarms on the app, the load balancer and the database, and one dashboard. Eleven alarms,
# one more than the free tier (about $0.10 a month if always on). None on CloudFront or WAF: an alarm has to be in its metric's region,
# us-east-1 for those, where the organization's policy denies creating alarms. The dashboard
# only reads them, which is allowed. Why each one: docs/PLAN-8E.md.

# A failed enquiry alert means a lost lead, so it's counted from the app's JSON logs. The
# visitor's automatic reply isn't: in the SES sandbox it fails for any unverified address.
resource "aws_cloudwatch_log_metric_filter" "enquiry_alert_failed" {
  name           = "${var.name}-enquiry-alert-failed"
  log_group_name = var.log_group_name
  pattern        = "{ ($.msg = \"mail.alert_failed\") || ($.msg = \"mail.alert_crashed\") }"

  metric_transformation {
    namespace = "Aurelia/Staging"
    name      = "EnquiryAlertFailed"
    value     = "1"
  }
}

locals {
  # The whole load balancer, not one target group: a deploy swaps the two
  alb = { LoadBalancer = var.alb_arn_suffix }
  ecs = { ClusterName = var.cluster_name, ServiceName = var.service_name }
  rds = { DBInstanceIdentifier = var.db_instance_identifier }

  # Health is only measured per target group, so it needs an alarm on each
  unhealthy = { for colour, suffix in var.target_group_arn_suffixes : "app-unhealthy-${colour}" => {
    description = "The app (${colour} target group) has failed its health check for 3 minutes."
    namespace   = "AWS/ApplicationELB", metric = "UnHealthyHostCount", dimensions = { LoadBalancer = var.alb_arn_suffix, TargetGroup = suffix }
    statistic   = "Maximum", comparison = "GreaterThanOrEqualToThreshold", threshold = 1, period = 60, periods = 3
  } }

  # periods × period is how long the problem has to last
  alarms = {
    app-5xx = {
      description = "The app answered with 5 or more server errors in 5 minutes. Look at the app's logs."
      namespace   = "AWS/ApplicationELB", metric = "HTTPCode_Target_5XX_Count", dimensions = local.alb
      statistic   = "Sum", comparison = "GreaterThanOrEqualToThreshold", threshold = 5, period = 300, periods = 1
    }
    alb-5xx = {
      description = "The load balancer had 5 or more errors of its own in 5 minutes: it probably can't reach the app."
      namespace   = "AWS/ApplicationELB", metric = "HTTPCode_ELB_5XX_Count", dimensions = local.alb
      statistic   = "Sum", comparison = "GreaterThanOrEqualToThreshold", threshold = 5, period = 300, periods = 1
    }
    slow-pages = {
      description = "1 in 20 responses has taken over 2 seconds for 10 minutes."
      namespace   = "AWS/ApplicationELB", metric = "TargetResponseTime", dimensions = local.alb
      statistic   = "p95", comparison = "GreaterThanThreshold", threshold = 2, period = 300, periods = 2
    }
    app-cpu = {
      description = "The app's CPU has been over 85% for 10 minutes."
      namespace   = "AWS/ECS", metric = "CPUUtilization", dimensions = local.ecs
      statistic   = "Average", comparison = "GreaterThanThreshold", threshold = 85, period = 300, periods = 2
    }
    app-memory = {
      description = "The app's memory has been over 85% for 5 minutes; at 100% the task is killed. Photo processing uses the most."
      namespace   = "AWS/ECS", metric = "MemoryUtilization", dimensions = local.ecs
      statistic   = "Maximum", comparison = "GreaterThanThreshold", threshold = 85, period = 60, periods = 5
    }
    db-cpu = {
      description = "The database's CPU has been over 85% for 10 minutes."
      namespace   = "AWS/RDS", metric = "CPUUtilization", dimensions = local.rds
      statistic   = "Average", comparison = "GreaterThanThreshold", threshold = 85, period = 300, periods = 2
    }
    db-storage = {
      description = "The database has under 2 GB of storage left."
      namespace   = "AWS/RDS", metric = "FreeStorageSpace", dimensions = local.rds
      statistic   = "Minimum", comparison = "LessThanThreshold", threshold = 2 * 1024 * 1024 * 1024, period = 300, periods = 1
    }
    db-connections = {
      description = "The database has had over 60 connections for 5 minutes."
      namespace   = "AWS/RDS", metric = "DatabaseConnections", dimensions = local.rds
      statistic   = "Maximum", comparison = "GreaterThanThreshold", threshold = 60, period = 60, periods = 5
    }
    enquiry-alert-failed = {
      description = "A new enquiry was saved but its alert email failed. See Enquiries in the admin, where it can be retried."
      namespace   = "Aurelia/Staging", metric = "EnquiryAlertFailed", dimensions = {}
      statistic   = "Sum", comparison = "GreaterThanOrEqualToThreshold", threshold = 1, period = 60, periods = 1
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "this" {
  for_each = merge(local.alarms, local.unhealthy)

  alarm_name          = "${var.name}-${each.key}"
  alarm_description   = each.value.description
  namespace           = each.value.namespace
  metric_name         = each.value.metric
  dimensions          = each.value.dimensions
  comparison_operator = each.value.comparison
  threshold           = each.value.threshold
  period              = each.value.period
  evaluation_periods  = each.value.periods

  # Percentiles have their own argument, and mean little with only a few requests
  statistic                             = startswith(each.value.statistic, "p") ? null : each.value.statistic
  extended_statistic                    = startswith(each.value.statistic, "p") ? each.value.statistic : null
  evaluate_low_sample_count_percentiles = startswith(each.value.statistic, "p") ? "ignore" : null

  # No traffic means no data, and that's fine
  treat_missing_data = "notBreaching"

  # No ok_actions: every session would start with eleven "OK" emails
  alarm_actions = [var.alert_topic_arn]

  depends_on = [aws_cloudwatch_log_metric_filter.enquiry_alert_failed]
}

resource "aws_cloudwatch_dashboard" "this" {
  dashboard_name = var.name
  dashboard_body = jsonencode({
    widgets = [
      {
        type = "alarm", x = 0, y = 0, width = 24, height = 3
        properties = {
          title  = "Alarms"
          alarms = [for a in aws_cloudwatch_metric_alarm.this : a.arn]
        }
      },
      {
        type = "metric", x = 0, y = 3, width = 12, height = 6
        properties = {
          title = "Requests and errors", region = var.region, view = "timeSeries", stat = "Sum", period = 60
          metrics = [
            ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", var.alb_arn_suffix, { label = "Requests" }],
            [".", "HTTPCode_Target_5XX_Count", ".", ".", { label = "App 5xx" }],
            [".", "HTTPCode_ELB_5XX_Count", ".", ".", { label = "Load balancer 5xx" }],
          ]
        }
      },
      {
        type = "metric", x = 12, y = 3, width = 12, height = 6
        properties = {
          title = "Response time (seconds)", region = var.region, view = "timeSeries", period = 60
          metrics = [
            ["AWS/ApplicationELB", "TargetResponseTime", "LoadBalancer", var.alb_arn_suffix, { label = "Median", stat = "p50" }],
            ["...", { label = "p95", stat = "p95" }],
          ]
        }
      },
      {
        type = "metric", x = 0, y = 9, width = 12, height = 6
        properties = {
          title = "WAF: allowed and blocked requests", region = "us-east-1", view = "timeSeries", stat = "Sum", period = 60
          metrics = [
            ["AWS/WAFV2", "AllowedRequests", "WebACL", var.web_acl_name, "Rule", "ALL", { label = "Allowed" }],
            [".", "BlockedRequests", ".", ".", ".", ".", { label = "Blocked" }],
          ]
        }
      },
      {
        type = "metric", x = 12, y = 9, width = 12, height = 6
        properties = {
          title = "CloudFront: requests and 5xx rate", region = "us-east-1", view = "timeSeries", period = 60
          yAxis = { right = { min = 0, max = 100 } }
          metrics = [
            ["AWS/CloudFront", "Requests", "Region", "Global", "DistributionId", var.distribution_id, { label = "Requests", stat = "Sum" }],
            [".", "5xxErrorRate", ".", ".", ".", ".", { label = "5xx %", stat = "Average", yAxis = "right" }],
          ]
        }
      },
      {
        type = "metric", x = 0, y = 15, width = 8, height = 6
        properties = {
          title = "App CPU and memory (%)", region = var.region, view = "timeSeries", stat = "Average", period = 60
          yAxis = { left = { min = 0, max = 100 } }
          metrics = [
            ["AWS/ECS", "CPUUtilization", "ClusterName", var.cluster_name, "ServiceName", var.service_name, { label = "CPU" }],
            [".", "MemoryUtilization", ".", ".", ".", ".", { label = "Memory" }],
          ]
        }
      },
      {
        type = "metric", x = 8, y = 15, width = 8, height = 6
        properties = {
          title = "App health and failed enquiry alerts", region = var.region, view = "timeSeries", period = 60
          yAxis = { left = { min = 0 } }
          metrics = [
            ["AWS/ApplicationELB", "HealthyHostCount", "TargetGroup", var.target_group_arn_suffixes["blue"], "LoadBalancer", var.alb_arn_suffix, { label = "Healthy tasks, blue", stat = "Minimum" }],
            ["...", var.target_group_arn_suffixes["green"], ".", ".", { label = "Healthy tasks, green", stat = "Minimum" }],
            ["Aurelia/Staging", "EnquiryAlertFailed", { label = "Failed enquiry alerts", stat = "Sum" }],
          ]
        }
      },
      {
        type = "metric", x = 16, y = 15, width = 8, height = 6
        properties = {
          title = "Database CPU (%) and connections", region = var.region, view = "timeSeries", period = 60
          yAxis = { left = { min = 0, max = 100 }, right = { min = 0 } }
          metrics = [
            ["AWS/RDS", "CPUUtilization", "DBInstanceIdentifier", var.db_instance_identifier, { label = "CPU", stat = "Average" }],
            [".", "DatabaseConnections", ".", ".", { label = "Connections", stat = "Maximum", yAxis = "right" }],
          ]
        }
      },
      {
        type = "metric", x = 0, y = 21, width = 8, height = 6
        properties = {
          title = "Database free storage (bytes)", region = var.region, view = "timeSeries", stat = "Minimum", period = 300
          yAxis = { left = { min = 0 } }
          metrics = [
            ["AWS/RDS", "FreeStorageSpace", "DBInstanceIdentifier", var.db_instance_identifier, { label = "Free" }],
          ]
        }
      },
    ]
  })
}
