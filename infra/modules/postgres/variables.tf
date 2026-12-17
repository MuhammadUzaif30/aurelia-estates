variable "name" {
  description = "Instance identifier and name prefix, such as aurelia-staging."
  type        = string
}

variable "vpc_id" {
  type = string
}

variable "db_subnet_ids" {
  description = "Private database subnets (no internet route), in at least 2 AZs."
  type        = list(string)
}

variable "allowed_security_groups" {
  description = "Security groups that may connect on 5432, by a fixed name (the names must be known at plan time, the IDs needn't be)."
  type        = map(string)
  default     = {}
}

variable "engine_version" {
  description = "PostgreSQL major version; RDS applies minor upgrades automatically."
  type        = string
  default     = "16"
}

variable "instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "allocated_storage_gb" {
  type    = number
  default = 20
}

variable "max_allocated_storage_gb" {
  description = "Storage autoscaling ceiling (stops a runaway from growing the bill without limit)."
  type        = number
  default     = 50
}

variable "database_name" {
  type    = string
  default = "aurelia"
}

variable "master_username" {
  type    = string
  default = "aurelia_admin"
}

variable "backup_retention_days" {
  type    = number
  default = 7
}

variable "multi_az" {
  type    = bool
  default = false
}

variable "deletion_protection" {
  description = "Off in staging, so the ephemeral stack can be destroyed; on in prod."
  type        = bool
  default     = false
}

variable "restore_from_snapshot" {
  description = "Snapshot to create the instance from (for example the last final snapshot). Null: an empty database."
  type        = string
  default     = null
}

variable "log_retention_days" {
  type    = number
  default = 14
}

variable "final_snapshot_suffix" {
  description = <<-EOT
    Names the final snapshot taken when the instance is deleted: <name>-final-<suffix>.
    Set only by the destroy procedure (infra/scripts/staging-down.sh), to the UTC time of
    that destroy. Null: deleting the instance fails safely instead of skipping the snapshot.
  EOT
  type        = string
  default     = null

  validation {
    condition     = var.final_snapshot_suffix == null || can(regex("^[0-9]{8}-[0-9]{6}$", var.final_snapshot_suffix))
    error_message = "Use the UTC time as YYYYMMDD-hhmmss (date -u +%Y%m%d-%H%M%S)."
  }
}
