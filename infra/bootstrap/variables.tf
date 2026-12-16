variable "account_id" {
  description = "The only AWS account this stack may touch (Minimum Delightful Product)."
  type        = string
  default     = "525954222038"
}

variable "region" {
  description = "Region for the state bucket and KMS key. The organization's policy allows the project's services only here."
  type        = string
  default     = "ap-southeast-2"
}

variable "github_subject_prefix" {
  description = <<-EOT
    Start of the OIDC "sub" claim GitHub sends for this repository. It uses GitHub's
    immutable form, owner@owner-id/repo@repo-id, so a renamed or re-created repository with the
    same name can never assume the roles. Read it with:
    gh api repos/OWNER/REPO/actions/oidc/customization/sub --jq .sub_claim_prefix
  EOT
  type        = string
  default     = "repo:MuhammadUzaif30@264108234/aurelia-estates@1495231872"

  validation {
    condition     = can(regex("^repo:[^/@:]+@[0-9]+/[^/@:]+@[0-9]+$", var.github_subject_prefix))
    error_message = "Use the immutable form repo:owner@id/name@id."
  }
}

variable "alert_email" {
  description = "Where budget and cost-anomaly alerts go. Set it in terraform.tfvars (git-ignored); never commit it."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.alert_email))
    error_message = "alert_email must be an email address."
  }
}

variable "monthly_budget_usd" {
  description = "Monthly cost budget for the account. Alerts fire at 20%, 50% and 100% of it, and at 100% forecast."
  type        = number
  default     = 50
}

variable "anomaly_alert_usd" {
  description = "Email a cost anomaly once its total impact reaches this many dollars."
  type        = number
  default     = 5
}
