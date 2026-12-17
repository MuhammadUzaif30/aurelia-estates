output "media_bucket_name" {
  description = "S3_BUCKET for the app."
  value       = module.media.bucket_name
}

output "media_bucket_arn" {
  value = module.media.bucket_arn
}

output "media_bucket_regional_domain_name" {
  value = module.media.bucket_regional_domain_name
}

output "app_secret_arn" {
  value = module.secrets.app_secret_arn
}

output "db_secret_arns" {
  value = module.secrets.db_secret_arns
}

output "db_usernames" {
  value = module.secrets.db_usernames
}

output "admin_bootstrap_secret_arn" {
  value = module.secrets.admin_bootstrap_secret_arn
}

output "admin_bootstrap_secret_name" {
  value = module.secrets.admin_bootstrap_secret_name
}

output "media_public_url" {
  description = "S3_PUBLIC_URL for the app (also in SSM at /aurelia/staging/media-public-url)."
  value       = module.media_cdn.public_url
}

output "media_distribution_id" {
  value = module.media_cdn.distribution_id
}
