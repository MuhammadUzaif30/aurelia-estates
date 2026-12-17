output "site_url" {
  description = "The staging site (HTTP, reachable only from the allowed addresses)."
  value       = "http://${aws_lb.this.dns_name}"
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
