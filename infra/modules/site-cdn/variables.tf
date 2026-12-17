variable "name" {
  description = "Name prefix, for example aurelia-staging."
  type        = string
}

variable "alb_arn" {
  description = "The internal load balancer CloudFront's VPC origin points at."
  type        = string
}

variable "alb_dns_name" {
  description = "The internal load balancer's DNS name (the origin domain)."
  type        = string
}

variable "allowed_ingress_cidrs" {
  description = "The only addresses the WAF lets in (IPv4 CIDRs)."
  type        = list(string)
  sensitive   = true
}

variable "rate_limit" {
  description = "Requests per address per 5 minutes before the WAF blocks it."
  type        = number
  default     = 2000
}

variable "post_rate_limit" {
  description = "POST requests per address per 5 minutes before the WAF blocks it."
  type        = number
  default     = 100
}

variable "custom_domain" {
  description = "Optional custom domain for the site. Null: the *.cloudfront.net address and CloudFront's own certificate."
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
