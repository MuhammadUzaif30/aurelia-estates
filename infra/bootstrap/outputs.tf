# Set these as GitHub repository variables (not secrets: none of them are sensitive)
output "state_bucket" {
  description = "TF_STATE_BUCKET"
  value       = aws_s3_bucket.state.bucket
}

output "state_kms_key_arn" {
  description = "KMS key for Terraform state"
  value       = aws_kms_key.state.arn
}

output "plan_role_arn" {
  description = "AWS_PLAN_ROLE_ARN"
  value       = aws_iam_role.plan.arn
}

output "apply_role_arn" {
  description = "AWS_APPLY_ROLE_ARN"
  value       = aws_iam_role.apply.arn
}

output "staging_role_arn" {
  description = "AWS_STAGING_ROLE_ARN, set on the staging environment"
  value       = aws_iam_role.staging.arn
}

output "region" {
  description = "AWS_REGION"
  value       = var.region
}
