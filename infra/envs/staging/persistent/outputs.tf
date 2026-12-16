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
