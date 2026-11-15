variable "project_id" {
  description = "Explicit GCP target; never inherit the gcloud default project."
  type        = string
  nullable    = false
}

variable "region" {
  description = "Region shared by the private database and future application workloads."
  type        = string
  nullable    = false
}

variable "name_prefix" {
  description = "Environment resource prefix, also short enough for future workload identities."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,17}[a-z0-9]$", var.name_prefix))
    error_message = "Use 2-19 lowercase letters, digits or hyphens, starting with a letter and ending with a letter or digit."
  }
}

variable "network" {
  description = "Explicit non-overlapping workload and managed-service ranges. NAT is unnecessary for this database-only stage."
  type = object({
    cloud_run_subnet_cidr = string
    inference_subnet_cidr = string
    private_services_cidr = string
    nat_enabled           = optional(bool, false)
  })
  nullable = false
}

variable "database" {
  description = "Explicit dev database capacity. Authentication and schema migrations are separate release steps."
  type = object({
    name              = optional(string, "software")
    tier              = string
    availability_type = string
    storage = optional(object({
      initial_size_gb     = optional(number, 20)
      autoresize_limit_gb = optional(number, 100)
    }), {})
  })
  nullable = false
}
