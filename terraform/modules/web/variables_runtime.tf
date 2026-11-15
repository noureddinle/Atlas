variable "capacity" {
  description = "Explicit web runtime scaling ceiling; private API/data traffic is handled separately."
  type = object({
    max_instances = number
    min_instances = optional(number, 0)
    concurrency   = optional(number, 80)
    cpu           = optional(number, 1)
    memory_mib    = optional(number, 512)
  })
  nullable = false
  validation {
    condition = (
      floor(var.capacity.max_instances) == var.capacity.max_instances && var.capacity.max_instances >= 1 &&
      floor(var.capacity.min_instances) == var.capacity.min_instances && var.capacity.min_instances >= 0 &&
      var.capacity.min_instances <= var.capacity.max_instances &&
      floor(var.capacity.concurrency) == var.capacity.concurrency && var.capacity.concurrency >= 1 && var.capacity.concurrency <= 1000
    )
    error_message = "Use whole instance counts with 0 <= min_instances <= max_instances and max_instances >= 1; concurrency must be 1-1000."
  }
  validation {
    condition = (
      contains([1, 2, 4], var.capacity.cpu) && floor(var.capacity.memory_mib) == var.capacity.memory_mib &&
      var.capacity.memory_mib >= (var.capacity.cpu == 4 ? 2048 : 512) && var.capacity.memory_mib <= var.capacity.cpu * 4096
    )
    error_message = "Use 1, 2 or 4 CPUs with whole MiB between 512 and 4096 per CPU; 4 CPUs require at least 2048 MiB."
  }
}

variable "request_timeout_seconds" {
  description = "Web request timeout, including server-rendered streaming responses."
  type        = number
  default     = 300
  nullable    = false
  validation {
    condition     = floor(var.request_timeout_seconds) == var.request_timeout_seconds && var.request_timeout_seconds >= 1 && var.request_timeout_seconds <= 3600
    error_message = "Use a whole request timeout of 1-3600 seconds."
  }
}
