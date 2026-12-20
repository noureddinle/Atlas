variable "name_prefix" {
  description = "Prefix of every resource name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "network" {
  description = "VPC and isolated subnets that host the cache."
  type = object({
    vpc_id     = string
    subnet_ids = list(string)
  })
  nullable = false
}

variable "client_security_group_ids" {
  description = "Security groups allowed to connect, by workload name."
  type        = map(string)
  nullable    = false
}

variable "engine_version" {
  description = "Valkey version as major.minor."
  type        = string
  default     = "8.1"
  nullable    = false

  validation {
    condition     = can(regex("^([89]\\.[0-9]+|7\\.2)$", var.engine_version))
    error_message = "engine_version must be a Valkey version such as 7.2 or 8.1."
  }
}

variable "node_type" {
  description = "ElastiCache node type."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^cache\\.[a-z0-9-]+\\.[a-z0-9]+$", var.node_type))
    error_message = "node_type must be an ElastiCache type such as cache.t4g.micro."
  }
}

variable "node_count" {
  description = "Number of nodes: one primary plus replicas. Two or more enable automatic failover across zones."
  type        = number
  nullable    = false

  validation {
    condition     = contains([1, 2, 3, 4, 5, 6], var.node_count)
    error_message = "node_count must be a whole number from 1 to 6."
  }
}

variable "snapshot_retention_days" {
  description = "Days of daily snapshots. 0 disables them: Atlas keeps only expiring data in Redis."
  type        = number
  nullable    = false

  validation {
    condition     = var.snapshot_retention_days >= 0 && var.snapshot_retention_days <= 35
    error_message = "snapshot_retention_days must be between 0 and 35."
  }
}

variable "maintenance_window" {
  description = "Weekly UTC maintenance window."
  type        = string
  default     = "sun:03:30-sun:04:30"
  nullable    = false
}

# Ephemeral values exist only while Terraform runs: never in the plan file or the state.
variable "auth_token" {
  description = "AUTH token that clients present. Read it from Secrets Manager into TF_VAR_redis_auth_token."
  type        = string
  ephemeral   = true
  sensitive   = true
  nullable    = false

  validation {
    condition     = can(regex("^[A-Za-z0-9!&#$^<>-]{16,128}$", var.auth_token))
    error_message = "auth_token must contain 16 to 128 letters, digits or the characters ! & # $ ^ < > -."
  }
}

variable "auth_token_version" {
  description = "Increase by one to send a new auth_token to ElastiCache."
  type        = number
  nullable    = false

  validation {
    condition     = var.auth_token_version >= 1 && floor(var.auth_token_version) == var.auth_token_version
    error_message = "auth_token_version must be a whole number of at least 1."
  }
}

variable "auth_token_update_strategy" {
  description = "ROTATE accepts both the previous and the new token. SET then accepts only the new one."
  type        = string
  default     = "ROTATE"
  nullable    = false

  validation {
    condition     = contains(["ROTATE", "SET"], var.auth_token_update_strategy)
    error_message = "auth_token_update_strategy must be ROTATE or SET."
  }
}
