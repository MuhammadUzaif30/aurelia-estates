variable "name" {
  description = "Name prefix, for example aurelia-staging."
  type        = string
}

variable "region" {
  type = string
}

variable "hours" {
  description = "How long after the session's first plan the timers fire. Keep it well past the guard's own limit."
  type        = number
  default     = 6
}

variable "cluster_name" {
  type = string
}

variable "service_name" {
  type = string
}

variable "db_instance_identifier" {
  type = string
}

variable "permissions_boundary_arn" {
  description = "Attached to the role this module creates."
  type        = string
}
