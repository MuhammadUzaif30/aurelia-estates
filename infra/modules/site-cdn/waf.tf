# The site's WAF (CloudFront scope, so it lives in us-east-1). Rules run in priority order
# and the first that blocks or allows ends it: AWS managed protections first, then rate
# limits, then only the allowed addresses get in. Everyone else gets a 403.

resource "aws_wafv2_ip_set" "allowed" {
  provider           = aws.us_east_1
  name               = "${var.name}-allowed"
  description        = "The only addresses allowed into staging"
  scope              = "CLOUDFRONT"
  ip_address_version = "IPV4"
  addresses          = var.allowed_ingress_cidrs
}

resource "aws_wafv2_web_acl" "this" {
  #checkov:skip=CKV2_AWS_31:WAF logging comes with the observability work (8e); sampled requests and metrics are on
  provider    = aws.us_east_1
  name        = "${var.name}-site"
  description = "Staging site: managed rules, rate limits, then the allowed addresses only"
  scope       = "CLOUDFRONT"

  default_action {
    block {}
  }

  rule {
    name     = "aws-ip-reputation"
    priority = 0
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesAmazonIpReputationList"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.name}-ip-reputation"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "aws-common"
    priority = 1
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesCommonRuleSet"

        # Admin forms (a listing's description, server actions) can exceed the rule's 8 KB
        # body limit; count instead of block. Uploads go straight to S3, not through here.
        rule_action_override {
          name = "SizeRestrictions_BODY"
          action_to_use {
            count {}
          }
        }
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.name}-common"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "aws-known-bad-inputs"
    priority = 2
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesKnownBadInputsRuleSet"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.name}-known-bad-inputs"
      sampled_requests_enabled   = true
    }
  }

  # The database health check is for deploy gates inside the VPC (the load balancer also
  # answers 404 for it)
  rule {
    name     = "block-db-health"
    priority = 3
    action {
      block {}
    }
    statement {
      byte_match_statement {
        search_string         = "/api/health/db"
        positional_constraint = "STARTS_WITH"
        field_to_match {
          uri_path {}
        }
        text_transformation {
          priority = 0
          type     = "LOWERCASE"
        }
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.name}-db-health"
      sampled_requests_enabled   = true
    }
  }

  # Per address, over 5 minutes. A page view is a few dozen requests.
  rule {
    name     = "rate-limit"
    priority = 4
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit                 = var.rate_limit
        evaluation_window_sec = 300
        aggregate_key_type    = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.name}-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  # Sign-in, enquiries and admin saves are POSTs: a much tighter limit
  rule {
    name     = "rate-limit-posts"
    priority = 5
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit                 = var.post_rate_limit
        evaluation_window_sec = 300
        aggregate_key_type    = "IP"
        scope_down_statement {
          byte_match_statement {
            search_string         = "POST"
            positional_constraint = "EXACTLY"
            field_to_match {
              method {}
            }
            text_transformation {
              priority = 0
              type     = "NONE"
            }
          }
        }
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.name}-rate-limit-posts"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "allow-allowed-addresses"
    priority = 6
    action {
      allow {}
    }
    statement {
      ip_set_reference_statement {
        arn = aws_wafv2_ip_set.allowed.arn
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.name}-allowed"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.name}-site"
    sampled_requests_enabled   = true
  }
}
