output "alb_arn" {
  description = "For CloudFront's VPC origin."
  value       = aws_lb.this.arn
}

output "alb_dns_name" {
  description = "The internal load balancer's name (CloudFront's origin domain)."
  value       = aws_lb.this.dns_name
}

output "cluster_name" {
  value = aws_ecs_cluster.this.name
}

output "task_families" {
  description = "Task definition family by task (app, db-setup, migrate, admin-bootstrap)."
  value       = { for k, t in aws_ecs_task_definition.this : k => t.family }
}

output "log_group_name" {
  value = aws_cloudwatch_log_group.this.name
}

output "app_security_group_id" {
  value = aws_security_group.app.id
}

output "tools_security_group_id" {
  value = aws_security_group.tools.id
}

# As CloudWatch names them in metric dimensions
output "alb_arn_suffix" {
  value = aws_lb.this.arn_suffix
}

output "target_group_arn_suffixes" {
  description = "Both target groups, by colour; either can be the live one."
  value       = { for k, g in aws_lb_target_group.app : k => g.arn_suffix }
}

output "test_url" {
  description = "The test listener; only the one-off tasks can reach it."
  value       = "http://${aws_lb.this.dns_name}:8080"
}

output "service_name" {
  value = aws_ecs_service.app.name
}
