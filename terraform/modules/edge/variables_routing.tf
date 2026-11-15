variable "domains" {
  description = "Dashboard hostname, canonical interface hostname and optional interface aliases. DNS records are published separately using the outputs."
  type = object({
    app               = string
    interface         = string
    interface_aliases = optional(set(string), [])
  })
  nullable = false
  validation {
    condition = alltrue([
      for domain in concat([var.domains.app, var.domains.interface], tolist(var.domains.interface_aliases)) :
      length(domain) <= 253 && can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", domain))
    ])
    error_message = "Use lowercase DNS hostnames without a scheme, port, wildcard, path or trailing dot."
  }
  validation {
    condition = (
      length(distinct(concat([var.domains.app, var.domains.interface], tolist(var.domains.interface_aliases)))) == 2 + length(var.domains.interface_aliases) &&
      length(var.domains.interface_aliases) <= 98
    )
    error_message = "App, interface and alias hostnames must be distinct; at most 100 total certificate domains are supported."
  }
}

variable "cloud_run" {
  description = "Web/API service references from their owning modules, in this project and region. Configure API ingress for the external load balancer and disable its Cloud Run IAM invocation check."
  type = object({
    web = object({ name = string, region = string })
    api = object({ name = string, region = string })
  })
  nullable = false
  validation {
    condition = alltrue([
      for service in [var.cloud_run.web, var.cloud_run.api] :
      service.region == var.region && can(regex("^[a-z]([a-z0-9-]{0,47}[a-z0-9])?$", service.name))
    ]) && var.cloud_run.web.name != var.cloud_run.api.name
    error_message = "Pass distinct short Cloud Run service names from the web/API modules, both in the edge region."
  }
}

variable "interface_bucket" {
  description = "Public static bucket reference from the interface module in the same project."
  type        = object({ name = string, project_id = string })
  nullable    = false
  validation {
    condition     = var.interface_bucket.project_id == var.project_id && can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.interface_bucket.name))
    error_message = "Pass the interface module's bucket reference from this project."
  }
}
