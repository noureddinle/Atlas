variable "name" {
  description = "Name of the load balancer, for example atlas-dev-public."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$", var.name))
    error_message = "name must be 2 to 32 lowercase letters, digits or hyphens."
  }
}

variable "internal" {
  description = "true creates a private load balancer, reachable only inside the VPC."
  type        = bool
  nullable    = false
}

variable "network" {
  description = "VPC, subnets in at least two zones and security group of the load balancer."
  type = object({
    vpc_id            = string
    subnet_ids        = list(string)
    security_group_id = string
  })
  nullable = false
}

variable "hostnames" {
  description = "Host names covered by the requested certificate."
  type        = list(string)
  nullable    = false

  validation {
    condition = (
      length(var.hostnames) > 0 && length(distinct(var.hostnames)) == length(var.hostnames) &&
      alltrue([for hostname in var.hostnames : can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", hostname))])
    )
    error_message = "hostnames must contain distinct lowercase domain names without wildcards."
  }
}

variable "certificate_arn" {
  description = "Issued ACM certificate to use instead of requesting one."
  type        = string
  default     = null
}

variable "target_groups" {
  description = "Services behind the load balancer. deregistration_delay is how long open requests may finish during a deployment."
  type = map(object({
    port                 = number
    deregistration_delay = number
  }))
  nullable = false
}

variable "rules" {
  description = "Requests forwarded to each target group. Everything else receives a 404. ALB allows five values per rule, so use at most four paths."
  type = map(object({
    priority     = number
    target_group = string
    hostname     = string
    paths        = list(string)
  }))
  nullable = false

  validation {
    condition     = alltrue([for rule in values(var.rules) : length(rule.paths) >= 1 && length(rule.paths) <= 4])
    error_message = "Each rule needs one to four paths."
  }

  validation {
    condition = alltrue([
      for rule in values(var.rules) :
      contains(keys(var.target_groups), rule.target_group) && contains(var.hostnames, rule.hostname)
    ])
    error_message = "Each rule must name an existing target group and one of hostnames."
  }

  validation {
    condition = (
      length(distinct([for rule in values(var.rules) : rule.priority])) == length(var.rules) &&
      alltrue([for rule in values(var.rules) : rule.priority >= 10 && rule.priority <= 50000])
    )
    error_message = "Rule priorities must be different and between 10 and 50000. Lower ones are reserved for blocked paths."
  }
}

variable "blocked_paths" {
  description = "Paths that always receive a 404, before any rule is considered."
  type        = list(string)
  default     = []
  nullable    = false

  validation {
    condition     = length(var.blocked_paths) <= 5
    error_message = "ALB allows five paths per rule."
  }
}

variable "idle_timeout_seconds" {
  description = "Seconds a connection may stay silent. Must be shorter than the keep-alive timeout of every service behind it."
  type        = number
  nullable    = false

  validation {
    condition     = var.idle_timeout_seconds >= 1 && var.idle_timeout_seconds <= 4000
    error_message = "idle_timeout_seconds must be between 1 and 4000."
  }
}

variable "deletion_protection" {
  description = "Make AWS refuse to delete the load balancer."
  type        = bool
  nullable    = false
}

variable "waf" {
  description = "AWS WAF protection. Null attaches none. Requests from one address above the limit, counted over five minutes, are blocked."
  type = object({
    requests_per_5_minutes = number
  })
  default = null

  validation {
    condition     = var.waf == null || try(var.waf.requests_per_5_minutes >= 10, false)
    error_message = "waf.requests_per_5_minutes must be at least 10."
  }
}
