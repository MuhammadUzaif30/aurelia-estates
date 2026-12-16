variable "bucket_name" {
  description = "Globally unique bucket name."
  type        = string
}

variable "cors_origins" {
  description = "Site origins allowed to upload with presigned POSTs (for example the CloudFront URL). Empty: no CORS rule yet."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for o in var.cors_origins : can(regex("^https://[^/*]+$", o))])
    error_message = "Each origin must be https://host, with no path or wildcard."
  }
}

variable "pending_upload_days" {
  description = "Delete uploads still tagged upload=pending (never finalized) after this many days."
  type        = number
  default     = 1
}

variable "noncurrent_days" {
  description = "Keep deleted or replaced media this many days before it is gone for good."
  type        = number
  default     = 30
}
