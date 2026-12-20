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

variable "target_group_arns" {
  description = "Target groups that forward the public voice WebSocket, by load balancer. Empty keeps the service private."
  type        = map(string)
  nullable    = false
}

variable "settings" {
  description = "Runtime settings of the chat service. Every upstream must use https: the application refuses plain http in production."
  type = object({
    api_url              = string
    language_model_url   = string
    language_model_name  = string
    speech_model_url     = string
    speech_model_name    = string
    voice_websocket_url  = string
    voice_origins        = list(string)
    turn_timeout_seconds = number
  })
  nullable = false

  validation {
    condition = alltrue([
      for url in [var.settings.api_url, var.settings.language_model_url, var.settings.speech_model_url] :
      can(regex("^https://[^@?#\\s]+$", url))
    ])
    error_message = "api_url, language_model_url and speech_model_url must be https URLs without credentials, a query or a fragment."
  }

  validation {
    condition     = can(regex("^wss://[^@?#\\s]+/voice/stream$", var.settings.voice_websocket_url))
    error_message = "voice_websocket_url must be a wss URL that ends in /voice/stream."
  }

  validation {
    condition = (
      length(var.settings.voice_origins) >= 1 && length(var.settings.voice_origins) <= 20 &&
      alltrue([for origin in var.settings.voice_origins : can(regex("^https://[a-z0-9.-]+(:[0-9]+)?$", origin))])
    )
    error_message = "voice_origins must contain 1 to 20 exact https origins."
  }

  validation {
    condition     = var.settings.turn_timeout_seconds > 0 && var.settings.turn_timeout_seconds <= 120
    error_message = "turn_timeout_seconds must be between 1 and 120."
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
