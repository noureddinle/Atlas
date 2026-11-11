variable "capacity" {
  description = "Explicit scaling ceiling and API container resources. Each instance also reserves 1 CPU and 256 MiB for the SQL proxy."
  type = object({
    max_instances = number
    min_instances = optional(number, 0)
    concurrency   = optional(number, 40)
    cpu           = optional(number, 1)
    memory_mib    = optional(number, 512)
    cpu_idle      = optional(bool, true)
  })
  nullable = false

  validation {
    condition = (
      var.capacity.max_instances >= 1 && floor(var.capacity.max_instances) == var.capacity.max_instances &&
      var.capacity.min_instances >= 0 && floor(var.capacity.min_instances) == var.capacity.min_instances &&
      var.capacity.min_instances <= var.capacity.max_instances
    )
    error_message = "Use whole instance counts with max_instances >= 1 and 0 <= min_instances <= max_instances."
  }

  validation {
    condition = (
      var.capacity.concurrency >= 1 && var.capacity.concurrency <= 1000 &&
      floor(var.capacity.concurrency) == var.capacity.concurrency
    )
    error_message = "Concurrency must be a whole number between 1 and 1000."
  }

  validation {
    condition = (
      contains([1, 2, 4], var.capacity.cpu) &&
      floor(var.capacity.memory_mib) == var.capacity.memory_mib &&
      var.capacity.memory_mib >= (var.capacity.cpu == 4 ? 2048 : 512) &&
      var.capacity.memory_mib <= var.capacity.cpu * 4096
    )
    error_message = "Use 1, 2 or 4 API CPUs, with whole MiB between 512 and 4096 per CPU; 4 CPUs require at least 2048 MiB."
  }
}

variable "access" {
  description = "Explicit public/private invocation choice. Fastify still enforces its route authentication and merchant permissions."
  type = object({
    allow_unauthenticated = bool
    ingress               = optional(string, "INGRESS_TRAFFIC_ALL")
    invokers              = optional(map(string), {})
  })
  nullable = false

  validation {
    condition = contains([
      "INGRESS_TRAFFIC_ALL",
      "INGRESS_TRAFFIC_INTERNAL_ONLY",
      "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER",
    ], var.access.ingress)
    error_message = "Use a supported Cloud Run ingress setting."
  }

  validation {
    condition     = !var.access.allow_unauthenticated || length(var.access.invokers) == 0
    error_message = "Public invocation disables the Cloud Run IAM check; configure invokers only when allow_unauthenticated is false."
  }

  validation {
    condition = alltrue([
      for key, member in var.access.invokers :
      can(regex("^[a-z][a-z0-9_-]{0,62}$", key)) &&
      can(regex("^(serviceAccount|user|group):[^@\\s]+@[^@\\s]+$", member))
    ]) && length(distinct(values(var.access.invokers))) == length(var.access.invokers)
    error_message = "Use stable lowercase keys and unique email-based serviceAccount:, user: or group: invoker members."
  }
}

variable "request_timeout_seconds" {
  description = "Cloud Run request timeout; coordinate with upstream assistant and client timeouts."
  type        = number
  default     = 300
  nullable    = false

  validation {
    condition = (
      var.request_timeout_seconds >= 1 && var.request_timeout_seconds <= 3600 &&
      floor(var.request_timeout_seconds) == var.request_timeout_seconds
    )
    error_message = "Use a whole number of seconds between 1 and 3600."
  }
}
