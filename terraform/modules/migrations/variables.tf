variable "project_id" {
  description = "Existing GCP project that owns the migration job and its dependencies."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a valid 6-30 character GCP project ID."
  }
}

variable "region" {
  description = "Job region, shared with the workload subnet and Cloud SQL instance."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a GCP region such as europe-west1, without a zone suffix."
  }
}

variable "name" {
  description = "Environment-specific Cloud Run migration job name."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,47}[a-z0-9])?$", var.name))
    error_message = "Use 1-49 lowercase letters, digits or hyphens, starting with a letter and ending with a letter or digit."
  }
}

variable "image" {
  description = "Published packages/db/Dockerfile image in Artifact Registry, pinned by sha256 digest."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z0-9-]+-docker\\.pkg\\.dev/[a-z][a-z0-9-]+/[a-z0-9][a-z0-9._/-]*@sha256:[a-f0-9]{64}$", var.image))
    error_message = "Use an Artifact Registry image reference ending in @sha256: followed by 64 lowercase hexadecimal characters."
  }
}

variable "service_account" {
  description = "Migrations runtime identity from the identity module, distinct from the API and worker identities."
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
    error_message = "Pass the migrations service account email and matching serviceAccount: IAM member from this project."
  }
}

variable "deletion_protection" {
  description = "Require an explicit Terraform update before destroying the migration job."
  type        = bool
  default     = true
  nullable    = false
}

variable "labels" {
  description = "GCP labels for the job and its executions; managed_by is always terraform."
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
