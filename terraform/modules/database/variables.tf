variable "project_id" {
  description = "Existing GCP project that will own the Cloud SQL instance."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a 6-30 character project ID: lowercase letters, digits and hyphens; start with a letter and end with a letter or digit."
  }
}

variable "region" {
  description = "GCP region for the Cloud SQL instance."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a region such as europe-west1, without a zone suffix."
  }
}

variable "name" {
  description = "Cloud SQL instance name. Renaming an instance requires replacement."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.name))
    error_message = "Use 1-63 lowercase letters, digits or hyphens; start with a letter and end with a letter or digit."
  }
}

variable "database_name" {
  description = "Application database shared by the API, worker and transactional job queue."
  type        = string
  default     = "software"
  nullable    = false

  validation {
    condition = (
      can(regex("^[a-z_][a-z0-9_]{0,62}$", var.database_name)) &&
      !startswith(var.database_name, "pg_") &&
      !contains(["postgres", "template0", "template1"], var.database_name)
    )
    error_message = "Use 1-63 lowercase letters, digits or underscores, starting with a letter or underscore; avoid pg_ names and built-in databases."
  }
}

variable "private_services_access" {
  description = "Pass the network module's complete private_services_access output so Cloud SQL waits for the private connection."
  type = object({
    network_id          = string
    reserved_range_name = string
  })
  nullable = false

  validation {
    condition     = can(regex("^projects/${var.project_id}/global/networks/[a-z]([-a-z0-9]*[a-z0-9])?$", var.private_services_access.network_id))
    error_message = "Use the private services network ID from the network module in the same GCP project."
  }

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.private_services_access.reserved_range_name))
    error_message = "Use the reserved private services range name from the network module."
  }
}

variable "tier" {
  description = "Cloud SQL Enterprise custom machine tier, such as db-custom-2-7680; environment sizing must be explicit."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^db-custom-[1-9][0-9]*-[1-9][0-9]*$", var.tier))
    error_message = "Use an Enterprise custom tier such as db-custom-2-7680. Shared-core and Enterprise Plus tiers are outside this module's capacity policy."
  }
}

variable "availability_type" {
  description = "Choose ZONAL for a single-zone instance or REGIONAL for high availability across zones."
  type        = string
  nullable    = false

  validation {
    condition     = contains(["ZONAL", "REGIONAL"], var.availability_type)
    error_message = "Set availability_type explicitly to ZONAL or REGIONAL."
  }
}

variable "storage" {
  description = "Initial SSD capacity and the automatic growth limit, in GB. Set autoresize_limit_gb to 0 for no limit."
  type = object({
    initial_size_gb     = optional(number, 20)
    autoresize_limit_gb = optional(number, 100)
  })
  default  = {}
  nullable = false

  validation {
    condition     = var.storage.initial_size_gb >= 10 && floor(var.storage.initial_size_gb) == var.storage.initial_size_gb
    error_message = "storage.initial_size_gb must be an integer of at least 10 GB."
  }

  validation {
    condition = (
      floor(var.storage.autoresize_limit_gb) == var.storage.autoresize_limit_gb &&
      (var.storage.autoresize_limit_gb == 0 || var.storage.autoresize_limit_gb >= var.storage.initial_size_gb)
    )
    error_message = "storage.autoresize_limit_gb must be 0 or an integer at least as large as initial_size_gb."
  }
}

variable "backups" {
  description = "Daily backup start time in UTC, backup count and Enterprise PITR log retention. Backup location defaults to the instance region."
  type = object({
    start_time                     = optional(string, "02:00")
    retained_backups               = optional(number, 14)
    transaction_log_retention_days = optional(number, 7)
    location                       = optional(string)
  })
  default  = {}
  nullable = false

  validation {
    condition     = can(regex("^([01][0-9]|2[0-3]):[0-5][0-9]$", var.backups.start_time))
    error_message = "backups.start_time must be a UTC time in HH:MM format."
  }

  validation {
    condition = (
      var.backups.retained_backups >= 1 && var.backups.retained_backups <= 365 &&
      floor(var.backups.retained_backups) == var.backups.retained_backups
    )
    error_message = "backups.retained_backups must be an integer between 1 and 365."
  }

  validation {
    condition = (
      var.backups.transaction_log_retention_days >= 1 && var.backups.transaction_log_retention_days <= 7 &&
      floor(var.backups.transaction_log_retention_days) == var.backups.transaction_log_retention_days
    )
    error_message = "backups.transaction_log_retention_days must be an integer between 1 and 7 for Enterprise edition."
  }

  validation {
    condition     = var.backups.location == null ? true : can(regex("^[a-z][a-z0-9-]*$", var.backups.location))
    error_message = "backups.location must be null or a GCP backup location such as europe-west1 or eu."
  }
}

variable "maintenance_window" {
  description = "Weekly maintenance window in UTC; day 1 is Monday and day 7 is Sunday."
  type = object({
    day          = optional(number, 7)
    hour         = optional(number, 3)
    update_track = optional(string, "stable")
  })
  default  = {}
  nullable = false

  validation {
    condition = (
      var.maintenance_window.day >= 1 && var.maintenance_window.day <= 7 &&
      floor(var.maintenance_window.day) == var.maintenance_window.day
    )
    error_message = "maintenance_window.day must be an integer between 1 (Monday) and 7 (Sunday)."
  }

  validation {
    condition = (
      var.maintenance_window.hour >= 0 && var.maintenance_window.hour <= 23 &&
      floor(var.maintenance_window.hour) == var.maintenance_window.hour
    )
    error_message = "maintenance_window.hour must be an integer between 0 and 23 UTC."
  }

  validation {
    condition     = contains(["canary", "stable", "week5"], var.maintenance_window.update_track)
    error_message = "maintenance_window.update_track must be canary, stable or week5."
  }
}

variable "deletion_protection" {
  description = "Protect the instance from deletion through both Terraform and the Cloud SQL API."
  type        = bool
  default     = true
  nullable    = false
}

variable "labels" {
  description = "GCP labels for the instance; managed_by is always set to terraform."
  type        = map(string)
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for key, value in var.labels :
      can(regex("^[a-z][a-z0-9_-]{0,62}$", key)) && can(regex("^[a-z0-9_-]{0,63}$", value))
    ])
    error_message = "Use lowercase label keys of 1-63 characters starting with a letter, and values of up to 63 characters; digits, underscores and hyphens are allowed."
  }
}
