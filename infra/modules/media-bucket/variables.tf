variable "bucket_name" {
  description = "Globally unique bucket name."
  type        = string
}

variable "cdn_distribution_arns" {
  description = "CloudFront distributions allowed to read finalized objects (Origin Access Control). Empty: nothing reads the bucket publicly."
  type        = list(string)
  default     = []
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
