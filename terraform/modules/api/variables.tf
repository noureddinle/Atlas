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

variable "database_tls" {
  description = "RDS certificate bundle location and the command that downloads it (database module output)."
  type = object({
    ca_directory     = string
    download_command = list(string)
  })
  nullable = false
}

variable "adapter_environment" {
  description = "Settings of the optional adapters declared in runtime_adapters. Variables managed by this module take precedence."
  type        = map(string)
  nullable    = false
}

variable "container_port" {
  description = "Port the service listens on."
  type        = number
  nullable    = false
}

variable "scaling" {
  description = "Task count limits and the average CPU percentage that autoscaling maintains. Every task holds up to 16 database connections."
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

variable "target_group_arns" {
  description = "Load balancer target groups that route to the service, by load balancer. Empty keeps the service unreachable."
  type        = map(string)
  nullable    = false
}

variable "kms_key_arn" {
  description = "Application encryption key."
  type        = string
  nullable    = false
}

variable "files_bucket_arn" {
  description = "Application file bucket."
  type        = string
  nullable    = false
}

variable "settings" {
  description = "Runtime settings of the API. verification and documents are omitted when those features are off."
  type = object({
    web_origin                   = string
    api_public_origin            = string
    checkout_public_base_url     = string
    payment_link_public_base_url = string
    payment_link_success_url     = optional(string)
    payment_link_cancel_url      = optional(string)
    trusted_proxy_cidrs          = list(string)
    chat_url                     = string
    email_from                   = string
    job_queue_database_role      = optional(string)
    documents = optional(object({
      url             = string
      embedding_model = optional(string)
    }))
    verification = optional(object({
      environment = string
      public_key  = string
      kyb_flow_id = optional(string)
      kyc_flow_id = optional(string)
    }))
  })
  nullable = false

  validation {
    condition = alltrue([
      for origin in [var.settings.web_origin, var.settings.api_public_origin] :
      can(regex("^https://[a-z0-9.-]+(:[0-9]+)?$", origin))
    ])
    error_message = "web_origin and api_public_origin must be exact https origins without a path or trailing slash."
  }

  validation {
    condition = alltrue([
      for url in compact([
        var.settings.checkout_public_base_url,
        var.settings.payment_link_public_base_url,
        var.settings.payment_link_success_url,
        var.settings.payment_link_cancel_url,
      ]) : startswith(url, "https://")
    ])
    error_message = "Checkout and payment link URLs must use https."
  }

  validation {
    condition     = (var.settings.payment_link_success_url == null) == (var.settings.payment_link_cancel_url == null)
    error_message = "Set both payment_link_success_url and payment_link_cancel_url, or neither."
  }

  validation {
    condition     = length(var.settings.trusted_proxy_cidrs) <= 32 && !contains(var.settings.trusted_proxy_cidrs, "0.0.0.0/0")
    error_message = "trusted_proxy_cidrs accepts at most 32 ranges and never 0.0.0.0/0."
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
