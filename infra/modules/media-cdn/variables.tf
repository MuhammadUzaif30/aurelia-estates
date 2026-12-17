variable "name" {
  description = "Name prefix, for example aurelia-staging."
  type        = string
}

variable "bucket_regional_domain_name" {
  description = "The media bucket's regional domain (the origin)."
  type        = string
}

variable "default_ttl" {
  description = "Seconds CloudFront keeps an object that has no Cache-Control (all of them)."
  type        = number
  default     = 604800 # 7 days
}

variable "max_ttl" {
  description = "The most CloudFront ever keeps an object, in seconds."
  type        = number
  default     = 31536000 # 1 year
}

variable "custom_domain" {
  description = "Optional custom domain for the media (for example media.example.com). Null: the *.cloudfront.net address and CloudFront's own certificate."
  type        = string
  default     = null
}

variable "certificate_arn" {
  description = "ACM certificate in us-east-1 for custom_domain. Required with it, null without it."
  type        = string
  default     = null
}

variable "route53_zone_id" {
  description = "Hosted zone for custom_domain's alias records. Required with it."
  type        = string
  default     = null
}
