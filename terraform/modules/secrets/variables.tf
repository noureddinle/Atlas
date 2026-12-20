variable "name_prefix" {
  description = "Prefix of every secret name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "secrets" {
  description = "Secrets to create without a value, and the workloads whose ECS execution role may read each one."
  type = map(object({
    description = string
    readers     = set(string)
  }))
  nullable = false
}

variable "execution_role_names" {
  description = "ECS execution role name of each workload that can be a reader."
  type        = map(string)
  nullable    = false

  validation {
    condition = alltrue(flatten([
      for secret in values(var.secrets) : [for reader in secret.readers : contains(keys(var.execution_role_names), reader)]
    ]))
    error_message = "Every secret reader must have an entry in execution_role_names."
  }
}

variable "recovery_window_days" {
  description = "Days during which a deleted secret can be restored."
  type        = number
  default     = 30
  nullable    = false

  validation {
    condition     = var.recovery_window_days >= 7 && var.recovery_window_days <= 30
    error_message = "recovery_window_days must be between 7 and 30."
  }
}
