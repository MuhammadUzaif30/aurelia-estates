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

variable "allowed_ingress_cidr" {
  description = <<-EOT
    The one address the site's WAF lets in, as a.b.c.d/32. No default and never committed:
    set it for each session with TF_VAR_allowed_ingress_cidr (infra/README.md).
  EOT
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^([0-9]{1,3}\\.){3}[0-9]{1,3}/32$", var.allowed_ingress_cidr)) && can(cidrhost(var.allowed_ingress_cidr, 0))
    error_message = "Give a single IPv4 address as a.b.c.d/32."
  }
}

variable "image_tag" {
  description = "Git commit (40 hex characters) of the aurelia-app and aurelia-tools images to run. No default: set TF_VAR_image_tag."
  type        = string

  validation {
    condition     = can(regex("^[0-9a-f]{40}$", var.image_tag))
    error_message = "Use the full 40-character commit SHA the images were tagged with."
  }
}

variable "final_snapshot_suffix" {
  description = "UTC time of the destroy, YYYYMMDD-hhmmss: names the database's final snapshot. Set only by infra/scripts/staging-down.sh."
  type        = string
  default     = null
}

variable "ses_from" {
  description = "The address enquiry emails come from: the persistent stack's verified SES identity. Set only through TF_VAR_ses_from; never commit it."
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

variable "site_domain" {
  description = "Optional custom domain for the site, for example staging.example.com. Null (the default): the *.cloudfront.net address with CloudFront's own certificate."
  type        = string
  default     = null

  validation {
    condition     = var.site_domain == null || var.route53_zone_id != null
    error_message = "A custom site_domain needs route53_zone_id: the Route 53 zone that holds it."
  }
}

variable "route53_zone_id" {
  description = "Route 53 hosted zone for a custom domain. Only used with site_domain."
  type        = string
  default     = null
}
