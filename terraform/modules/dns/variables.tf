variable "zone" {
  description = "Hosted zone to manage records in. id selects an existing zone; without it a zone is created. vpc_ids makes a created zone private to those VPCs."
  type = object({
    name    = string
    id      = optional(string)
    vpc_ids = optional(list(string), [])
  })
  nullable = false

  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", var.zone.name))
    error_message = "zone.name must be a lowercase domain name without a trailing dot."
  }

  validation {
    condition     = var.zone.id == null || can(regex("^Z[A-Z0-9]{1,32}$", var.zone.id))
    error_message = "zone.id must be a Route 53 hosted zone ID."
  }
}

variable "load_balancer_aliases" {
  description = "Host names that point to a load balancer."
  type = map(object({
    dns_name = string
    zone_id  = string
  }))
  default  = {}
  nullable = false
}

variable "records" {
  description = "Other records, by a stable key that does not depend on the record's content."
  type = map(object({
    name    = string
    type    = string
    ttl     = number
    records = list(string)
  }))
  default  = {}
  nullable = false
}
