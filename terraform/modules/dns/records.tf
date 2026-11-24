variable "records" {
  description = "DNS records from module.edge.dns_records, keyed by hostname."
  type = map(object({
    name    = string
    type    = string
    ttl     = number
    records = list(string)
  }))
  nullable = false

  validation {
    condition     = length(var.records) > 0
    error_message = "Provide at least one DNS record."
  }

  validation {
    condition = alltrue([
      for hostname, record in var.records : try(
        length(hostname) <= 253 &&
        can(regex("^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$", hostname)) &&
        trimsuffix(record.name, ".") == hostname &&
        (hostname == var.zone_name || endswith(hostname, ".${var.zone_name}")),
        false
      )
    ])
    error_message = "Use lowercase hostnames within the selected zone, with matching record names."
  }

  validation {
    condition = alltrue([
      for record in values(var.records) : try(
        record.type == "A" &&
        length(record.records) == 1 &&
        alltrue([
          for address in record.records : can(cidrnetmask("${address}/32"))
        ]),
        false
      )
    ])
    error_message = "Each record must be an A record containing exactly one valid IPv4 address."
  }

  validation {
    condition = alltrue([
      for record in values(var.records) : try(
        floor(record.ttl) == record.ttl &&
        record.ttl >= 60 &&
        record.ttl <= 86400,
        false
      )
    ])
    error_message = "Record TTL must be a whole number between 60 and 86400 seconds."
  }
}