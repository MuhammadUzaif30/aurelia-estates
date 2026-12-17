output "distribution_arn" {
  description = "For the bucket policy: the only distribution allowed to read the bucket."
  value       = aws_cloudfront_distribution.this.arn
}

output "distribution_id" {
  value = aws_cloudfront_distribution.this.id
}

output "domain_name" {
  description = "The distribution's *.cloudfront.net name."
  value       = aws_cloudfront_distribution.this.domain_name
}

output "public_url" {
  description = "S3_PUBLIC_URL for the app: the custom domain if set, otherwise the cloudfront.net address."
  value       = "https://${coalesce(var.custom_domain, aws_cloudfront_distribution.this.domain_name)}"
}
