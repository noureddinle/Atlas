variable "name_prefix" {
  description = "Prefix of every resource name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_region" {
  description = "AWS region the service runs in."
  type        = string
  nullable    = false
}

variable "cluster" {
  description = "ECS cluster that runs the service."
  type = object({
    arn  = string
    name = string
  })
  nullable = false
}

variable "image" {
  description = "Service image pinned by digest."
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
    error_message = "compute.cpu and compute.memory must be a combination that Fargate supports, for example 512 and 1024."
  }

  validation {
    condition     = contains(["X86_64", "ARM64"], var.compute.architecture)
    error_message = "compute.architecture must be X86_64 or ARM64, matching the image."
  }
}

variable "network" {
  description = "Private subnets and the security group of the service."
  type = object({
    subnet_ids        = list(string)
    security_group_id = string
  })
  nullable = false
}

variable "roles" {
  description = "ECS execution role and runtime task role of the service."
  type = object({
    execution_arn = string
    task_arn      = string
    task_name     = string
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

variable "secrets" {
  description = "Secrets Manager ARN of each secret environment variable. Every secret needs a value before the service starts."
  type        = map(string)
  nullable    = false
}

variable "container_port" {
  description = "Port the service listens on."
  type        = number
  nullable    = false
}

variable "discovery_namespace_id" {
  description = "Cloud Map namespace that publishes the service's private name."
  type        = string
  nullable    = false
}

variable "scaling" {
  description = "Task count limits and the average CPU percentage that autoscaling maintains. OCR is CPU-bound."
  type = object({
    min_tasks   = number
    max_tasks   = number
    cpu_percent = number
  })
  nullable = false

  validation {
    condition     = var.scaling.min_tasks >= 1 && var.scaling.max_tasks >= var.scaling.min_tasks
    error_message = "scaling requires 1 <= min_tasks <= max_tasks."
  }

  validation {
    condition     = var.scaling.cpu_percent >= 20 && var.scaling.cpu_percent <= 90
    error_message = "scaling.cpu_percent must be between 20 and 90."
  }
}

variable "settings" {
  description = "Upstream models of the documents service. embeddings is omitted when semantic search is off."
  type = object({
    language_model_url  = string
    language_model_name = string
    embeddings = optional(object({
      url   = string
      model = string
    }))
  })
  nullable = false

  validation {
    condition = alltrue([
      for url in compact([var.settings.language_model_url, try(var.settings.embeddings.url, null)]) :
      can(regex("^https?://[^@?#\\s]+$", url))
    ])
    error_message = "Model URLs must be http(s) URLs without credentials, a query or a fragment."
  }
}

variable "extra_environment" {
  description = "Additional non-secret variables, such as LOG_LEVEL. Variables managed by this module take precedence."
  type        = map(string)
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for name in keys(var.extra_environment) :
      !can(regex("SECRET|PASSWORD|PEPPER|TOKEN|CREDENTIAL|PRIVATE|_KEY$|_KEY_ID$|^(DATABASE|REDIS)_URL$", name))
    ])
    error_message = "extra_environment is stored in plaintext. Provide secrets through Secrets Manager instead."
  }
}
