variable "name" {
  description = "Name prefix for every resource, such as aurelia-staging."
  type        = string
}

variable "cidr" {
  description = "VPC address range. Split into /20 subnets: public, app and database, one of each per AZ."
  type        = string
  default     = "10.20.0.0/16"
}

variable "az_ids" {
  description = "Availability zone IDs (stable across accounts, unlike zone names) to spread subnets over. RDS needs at least 2."
  type        = list(string)

  validation {
    condition     = length(var.az_ids) >= 2 && length(var.az_ids) <= 3
    error_message = "Give 2 or 3 zone IDs."
  }
}

variable "flow_log_retention_days" {
  description = "How long to keep VPC flow logs (rejected traffic only)."
  type        = number
  default     = 14
}

variable "permissions_boundary_arn" {
  description = "Boundary attached to every IAM role this module creates (required for roles CI creates)."
  type        = string
}
