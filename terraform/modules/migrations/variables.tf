variable "name_prefix" {
  description = "Prefix of every resource name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_region" {
  description = "AWS region the task runs in."
  type        = string
  nullable    = false
}

variable "image" {
  description = "Migration image pinned by digest."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[^@\\s]+@sha256:[0-9a-f]{64}$", var.image))
    error_message = "image must be pinned as REPOSITORY@sha256:DIGEST."
  }
}

variable "compute" {
  description = "Fargate CPU units, memory in MiB and CPU architecture."
  type = object({
    cpu          = number
    memory       = number
    architecture = string
  })
  nullable = false

  validation {
    condition = contains(lookup({
      "256"  = tolist([512, 1024, 2048])
      "512"  = range(1024, 4097, 1024)
      "1024" = range(2048, 8193, 1024)
      "2048" = range(4096, 16385, 1024)
      "4096" = range(8192, 30721, 1024)
    }, tostring(var.compute.cpu), []), var.compute.memory)
    error_message = "compute.cpu and compute.memory must be a combination that Fargate supports, for example 256 and 512."
  }

  validation {
    condition     = contains(["X86_64", "ARM64"], var.compute.architecture)
    error_message = "compute.architecture must be X86_64 or ARM64, matching the image."
  }
}

variable "roles" {
  description = "ARNs of the ECS execution role and of the task role, which holds no permissions."
  type = object({
    execution_arn = string
    task_arn      = string
  })
  nullable = false
}

variable "database_url_secret_arn" {
  description = "Secret that holds DATABASE_URL of the schema owner."
  type        = string
  nullable    = false
}

variable "database_tls" {
  description = "RDS certificate bundle location and the command that downloads it (database module output)."
  type = object({
    ca_directory     = string
    download_command = list(string)
  })
  nullable = false
}

variable "log_group" {
  description = "CloudWatch log group name and retention."
  type = object({
    name           = string
    retention_days = number
  })
  nullable = false
}
