# The load balancer: public, but it accepts connections only from allowed_ingress_cidrs.
# HTTP only for now; HTTPS (and the site's address) come with CloudFront in phase 8 PR 4.

resource "aws_security_group" "alb" {
  name        = "${var.name}-alb"
  description = "Load balancer: HTTP from the allowed addresses only"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-alb" }
}

resource "aws_vpc_security_group_ingress_rule" "alb_http" {
  #checkov:skip=CKV_AWS_260:Port 80 is open only to allowed_ingress_cidrs (no 0.0.0.0/0); HTTPS comes with CloudFront in PR 4
  # Only the number of addresses is revealed here, never the addresses
  count             = nonsensitive(length(var.allowed_ingress_cidrs))
  security_group_id = aws_security_group.alb.id
  cidr_ipv4         = var.allowed_ingress_cidrs[count.index]
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
  description       = "HTTP from an allowed address"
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
  #checkov:skip=CKV2_AWS_20:HTTP only by decision for PR 3 (IP-restricted); HTTPS arrives with CloudFront in PR 4
  #checkov:skip=CKV2_AWS_28:WAF is attached to CloudFront in PR 4; until then only allowed_ingress_cidrs can connect
  name                       = var.name
  load_balancer_type         = "application"
  internal                   = false
  subnets                    = var.public_subnet_ids
  security_groups            = [aws_security_group.alb.id]
  drop_invalid_header_fields = true
  idle_timeout               = 60
  enable_deletion_protection = false
}

resource "aws_lb_target_group" "app" {
  #checkov:skip=CKV_AWS_378:The load balancer to task hop stays inside the VPC, between two security groups that admit only each other
  name                 = "${var.name}-app"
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

resource "aws_lb_listener" "http" {
  #checkov:skip=CKV_AWS_2:HTTP only by decision for PR 3 (IP-restricted); HTTPS arrives with CloudFront in PR 4
  #checkov:skip=CKV_AWS_103:No TLS on this listener yet (see CKV_AWS_2)
  load_balancer_arn = aws_lb.this.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app.arn
  }
}

# The database health check is for deploy gates inside the VPC, never the internet
resource "aws_lb_listener_rule" "hide_db_health" {
  listener_arn = aws_lb_listener.http.arn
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
  description = "One-off tasks (db-setup, migrate, admin-bootstrap): no inbound"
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
