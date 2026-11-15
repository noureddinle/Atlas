variable "project_id" {
  description = "Existing project; API and frontend backends must belong to this project."
  type        = string
  nullable    = false
}

variable "region" {
  description = "Existing API region, also used for the dashboard and serverless NEGs."
  type        = string
  nullable    = false
}

variable "name_prefix" {
  description = "Environment-specific prefix shared by frontend resources."
  type        = string
  nullable    = false
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,38}[a-z0-9]$", var.name_prefix))
    error_message = "Use a 2-40 character lowercase prefix starting with a letter and ending with a letter or digit."
  }
}

variable "domains" {
  description = "Canonical dashboard and interface hostnames, with optional interface aliases."
  type = object({
    app               = string
    interface         = string
    interface_aliases = optional(set(string), [])
  })
  nullable = false
}

variable "web_image" {
  description = "Published Next.js standalone image, pinned by Artifact Registry digest."
  type        = string
  nullable    = false
}

variable "web_service_account" {
  description = "Use module.identity.accounts.web from the foundation environment."
  type        = object({ email = string, member = string })
  nullable    = false
}

variable "api_service" {
  description = "Existing API module service output, with load-balancer ingress and public invocation configured."
  type        = object({ name = string, region = string })
  nullable    = false
}

variable "web_capacity" {
  description = "Explicit dashboard capacity; defaults for other fields belong to the web module."
  type = object({
    max_instances = number
    min_instances = optional(number, 0)
    concurrency   = optional(number, 80)
    cpu           = optional(number, 1)
    memory_mib    = optional(number, 512)
  })
  nullable = false
}

variable "interface_bucket_name" {
  description = "Globally unique name for the public Astro assets bucket."
  type        = string
  nullable    = false
}

variable "interface_publishers" {
  description = "Stable keys mapped to release principals allowed to upload public assets."
  type        = map(string)
  default     = {}
  nullable    = false
}
