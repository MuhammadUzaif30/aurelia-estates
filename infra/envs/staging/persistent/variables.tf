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

variable "ses_from" {
  description = "The address enquiry emails are sent from (a verified SES identity). Set only through TF_VAR_ses_from; never commit it."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[^@\\s<>]+@[^@\\s<>]+\\.[a-zA-Z]{2,}$", var.ses_from))
    error_message = "ses_from must be a plain email address (name@domain), with no display name."
  }
}

variable "enquiry_notify_email" {
  description = "Where new-enquiry alerts go; may be the same as ses_from. Set only through TF_VAR_enquiry_notify_email; never commit it."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[^@\\s<>]+@[^@\\s<>]+\\.[a-zA-Z]{2,}$", var.enquiry_notify_email))
    error_message = "enquiry_notify_email must be a plain email address (name@domain)."
  }
}

variable "alert_email" {
  description = "Where alarms and bounce reports go: the budget alert address. Set only through TF_VAR_alert_email; never commit it."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[^@\\s<>]+@[^@\\s<>]+\\.[a-zA-Z]{2,}$", var.alert_email))
    error_message = "alert_email must be a plain email address (name@domain)."
  }
}

variable "media_domain" {
  description = "Optional custom domain for media, for example media.example.com. Null (the default): the *.cloudfront.net address with CloudFront's own certificate."
  type        = string
  default     = null

  validation {
    condition     = var.media_domain == null || var.route53_zone_id != null
    error_message = "A custom media_domain needs route53_zone_id: the Route 53 zone that holds it."
  }
}

variable "route53_zone_id" {
  description = "Route 53 hosted zone for custom domains. Only used with media_domain."
  type        = string
  default     = null
}
