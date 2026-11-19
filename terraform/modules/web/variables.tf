variable "project_id" {
  description = "Existing GCP project that owns the dashboard service."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a valid 6-30 character GCP project ID."
  }
}

variable "region" {
  description = "Cloud Run region, shared with the API and serverless edge backends."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a GCP region such as europe-west1, without a zone suffix."
  }
}

variable "name" {
  description = "Environment-specific resource name prefix."
  type        = string
  nullable    = false
  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,47}[a-z0-9])?$", var.name))
    error_message = "Use 1-49 lowercase letters, digits or hyphens, starting with a letter and ending with a letter or digit."
  }
}

variable "labels" {
  description = "GCP labels for the service and its revisions; managed_by is always terraform."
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
variable "image" {
  description = "Published external frontend image in Artifact Registry, pinned by sha256 digest."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z0-9-]+-docker\\.pkg\\.dev/[a-z][a-z0-9-]+/[a-z0-9][a-z0-9._/-]*@sha256:[a-f0-9]{64}$", var.image))
    error_message = "Use an Artifact Registry image reference ending in @sha256: followed by 64 lowercase hexadecimal characters."
  }
}

variable "service_account" {
  description = "Web runtime identity from the identity module; resource grants belong to the modules that own those resources."
  type = object({
    email  = string
    member = string
  })
  nullable = false

  validation {
    condition = (
      can(regex("^[a-z][a-z0-9-]+@${var.project_id}\\.iam\\.gserviceaccount\\.com$", var.service_account.email)) &&
      var.service_account.member == "serviceAccount:${var.service_account.email}"
    )
    error_message = "Pass the web service account email and matching serviceAccount: IAM member from this project."
  }
}

variable "deletion_protection" {
  description = "Require an explicit Terraform update before destroying the web service."
  type        = bool
  default     = true
  nullable    = false
}


variable "app_origin" {
  description = "Canonical HTTPS dashboard origin. Its /v1 paths are routed to the API by the edge module. Configure the external frontend with this API origin as required by its framework."
  type        = string
  nullable    = false
  validation {
    condition     = length(var.app_origin) <= 261 && can(regex("^https://([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", var.app_origin))
    error_message = "Use one HTTPS origin without credentials, port, path, query or trailing slash."
  }
}
