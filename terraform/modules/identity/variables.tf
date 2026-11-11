variable "project_id" {
  description = "Existing GCP project that will own the workload service accounts."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a 6-30 character project ID: lowercase letters, digits and hyphens; start with a letter and end with a letter or digit."
  }
}

variable "name_prefix" {
  description = "Environment-specific service account prefix. The 2-19 character limit leaves room for workload suffixes within GCP's 6-30 character account IDs."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,17}[a-z0-9]$", var.name_prefix))
    error_message = "Use 2-19 lowercase letters, digits or hyphens; start with a letter and end with a letter or digit, such as checkout-dev."
  }
}
