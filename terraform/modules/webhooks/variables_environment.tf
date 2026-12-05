variable "secret_env" {
  description = "Environment names mapped to existing same-project Secret Manager secret IDs and numeric versions; contains references only, never payloads."
  type = map(object({
    secret  = string
    version = string
  }))
  nullable = false

  validation {
    condition     = contains(keys(var.secret_env), "DATABASE_URL")
    error_message = "Provide the DATABASE_URL secret reference."
  }

  validation {
    condition = alltrue([
      for name, reference in var.secret_env :
      can(regex("^[A-Za-z_][A-Za-z0-9_]*$", name)) &&
      can(regex("^[A-Za-z0-9_-]{1,255}$", reference.secret)) &&
      can(regex("^[1-9][0-9]*$", reference.version))
    ])
    error_message = "Use environment variable names, short Secret Manager secret IDs and pinned positive numeric versions; latest is not allowed."
  }

  validation {
    condition = length(setintersection(toset(keys(var.secret_env)), toset(concat(
      keys(local.environment),
      ["PORT", "K_SERVICE", "K_REVISION", "K_CONFIGURATION", "ENCRYPTION_KEY"],
    )))) == 0
    error_message = "Secret environment names must not override module configuration, Cloud Run reserved variables or the development encryption key."
  }
}

variable "log_level" {
  description = "Webhooks service structured-log level."
  type        = string
  default     = "info"
  nullable    = false

  validation {
    condition     = contains(["fatal", "error", "warn", "info", "debug", "trace", "silent"], var.log_level)
    error_message = "Use a supported Pino log level."
  }
}