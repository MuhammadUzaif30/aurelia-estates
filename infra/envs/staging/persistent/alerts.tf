# Where problems are reported. The topics live here, not in the ephemeral stack, because
# AWS emails a confirmation link for every new subscription. Both go to alert_email.

# CloudWatch alarms (created by the ephemeral stack)
resource "aws_sns_topic" "alerts" {
  #checkov:skip=CKV_AWS_26:Alarms can't publish through the AWS-managed key, and a customer key costs $1 a month; alarm messages hold nothing private
  name = "aurelia-staging-alerts"
}

data "aws_iam_policy_document" "alerts" {
  statement {
    sid       = "StagingAlarmsPublish"
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.alerts.arn]
    principals {
      type        = "Service"
      identifiers = ["cloudwatch.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.account_id]
    }
    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = ["arn:aws:cloudwatch:${var.region}:${var.account_id}:alarm:aurelia-staging-*"]
    }
  }
}

resource "aws_sns_topic_policy" "alerts" {
  arn    = aws_sns_topic.alerts.arn
  policy = data.aws_iam_policy_document.alerts.json
}

resource "aws_sns_topic_subscription" "alerts" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# Bounces and complaints get their own topic: the reports name the visitor's address, so
# anything subscribed to plain alarms later shouldn't receive them
resource "aws_sns_topic" "email_feedback" {
  #checkov:skip=CKV_AWS_26:SES can't publish through the AWS-managed key, and a customer key costs $1 a month; SNS only passes the report on
  name = "aurelia-staging-email-feedback"
}

data "aws_iam_policy_document" "email_feedback" {
  statement {
    sid       = "SesPublishesFeedback"
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.email_feedback.arn]
    principals {
      type        = "Service"
      identifiers = ["ses.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.account_id]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [aws_sesv2_configuration_set.this.arn]
    }
  }
}

resource "aws_sns_topic_policy" "email_feedback" {
  arn    = aws_sns_topic.email_feedback.arn
  policy = data.aws_iam_policy_document.email_feedback.json
}

resource "aws_sns_topic_subscription" "email_feedback" {
  topic_arn = aws_sns_topic.email_feedback.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# The sender identity's default configuration set, so the app needs no code for it. SES
# checks ses:SendEmail against the set too: the app's role allows it by name
# (modules/ecs-app/iam.tf), so renaming it here stops email until that changes as well.
resource "aws_sesv2_configuration_set" "this" {
  configuration_set_name = "aurelia-staging"

  # Empty on purpose: AWS returns this block with its defaults, and leaving it out makes
  # every plan try to remove it
  delivery_options {}
}

resource "aws_sesv2_configuration_set_event_destination" "feedback" {
  configuration_set_name = aws_sesv2_configuration_set.this.configuration_set_name
  event_destination_name = "bounces-and-complaints"

  event_destination {
    enabled              = true
    matching_event_types = ["BOUNCE", "COMPLAINT", "REJECT"]
    sns_destination {
      topic_arn = aws_sns_topic.email_feedback.arn
    }
  }

  depends_on = [aws_sns_topic_policy.email_feedback] # SES tests that it can publish
}
