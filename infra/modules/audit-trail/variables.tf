variable "name" {
  description = "Trail name."
  type        = string
}

variable "bucket_name" {
  description = "The log bucket, used for nothing else."
  type        = string
}

variable "region" {
  description = "Home region of the trail."
  type        = string
}

variable "account_id" {
  description = "Account whose activity is recorded."
  type        = string
}

variable "retention_days" {
  description = "Days before a log file is deleted."
  type        = number
  default     = 365
}
