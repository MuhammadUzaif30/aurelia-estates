# Connection details only. The password never leaves Secrets Manager: consumers get the
# secret's ARN and read it at runtime (ECS injects it into the task, phase 8 PR 3).
output "endpoint" {
  description = "host:port"
  value       = aws_db_instance.this.endpoint
}

output "address" {
  value = aws_db_instance.this.address
}

output "port" {
  value = aws_db_instance.this.port
}

output "database_name" {
  value = var.database_name
}

output "master_user_secret_arn" {
  description = "Secrets Manager secret holding {username, password}; read at runtime, never copied."
  value       = aws_db_instance.this.master_user_secret[0].secret_arn
}

output "security_group_id" {
  value = aws_security_group.db.id
}

output "identifier" {
  value = aws_db_instance.this.identifier
}
