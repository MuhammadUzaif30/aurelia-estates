output "vpc_id" {
  value = module.network.vpc_id
}

output "public_subnet_ids" {
  value = module.network.public_subnet_ids
}

output "app_subnet_ids" {
  value = module.network.app_subnet_ids
}

output "db_subnet_ids" {
  value = module.network.db_subnet_ids
}

output "nat_public_ip" {
  value = module.network.nat_public_ip
}

output "db_endpoint" {
  value = module.postgres.endpoint
}

output "db_master_user_secret_arn" {
  description = "Secrets Manager ARN of the database credentials (the value itself is never output)."
  value       = module.postgres.master_user_secret_arn
}

output "db_security_group_id" {
  value = module.postgres.security_group_id
}

output "site_url" {
  description = "The staging site: HTTPS through CloudFront; the WAF lets in only allowed_ingress_cidr."
  value       = module.site_cdn.site_url
}

output "site_distribution_id" {
  value = module.site_cdn.distribution_id
}

output "cluster_name" {
  value = module.app.cluster_name
}

output "task_families" {
  value = module.app.task_families
}

output "log_group_name" {
  value = module.app.log_group_name
}

output "tools_security_group_id" {
  value = module.app.tools_security_group_id
}

output "dashboard_url" {
  description = "The CloudWatch dashboard (needs an AWS console sign-in)."
  value       = module.monitoring.dashboard_url
}

output "alarm_names" {
  value = module.monitoring.alarm_names
}

output "image_tag" {
  description = "The commit this session's stack was brought up with; a repeated \"up\" uses it again."
  value       = var.image_tag
}

output "test_url" {
  description = "The load balancer's test listener: the next version during a deploy (one-off tasks only)."
  value       = module.app.test_url
}
