variable "name" {
  description = "Name of the ECS cluster, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "container_insights" {
  description = "CloudWatch Container Insights: disabled, enabled or enhanced. Anything but disabled is billed per metric."
  type        = string
  default     = "disabled"
  nullable    = false

  validation {
    condition     = contains(["disabled", "enabled", "enhanced"], var.container_insights)
    error_message = "container_insights must be disabled, enabled or enhanced."
  }
}
