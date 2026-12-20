variable "name_prefix" {
  description = "Prefix of every resource name, for example atlas-dev."
  type        = string
  nullable    = false
}

variable "aws_region" {
  description = "AWS region that hosts the database."
  type        = string
  nullable    = false
}

variable "network" {
  description = "VPC and isolated subnets that host the database."
  type = object({
    vpc_id     = string
    subnet_ids = list(string)
  })
  nullable = false

  validation {
    condition     = length(var.network.subnet_ids) >= 2
    error_message = "RDS requires subnets in at least two Availability Zones."
  }
}

variable "client_security_group_ids" {
  description = "Security groups allowed to connect, by workload name."
  type        = map(string)
  nullable    = false
}

variable "engine_version" {
  description = "PostgreSQL 16 version. The major version alone follows AWS minor releases; 16.5 or later is required for pgvector 0.8."
  type        = string
  default     = "16"
  nullable    = false

  validation {
    condition     = can(regex("^16(\\.([5-9]|[1-9][0-9]+))?$", var.engine_version))
    error_message = "engine_version must be 16, or 16.5 and later."
  }
}

variable "instance_class" {
  description = "RDS instance class."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^db\\.[a-z0-9-]+\\.[a-z0-9]+$", var.instance_class))
    error_message = "instance_class must be an RDS class such as db.t4g.small."
  }
}

variable "storage" {
  description = "Initial gp3 storage and the limit of storage autoscaling, in GiB."
  type = object({
    allocated_gb = number
    maximum_gb   = number
  })
  nullable = false

  validation {
    condition     = var.storage.allocated_gb >= 20 && var.storage.maximum_gb >= ceil(var.storage.allocated_gb * 1.1)
    error_message = "storage.allocated_gb must be at least 20 and storage.maximum_gb at least 10% larger."
  }
}

variable "multi_az" {
  description = "Keep a synchronous standby in a second Availability Zone."
  type        = bool
  nullable    = false
}

variable "backup_retention_days" {
  description = "Days of automated backups, which is also the point-in-time recovery window."
  type        = number
  nullable    = false

  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 35
    error_message = "backup_retention_days must be between 1 and 35; 0 would disable point-in-time recovery."
  }
}

variable "backup_window" {
  description = "Daily UTC backup window. Must not overlap maintenance_window."
  type        = string
  default     = "01:00-02:00"
  nullable    = false
}

variable "maintenance_window" {
  description = "Weekly UTC maintenance window."
  type        = string
  default     = "sun:02:30-sun:03:30"
  nullable    = false
}

variable "deletion_protection" {
  description = "Make AWS refuse to delete the instance."
  type        = bool
  nullable    = false
}

variable "log_exports" {
  description = "Server logs to copy to CloudWatch. PostgreSQL errors can quote row values such as email addresses, so nothing is exported by default."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for log in var.log_exports : contains(["postgresql", "upgrade"], log)])
    error_message = "log_exports may contain postgresql and upgrade."
  }
}

variable "apply_immediately" {
  description = "Apply disruptive changes at once instead of in the maintenance window."
  type        = bool
  nullable    = false
}
