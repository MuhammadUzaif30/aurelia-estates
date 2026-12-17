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

variable "allowed_security_group_ids" {
  description = "Security groups (the app tasks') that may connect on 5432. Empty: nothing can connect yet."
  type        = list(string)
  default     = []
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
