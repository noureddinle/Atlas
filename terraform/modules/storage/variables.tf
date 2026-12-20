variable "bucket_name" {
  description = "Globally unique name of the application file bucket."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.bucket_name))
    error_message = "bucket_name must be 3 to 63 lowercase letters, digits or hyphens."
  }
}

variable "cors_allowed_origins" {
  description = "Exact browser origins that may use presigned URLs. Empty disables browser access."
  type        = set(string)
  nullable    = false

  validation {
    condition     = alltrue([for origin in var.cors_allowed_origins : can(regex("^https://[a-z0-9.-]+(:[0-9]+)?$", origin))])
    error_message = "cors_allowed_origins must contain exact https origins without wildcards, paths or trailing slashes."
  }
}
