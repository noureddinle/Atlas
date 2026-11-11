variable "project_id" {
  description = "Existing GCP project that will own the Docker repository."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a 6-30 character project ID: lowercase letters, digits and hyphens; start with a letter and end with a letter or digit."
  }
}

variable "region" {
  description = "GCP region for the repository, normally the same region as the runtimes."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a region such as europe-west1, without a zone suffix."
  }
}

variable "name" {
  description = "Environment-specific Docker repository ID."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.name))
    error_message = "Use 1-63 lowercase letters, digits or hyphens; start with a letter and end with a letter or digit."
  }
}

variable "readers" {
  description = "Stable principal keys mapped to IAM members that need repository read/pull access."
  type        = map(string)
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for principal, member in var.readers :
      can(regex("^[a-z][a-z0-9_-]{0,62}$", principal)) &&
      can(regex("^(serviceAccount|user|group):[^@\\s]+@[^@\\s]+$", member))
    ])
    error_message = "Use stable lowercase reader keys and serviceAccount:, user: or group: email-based IAM members."
  }

  validation {
    condition     = length(distinct(values(var.readers))) == length(var.readers)
    error_message = "Each repository reader must appear only once in readers."
  }
}

variable "writers" {
  description = "Stable principal keys mapped to build/release IAM members that need repository read/push access."
  type        = map(string)
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for principal, member in var.writers :
      can(regex("^[a-z][a-z0-9_-]{0,62}$", principal)) &&
      can(regex("^(serviceAccount|user|group):[^@\\s]+@[^@\\s]+$", member))
    ])
    error_message = "Use stable lowercase writer keys and serviceAccount:, user: or group: email-based IAM members."
  }

  validation {
    condition     = length(distinct(values(var.writers))) == length(var.writers)
    error_message = "Each repository writer must appear only once in writers."
  }
}

variable "immutable_tags" {
  description = "Keep each image tag bound to its original digest; use unique release tags."
  type        = bool
  default     = true
  nullable    = false
}

variable "labels" {
  description = "GCP labels for the repository; managed_by is always set to terraform."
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
