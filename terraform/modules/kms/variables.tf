variable "project_id" {
  description = "Existing GCP project that will own the KMS key ring and encryption key."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a 6-30 character project ID: lowercase letters, digits and hyphens; start with a letter and end with a letter or digit."
  }
}

variable "region" {
  description = "GCP region for the key ring, normally the same region as the application and database."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a region such as europe-west1, without a zone suffix."
  }
}

variable "name" {
  description = "Environment-specific key ring name. Changing it changes the encryption key's full resource name."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.name))
    error_message = "Use 1-63 lowercase letters, digits or hyphens; start with a letter and end with a letter or digit."
  }
}

variable "key_id" {
  description = "Short CryptoKey ID within the key ring. Runtime configuration uses the full key_name output instead."
  type        = string
  default     = "field-encryption"
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.key_id))
    error_message = "Use 1-63 lowercase letters, digits or hyphens; start with a letter and end with a letter or digit."
  }
}

variable "rotation_period_days" {
  description = "Automatic rotation interval in whole days; KMS creates a new primary key version at each interval."
  type        = number
  default     = 90
  nullable    = false

  validation {
    condition = (
      var.rotation_period_days >= 1 && var.rotation_period_days <= 36500 &&
      floor(var.rotation_period_days) == var.rotation_period_days
    )
    error_message = "rotation_period_days must be an integer between 1 and 36500 (the Cloud KMS 24-hour to 876000-hour range)."
  }
}

variable "key_users" {
  description = "Stable workload keys mapped to serviceAccount IAM members that need encryption and decryption, normally api and worker."
  type        = map(string)
  nullable    = false

  validation {
    condition     = length(var.key_users) > 0
    error_message = "Provide at least one workload in key_users."
  }

  validation {
    condition = alltrue([
      for workload, member in var.key_users :
      can(regex("^[a-z][a-z0-9_-]{0,62}$", workload)) &&
      can(regex("^serviceAccount:[^@\\s]+@[^@\\s]+\\.iam\\.gserviceaccount\\.com$", member))
    ])
    error_message = "Use stable lowercase workload keys and serviceAccount:<account>@<project>.iam.gserviceaccount.com member values from the identity module."
  }

  validation {
    condition     = length(distinct(values(var.key_users))) == length(var.key_users)
    error_message = "Each service account must appear only once in key_users."
  }
}

variable "labels" {
  description = "GCP labels for the CryptoKey; managed_by is always set to terraform."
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
