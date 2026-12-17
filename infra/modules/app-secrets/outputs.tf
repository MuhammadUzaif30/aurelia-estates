# ARNs only: tasks receive the values at runtime from Secrets Manager.
output "app_secret_arn" {
  description = "JSON keys SESSION_SECRET, IP_HASH_SALT"
  value       = aws_secretsmanager_secret.app.arn
}

output "db_secret_arns" {
  description = "JSON keys username, password; by role (app, migrator)"
  value       = { for k, s in aws_secretsmanager_secret.db : k => s.arn }
}

output "db_usernames" {
  value = local.db_users
}

output "admin_bootstrap_secret_arn" {
  description = "JSON keys SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD"
  value       = aws_secretsmanager_secret.admin_bootstrap.arn
}

output "admin_bootstrap_secret_name" {
  value = aws_secretsmanager_secret.admin_bootstrap.name
}
