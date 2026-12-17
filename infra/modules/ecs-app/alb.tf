# The load balancer: internal, in the private subnets, reachable only by CloudFront through
# a VPC origin (see modules/site-cdn). Visitors use HTTPS to CloudFront; the hop from
# CloudFront to here stays on AWS's network, so it's plain HTTP. No public address at all.

resource "aws_security_group" "alb" {
  name        = "${var.name}-alb"
  description = "Load balancer: HTTP from CloudFront, and the smoke test"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-alb" }
}

# AWS's advice for an IPv4 VPC origin: allow only CloudFront's origin-facing prefix list
resource "aws_vpc_security_group_ingress_rule" "alb_http" {
  #checkov:skip=CKV_AWS_260:The source is CloudFront's origin-facing prefix list, not 0.0.0.0/0
  security_group_id = aws_security_group.alb.id
  prefix_list_id    = var.cloudfront_prefix_list_id
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
  description       = "HTTP from CloudFront (VPC origin)"
}

resource "aws_vpc_security_group_ingress_rule" "alb_test" {
  security_group_id            = aws_security_group.alb.id
  referenced_security_group_id = aws_security_group.tools.id
  ip_protocol                  = "tcp"
  from_port                    = 8080
  to_port                      = 8080
  description                  = "Test listener, from the smoke test"
}

resource "aws_vpc_security_group_egress_rule" "tools_to_alb_test" {
  security_group_id            = aws_security_group.tools.id
  referenced_security_group_id = aws_security_group.alb.id
  ip_protocol                  = "tcp"
  from_port                    = 8080
  to_port                      = 8080
  description                  = "Smoke test to the test listener"
}

resource "aws_vpc_security_group_egress_rule" "alb_to_app" {
  security_group_id            = aws_security_group.alb.id
  referenced_security_group_id = aws_security_group.app.id
  ip_protocol                  = "tcp"
  from_port                    = 3000
  to_port                      = 3000
  description                  = "To the app tasks"
}

resource "aws_lb" "this" {
  #checkov:skip=CKV_AWS_91:Access logs need their own bucket and policy; for an IP-restricted staging session the app's own request logs are enough (prod: on)
  #checkov:skip=CKV_AWS_150:Deletion protection off: the ephemeral stack is destroyed after each session
  #checkov:skip=CKV2_AWS_20:Internal, reached only by CloudFront's VPC origin over AWS's network; visitors get HTTPS at CloudFront
  #checkov:skip=CKV2_AWS_28:The WAF is on the CloudFront distribution, the only way in
  name                       = var.name
  load_balancer_type         = "application"
  internal                   = true
  subnets                    = var.alb_subnet_ids
  security_groups            = [aws_security_group.alb.id]
  drop_invalid_header_fields = true
  idle_timeout               = 60
  enable_deletion_protection = false
}

# Blue/green: two target groups. One serves visitors, the other receives the next version;
# ECS swaps them at each deploy (ecs.tf), so either can be the live one.
resource "aws_lb_target_group" "app" {
  #checkov:skip=CKV_AWS_378:The load balancer to task hop stays inside the VPC, between two security groups that admit only each other
  for_each             = toset(["blue", "green"])
  name                 = "${var.name}-${each.key}"
  vpc_id               = var.vpc_id
  target_type          = "ip"
  protocol             = "HTTP"
  port                 = 3000
  deregistration_delay = 30

  health_check {
    path                = "/api/health" # liveness only: a database outage mustn't restart tasks
    matcher             = "200"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

# 80 is the site (from CloudFront). 8080 is the test listener: at a deploy it reaches the
# new version before any visitor does, and only the one-off tasks can connect to it.
resource "aws_lb_listener" "http" {
  #checkov:skip=CKV_AWS_2:Internal listeners for CloudFront's VPC origin and the smoke test; visitors get HTTPS at CloudFront
  #checkov:skip=CKV_AWS_103:No TLS on this internal hop (see CKV_AWS_2)
  for_each          = { production = 80, test = 8080 }
  load_balancer_arn = aws_lb.this.arn
  port              = each.value
  protocol          = "HTTP"

  # ECS can only switch a rule, not a default action, so the rule below takes every request
  default_action {
    type = "fixed-response"
    fixed_response {
      content_type = "text/plain"
      status_code  = "503"
      message_body = "Unavailable"
    }
  }
}

resource "aws_lb_listener_rule" "app" {
  for_each     = aws_lb_listener.http
  listener_arn = each.value.arn
  priority     = 100

  condition {
    path_pattern {
      values = ["/*"]
    }
  }

  action {
    type = "forward"
    forward {
      target_group {
        arn    = aws_lb_target_group.app["blue"].arn
        weight = 1
      }
      target_group {
        arn    = aws_lb_target_group.app["green"].arn
        weight = 0
      }
    }
  }

  # From here on ECS owns the weights
  lifecycle {
    ignore_changes = [action]
  }
}

# The database health check is for deploy gates inside the VPC, never the internet. The test
# listener has no such rule: the smoke test uses it there.
resource "aws_lb_listener_rule" "hide_db_health" {
  listener_arn = aws_lb_listener.http["production"].arn
  priority     = 10

  condition {
    path_pattern {
      values = ["/api/health/db", "/api/health/db/*"]
    }
  }

  action {
    type = "fixed-response"
    fixed_response {
      content_type = "text/plain"
      status_code  = "404"
      message_body = "Not found"
    }
  }
}

# ── Task security groups ──────────────────────────────────────────────────────────────
resource "aws_security_group" "app" {
  name        = "${var.name}-app"
  description = "App tasks: from the load balancer; out to AWS APIs and the database"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-app" }
}

resource "aws_vpc_security_group_ingress_rule" "app_from_alb" {
  security_group_id            = aws_security_group.app.id
  referenced_security_group_id = aws_security_group.alb.id
  ip_protocol                  = "tcp"
  from_port                    = 3000
  to_port                      = 3000
  description                  = "From the load balancer"
}

resource "aws_security_group" "tools" {
  #checkov:skip=CKV2_AWS_5:Attached when a one-off task runs (infra/scripts/ecs-run.sh passes it to run-task)
  name        = "${var.name}-tools"
  description = "One-off tasks (db-setup, migrate, admin-bootstrap, smoke): no inbound"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-tools" }
}

locals {
  task_security_groups = { app = aws_security_group.app.id, tools = aws_security_group.tools.id }
}

# HTTPS to AWS APIs (ECR, Secrets Manager, CloudWatch Logs, S3), through the NAT gateway
# or the S3 gateway endpoint. No fixed IP ranges exist for these, so 0.0.0.0/0 on 443.
resource "aws_vpc_security_group_egress_rule" "tasks_https" {
  for_each          = local.task_security_groups
  security_group_id = each.value
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  description       = "HTTPS to AWS APIs"
}

resource "aws_vpc_security_group_egress_rule" "tasks_db" {
  for_each                     = local.task_security_groups
  security_group_id            = each.value
  referenced_security_group_id = var.db.security_group_id
  ip_protocol                  = "tcp"
  from_port                    = var.db.port
  to_port                      = var.db.port
  description                  = "PostgreSQL"
}
