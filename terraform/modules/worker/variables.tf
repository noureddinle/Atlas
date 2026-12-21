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

variable "task_count" {
  description = "Number of worker tasks. Jobs are claimed from PostgreSQL, so tasks can run side by side; each holds up to 15 database connections."
  type        = number
  nullable    = false

  validation {
    condition     = var.task_count >= 1 && floor(var.task_count) == var.task_count
    error_message = "task_count must be a whole number of at least 1."
  }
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

variable "events_topic_arn" {
  description = "Topic that receives domain events."
  type        = string
  nullable    = false
}

variable "email" {
  description = "Sender address and the SES resources that may send it. Null sends nothing through SES."
  type = object({
    identity_arn          = string
    configuration_set_arn = string
    from_address          = string
  })
  default = null
}

variable "settings" {
  description = "Runtime settings of the worker. documents is omitted when that service is off."
  type = object({
    web_origin              = string
    chat_url                = string
    job_queue_database_role = optional(string)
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
    condition     = can(regex("^https://[a-z0-9.-]+(:[0-9]+)?$", var.settings.web_origin))
    error_message = "web_origin must be an exact https origin without a path or trailing slash."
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
