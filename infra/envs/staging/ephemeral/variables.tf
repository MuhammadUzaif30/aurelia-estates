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
