variable "domain_name" {
  description = "The custom domain the certificate covers, for example media.example.com."
  type        = string
}

variable "route53_zone_id" {
  description = "The Route 53 hosted zone that holds domain_name."
  type        = string
}
