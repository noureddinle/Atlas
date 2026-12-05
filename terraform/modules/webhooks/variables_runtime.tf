variable "capacity" {
  description = "Explicit scaling ceiling and container resources. At least one instance always runs, because the queue workers and schedules run only on a live instance. Each instance also reserves 1 CPU and 256 MiB for the SQL proxy."
  type = object({
    max_instances = number
    min_instances = optional(number, 1)
    concurrency   = optional(number, 10)
    cpu           = optional(number, 1)
    memory_mib    = optional(number, 512)
  })
  nullable = false

  validation {
    condition = (
      var.capacity.min_instances >= 1 && floor(var.capacity.min_instances) == var.capacity.min_instances &&
      floor(var.capacity.max_instances) == var.capacity.max_instances &&
      var.capacity.min_instances <= var.capacity.max_instances
    )
    error_message = "Use whole instance counts with 1 <= min_instances <= max_instances; with no instance running, deliveries and the outbox sweep stop."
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
    error_message = "Use 1, 2 or 4 CPUs, with whole MiB between 512 and 4096 per CPU; 4 CPUs require at least 2048 MiB."
  }
}

variable "request_timeout_seconds" {
  description = "Cloud Run request timeout, also used as the subscription's acknowledgement deadline so Pub/Sub waits exactly as long as a push may run."
  type        = number
  default     = 60
  nullable    = false

  validation {
    condition = (
      var.request_timeout_seconds >= 10 && var.request_timeout_seconds <= 600 &&
      floor(var.request_timeout_seconds) == var.request_timeout_seconds
    )
    error_message = "Use a whole number of seconds between 10 and 600, the Pub/Sub acknowledgement deadline range."
  }
}

variable "delivery" {
  description = "Push retry backoff, and the attempts before Pub/Sub moves a message to the dead-letter topic. The service's outbox sweep still fans out any event the bus fails to deliver."
  type = object({
    max_attempts            = optional(number, 10)
    minimum_backoff_seconds = optional(number, 10)
    maximum_backoff_seconds = optional(number, 600)
  })
  default  = {}
  nullable = false

  validation {
    condition = (
      var.delivery.max_attempts >= 5 && var.delivery.max_attempts <= 100 &&
      floor(var.delivery.max_attempts) == var.delivery.max_attempts
    )
    error_message = "Use a whole number of delivery attempts between 5 and 100."
  }

  validation {
    condition = (
      floor(var.delivery.minimum_backoff_seconds) == var.delivery.minimum_backoff_seconds &&
      floor(var.delivery.maximum_backoff_seconds) == var.delivery.maximum_backoff_seconds &&
      var.delivery.minimum_backoff_seconds >= 0 &&
      var.delivery.minimum_backoff_seconds <= var.delivery.maximum_backoff_seconds &&
      var.delivery.maximum_backoff_seconds <= 600
    )
    error_message = "Use whole seconds with 0 <= minimum_backoff_seconds <= maximum_backoff_seconds <= 600."
  }
}