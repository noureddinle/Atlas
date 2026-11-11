variable "configuration" {
  description = "Explicit public URLs and email sender used by the existing API contracts. Configure both payment-link return URLs together, or leave both unavailable."
  type = object({
    assistant_url                = string
    web_origin                   = string
    email_from                   = string
    checkout_public_base_url     = string
    api_public_origin            = string
    payment_link_public_base_url = string
    payment_link_success_url     = optional(string)
    payment_link_cancel_url      = optional(string)
  })
  nullable = false

  validation {
    condition = alltrue([
      for url in [
        var.configuration.assistant_url,
        var.configuration.web_origin,
        var.configuration.checkout_public_base_url,
        var.configuration.api_public_origin,
        var.configuration.payment_link_public_base_url,
        var.configuration.payment_link_success_url,
        var.configuration.payment_link_cancel_url,
        ] : url == null ? true : (
        length(url) <= 2048 &&
        can(regex("^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^@?#\\s]*)?$", url))
      )
    ])
    error_message = "Use explicit HTTPS URLs without credentials, query strings, fragments or whitespace (maximum 2048 characters)."
  }

  validation {
    condition = alltrue([
      for origin in [var.configuration.web_origin, var.configuration.api_public_origin] :
      can(regex("^https://[A-Za-z0-9.-]+(:[0-9]+)?$", origin))
    ])
    error_message = "web_origin and api_public_origin must be exact HTTPS origins without a path or trailing slash."
  }

  validation {
    condition = (
      (var.configuration.payment_link_success_url == null) ==
      (var.configuration.payment_link_cancel_url == null)
    )
    error_message = "Configure both payment_link_success_url and payment_link_cancel_url, or neither."
  }

  validation {
    condition     = length(trimspace(var.configuration.email_from)) > 0
    error_message = "Configure the verified sender used for authentication emails."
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
      "AI_SERVICE_SECRET",
      "ASSISTANT_TOOL_SIGNING_KEY",
      "API_KEY_PEPPER",
      "BLIND_INDEX_KEY",
      "REDIS_URL",
    ]), toset(keys(var.secret_env)))) == 0
    error_message = "Provide DATABASE_URL, AI_SERVICE_SECRET, ASSISTANT_TOOL_SIGNING_KEY, API_KEY_PEPPER, BLIND_INDEX_KEY and REDIS_URL secret references."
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
      keys(local.optional_environment),
      ["PORT", "K_SERVICE", "K_REVISION", "K_CONFIGURATION", "ENCRYPTION_KEY"],
    )))) == 0
    error_message = "Secret environment names must not override module configuration, Cloud Run reserved variables or the development encryption key."
  }
}

variable "log_level" {
  description = "API structured-log level."
  type        = string
  default     = "info"
  nullable    = false

  validation {
    condition     = contains(["fatal", "error", "warn", "info", "debug", "trace", "silent"], var.log_level)
    error_message = "Use a supported Pino log level."
  }
}
