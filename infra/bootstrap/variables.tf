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

variable "github_repository" {
  description = "owner/name of the repository whose workflows may assume the CI roles."
  type        = string
  default     = "MuhammadUzaif30/aurelia-estates"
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
