variable "project_id" {
  description = "Existing GCP project that will own the Secret Manager containers."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a 6-30 character project ID: lowercase letters, digits and hyphens; start with a letter and end with a letter or digit."
  }
}

variable "region" {
  description = "GCP region for user-managed replication of secret payloads."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a region such as europe-west1, without a zone suffix."
  }
}

variable "name_prefix" {
  description = "Environment-specific prefix for secret IDs. Logical keys become hyphenated suffixes."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.name_prefix))
    error_message = "Use 1-63 lowercase letters, digits or hyphens; start with a letter and end with a letter or digit."
  }
}

variable "secrets" {
  description = "Secret metadata keyed by a stable logical name. Readers access values; optional publishers can add versions. Values are provisioned outside Terraform."
  type = map(object({
    readers    = map(string)
    publishers = optional(map(string), {})
  }))
  nullable = false

  validation {
    condition     = length(var.secrets) > 0 && alltrue([for key in keys(var.secrets) : can(regex("^[a-z][a-z0-9_]{0,62}$", key))])
    error_message = "Provide at least one secret, using logical keys of 1-63 lowercase letters, digits or underscores, starting with a letter."
  }

  validation {
    condition     = alltrue([for secret in values(var.secrets) : try(length(secret.readers) > 0 && secret.publishers != null, false)])
    error_message = "Each secret must have at least one reader and non-null reader/publisher maps."
  }

  validation {
    condition = alltrue(flatten([
      for secret in values(var.secrets) : [
        for members in [secret.readers, secret.publishers] : try([
          for workload, member in members :
          can(regex("^[a-z][a-z0-9_-]{0,62}$", workload)) &&
          can(regex("^(serviceAccount|user|group):[^@\\s]+@[^@\\s]+$", member))
        ], [false])
      ]
    ]))
    error_message = "Use stable lowercase grant keys and serviceAccount:, user: or group: email-based IAM members."
  }

  validation {
    condition = alltrue(flatten([
      for secret in values(var.secrets) : [
        for members in [secret.readers, secret.publishers] : try(length(distinct(values(members))) == length(members), false)
      ]
    ]))
    error_message = "Each member must appear only once per secret and role."
  }
}

variable "deletion_protection" {
  description = "Block Terraform from deleting secret containers, including after their resource blocks are removed. This is a provider guard, not a GCP API policy."
  type        = bool
  default     = true
  nullable    = false
}

variable "labels" {
  description = "GCP labels for the secrets; managed_by is always set to terraform."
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
