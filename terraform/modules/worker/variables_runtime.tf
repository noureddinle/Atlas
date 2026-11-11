variable "capacity" {
  description = "Explicit manual instance count and worker container resources. Each instance also reserves 1 CPU and 256 MiB for the SQL proxy."
  type = object({
    instance_count = number
    cpu            = optional(number, 1)
    memory_mib     = optional(number, 512)
  })
  nullable = false

  validation {
    condition = (
      var.capacity.instance_count >= 0 &&
      floor(var.capacity.instance_count) == var.capacity.instance_count
    )
    error_message = "Use a whole instance count of zero or greater; zero stops all worker instances."
  }

  validation {
    condition = (
      contains([1, 2, 4], var.capacity.cpu) &&
      floor(var.capacity.memory_mib) == var.capacity.memory_mib &&
      var.capacity.memory_mib >= (var.capacity.cpu == 4 ? 2048 : 512) &&
      var.capacity.memory_mib <= var.capacity.cpu * 4096
    )
    error_message = "Use 1, 2 or 4 worker CPUs, with whole MiB between 512 and 4096 per CPU; 4 CPUs require at least 2048 MiB."
  }
}
