variable "project_id" {
  description = "Existing GCP project that owns the event bus topics and subscriptions."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a valid 6-30 character GCP project ID."
  }
}

variable "region" {
  description = "The only region where Pub/Sub may store event messages (data residency), normally the application region."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a GCP region such as europe-west1, without a zone suffix."
  }
}

variable "name" {
  description = "Environment-specific topic name, e.g. atlas-dev-events. The dead-letter topic adds -dead."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{1,200}[a-z0-9])$", var.name))
    error_message = "Use lowercase letters, digits and hyphens, starting with a letter."
  }
}

variable "publishers" {
  description = "IAM members allowed to publish to the event topic, keyed by workload (normally only the worker, which runs the outbox relay)."
  type        = map(string)
  default     = {}
  nullable    = false
}

variable "retention_duration" {
  description = "How long the topic keeps every published event, so a subscription can be replayed (seek) after an incident. Between 600s and 2678400s (31 days)."
  type        = string
  default     = "604800s" # 7 days
  nullable    = false

  validation {
    condition     = can(regex("^[0-9]+s$", var.retention_duration)) && tonumber(trimsuffix(var.retention_duration, "s")) >= 600 && tonumber(trimsuffix(var.retention_duration, "s")) <= 2678400
    error_message = "Use whole seconds with an s suffix, from 600s to 2678400s."
  }
}

variable "debug_subscription" {
  description = "Create a short-lived pull subscription for inspecting events by hand. Development environments only."
  type        = bool
  default     = false
  nullable    = false
}

variable "labels" {
  description = "GCP labels for topics and subscriptions; managed_by is always set to terraform."
  type        = map(string)
  default     = {}
  nullable    = false

  validation {
    condition = alltrue([
      for key, value in var.labels :
      can(regex("^[a-z][a-z0-9_-]{0,62}$", key)) && can(regex("^[a-z0-9_-]{0,63}$", value))
    ])
    error_message = "Use lowercase label keys starting with a letter and values of up to 63 characters."
  }
}