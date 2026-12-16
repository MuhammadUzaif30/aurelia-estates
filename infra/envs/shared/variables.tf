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
