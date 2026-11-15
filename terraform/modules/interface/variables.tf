variable "project_id" {
  description = "Existing GCP project that owns the public interface bucket."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a valid 6-30 character GCP project ID."
  }
}

variable "labels" {
  description = "GCP labels for the static asset bucket; managed_by is always terraform."
  type        = map(string)
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for key, value in var.labels :
      can(regex("^[a-z][a-z0-9_-]{0,62}$", key)) && can(regex("^[a-z0-9_-]{0,63}$", value))
    ])
    error_message = "Use lowercase label keys of 1-63 characters starting with a letter, and values of up to 63 characters."
  }
}

variable "name" {
  description = "Globally unique bucket name for public built Astro assets."
  type        = string
  nullable    = false
  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.name))
    error_message = "Use a globally unique 3-63 character lowercase bucket name without dots or underscores."
  }
}

variable "location" {
  description = "Cloud Storage region or EU, US or ASIA multi-region."
  type        = string
  nullable    = false
  validation {
    condition     = contains(["EU", "US", "ASIA"], upper(var.location)) || can(regex("^[a-z]+-[a-z]+[0-9]+$", var.location))
    error_message = "Use a GCP region such as europe-west1, or EU, US or ASIA."
  }
}

variable "publishers" {
  description = "Stable keys mapped to build/release principals allowed to publish public site objects. Secret payloads and app source are never uploaded by this module."
  type        = map(string)
  default     = {}
  nullable    = false
  validation {
    condition = alltrue([
      for key, member in var.publishers : can(regex("^[a-z][a-z0-9_-]{0,62}$", key)) && can(regex("^(serviceAccount|user|group):[^@\\s]+@[^@\\s]+$", member))
    ]) && length(distinct(values(var.publishers))) == length(var.publishers)
    error_message = "Use stable lowercase keys and unique email-based serviceAccount:, user: or group: publisher members."
  }
}
