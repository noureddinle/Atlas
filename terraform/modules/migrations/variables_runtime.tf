variable "resources" {
  description = "Migration container resources. Each task additionally reserves 1 CPU and 256 MiB for the SQL proxy."
  type = object({
    cpu        = optional(number, 1)
    memory_mib = optional(number, 512)
  })
  default  = {}
  nullable = false

  validation {
    condition = (
      contains([1, 2, 4], var.resources.cpu) &&
      floor(var.resources.memory_mib) == var.resources.memory_mib &&
      var.resources.memory_mib >= (var.resources.cpu == 4 ? 2048 : 512) &&
      var.resources.memory_mib <= var.resources.cpu * 4096
    )
    error_message = "Use 1, 2 or 4 migration CPUs, with whole MiB between 512 and 4096 per CPU; 4 CPUs require at least 2048 MiB."
  }
}

variable "task_timeout_seconds" {
  description = "Per-attempt timeout including proxy startup, migration execution and sidecar shutdown."
  type        = number
  default     = 900
  nullable    = false

  validation {
    condition = (
      var.task_timeout_seconds >= 300 && var.task_timeout_seconds <= 604800 &&
      floor(var.task_timeout_seconds) == var.task_timeout_seconds
    )
    error_message = "Use whole seconds from 300 to 604800, leaving time for the proxy startup probe."
  }
}

variable "max_retries" {
  description = "Automatic retries of a failed migration task. Defaults to zero so failures are reviewed before rerunning."
  type        = number
  default     = 0
  nullable    = false

  validation {
    condition     = var.max_retries >= 0 && var.max_retries <= 10 && floor(var.max_retries) == var.max_retries
    error_message = "Use a whole retry count between 0 and 10."
  }
}

variable "executors" {
  description = "Stable keys mapped to release principals allowed to execute this job without runtime overrides."
  type        = map(string)
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for key, member in var.executors :
      can(regex("^[a-z][a-z0-9_-]{0,62}$", key)) &&
      can(regex("^(serviceAccount|user|group):[^@\\s]+@[^@\\s]+$", member))
    ]) && length(distinct(values(var.executors))) == length(var.executors)
    error_message = "Use stable lowercase keys and unique email-based serviceAccount:, user: or group: executor members."
  }
}
