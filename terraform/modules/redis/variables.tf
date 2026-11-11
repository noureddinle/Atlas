variable "project_id" {
  description = "Existing GCP project that will own the Memorystore instance."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a 6-30 character project ID: lowercase letters, digits and hyphens; start with a letter and end with a letter or digit."
  }
}

variable "region" {
  description = "GCP region for the Memorystore instance."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a region such as europe-west1, without a zone suffix."
  }
}

variable "name" {
  description = "Memorystore instance ID. Renaming an instance requires replacement."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,38}[a-z0-9])?$", var.name))
    error_message = "Use 1-40 lowercase letters, digits or hyphens; start with a letter and end with a letter or digit."
  }
}

variable "private_services_access" {
  description = "Pass the network module's complete private_services_access output so Redis waits for the private connection."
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
  description = "Choose BASIC for one node or STANDARD_HA for a primary and failover replica across zones."
  type        = string
  nullable    = false

  validation {
    condition     = contains(["BASIC", "STANDARD_HA"], var.tier)
    error_message = "Set tier explicitly to BASIC or STANDARD_HA."
  }
}

variable "memory_size_gb" {
  description = "Instance memory capacity in GiB; environment sizing must be explicit."
  type        = number
  nullable    = false

  validation {
    condition     = var.memory_size_gb >= 1 && var.memory_size_gb <= 300 && floor(var.memory_size_gb) == var.memory_size_gb
    error_message = "memory_size_gb must be an integer between 1 and 300."
  }
}

variable "maintenance_window" {
  description = "Weekly maintenance window in UTC."
  type = object({
    day  = optional(string, "SUNDAY")
    hour = optional(number, 4)
  })
  default  = {}
  nullable = false

  validation {
    condition = contains([
      "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY",
    ], var.maintenance_window.day)
    error_message = "maintenance_window.day must be an uppercase weekday such as SUNDAY."
  }

  validation {
    condition = (
      var.maintenance_window.hour >= 0 && var.maintenance_window.hour <= 23 &&
      floor(var.maintenance_window.hour) == var.maintenance_window.hour
    )
    error_message = "maintenance_window.hour must be an integer between 0 and 23 UTC."
  }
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
