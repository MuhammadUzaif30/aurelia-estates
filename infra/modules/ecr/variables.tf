variable "repositories" {
  description = "Repository names, such as aurelia-app and aurelia-tools."
  type        = set(string)
}

variable "keep_images" {
  description = "How many tagged images each repository keeps; older ones are expired."
  type        = number
  default     = 20
}
