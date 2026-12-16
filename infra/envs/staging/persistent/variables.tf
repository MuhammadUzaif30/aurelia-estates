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

variable "site_origins" {
  description = "https origins of the staging site, allowed to upload media. Empty until the site's address exists."
  type        = list(string)
  default     = []
}
