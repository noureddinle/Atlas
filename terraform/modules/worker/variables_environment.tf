variable "configuration" {
  description = "URL settings required by the existing shared runtime configuration schema. The default worker does not call the chat or serve HTTP."
  type = object({
    chat_url   = string
    web_origin = string
  })
  nullable = false

  validation {
    condition = alltrue([
      for url in [var.configuration.chat_url, var.configuration.web_origin] :
      can(regex("^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^@?#\\s]*)?$", url)) && length(url) <= 2048
    ])
    error_message = "Use explicit HTTPS URLs without credentials, query strings, fragments or whitespace (maximum 2048 characters)."
  }

  validation {
    condition     = can(regex("^https://[A-Za-z0-9.-]+(:[0-9]+)?$", var.configuration.web_origin))
    error_message = "web_origin must be one exact HTTPS origin without a path or trailing slash."
  }
}

variable "secret_env" {
  description = "Environment names mapped to existing same-project Secret Manager secret IDs and numeric versions; contains references only, never payloads."
  type = map(object({
    secret  = string
    version = string
  }))
  nullable = false

  validation {
    condition = length(setsubtract(toset([
      "DATABASE_URL",
      "RESEND_API_KEY",
      "AI_SERVICE_SECRET",
      "CHAT_TOOL_SIGNING_KEY",
      "API_KEY_PEPPER",
      "BLIND_INDEX_KEY",
    ]), toset(keys(var.secret_env)))) == 0
    error_message = "Provide DATABASE_URL, RESEND_API_KEY, AI_SERVICE_SECRET, CHAT_TOOL_SIGNING_KEY, API_KEY_PEPPER and BLIND_INDEX_KEY secret references."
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
      ["PORT", "K_SERVICE", "K_REVISION", "K_CONFIGURATION", "CLOUD_RUN_WORKER_POOL", "CLOUD_RUN_REVISION", "ENCRYPTION_KEY"],
    )))) == 0
    error_message = "Secret environment names must not override module configuration, Cloud Run reserved variables or the development encryption key."
  }
}

variable "log_level" {
  description = "Worker structured-log level."
  type        = string
  default     = "info"
  nullable    = false

  validation {
    condition     = contains(["fatal", "error", "warn", "info", "debug", "trace", "silent"], var.log_level)
    error_message = "Use a supported Pino log level."
  }
}

variable "event_bus" {
  description = "Pub/Sub topic for the outbox relay. Null leaves the relay off."
  type = object({
    project_id = string
    topic      = string
  })
  default = null
}