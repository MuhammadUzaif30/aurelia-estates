output "certificate_arn" {
  description = "The validated certificate's ARN (known once validation has finished)."
  value       = aws_acm_certificate_validation.this.certificate_arn
}
