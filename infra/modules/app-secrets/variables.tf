variable "name_prefix" {
  description = "Secret names start with this, such as aurelia/staging."
  type        = string
}

variable "generated_version" {
  description = <<-EOT
    Version of the generated values. Terraform writes them once; raising this number writes
    new ones (rotation). After rotating the database passwords, run the db-setup task so the
    database users get them too.
  EOT
  type        = number
  default     = 1
}

variable "recovery_window_days" {
  description = "Days a deleted secret can still be restored."
  type        = number
  default     = 7
}
