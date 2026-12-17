variable "name" {
  description = "Prefix for alarm names (the alert topic accepts only aurelia-staging-*) and the dashboard's name."
  type        = string
}

variable "region" {
  description = "Where the app runs. CloudFront and WAF metrics are always in us-east-1."
  type        = string
}

variable "alert_topic_arn" {
  description = "SNS topic the alarms notify."
  type        = string
}

variable "alb_arn_suffix" {
  description = "Load balancer, as CloudWatch names it."
  type        = string
}

variable "target_group_arn_suffixes" {
  description = "The app's target groups (blue, green), as CloudWatch names them."
  type        = map(string)
}

variable "cluster_name" {
  description = "ECS cluster."
  type        = string
}

variable "service_name" {
  description = "ECS service of the app."
  type        = string
}

variable "log_group_name" {
  description = "The app's log group, watched for failed enquiry alerts."
  type        = string
}

variable "db_instance_identifier" {
  description = "RDS instance."
  type        = string
}

variable "web_acl_name" {
  description = "The site's WAF web ACL."
  type        = string
}

variable "distribution_id" {
  description = "The site's CloudFront distribution."
  type        = string
}
