variable "name" {
  description = "Name prefix, such as aurelia-staging."
  type        = string
}

variable "region" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "alb_subnet_ids" {
  description = "Private subnets for the internal load balancer (CloudFront's VPC origin reaches it there)."
  type        = list(string)
}

variable "app_subnet_ids" {
  description = "Private subnets for the tasks (internet through the NAT gateway)."
  type        = list(string)
}

variable "cloudfront_prefix_list_id" {
  description = "CloudFront's origin-facing managed prefix list: the only source the load balancer accepts."
  type        = string
}

variable "site_url" {
  description = "SITE_URL: the site's https address (the CloudFront distribution)."
  type        = string
}

variable "media_public_url" {
  description = "S3_PUBLIC_URL: the media distribution's https address."
  type        = string
}

variable "email" {
  description = "SSM SecureString parameter ARNs for SES_FROM and ENQUIRY_NOTIFY_EMAIL (the addresses never enter a task definition or a plan), the bare sender address the app's role may send from (pass it sensitive), and the sender's default SES configuration set, which it must be allowed to use."
  type = object({
    from_address          = string
    configuration_set_arn = string
    from_parameter_arn    = string
    notify_parameter_arn  = string
  })
}

variable "app_image" {
  description = "aurelia-app image, repository URL and tag."
  type        = string
}

variable "tools_image" {
  description = "aurelia-tools image, repository URL and tag (the same commit as app_image)."
  type        = string
}

variable "ecr_repository_arns" {
  description = "ARNs of the two repositories the tasks pull from, by image (app, tools)."
  type        = map(string)
}

variable "db" {
  description = "Where the database is: host, port, name, and its security group."
  type = object({
    host              = string
    port              = number
    name              = string
    security_group_id = string
  })
}

variable "secret_arns" {
  description = "Secrets Manager ARNs: app (SESSION_SECRET, IP_HASH_SALT), db_app, db_migrator, db_master (RDS-managed), admin_bootstrap."
  type = object({
    app             = string
    db_app          = string
    db_migrator     = string
    db_master       = string
    admin_bootstrap = string
  })
}

variable "media_bucket" {
  description = "The media bucket's name and ARN."
  type = object({
    name = string
    arn  = string
  })
}

variable "permissions_boundary_arn" {
  description = "Attached to every role this module creates."
  type        = string
}

variable "app_cpu" {
  description = "CPU units for the app task (1024 = 1 vCPU)."
  type        = number
  default     = 512
}

variable "app_memory" {
  description = "Memory for the app task, in MiB."
  type        = number
  default     = 1024
}

variable "app_desired_count" {
  type    = number
  default = 1
}

variable "log_retention_days" {
  type    = number
  default = 14
}
