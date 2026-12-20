variable "name_prefix" {
  description = "Prefix of every resource name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_account_id" {
  description = "AWS account that owns the cluster."
  type        = string
  nullable    = false
}

variable "aws_region" {
  description = "AWS region the models run in."
  type        = string
  nullable    = false
}

variable "cluster" {
  description = "ECS cluster that runs the models."
  type = object({
    arn  = string
    name = string
  })
  nullable = false
}

variable "network" {
  description = "Private subnets by Availability Zone, the security group of the GPU instances and the Cloud Map namespace."
  type = object({
    subnet_ids                 = map(string)
    instance_security_group_id = string
    discovery_namespace_id     = string
  })
  nullable = false
}

variable "capacity" {
  description = "GPU instances shared by the enabled models. ami_id pins an image; by default new instances use the current ECS GPU image from AWS."
  type = object({
    instance_type  = string
    max_instances  = number
    root_volume_gb = number
    ami_id         = optional(string)
  })
  nullable = false

  validation {
    condition     = can(regex("^gr?[0-9][a-z0-9]*\\.[a-z0-9]+$", var.capacity.instance_type))
    error_message = "capacity.instance_type must belong to an NVIDIA G family, for example g6.2xlarge."
  }

  validation {
    condition     = var.capacity.max_instances >= 1 && floor(var.capacity.max_instances) == var.capacity.max_instances
    error_message = "capacity.max_instances must be a whole number of at least 1."
  }

  validation {
    condition     = var.capacity.root_volume_gb >= 100
    error_message = "capacity.root_volume_gb must be at least 100: each vLLM image and its weights need tens of GiB."
  }

  validation {
    condition     = var.capacity.ami_id == null || can(regex("^ami-[0-9a-f]{8,17}$", var.capacity.ami_id))
    error_message = "capacity.ami_id must be an AMI ID."
  }
}

variable "models" {
  description = <<-EOT
    Enabled models: gemma, whisper and embeddings. Each one reserves a whole GPU, because every
    image configures vLLM to claim about 90% of the GPU memory.
  EOT
  type = map(object({
    image                   = string
    container_port          = number
    memory_mb               = number
    minimum_gpu_memory_mb   = number
    startup_timeout_seconds = number
    security_group_id       = string
    discoverable            = bool
    target_group_arns       = map(string)
    secrets                 = map(string)
    roles = object({
      execution_arn = string
      task_arn      = string
    })
    log_group = object({
      name           = string
      retention_days = number
    })
  }))
  nullable = false

  validation {
    condition     = length(var.models) > 0 && alltrue([for name in keys(var.models) : contains(["gemma", "whisper", "embeddings"], name)])
    error_message = "models must contain at least one of gemma, whisper and embeddings."
  }

  validation {
    condition     = alltrue([for model in values(var.models) : can(regex("^[^@\\s]+@sha256:[0-9a-f]{64}$", model.image))])
    error_message = "Every model image must be pinned as REPOSITORY@sha256:DIGEST."
  }

  validation {
    condition = alltrue([
      for model in values(var.models) : model.startup_timeout_seconds >= 600 && model.startup_timeout_seconds <= 3300
    ])
    error_message = "startup_timeout_seconds must be between 600 and 3300, the longest startup ECS container health checks can tolerate."
  }
}
