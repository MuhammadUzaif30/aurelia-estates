variable "account_id" {
  description = "The only AWS account this stack may touch."
  type        = string
  default     = "525954222038"
}

variable "region" {
  description = "The organization's policy allows the project's services only here."
  type        = string
  default     = "ap-southeast-2"
}

variable "restore_db_from_snapshot" {
  description = "Final snapshot to restore the staging database from (aws rds describe-db-snapshots --snapshot-type manual). Null: a fresh, empty database."
  type        = string
  default     = null
}

variable "allowed_ingress_cidr" {
  description = <<-EOT
    The one address allowed to reach the load balancer, as a.b.c.d/32. No default and never
    committed: set it for each session with TF_VAR_allowed_ingress_cidr (infra/README.md).
  EOT
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^([0-9]{1,3}\\.){3}[0-9]{1,3}/32$", var.allowed_ingress_cidr)) && can(cidrhost(var.allowed_ingress_cidr, 0))
    error_message = "Give a single IPv4 address as a.b.c.d/32."
  }
}

variable "image_tag" {
  description = "Git commit (40 hex characters) of the aurelia-app and aurelia-tools images to run. No default: set TF_VAR_image_tag."
  type        = string

  validation {
    condition     = can(regex("^[0-9a-f]{40}$", var.image_tag))
    error_message = "Use the full 40-character commit SHA the images were tagged with."
  }
}

variable "final_snapshot_suffix" {
  description = "UTC time of the destroy, YYYYMMDD-hhmmss: names the database's final snapshot. Set only by infra/scripts/staging-down.sh."
  type        = string
  default     = null
}
