output "site_url" {
  description = "SITE_URL: the custom domain if set, otherwise the cloudfront.net address."
  value       = "https://${coalesce(var.custom_domain, aws_cloudfront_distribution.this.domain_name)}"
}

output "distribution_id" {
  value = aws_cloudfront_distribution.this.id
}

output "web_acl_name" {
  value = aws_wafv2_web_acl.this.name
}
